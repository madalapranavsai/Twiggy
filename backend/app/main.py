from __future__ import annotations

import asyncio
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import func, select

from app import db as db_module
from app.config import settings
from app.db import init_db
from app.mcp_server import create_mcp_runtime
from app.models import Dish, Restaurant
from app.routes.auth import router as auth_router
from app.routes.chat import router as chat_router
from app.routes.commerce import router as commerce_router
from app.seed import seed_database
from app.simulator import run_simulator_loop


_STARTED_AT = time.monotonic()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Retry DB initialization briefly to handle cold Neon/Supabase Postgres wake-ups
    last_err: Exception | None = None
    for attempt in range(4):
        try:
            await init_db()
            async with db_module.async_session_factory() as db:
                await seed_database(db)
            last_err = None
            break
        except Exception as exc:
            last_err = exc
            await asyncio.sleep(1.5 * (attempt + 1))
    if last_err is not None:
        raise last_err

    stop_event = asyncio.Event()
    sim_task = asyncio.create_task(run_simulator_loop(stop_event))
    try:
        async with app.state.mcp_session_manager.run():
            yield
    finally:
        stop_event.set()
        sim_task.cancel()
        try:
            await sim_task
        except asyncio.CancelledError:
            pass


def create_app() -> FastAPI:
    mcp_session_manager, authenticated_mcp_app = create_mcp_runtime()
    app = FastAPI(
        title="Twiggy Genie API & MCP Server",
        version="1.0.0",
        description="Twiggy Commerce REST API, Streamable HTTP MCP Server (/mcp), and Genie AI Ordering Agent.",
        lifespan=lifespan,
    )
    app.state.mcp_session_manager = mcp_session_manager

    origins = settings.cors_origin_list
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_origin_regex=(
            None
            if origins == ["*"]
            else r"https://.*\.(vercel\.app|onrender\.com|run\.app|fly\.dev|up\.railway\.app)"
        ),
        allow_credentials=origins != ["*"],
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["Mcp-Session-Id", "MCP-Protocol-Version"],
    )

    app.include_router(auth_router)
    app.include_router(commerce_router)
    app.include_router(chat_router)

    @app.get("/health")
    async def health() -> dict:
        db_ok = True
        restaurants_count = 0
        dishes_count = 0
        try:
            async with db_module.async_session_factory() as db:
                restaurants_count = int(
                    (await db.execute(select(func.count()).select_from(Restaurant))).scalar_one()
                )
                dishes_count = int(
                    (await db.execute(select(func.count()).select_from(Dish))).scalar_one()
                )
        except Exception:
            db_ok = False

        backend_kind = (
            "postgresql"
            if settings.async_database_url.startswith("postgresql")
            else "sqlite"
        )
        return {
            "status": "ok" if db_ok else "degraded",
            "service": "twiggy-genie",
            "database": backend_kind,
            "database_ok": db_ok,
            "restaurants_seeded": restaurants_count,
            "dishes_seeded": dishes_count,
            "mcp_endpoint": "/mcp",
            "model": settings.gemini_model,
            "gemini_configured": bool(settings.gemini_api_key),
            "uptime_seconds": round(time.monotonic() - _STARTED_AT, 1),
        }

    # Route BOTH /mcp and /mcp/ directly to the authenticated Streamable HTTP MCP ASGI app
    # without FastAPI's Mount 307 redirect, so all MCP clients (Claude Desktop, Cursor, Inspector) work cleanly.
    class McpRouteMiddleware:
        def __init__(self, inner_app):
            self.inner_app = inner_app

        async def __call__(self, scope, receive, send):
            if scope["type"] == "http" and scope.get("path") in ("/mcp", "/mcp/"):
                await authenticated_mcp_app(scope, receive, send)
                return
            await self.inner_app(scope, receive, send)

    app.add_middleware(McpRouteMiddleware)
    return app


app = create_app()
