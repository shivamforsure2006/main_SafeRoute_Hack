"""Sessions, one-time codes, PIN hashing, rate limiting and admin auth."""
import hashlib
import hmac
import secrets
import time
from collections import defaultdict, deque
from datetime import datetime
from typing import Optional

from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBasic, HTTPBasicCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.config import settings
from backend.app.db import get_db
from backend.app.models.auth import AuthSession
from backend.app.models.user import User

bearer = HTTPBearer(auto_error=False)
basic = HTTPBasic(auto_error=False)
_hits = defaultdict(deque)


def rate_limit(key: str, limit: int, window_s: int) -> None:
    """Sliding window, per process. Use a shared store if you run several workers."""
    now = time.monotonic()
    hits = _hits[key]
    while hits and hits[0] <= now - window_s:
        hits.popleft()
    if len(hits) >= limit:
        raise HTTPException(status_code=429, detail="Too many requests. Please wait and try again.")
    hits.append(now)


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def hash_token(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def hash_code(identifier: str, code: str) -> str:
    return hmac.new(settings.SECRET_KEY.encode(), f"{identifier}:{code}".encode(), hashlib.sha256).hexdigest()


def hash_pin(pin: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", pin.encode(), bytes.fromhex(salt), 200_000).hex()
    return f"pbkdf2${salt}${digest}"


def verify_pin(pin: str, stored: Optional[str]) -> bool:
    if not stored:
        return False
    if not stored.startswith("pbkdf2$"):  # rows written before hashing
        return hmac.compare_digest(pin.encode(), stored.encode())
    _, salt, digest = stored.split("$")
    actual = hashlib.pbkdf2_hmac("sha256", pin.encode(), bytes.fromhex(salt), 200_000).hex()
    return hmac.compare_digest(actual, digest)


async def current_user(
    creds: Optional[HTTPAuthorizationCredentials] = Depends(bearer),
    db: AsyncSession = Depends(get_db),
) -> User:
    if creds:
        result = await db.execute(
            select(User)
            .join(AuthSession, AuthSession.user_id == User.id)
            .where(AuthSession.token_hash == hash_token(creds.credentials),
                   AuthSession.expires_at > datetime.utcnow())
        )
        user = result.scalar_one_or_none()
        if user:
            return user
    raise HTTPException(status_code=401, detail="Sign in required", headers={"WWW-Authenticate": "Bearer"})


def require_admin(request: Request, creds: Optional[HTTPBasicCredentials] = Depends(basic)) -> None:
    if not settings.ADMIN_PASSWORD:
        raise HTTPException(status_code=404, detail="Not found")
    rate_limit(f"admin:{client_ip(request)}", 60, 60)
    if not creds or not hmac.compare_digest(creds.password.encode(), settings.ADMIN_PASSWORD.encode()):
        raise HTTPException(status_code=401, detail="Admin login required", headers={"WWW-Authenticate": "Basic"})
