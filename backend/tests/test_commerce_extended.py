from __future__ import annotations

import asyncio
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException
from sqlalchemy import select, update

from app import auth as auth_module
from app import db as db_module
from app.config import settings
from app.models import ApiToken, Order
from app.simulator import (
    OrderEventBus,
    compute_remaining_eta,
    sync_order_by_elapsed_time,
)


async def _eval_token(client, **profile) -> tuple[str, dict]:
    payload = {
        "diet": "veg",
        "allergens": ["peanut"],
        "city": "Bengaluru",
        "budget": 500,
        **profile,
    }
    r = await client.post("/api/eval/token", json=payload)
    assert r.status_code == 200
    body = r.json()
    return body["token"], body["user"]


@pytest.mark.asyncio
async def test_auth_edge_cases_expired_token_and_rate_limit(client, monkeypatch):
    # Missing token -> 401
    assert (await client.get("/api/profile")).status_code == 401
    # Bad token -> 401
    assert (
        await client.get("/api/profile", headers={"Authorization": "Bearer nope"})
    ).status_code == 401

    # Duplicate signup -> 409
    signup_body = {
        "email": "dup@twiggy.test",
        "password": "password123",
        "name": "Dup User",
        "city": "Delhi",
        "diet": "veg",
    }
    r1 = await client.post("/api/auth/signup", json=signup_body)
    assert r1.status_code == 200
    tok = r1.json()["token"]
    assert (await client.post("/api/auth/signup", json=signup_body)).status_code == 409

    # Issue dedicated MCP token: MUST be rejected (403) on REST /api/profile (token-kind isolation)
    mcp_tok_res = await client.post(
        "/api/auth/mcp-token", headers={"Authorization": f"Bearer {tok}"}
    )
    assert mcp_tok_res.status_code == 200
    mcp_tok = mcp_tok_res.json()["token"]

    prof_mcp = await client.get("/api/profile", headers={"Authorization": f"Bearer {mcp_tok}"})
    assert prof_mcp.status_code == 403

    prof = await client.get("/api/profile", headers={"Authorization": f"Bearer {tok}"})
    assert prof.status_code == 200
    assert prof.json()["city"] == "Delhi"

    # Full PATCH /api/profile coverage (name, city, address, lat, lng, diet, allergens, budget)
    patched = await client.patch(
        "/api/profile",
        headers={"Authorization": f"Bearer {tok}"},
        json={
            "name": "Updated Name",
            "city": "Pune",
            "address": "FC Road, Pune",
            "lat": 18.52,
            "lng": 73.84,
            "diet": "jain",
            "allergens": ["dairy"],
            "default_budget": 750,
        },
    )
    assert patched.status_code == 200
    assert patched.json()["city"] == "Pune"
    assert patched.json()["diet"] == "jain"
    assert patched.json()["allergens"] == ["dairy"]

    prefs = await client.get(
        "/api/profile/preferences", headers={"Authorization": f"Bearer {tok}"}
    )
    assert prefs.status_code == 200
    assert prefs.json()["order_count"] == 0

    # Expire MCP token in DB -> must return 401 on /mcp
    hashed = auth_module.hash_token(mcp_tok)
    async with db_module.async_session_factory() as db:
        await db.execute(
            update(ApiToken)
            .where(ApiToken.token_hash == hashed)
            .values(expires_at=datetime.now(timezone.utc) - timedelta(minutes=5))
        )
        await db.commit()
    assert (
        await client.post(
            "/mcp",
            headers={"Authorization": f"Bearer {mcp_tok}"},
            json={"jsonrpc": "2.0", "method": "tools/list", "id": 1},
        )
    ).status_code == 401

    # Rate limit check on check_eval_rate_limit (namespaced under eval:<key>)
    monkeypatch.setattr(settings, "eval_token_rate_limit_per_min", 2)
    key = "test-rate-limit-ip"
    auth_module._eval_rate_buckets.pop(f"eval:{key}", None)
    auth_module.check_eval_rate_limit(key)
    auth_module.check_eval_rate_limit(key)
    with pytest.raises(HTTPException) as exc_info:
        auth_module.check_eval_rate_limit(key)
    assert exc_info.value.status_code == 429


@pytest.mark.asyncio
async def test_commerce_cart_context_groups_and_profile_change_safety(client):
    # Use a real session user so PATCH /api/profile (session-only) can tighten allergens mid-cart
    s_res = await client.post(
        "/api/auth/signup",
        json={
            "email": f"cart-safety-{uuid.uuid4().hex[:8]}@twiggy.in",
            "password": "securepassword123",
            "name": "Safety User",
            "city": "Bengaluru",
            "diet": "veg",
            "allergens": [],
            "default_budget": 300,
        },
    )
    assert s_res.status_code == 200
    tok = s_res.json()["token"]
    headers = {"Authorization": f"Bearer {tok}"}

    # Contextual suggestions (IST meal slot + weather + safe picks)
    ctx = await client.get("/api/context/suggestions", headers=headers)
    assert ctx.status_code == 200
    ctx_body = ctx.json()
    assert ctx_body["city"] == "Bengaluru"
    assert ctx_body["meal_slot"] in {"Breakfast", "Lunch", "Evening Snacks", "Dinner", "Late Night"}
    assert "weather" in ctx_body

    # Add D0001, view cart (exceeds default_budget=300 -> budget warning!), remove & clear
    await client.post("/api/cart/items", headers=headers, json={"dish_id": "D0001", "quantity": 1})
    cart_r = await client.get("/api/cart", headers=headers)
    assert cart_r.status_code == 200
    assert any("budget" in w.lower() for w in cart_r.json()["warnings"])

    # Set quantity to 0 via set_quantity=True removes item cleanly
    rm0 = await client.post(
        "/api/cart/items",
        headers=headers,
        json={"dish_id": "D0001", "quantity": 0, "set_quantity": True},
    )
    assert rm0.status_code == 200
    assert rm0.json()["item_count"] == 0

    # Add D0003 (Rava Upma: gluten, tree_nut), then update profile to add gluten allergy -> preview MUST block!
    await client.post("/api/cart/items", headers=headers, json={"dish_id": "D0003", "quantity": 1})
    await client.patch("/api/profile", headers=headers, json={"allergens": ["gluten"]})
    blocked_prev = await client.post("/api/orders/preview", headers=headers, json={})
    assert blocked_prev.status_code == 400
    assert blocked_prev.json()["detail"]["code"] == "ALLERGEN_VIOLATION"

    # DELETE /api/cart/items/{dish_id} and DELETE /api/cart
    del_item = await client.delete("/api/cart/items/D0003", headers=headers)
    assert del_item.status_code == 200
    assert del_item.json()["item_count"] == 0

    await client.post("/api/cart/items", headers=headers, json={"dish_id": "D0001", "quantity": 1})
    cleared = await client.delete("/api/cart", headers=headers)
    assert cleared.status_code == 200
    assert cleared.json()["item_count"] == 0

    # Group order GET, public menu, and error paths
    assert (await client.get("/api/groups/NOPE99")).status_code == 404
    g = (
        await client.post(
            "/api/groups", headers=headers, json={"restaurant_id": "R001", "title": "Lunch"}
        )
    ).json()
    code = g["code"]
    assert (await client.get(f"/api/groups/{code}")).status_code == 200
    g_menu = await client.get(f"/api/groups/{code}/menu?diet=veg&allergens=gluten")
    assert g_menu.status_code == 200
    assert g_menu.json()["total_dish_count"] == 25
    # Empty merge -> 400 GROUP_EMPTY
    empty_merge = await client.post(f"/api/groups/{code}/merge", headers=headers)
    assert empty_merge.status_code == 400
    assert empty_merge.json()["detail"]["code"] == "GROUP_EMPTY"
    # Closed restaurant group -> 400 RESTAURANT_CLOSED
    closed_g = await client.post(
        "/api/groups", headers=headers, json={"restaurant_id": "R013", "title": "Closed"}
    )
    assert closed_g.status_code == 400
    assert closed_g.json()["detail"]["code"] == "RESTAURANT_CLOSED"


@pytest.mark.asyncio
async def test_simulator_elapsed_time_and_event_bus(client):
    # OrderEventBus subscribe / publish / unsubscribe / QueueFull safety
    bus = OrderEventBus()
    q = bus.subscribe("u1")
    bus.publish("u1", {"status": "PLACED"})
    assert q.get_nowait()["status"] == "PLACED"
    # Fill queue beyond maxsize=100 to verify non-blocking drop
    for i in range(105):
        bus.publish("u1", {"n": i})
    bus.unsubscribe("u1", q)
    assert "u1" not in bus._subscribers

    # Place real order, backdate placed_at by 10 minutes -> sync_order_by_elapsed_time advances to DELIVERED!
    tok, _ = await _eval_token(client, diet="veg", allergens=[], city="Bengaluru")
    headers = {"Authorization": f"Bearer {tok}"}
    await client.post("/api/cart/items", headers=headers, json={"dish_id": "D0001", "quantity": 1})
    prev = (await client.post("/api/orders/preview", headers=headers, json={})).json()
    order_out = (
        await client.post(
            "/api/orders", headers=headers, json={"confirmation_id": prev["confirmation_id"]}
        )
    ).json()
    oid = order_out["order_id"]

    async with db_module.async_session_factory() as db:
        await db.execute(
            update(Order)
            .where(Order.id == oid)
            .values(placed_at=datetime.now(timezone.utc) - timedelta(minutes=10))
        )
        await db.commit()
        order_row = (await db.execute(select(Order).where(Order.id == oid))).scalar_one()
        changed = await sync_order_by_elapsed_time(db, order_row)
        await db.commit()
        assert changed is True
        assert order_row.status == "DELIVERED"
        assert compute_remaining_eta(order_row) == 0

    # GET /api/orders and GET /api/orders/{oid}
    all_orders = (await client.get("/api/orders", headers=headers)).json()
    assert len(all_orders) == 1
    assert all_orders[0]["status"] == "DELIVERED"
    single = (await client.get(f"/api/orders/{oid}", headers=headers)).json()
    assert single["order_id"] == oid
    assert len(single["history"]) == 5


def test_build_engine_postgres_branch(monkeypatch):
    monkeypatch.setattr(
        settings,
        "database_url",
        "postgresql://user:pass@ep-cool.neon.tech/neondb?sslmode=require",
    )
    eng = db_module.build_engine()
    assert str(eng.url).startswith("postgresql+asyncpg://")
    # Reset back cleanly
    monkeypatch.setattr(settings, "database_url", "")
