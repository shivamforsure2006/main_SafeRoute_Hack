import pytest
from httpx import AsyncClient, ASGITransport
from backend.app.main import app
from backend.app.db import init_db
from backend.tests.helpers import sign_in

@pytest.fixture(autouse=True)
async def setup_db():
    await init_db()

@pytest.mark.anyio
async def test_health_check_endpoint():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        response = await ac.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert data["delhi_center"] == [28.6139, 77.209]

@pytest.mark.anyio
async def test_geocode_search():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        response = await ac.get("/api/geocode/search?q=India Gate")
    assert response.status_code == 200
    data = response.json()
    assert len(data) > 0
    assert "India Gate" in data[0]["name"]

@pytest.mark.anyio
async def test_route_plan_endpoint():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        payload = {
            "origin": {"lat": 28.6328, "lng": 77.2197}, # Connaught Place
            "destination": {"lat": 28.6129, "lng": 77.2295}, # India Gate
            "mode": "walking",
            "is_night_preview": False
        }
        response = await ac.post("/api/routes/plan", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert "routes" in data
    assert len(data["routes"]) >= 2
    
    # Verify Safest and Fastest routes have distinct safety scores
    route_ids = [r["id"] for r in data["routes"]]
    assert "safest" in route_ids
    assert "fastest" in route_ids
    
    safest_r = next(r for r in data["routes"] if r["id"] == "safest")
    fastest_r = next(r for r in data["routes"] if r["id"] == "fastest")
    assert safest_r["safety_score"] > fastest_r["safety_score"]
    assert len(safest_r["segments"]) > 0
    assert safest_r["weakest_stretch"] is not None

@pytest.mark.anyio
async def test_geocode_reverse():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        # Near Connaught Place (28.6328, 77.2197)
        response = await ac.get("/api/geocode/reverse?lat=28.6328&lng=77.2197")
    assert response.status_code == 200
    data = response.json()
    assert "name" in data
    assert "Connaught Place" in data["name"]

@pytest.mark.anyio
async def test_contacts_limit_update_and_delete_no_fake_seeds():
    import uuid
    transport = ASGITransport(app=app)
    unique_email = f"verify-{uuid.uuid4().hex[:8]}@example.com"
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        # 1. Register -> should have ZERO fake pre-seeded contacts
        headers, user = await sign_in(ac, unique_email)
        ac.headers.update(headers)
        assert user["contacts"] == []

        # 2. Add 5 contacts (allowed)
        created_ids = []
        for i in range(5):
            c_res = await ac.post(
                "/api/contacts",
                json={
                    "name": f"Contact {i+1}",
                    "phone": f"+91980000000{i}",
                    "email": f"c{i+1}@example.com",
                    "relationship": "Friend",
                    "notify_sms": True,
                    "notify_email": True,
                }
            )
            assert c_res.status_code == 200
            created_ids.append(c_res.json()["id"])

        # 3. 6th contact MUST be rejected (max 5)
        sixth_res = await ac.post(
            "/api/contacts",
            json={"name": "Contact 6", "phone": "+919800000006", "relationship": "Friend"}
        )
        assert sixth_res.status_code == 400

        # 4. Edit a contact
        edit_res = await ac.put(
            f"/api/contacts/{created_ids[0]}",
            json={"name": "Updated Contact 1", "email": "updated1@example.com", "notify_email": False}
        )
        assert edit_res.status_code == 200
        assert edit_res.json()["name"] == "Updated Contact 1"
        assert edit_res.json()["email"] == "updated1@example.com"
        assert edit_res.json()["notify_email"] is False

        # 5. Delete a contact
        del_res = await ac.delete(f"/api/contacts/{created_ids[0]}")
        assert del_res.status_code == 200
        assert del_res.json()["success"] is True

        # Clean up test user
        await ac.delete("/api/user/me")

@pytest.mark.anyio
async def test_delete_individual_trip():
    import uuid
    transport = ASGITransport(app=app)
    unique_phone = f"+9199{uuid.uuid4().int % 100000000:08d}"
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        headers, user = await sign_in(ac, unique_phone)
        ac.headers.update(headers)
        assert user["contacts"] == []
        user_id = user["id"]

        start_res = await ac.post(
            "/api/trips/start",
            json={
                "user_id": user_id,
                "origin_name": "Connaught Place",
                "origin": {"lat": 28.6328, "lng": 77.2197},
                "destination_name": "India Gate",
                "destination": {"lat": 28.6129, "lng": 77.2295},
                "travel_mode": "walking",
                "route_type": "safest",
                "planned_route_geometry": [[28.6328, 77.2197], [28.6129, 77.2295]],
                "planned_duration_s": 1200,
                "planned_distance_m": 2400,
                "safety_score": 88.0,
                "battery_level": 90,
            }
        )
        assert start_res.status_code == 200
        trip_id = start_res.json()["id"]

        del_res = await ac.delete(f"/api/trips/{trip_id}")
        assert del_res.status_code == 200
        assert del_res.json()["success"] is True

        # Second delete should 404
        del_again = await ac.delete(f"/api/trips/{trip_id}")
        assert del_again.status_code == 404

        await ac.delete("/api/user/me")

@pytest.mark.anyio
async def test_community_route_warning_check():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        ac.headers.update((await sign_in(ac))[0])
        rep_res = await ac.post(
            "/api/reports",
            json={
                "category": "poor_lighting",
                "severity": 3,
                "lat": 28.5500,
                "lng": 77.2060,
                "address_label": "Hauz Khas Back Alley",
                "description": "Unlit stretch reported by commuters",
                "is_anonymous": True,
            }
        )
        assert rep_res.status_code == 200
        rep_id = rep_res.json()["id"]

        # Route passing near Hauz Khas should trigger a community warning
        check_res = await ac.get(
            "/api/reports/check-route",
            params={
                "origin_lat": 28.5672,
                "origin_lng": 77.2100,
                "dest_lat": 28.5489,
                "dest_lng": 77.2058,
                "origin_name": "AIIMS",
                "dest_name": "Hauz Khas Village",
            }
        )
        assert check_res.status_code == 200
        data = check_res.json()
        assert data["has_warnings"] is True
        assert any(w["id"] == rep_id for w in data["warnings"])

        # Confirm report persists
        ac.headers.update((await sign_in(ac))[0])
        conf_res = await ac.post(f"/api/reports/{rep_id}/confirm")
        assert conf_res.status_code == 200
        assert conf_res.json()["confirmations_count"] >= 2
