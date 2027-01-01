import re
import secrets
from datetime import datetime, timedelta
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.config import settings
from backend.app.db import get_db
from backend.app.models.auth import AuthCode, AuthSession
from backend.app.models.user import User, Contact
from backend.app.schemas.user import (
    CodeRequest, CodeVerify, SessionResponse, UserUpdateRequest, UserResponse,
    ContactCreate, ContactUpdate, ContactResponse,
)
from backend.app.security import (
    bearer, client_ip, current_user, hash_code, hash_pin, hash_token, rate_limit, verify_pin,
)
from backend.app.services.notify import notification_service

router = APIRouter(prefix="/api", tags=["Auth & Profile"])

MAX_TRUSTED_CONTACTS = 5


def _normalise(identifier: str) -> str:
    value = identifier.strip().lower()
    if "@" in value:
        if re.fullmatch(r"[^@\s,;<>]+@[^@\s,;<>]+\.[a-z]{2,}", value):
            return value
    else:
        digits = re.sub(r"[\s()-]", "", value)
        if re.fullmatch(r"\d{10}", digits):
            return "+91" + digits
        if re.fullmatch(r"\+\d{10,15}", digits):
            return digits
    raise HTTPException(status_code=422, detail="Enter a valid email address or phone number")


async def _profile(db: AsyncSession, user: User) -> UserResponse:
    contacts = (await db.execute(select(Contact).where(Contact.user_id == user.id))).scalars().all()
    fields = {k: getattr(user, k) for k in UserResponse.model_fields if k != "contacts"}
    return UserResponse(**fields, contacts=[ContactResponse.model_validate(c) for c in contacts])


@router.post("/auth/request-code")
async def request_code(payload: CodeRequest, request: Request, db: AsyncSession = Depends(get_db)):
    identifier = _normalise(payload.identifier)
    rate_limit(f"code-ip:{client_ip(request)}", 20, 3600)
    now = datetime.utcnow()
    recent = (await db.execute(select(AuthCode).where(
        AuthCode.identifier == identifier, AuthCode.created_at > now - timedelta(hours=1)
    ))).scalars().all()
    if len(recent) >= 5 or any(c.created_at > now - timedelta(seconds=60) for c in recent):
        raise HTTPException(status_code=429, detail="Please wait before requesting another code")

    code = f"{secrets.randbelow(1_000_000):06d}"
    db.add(AuthCode(identifier=identifier, code_hash=hash_code(identifier, code),
                    expires_at=now + timedelta(minutes=10), created_at=now))
    await db.commit()

    if settings.AUTH_DEV_CODES and settings.ENVIRONMENT != "production":
        return {"sent": True, "dev_code": code}
    if not await notification_service.send_login_code(identifier, code):
        raise HTTPException(status_code=503, detail="Could not send a code. Check the email/SMS provider settings.")
    return {"sent": True}


@router.post("/auth/verify", response_model=SessionResponse)
async def verify_code(payload: CodeVerify, request: Request, db: AsyncSession = Depends(get_db)):
    identifier = _normalise(payload.identifier)
    rate_limit(f"verify-ip:{client_ip(request)}", 30, 600)
    now = datetime.utcnow()
    record = (await db.execute(
        select(AuthCode).where(AuthCode.identifier == identifier)
        .order_by(AuthCode.created_at.desc()).limit(1).with_for_update()
    )).scalar_one_or_none()
    invalid = HTTPException(status_code=401, detail="Invalid or expired code")
    if not record or record.expires_at < now or record.attempts >= 5:
        raise invalid
    record.attempts += 1
    if not secrets.compare_digest(record.code_hash, hash_code(identifier, payload.code)):
        await db.commit()
        raise invalid
    record.expires_at = now - timedelta(seconds=1)  # single use

    column = User.email if "@" in identifier else User.phone
    user = (await db.execute(select(User).where(column == identifier))).scalar_one_or_none()
    if not user:
        user = User(name=(payload.name or "").strip() or "SafeRoute User",
                    normal_pin=hash_pin("1234"), duress_pin=hash_pin("9999"))
        setattr(user, column.key, identifier)
        db.add(user)
        await db.flush()

    token = secrets.token_urlsafe(32)
    db.add(AuthSession(user_id=user.id, token_hash=hash_token(token),
                       expires_at=now + timedelta(days=settings.SESSION_DAYS)))
    await db.commit()
    await db.refresh(user)
    return SessionResponse(token=token, user=await _profile(db, user))


@router.post("/auth/logout")
async def logout(
    creds: HTTPAuthorizationCredentials = Depends(bearer),
    user: User = Depends(current_user),
    db: AsyncSession = Depends(get_db),
):
    await db.execute(delete(AuthSession).where(AuthSession.token_hash == hash_token(creds.credentials)))
    await db.commit()
    return {"success": True}


@router.get("/user/me", response_model=UserResponse)
async def get_me(user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    return await _profile(db, user)


@router.put("/user/settings", response_model=UserResponse)
async def update_user_settings(
    payload: UserUpdateRequest, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)
):
    data = payload.model_dump(exclude_unset=True, exclude_none=True)
    normal, duress = data.get("normal_pin"), data.get("duress_pin")
    if (normal and duress and normal == duress) or \
       (normal and not duress and verify_pin(normal, user.duress_pin)) or \
       (duress and not normal and verify_pin(duress, user.normal_pin)):
        raise HTTPException(status_code=422, detail="Safety PIN and duress PIN must differ")
    for field, value in data.items():
        setattr(user, field, hash_pin(value) if field.endswith("_pin") else value)
    await db.commit()
    await db.refresh(user)
    return await _profile(db, user)


@router.post("/user/device-key")
async def create_device_key(user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    """Key for a physical SOS button. Shown once; creating a new one revokes the old one."""
    key = secrets.token_urlsafe(32)
    user.device_key_hash = hash_token(key)
    await db.commit()
    return {"device_key": key}


@router.post("/contacts", response_model=ContactResponse)
async def add_contact(payload: ContactCreate, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    user_id = user.id
    # Enforce limit of 5 trusted contacts
    count_res = await db.execute(select(Contact).where(Contact.user_id == user_id))
    current_count = len(count_res.scalars().all())
    if current_count >= MAX_TRUSTED_CONTACTS:
        raise HTTPException(status_code=400, detail=f"Maximum {MAX_TRUSTED_CONTACTS} trusted contacts allowed")
        
    contact = Contact(
        user_id=user_id,
        name=payload.name.strip(),
        phone=payload.phone.strip(),
        email=payload.email.strip() if payload.email else None,
        relationship=payload.relationship,
        notify_sms=payload.notify_sms,
        notify_email=payload.notify_email,
        notify_whatsapp=payload.notify_whatsapp
    )
    db.add(contact)
    await db.commit()
    await db.refresh(contact)
    return contact

@router.put("/contacts/{contact_id}", response_model=ContactResponse)
async def update_contact(contact_id: str, payload: ContactUpdate, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(Contact).where(Contact.id == contact_id, Contact.user_id == user.id))
    contact = res.scalar_one_or_none()
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found")

    update_data = payload.model_dump(exclude_unset=True)
    for field, val in update_data.items():
        if field in ("name", "phone", "email") and isinstance(val, str):
            val = val.strip() or None if field == "email" else val.strip()
        setattr(contact, field, val)

    await db.commit()
    await db.refresh(contact)
    return contact

@router.delete("/contacts/{contact_id}")
async def remove_contact(contact_id: str, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(Contact).where(Contact.id == contact_id, Contact.user_id == user.id))
    contact = res.scalar_one_or_none()
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found")
    await db.execute(delete(Contact).where(Contact.id == contact_id))
    await db.commit()
    return {"success": True, "message": "Contact removed"}

@router.post("/contacts/{contact_id}/test-message")
async def send_test_message(contact_id: str, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    res = await db.execute(select(Contact).where(Contact.id == contact_id, Contact.user_id == user.id))
    contact = res.scalar_one_or_none()
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found")
        
    rate_limit(f"test-message:{user.id}", 5, 3600)
    user_name = user.name
    
    test_msg = f"SafeRoute Test: {user_name} added you as an emergency contact in Delhi. In an emergency, you will receive real-time location alerts."
    sent_res = await notification_service.send_sms_or_whatsapp(db, contact.phone, test_msg, "SMS", "SafeRoute Contact Verification")
    return {"success": True, "details": sent_res}

@router.delete("/user/me")
async def delete_my_data(user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    """Delete the signed-in user's account and data."""
    await db.execute(delete(AuthSession).where(AuthSession.user_id == user.id))
    await db.execute(delete(User).where(User.id == user.id))
    await db.commit()
    return {"success": True, "message": "All user data permanently deleted"}
