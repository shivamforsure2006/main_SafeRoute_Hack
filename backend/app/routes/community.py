import math
import re
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, update
from typing import List, Optional, Dict, Any
from datetime import datetime
from backend.app.db import get_db
from backend.app.models.report import IncidentReport, ReportConfirmation, ReportFlag
from backend.app.security import current_user, rate_limit
from backend.app.models.user import User
from backend.app.schemas.report import IncidentReportCreate, IncidentReportResponse, HeatmapPoint
from backend.app.services.osm import haversine_distance

router = APIRouter(prefix="/api", tags=["Community & Hazards"])

GENERIC_PLACE_WORDS = {
    "delhi", "new", "ncr", "india", "road", "marg", "street", "lane", "area",
    "near", "station", "metro", "market", "sector", "block", "south", "north",
    "east", "west", "central", "old", "phase", "nagar", "vihar", "park", "marg",
    "location", "origin", "destination", "current"
}

def _extract_place_keywords(name: str) -> List[str]:
    if not name:
        return []
    tokens = re.findall(r"[a-zA-Z0-9]+", name.lower())
    return [t for t in tokens if len(t) >= 4 and t not in GENERIC_PLACE_WORDS]

def _point_to_segment_distance_m(plat: float, plng: float, alat: float, alng: float, blat: float, blng: float) -> float:
    """Approximate shortest distance in meters from point P to line segment A-B."""
    cos_lat = math.cos(math.radians((alat + blat + plat) / 3.0))
    m_per_deg_lat = 111320.0
    m_per_deg_lng = 111320.0 * cos_lat

    ax, ay = alng * m_per_deg_lng, alat * m_per_deg_lat
    bx, by = blng * m_per_deg_lng, blat * m_per_deg_lat
    px, py = plng * m_per_deg_lng, plat * m_per_deg_lat

    dx, dy = bx - ax, by - ay
    seg_len_sq = dx * dx + dy * dy
    if seg_len_sq == 0:
        return math.hypot(px - ax, py - ay)
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / seg_len_sq))
    proj_x = ax + t * dx
    proj_y = ay + t * dy
    return math.hypot(px - proj_x, py - proj_y)

@router.post("/reports", response_model=IncidentReportResponse)
async def submit_hazard_report(
    payload: IncidentReportCreate, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)
):
    """
    Submit an unsafe spot report (poor lighting, harassment, isolated area, etc.).
    Immediately updates subsequent safety scoring computations.
    """
    rate_limit(f"report:{user.id}", 10, 3600)
    report = IncidentReport(
        user_id=user.id,
        category=payload.category,
        severity=payload.severity,
        lat=payload.lat,
        lng=payload.lng,
        address_label=(payload.address_label or "Delhi NCR")[:200],
        description=payload.description or "",
        is_anonymous=payload.is_anonymous,
        confirmations_count=1,
        flags_count=0,
        is_hidden=False,
        created_at=datetime.utcnow()
    )
    db.add(report)
    await db.commit()
    await db.refresh(report)
    return report

@router.get("/reports", response_model=List[IncidentReportResponse])
async def list_hazard_reports(category: Optional[str] = None, db: AsyncSession = Depends(get_db)):
    """List verified and visible incident reports."""
    stmt = select(IncidentReport).where(IncidentReport.is_hidden == False).order_by(IncidentReport.created_at.desc())
    if category:
        stmt = stmt.where(IncidentReport.category == category)
    res = await db.execute(stmt)
    return res.scalars().all()

async def _visible_report(db: AsyncSession, report_id: str) -> IncidentReport:
    report = await db.get(IncidentReport, report_id, with_for_update=True)
    if not report or report.is_hidden:
        raise HTTPException(status_code=404, detail="Report not found")
    return report


async def _already(db: AsyncSession, model, report_id: str, user_id: str) -> bool:
    found = await db.execute(select(model.id).where(model.report_id == report_id, model.user_id == user_id))
    return found.first() is not None


@router.post("/reports/{report_id}/confirm")
async def confirm_hazard_report(
    report_id: str, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)
):
    """'I have seen this too' community confirmation. Counted once per user."""
    report = await _visible_report(db, report_id)
    if report.user_id != user.id and not await _already(db, ReportConfirmation, report_id, user.id):
        report.confirmations_count += 1
        db.add(ReportConfirmation(report_id=report_id, user_id=user.id))
        await db.commit()
    return {"success": True, "confirmations_count": report.confirmations_count}


@router.post("/reports/{report_id}/flag")
async def flag_hazard_report(
    report_id: str, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)
):
    """Flag a report. Three different users hide it."""
    report = await _visible_report(db, report_id)
    if not await _already(db, ReportFlag, report_id, user.id):
        report.flags_count += 1
        report.is_hidden = report.flags_count >= 3
        db.add(ReportFlag(report_id=report_id, user_id=user.id))
        await db.commit()
    return {
        "success": True,
        "flags_count": report.flags_count,
        "is_hidden": report.is_hidden,
        "message": "Report hidden pending moderator review" if report.is_hidden else "Report flagged",
    }

@router.get("/reports/check-route")
async def check_route_reports(
    origin_lat: float = Query(...),
    origin_lng: float = Query(...),
    dest_lat: float = Query(...),
    dest_lng: float = Query(...),
    origin_name: str = Query(""),
    dest_name: str = Query(""),
    radius_m: float = Query(600.0, ge=50.0, le=5000.0),
    db: AsyncSession = Depends(get_db)
):
    """
    Parallel route safety lookup: returns community reports near origin A,
    near destination B, along the A->B corridor, or matching A/B place keywords.
    """
    stmt = (
        select(IncidentReport)
        .where(IncidentReport.is_hidden == False)
        .order_by(IncidentReport.severity.desc(), IncidentReport.confirmations_count.desc(), IncidentReport.created_at.desc())
    )
    res = await db.execute(stmt)
    all_reports = res.scalars().all()

    origin_keywords = _extract_place_keywords(origin_name)
    dest_keywords = _extract_place_keywords(dest_name)
    all_keywords = list(dict.fromkeys(origin_keywords + dest_keywords))

    matches: List[Dict[str, Any]] = []
    for r in all_reports:
        dist_origin = haversine_distance(origin_lat, origin_lng, r.lat, r.lng)
        dist_dest = haversine_distance(dest_lat, dest_lng, r.lat, r.lng)
        dist_corridor = _point_to_segment_distance_m(r.lat, r.lng, origin_lat, origin_lng, dest_lat, dest_lng)

        match_reason: Optional[str] = None
        if dist_origin <= radius_m:
            match_reason = f"Near origin ({int(dist_origin)}m away)"
        elif dist_dest <= radius_m:
            match_reason = f"Near destination ({int(dist_dest)}m away)"
        elif dist_corridor <= radius_m:
            match_reason = f"Along your route ({int(dist_corridor)}m from path)"
        else:
            haystack = f"{r.address_label or ''} {r.description or ''}".lower()
            for kw in all_keywords:
                if kw in haystack:
                    match_reason = f"Community report mentions '{kw}'"
                    break

        if match_reason:
            matches.append({
                "id": r.id,
                "category": r.category,
                "severity": r.severity,
                "lat": r.lat,
                "lng": r.lng,
                "address_label": r.address_label,
                "description": r.description,
                "is_anonymous": r.is_anonymous,
                "confirmations_count": r.confirmations_count,
                "flags_count": r.flags_count,
                "is_hidden": r.is_hidden,
                "created_at": r.created_at.isoformat() if r.created_at else None,
                "match_reason": match_reason,
                "distance_m": round(min(dist_origin, dist_dest, dist_corridor), 1)
            })

    return {
        "has_warnings": len(matches) > 0,
        "count": len(matches),
        "warnings": matches
    }

@router.get("/reports/heatmap", response_model=List[HeatmapPoint])
async def get_safety_heatmap(db: AsyncSession = Depends(get_db)):
    """Returns weighted points for rendering density heatmap in Delhi."""
    res = await db.execute(select(IncidentReport).where(IncidentReport.is_hidden == False))
    reports = res.scalars().all()
    points = []
    for r in reports:
        # Weight = severity (1-3) * log(1 + confirmations)
        weight = r.severity * (1.0 + 0.2 * min(5, r.confirmations_count))
        points.append({
            "lat": r.lat,
            "lng": r.lng,
            "weight": round(weight, 2),
            "category": r.category,
            "severity": r.severity
        })
    return points

@router.post("/volunteers/toggle")
async def toggle_volunteer_status(
    available: bool,
    lat: Optional[float] = Query(None, ge=-90, le=90),
    lng: Optional[float] = Query(None, ge=-180, le=180),
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db)
):
    """Opt in as a volunteer. SOS alerts are only sent once an admin has verified the account."""
    user.is_volunteer = True
    user.volunteer_available = available
    if lat is not None and lng is not None:
        user.last_lat, user.last_lng = lat, lng

    await db.commit()
    return {
        "success": True,
        "is_volunteer": user.is_volunteer,
        "volunteer_available": user.volunteer_available,
        "volunteer_verified": bool(user.volunteer_verified),
    }
