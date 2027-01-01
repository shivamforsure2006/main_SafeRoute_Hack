from uuid import uuid4

from sqlalchemy import inspect, text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy.orm import declarative_base
from backend.app.config import settings

SQLITE_URL = "sqlite+aiosqlite:///./saferoute.db"


def build_engine_args(raw_url: str):
    """Normalise a database URL to an async driver and return (url, engine kwargs)."""
    url = make_url(raw_url.strip())
    if url.drivername.startswith("sqlite"):
        return url, {"connect_args": {"check_same_thread": False}}

    url = url.set(drivername="postgresql+asyncpg")
    # asyncpg does not understand libpq query parameters such as sslmode
    query = dict(url.query)
    sslmode = query.pop("sslmode", None)
    query.pop("channel_binding", None)
    url = url.set(query=query)

    connect_args = {}
    host = url.host or ""
    if sslmode:
        connect_args["ssl"] = sslmode
    elif host.endswith((".supabase.co", ".supabase.com", ".neon.tech")):
        connect_args["ssl"] = "require"

    # Transaction poolers (PgBouncer / Supavisor) cannot reuse prepared statements
    if url.port == 6543 or "-pooler." in host:
        url = url.update_query_dict({"prepared_statement_cache_size": "0"})
        connect_args["statement_cache_size"] = 0
        connect_args["prepared_statement_name_func"] = lambda: f"__asyncpg_{uuid4()}__"

    return url, {"connect_args": connect_args, "pool_pre_ping": True}


if settings.DATABASE_URL.strip():
    raw_db_url = settings.DATABASE_URL
elif settings.USE_LOCAL_DB:
    raw_db_url = SQLITE_URL
else:
    raise RuntimeError(
        "DATABASE_URL is not set. Add the shared Supabase/Neon connection URI to .env "
        "(see .env.example), or set USE_LOCAL_DB=true for offline development."
    )

async_db_url, engine_kwargs = build_engine_args(raw_db_url)
is_sqlite = async_db_url.drivername.startswith("sqlite")

# Async database engine (SQLite for offline development, PostgreSQL when shared)
engine = create_async_engine(async_db_url, echo=False, **engine_kwargs)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False
)

Base = declarative_base()

async def get_db():
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()

async def init_db():
    import backend.app.models  # noqa: F401  (register every table)

    async with engine.begin() as conn:
        if not is_sqlite:
            # The shared schema (and its RLS rules) is owned by the SQL migration
            existing = set(await conn.run_sync(lambda c: inspect(c).get_table_names()))
            missing = sorted(set(Base.metadata.tables) - existing)
            if missing:
                raise RuntimeError(
                    f"Missing tables: {', '.join(missing)}. "
                    "Run supabase/migrations/001_initial_schema.sql first."
                )
            return
        await conn.run_sync(Base.metadata.create_all)
        # Ensure newly added contact email columns exist on pre-existing databases
        res = await conn.execute(text("PRAGMA table_info(contacts)"))
        cols = {row[1] for row in res.fetchall()}
        if "email" not in cols:
            await conn.execute(text("ALTER TABLE contacts ADD COLUMN email VARCHAR(150)"))
        if "notify_email" not in cols:
            await conn.execute(text("ALTER TABLE contacts ADD COLUMN notify_email BOOLEAN DEFAULT 1"))
        res = await conn.execute(text("PRAGMA table_info(users)"))
        cols = {row[1] for row in res.fetchall()}
        for name, kind in (("volunteer_verified", "BOOLEAN DEFAULT 0"), ("device_key_hash", "VARCHAR(64)")):
            if name not in cols:
                await conn.execute(text(f"ALTER TABLE users ADD COLUMN {name} {kind}"))
