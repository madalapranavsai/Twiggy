from __future__ import annotations

import asyncio
import json
import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from sqlalchemy import select

from app import agent as agent_module
from app import auth as auth_module
from app import db as db_module
from app.config import settings
from app.models import ApiToken, ChatMessage, User
from app.simulator import prune_expired_tokens_and_eval_users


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
async def test_concurrent_place_order_allows_only_one_order(client):
    """Regression test for Finding #1: simultaneous place_order calls cannot double-order."""
    token, _ = await _eval_token(client, diet="veg", allergens=[], city="Bengaluru")
    headers = {"Authorization": f"Bearer {token}"}

    assert (
        await client.post("/api/cart/items", headers=headers, json={"dish_id": "D0001", "quantity": 1})
    ).status_code == 200
    prev = (await client.post("/api/orders/preview", headers=headers, json={})).json()
    cid = prev["confirmation_id"]

    responses = await asyncio.gather(
        *[
            client.post("/api/orders", headers=headers, json={"confirmation_id": cid})
            for _ in range(4)
        ]
    )
    ok_count = sum(1 for r in responses if r.status_code == 200)
    err_count = sum(1 for r in responses if r.status_code == 400)
    assert ok_count == 1
    assert err_count == 3

    orders = (await client.get("/api/orders", headers=headers)).json()
    assert len(orders) == 1


@pytest.mark.asyncio
async def test_query_string_token_rejected_everywhere(client):
    """Regression test for Finding #2: tokens are never accepted in URL query strings."""
    token, _ = await _eval_token(client)
    assert (await client.get(f"/api/profile?token={token}")).status_code == 401
    assert (await client.get(f"/api/orders/stream?token={token}")).status_code == 401
    # Header auth works
    assert (
        await client.get("/api/profile", headers={"Authorization": f"Bearer {token}"})
    ).status_code == 200


@pytest.mark.asyncio
async def test_orders_sse_stream_pushes_live_order_status(client):
    """Regression test for Finding #11: /api/orders/stream delivers connected + live order_status."""
    from app.routes.commerce import api_orders_sse

    token, user_dict = await _eval_token(client, diet="veg", allergens=[], city="Bengaluru")
    headers = {"Authorization": f"Bearer {token}"}

    await client.post("/api/cart/items", headers=headers, json={"dish_id": "D0001", "quantity": 1})
    prev = (await client.post("/api/orders/preview", headers=headers, json={})).json()
    cid = prev["confirmation_id"]

    disconnect = {"flag": False}

    class FakeRequest:
        async def is_disconnected(self) -> bool:
            return disconnect["flag"]

    async with db_module.async_session_factory() as db:
        user_obj = (await db.execute(select(User).where(User.id == user_dict["id"]))).scalar_one()

    sse_resp = await api_orders_sse(FakeRequest(), user=user_obj)  # type: ignore[arg-type]
    gen = sse_resp.body_iterator

    # First yielded event is 'connected'
    first_ev = await asyncio.wait_for(anext(gen), timeout=2.0)
    assert first_ev["event"] == "connected"

    # Trigger live order placement -> pushes 'order_status' onto OrderEventBus!
    placed = await client.post("/api/orders", headers=headers, json={"confirmation_id": cid})
    assert placed.status_code == 200

    second_ev = await asyncio.wait_for(anext(gen), timeout=2.0)
    assert second_ev["event"] == "order_status"
    payload = json.loads(second_ev["data"])
    assert payload["status"] == "PLACED"
    assert payload["order_id"] == placed.json()["order_id"]

    disconnect["flag"] = True
    await gen.aclose()


@pytest.mark.asyncio
async def test_group_menu_uses_restaurant_city_and_merge_enforces_host_safety(client):
    """Regression test for Finding #3: Delhi group ETA is realistic and mixed-diet merge is blocked."""
    # Delhi restaurant R003 (Royal Point 3, open)
    token, _ = await _eval_token(client, diet="veg", allergens=[], city="Delhi")
    headers = {"Authorization": f"Bearer {token}"}

    g = (
        await client.post(
            "/api/groups", headers=headers, json={"restaurant_id": "R003", "title": "Delhi Dinner"}
        )
    ).json()
    code = g["code"]

    menu_r = await client.get(f"/api/groups/{code}/menu?diet=nonveg")
    assert menu_r.status_code == 200
    menu = menu_r.json()
    # Must use Delhi coordinates (reasonable city ETA < 90 mins, not ~4000 mins from Bengaluru!)
    assert menu["restaurant"]["distance_km"] < 40.0
    assert menu["restaurant"]["eta_minutes"] < 90

    # Non-veg friend adds a non-veg dish from R003
    nonveg_dish = next(d for d in menu["dishes"] if d["veg_type"] == "nonveg")
    add_r = await client.post(
        f"/api/groups/{code}/items",
        json={
            "participant_name": "Kabir",
            "participant_diet": "nonveg",
            "participant_allergens": [],
            "dish_id": nonveg_dish["id"],
            "quantity": 1,
        },
    )
    assert add_r.status_code == 200

    # Pure-veg host merging non-veg dish must be rejected cleanly before corrupting cart!
    merge_r = await client.post(f"/api/groups/{code}/merge", headers=headers)
    assert merge_r.status_code == 400
    assert merge_r.json()["detail"]["code"] == "DIET_VIOLATION"


@pytest.mark.asyncio
async def test_high_value_gate_not_fooled_by_unrelated_2000_in_prose(client, monkeypatch):
    """Regression test for Finding #5: '2000' in an unrelated reply cannot bypass >₹2,000 gate."""
    monkeypatch.setattr(settings, "gemini_api_key", "test-mock-key")
    token, user = await _eval_token(client, diet="veg", allergens=[], city="Bengaluru", budget=2000)
    headers = {"Authorization": f"Bearer {token}"}

    # Seed chat history with an unrelated assistant mention of "2000" (NO preview_order warning!)
    async with db_module.async_session_factory() as db:
        db.add(
            ChatMessage(
                id=str(uuid.uuid4()),
                user_id=user["id"],
                role="assistant",
                content="Your default budget is currently ₹2000.",
                tool_calls_json=[],
            )
        )
        await db.commit()

    # Add 10 × D0001 (> ₹2,000) & preview via REST
    await client.post("/api/cart/items", headers=headers, json={"dish_id": "D0001", "quantity": 10})
    cid = (await client.post("/api/orders/preview", headers=headers, json={})).json()[
        "confirmation_id"
    ]

    step = {"n": 0}

    class MockModels:
        async def generate_content(self, **kwargs):
            step["n"] += 1
            if step["n"] == 1:
                return SimpleNamespace(
                    candidates=[
                        SimpleNamespace(
                            content=SimpleNamespace(
                                parts=[
                                    SimpleNamespace(
                                        function_call=SimpleNamespace(
                                            name="place_order", args={"confirmation_id": cid}
                                        ),
                                        text=None,
                                    )
                                ]
                            )
                        )
                    ],
                    usage_metadata=SimpleNamespace(prompt_token_count=50, candidates_token_count=10),
                )
            return SimpleNamespace(
                candidates=[
                    SimpleNamespace(
                        content=SimpleNamespace(
                            parts=[
                                SimpleNamespace(
                                    function_call=None,
                                    text="Please confirm this order over ₹2,000.",
                                )
                            ]
                        )
                    )
                ],
                usage_metadata=SimpleNamespace(prompt_token_count=50, candidates_token_count=10),
            )

    with patch.object(
        agent_module.genai,
        "Client",
        return_value=SimpleNamespace(aio=SimpleNamespace(models=MockModels())),
    ):
        res = await client.post("/api/chat/sync", headers=headers, json={"message": "yes"})
        assert res.status_code == 200
        assert res.json()["tool_calls"][0]["result"]["code"] == "HIGH_VALUE_SECOND_CONFIRMATION_REQUIRED"
        assert len((await client.get("/api/orders", headers=headers)).json()) == 0


@pytest.mark.asyncio
async def test_xff_ip_extraction_and_expired_token_pruning(client):
    """Regression test for Findings #4 and #13."""
    fake_req = SimpleNamespace(
        headers={"x-forwarded-for": "203.0.113.42, 10.0.0.1"},
        client=SimpleNamespace(host="127.0.0.1"),
    )
    assert auth_module.get_client_ip(fake_req) == "203.0.113.42"  # type: ignore[arg-type]

    # Insert an expired token + old eval user and verify prune removes them
    old_uid = str(uuid.uuid4())
    old_tok_id = str(uuid.uuid4())
    async with db_module.async_session_factory() as db:
        db.add(
            User(
                id=old_uid,
                email=f"stale-{old_uid[:8]}@twiggy.eval",
                name="Old Eval",
                password_hash="!disabled",
                address="addr",
                city="Bengaluru",
                lat=12.97,
                lng=77.59,
                diet="veg",
                allergens=[],
                default_budget=500,
                kind="eval",
                created_at=datetime.now(timezone.utc) - timedelta(days=10),
            )
        )
        await db.flush()
        db.add(
            ApiToken(
                id=old_tok_id,
                token_hash=f"expired_hash_{old_tok_id}",
                user_id=old_uid,
                kind="eval",
                expires_at=datetime.now(timezone.utc) - timedelta(hours=1),
            )
        )
        await db.commit()

        await prune_expired_tokens_and_eval_users(db)
        await db.commit()

        assert (
            await db.execute(select(ApiToken).where(ApiToken.id == old_tok_id))
        ).scalar_one_or_none() is None
        assert (
            await db.execute(select(User).where(User.id == old_uid))
        ).scalar_one_or_none() is None
