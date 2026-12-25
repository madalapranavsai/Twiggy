from __future__ import annotations

import ssl
from collections.abc import AsyncGenerator
from sqlalchemy import event, inspect, text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy.pool import StaticPool

from app.config import settings


class Base(DeclarativeBase):
    pass


def build_engine(database_url: str | None = None) -> AsyncEngine:
    url = database_url or settings.async_database_url
    kwargs: dict[str, object] = {"echo": False, "future": True}
    is_sqlite = url.startswith("sqlite+aiosqlite://")
    if is_sqlite:
        kwargs["connect_args"] = {"check_same_thread": False}
        if ":memory:" in url:
            kwargs["poolclass"] = StaticPool
    else:
        connect_args: dict[str, object] = {
            # Required for Supabase PgBouncer transaction pooler (port 6543) & Neon poolers
            "statement_cache_size": 0,
        }
        if database_url is None and settings.database_requires_ssl:
            ctx = ssl.create_default_context()
            if not settings.database_ssl_verify:
                ctx.check_hostname = False
                ctx.verify_mode = ssl.CERT_NONE
            connect_args["ssl"] = ctx
        kwargs["connect_args"] = connect_args
        kwargs["pool_pre_ping"] = True
        kwargs["pool_recycle"] = 300
        kwargs["pool_size"] = 5
        kwargs["max_overflow"] = 10
    eng = create_async_engine(url, **kwargs)
    if is_sqlite:
        @event.listens_for(eng.sync_engine, "connect")
        def _set_sqlite_pragmas(dbapi_conn, _connection_record):
            cursor = dbapi_conn.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()
    return eng


engine: AsyncEngine = build_engine()
async_session_factory: async_sessionmaker[AsyncSession] = async_sessionmaker(
    engine, expire_on_commit=False, class_=AsyncSession
)


def reconfigure_database(database_url: str) -> None:
    """Reconfigure the global async engine & session factory (used in pytest)."""
    global engine, async_session_factory
    engine = build_engine(database_url)
    async_session_factory = async_sessionmaker(
        engine, expire_on_commit=False, class_=AsyncSession
    )


def _apply_additive_migrations(sync_conn) -> None:
    """Idempotently adds security columns when upgrading an existing database."""
    insp = inspect(sync_conn)
    if insp.has_table("api_tokens"):
        cols = {c["name"] for c in insp.get_columns("api_tokens")}
        if "revoked_at" not in cols:
            sync_conn.execute(text("ALTER TABLE api_tokens ADD COLUMN revoked_at TIMESTAMP"))
    if insp.has_table("group_sessions"):
        cols = {c["name"] for c in insp.get_columns("group_sessions")}
        if "expires_at" not in cols:
            sync_conn.execute(text("ALTER TABLE group_sessions ADD COLUMN expires_at TIMESTAMP"))


async def init_db() -> None:
    import app.models  # noqa: F401

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await conn.run_sync(_apply_additive_migrations)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with async_session_factory() as session:
        yield session
