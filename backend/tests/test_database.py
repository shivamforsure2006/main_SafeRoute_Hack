import uuid

import pytest
from httpx import AsyncClient, ASGITransport

from backend.app.db import build_engine_args, init_db
from backend.app.main import app
from backend.tests.helpers import sign_in


def client():
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


def test_url_normalisation():
    url, kwargs = build_engine_args("postgresql://u:p@x.pooler.supabase.com:6543/postgres")
    assert url.drivername == "postgresql+asyncpg"
    assert kwargs["connect_args"]["ssl"] == "require"
    assert kwargs["connect_args"]["statement_cache_size"] == 0

    url, kwargs = build_engine_args("postgres://u:p@h.neon.tech/neondb?sslmode=require&channel_binding=require")
    assert not url.query
    assert kwargs["connect_args"]["ssl"] == "require"


@pytest.mark.anyio
async def test_codes_are_single_use_and_attempts_are_capped():
    await init_db()
    async with client() as ac:
        who = f"a{uuid.uuid4().hex[:10]}@example.com"
        code = (await ac.post("/api/auth/request-code", json={"identifier": who})).json()["dev_code"]
        good = {"identifier": who, "code": code}
        assert (await ac.post("/api/auth/verify", json=good)).status_code == 200
        assert (await ac.post("/api/auth/verify", json=good)).status_code == 401
        assert (await ac.post("/api/auth/request-code", json={"identifier": who})).status_code == 429

        other = f"b{uuid.uuid4().hex[:10]}@example.com"
        code = (await ac.post("/api/auth/request-code", json={"identifier": other})).json()["dev_code"]
        wrong = "000000" if code != "000000" else "111111"
        for _ in range(5):
            assert (await ac.post("/api/auth/verify", json={"identifier": other, "code": wrong})).status_code == 401
        assert (await ac.post("/api/auth/verify", json={"identifier": other, "code": code})).status_code == 401


@pytest.mark.anyio
async def test_private_endpoints_reject_strangers():
    await init_db()
    async with client() as ac:
        alice, _ = await sign_in(ac)
        mallory, _ = await sign_in(ac)
        contact = (await ac.post("/api/contacts", headers=alice, json={"name": "Mum", "phone": "+919800000000"})).json()
        trip = (await ac.post("/api/trips/start", headers=alice, json={
            "origin_name": "A", "origin": {"lat": 28.6, "lng": 77.2},
            "destination_name": "B", "destination": {"lat": 28.61, "lng": 77.21},
            "planned_route_geometry": [[28.6, 77.2]], "planned_duration_s": 60,
            "planned_distance_m": 100, "safety_score": 80,
        })).json()
        sos = (await ac.post("/api/sos/trigger", headers=alice, json={
            "trigger_type": "BUTTON_HOLD", "lat": 28.6, "lng": 77.2})).json()

        assert (await ac.get("/api/user/me")).status_code == 401
        assert (await ac.get("/api/trips")).status_code == 401
        assert (await ac.get("/api/sos/active")).status_code == 401
        assert (await ac.put(f"/api/contacts/{contact['id']}", headers=mallory, json={"name": "x"})).status_code == 404
        assert (await ac.delete(f"/api/contacts/{contact['id']}", headers=mallory)).status_code == 404
        assert (await ac.delete(f"/api/trips/{trip['id']}", headers=mallory)).status_code == 404
        assert (await ac.post(f"/api/trips/{trip['id']}/end", headers=mallory)).status_code == 404
        assert (await ac.post(f"/api/sos/cancel/{sos['id']}", headers=mallory, json={"pin": "1234"})).status_code == 404
        assert (await ac.get("/api/trips", headers=mallory)).json() == []
        assert (await ac.get("/api/sos/active", headers=mallory)).json() == []
        assert (await ac.post("/api/sos/hardware", json={"device_id": "x"})).status_code == 401

        # an SOS without a trip still has a working public link
        assert (await ac.get(f"/api/track/{sos['tracking_token']}/state")).status_code == 200
        assert (await ac.get("/track/%22%3Balert(1)%3B%22")).status_code == 404

        assert (await ac.get("/api/admin/overview")).status_code == 401
        assert (await ac.get("/api/admin/overview", auth=("a", "test-admin-password"))).status_code == 200

        key = (await ac.post("/api/user/device-key", headers=alice)).json()["device_key"]
        assert (await ac.post("/api/sos/hardware", headers={"X-API-Key": key}, json={"device_id": "x"})).status_code == 200

        assert (await ac.post(f"/api/sos/cancel/{sos['id']}", headers=alice, json={"pin": "1234"})).status_code == 200
        assert (await ac.post("/api/auth/logout", headers=alice)).status_code == 200
        assert (await ac.get("/api/user/me", headers=alice)).status_code == 401


@pytest.mark.anyio
async def test_flags_count_once_and_only_verified_volunteers_get_alerts():
    await init_db()
    async with client() as ac:
        victim, _ = await sign_in(ac)
        email = f"v{uuid.uuid4().hex[:10]}@example.com"
        helper, _ = await sign_in(ac, email)

        report = (await ac.post("/api/reports", headers=victim, json={
            "category": "other", "lat": 28.6, "lng": 77.2, "address_label": "x" * 500})).json()
        for _ in range(4):
            flagged = (await ac.post(f"/api/reports/{report['id']}/flag", headers=helper)).json()
        assert flagged["flags_count"] == 1 and not flagged["is_hidden"]

        lat = (uuid.uuid4().int % 8000) / 100 - 40  # fresh spot on every run
        await ac.post(f"/api/volunteers/toggle?available=true&lat={lat}&lng={lat}", headers=helper)
        body = {"trigger_type": "BUTTON_HOLD", "lat": lat, "lng": lat, "trip_id": "demo-local-trip"}
        assert (await ac.post("/api/sos/trigger", headers=victim, json=body)).json()["volunteers_notified_count"] == 0

        await ac.post(f"/api/admin/volunteers/verify?identifier={email}", auth=("a", "test-admin-password"))
        sos = await ac.post("/api/sos/trigger", headers=victim, json=body)
        assert sos.json()["volunteers_notified_count"] >= 1
        mine = (await ac.get("/api/sos/active", headers=helper)).json()
        assert (await ac.post(f"/api/sos/dispatch/{mine[0]['dispatch_id']}/respond", headers=victim)).status_code == 404
