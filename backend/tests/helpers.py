import uuid


async def sign_in(client, identifier=None):
    """Register through the real code flow and return (headers, user)."""
    identifier = identifier or f"u{uuid.uuid4().hex[:12]}@example.com"
    code = (await client.post("/api/auth/request-code", json={"identifier": identifier})).json()["dev_code"]
    body = (await client.post("/api/auth/verify", json={"identifier": identifier, "code": code})).json()
    return {"Authorization": f"Bearer {body['token']}"}, body["user"]
