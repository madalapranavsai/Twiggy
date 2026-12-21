from __future__ import annotations

from pathlib import Path
import pytest

from app.config import BUNDLED_DATA_DIR, Settings


def test_bundled_dataset_exists_inside_backend():
    assert (BUNDLED_DATA_DIR / "restaurants.json").exists()
    assert (BUNDLED_DATA_DIR / "dishes.json").exists()
    assert (BUNDLED_DATA_DIR / "intents.json").exists()


def test_neon_and_supabase_postgres_url_normalization():
    neon = Settings(
        database_url="postgresql://user:pass@ep-cool-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
    )
    assert neon.async_database_url == "postgresql+asyncpg://user:pass@ep-cool-pooler.ap-southeast-1.aws.neon.tech/neondb"
    assert neon.database_requires_ssl is True

    supa = Settings(
        database_url="postgres://postgres.abc:secret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true"
    )
    assert supa.async_database_url == "postgresql+asyncpg://postgres.abc:secret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres"
    assert supa.database_requires_ssl is True

    local_pg = Settings(database_url="postgresql://twiggy:pass@localhost:5432/twiggy")
    assert local_pg.async_database_url == "postgresql+asyncpg://twiggy:pass@localhost:5432/twiggy"
    assert local_pg.database_requires_ssl is False


@pytest.mark.asyncio
async def test_health_endpoint_reports_seeded_counts(client):
    r = await client.get("/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["database_ok"] is True
    assert body["restaurants_seeded"] == 120
    assert body["dishes_seeded"] == 3000
    assert body["mcp_endpoint"] == "/mcp"
