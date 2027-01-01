import os

import pytest

# Tests must never touch the shared database, whatever .env contains.
# Set TEST_DATABASE_URL to run them against a disposable PostgreSQL instance.
os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL", "sqlite+aiosqlite:///./saferoute_test.db")
os.environ["MOCK_SMS"] = "true"
os.environ["AUTH_DEV_CODES"] = "true"
os.environ["SECRET_KEY"] = "test-only-secret-key-that-is-long-enough"
os.environ["ADMIN_PASSWORD"] = "test-admin-password"
os.environ["ENVIRONMENT"] = "development"


@pytest.fixture(autouse=True)
def release_connections():
    """Pooled connections belong to one event loop, so drop them after each test."""
    from backend.app.security import _hits
    _hits.clear()
    yield
    from backend.app.db import engine
    engine.sync_engine.dispose(close=False)
