from __future__ import annotations

import asyncio
import tempfile
from collections.abc import AsyncGenerator
from pathlib import Path

import httpx2
import pytest_asyncio

from app import db as db_module
from app.main import create_app, lifespan
from app.seed import seed_database


@pytest_asyncio.fixture(scope="module")
async def test_app():
    with tempfile.TemporaryDirectory() as tmpdir:
        db_file = Path(tmpdir) / "test_twiggy.db"
        db_module.reconfigure_database(f"sqlite+aiosqlite:///{db_file}")
        app = create_app()

        started = asyncio.Event()
        stop = asyncio.Event()

        async def _run_lifespan():
            async with lifespan(app):
                async with db_module.async_session_factory() as session:
                    await seed_database(session)
                started.set()
                await stop.wait()

        task = asyncio.create_task(_run_lifespan())
        await started.wait()
        try:
            yield app
        finally:
            stop.set()
            await task


@pytest_asyncio.fixture
async def client(test_app) -> AsyncGenerator[httpx2.AsyncClient, None]:
    async with httpx2.AsyncClient(
        transport=httpx2.ASGITransport(app=test_app),
        base_url="http://testserver",
    ) as ac:
        yield ac
