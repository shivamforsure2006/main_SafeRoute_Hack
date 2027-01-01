from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from backend.app.config import settings
from backend.app.db import init_db, is_sqlite as engine_is_sqlite
from backend.app.routes import health, auth, routing, tracking, sos, community, admin

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Initialize SQLite tables on startup
    if not engine_is_sqlite and len(settings.SECRET_KEY) < 32:
        raise RuntimeError("Set SECRET_KEY to a random value of 32+ characters.")
    if settings.ADMIN_PASSWORD in ("SafeDelhi2026",) or 0 < len(settings.ADMIN_PASSWORD) < 12:
        raise RuntimeError("ADMIN_PASSWORD is weak or public. Use 12+ characters, or leave it empty.")
    if settings.ENVIRONMENT == "production" and settings.AUTH_DEV_CODES:
        raise RuntimeError("AUTH_DEV_CODES must be off in production.")
    await init_db()
    print("SafeRoute Delhi Database initialized successfully.")
    yield

is_production = settings.ENVIRONMENT == "production"

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="Safety-first personal navigation & emergency response backend for Delhi NCR",
    lifespan=lifespan,
    docs_url=None if is_production else "/docs",
    redoc_url=None,
    openapi_url=None if is_production else "/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.ALLOWED_ORIGINS.split(",") if o.strip()],
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def security_headers(request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    if request.url.path.startswith(("/api", "/admin", "/track")):
        response.headers["Cache-Control"] = "no-store"
    return response


# Register Sub-Routers
app.include_router(health.router)
app.include_router(auth.router)
app.include_router(routing.router)
app.include_router(tracking.router)
app.include_router(sos.router)
app.include_router(community.router)
app.include_router(admin.router)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("backend.app.main:app", host="0.0.0.0", port=8000, reload=True)
