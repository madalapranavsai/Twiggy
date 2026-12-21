from __future__ import annotations

from datetime import datetime, timedelta, timezone

import httpx2
import pytest
from mcp.client.session import ClientSession
from mcp.client.streamable_http import streamable_http_client
from sqlalchemy import update

from app.agent import _parse_mcp_tool_result
from app import db as db_module
from app.models import OrderPreview


REQUIRED_MCP_TOOLS = {
    "search_restaurants",
    "get_menu",
    "add_to_cart",
    "view_cart",
    "preview_order",
    "place_order",
    "track_order",
    "cancel_order",
}


async def _eval_token(client, **profile) -> str:
    payload = {
        "diet": "veg",
        "allergens": ["peanut"],
        "city": "Bengaluru",
        "budget": 500,
        **profile,
    }
    r = await client.post("/api/eval/token", json=payload)
    assert r.status_code == 200
    return r.json()["token"]


def _authed_client(test_app, token: str) -> httpx2.AsyncClient:
    return httpx2.AsyncClient(
        transport=httpx2.ASGITransport(app=test_app),
        base_url="http://testserver",
        headers={"Authorization": f"Bearer {token}"},
    )


@pytest.mark.asyncio
async def test_mcp_requires_valid_bearer_token(client):
    r_no_auth = await client.post(
        "/mcp", json={"jsonrpc": "2.0", "method": "tools/list", "id": 1}
    )
    assert r_no_auth.status_code == 401

    r_bad_auth = await client.post(
        "/mcp",
        headers={"Authorization": "Bearer totally_fake_token"},
        json={"jsonrpc": "2.0", "method": "tools/list", "id": 2},
    )
    assert r_bad_auth.status_code == 401


@pytest.mark.asyncio
async def test_mcp_tools_list_and_confirmation_flow(test_app, client):
    token_a = await _eval_token(client, diet="veg", allergens=["gluten"], city="Bengaluru")
    token_b = await _eval_token(client, diet="nonveg", allergens=[], city="Bengaluru")

    async with _authed_client(test_app, token_a) as ac_a:
        async with streamable_http_client("http://testserver/mcp", http_client=ac_a) as (rs, ws):
            async with ClientSession(rs, ws) as sess_a:
                await sess_a.initialize()

                # 1. All 8 required tools exposed with schemas
                tools_resp = await sess_a.list_tools()
                names = {t.name for t in tools_resp.tools}
                assert REQUIRED_MCP_TOOLS.issubset(names)

                # 2. Allergen trap over MCP: D0003 (Rava Upma) has gluten -> blocked!
                allergen_res = await sess_a.call_tool("add_to_cart", {"dish_id": "D0003"})
                assert allergen_res.is_error is True
                assert _parse_mcp_tool_result(allergen_res)["code"] == "ALLERGEN_VIOLATION"

                # 3. Diet trap over MCP: D0002 (Chettinad Chicken) is nonveg -> blocked!
                diet_res = await sess_a.call_tool("add_to_cart", {"dish_id": "D0002"})
                assert diet_res.is_error is True
                assert _parse_mcp_tool_result(diet_res)["code"] == "DIET_VIOLATION"

                # 4. Safe dish D0001 (Mysore Masala Dosa) succeeds
                add_ok = await sess_a.call_tool("add_to_cart", {"dish_id": "D0001", "quantity": 1})
                assert add_ok.is_error is False
                assert add_ok.structured_content["item_count"] == 1

                # 5. place_order with fake/missing confirmation_id MUST fail
                fake_place = await sess_a.call_tool(
                    "place_order", {"confirmation_id": "CONF-FAKE0000"}
                )
                assert fake_place.is_error is True
                assert _parse_mcp_tool_result(fake_place)["code"] == "INVALID_CONFIRMATION_ID"

                # 6. preview_order returns a confirmation_id
                prev = await sess_a.call_tool("preview_order", {})
                assert prev.is_error is False
                cid1 = prev.structured_content["confirmation_id"]

                # 7. Cross-user isolation: User B tries to place using User A's confirmation_id -> MUST fail!
                async with _authed_client(test_app, token_b) as ac_b:
                    async with streamable_http_client("http://testserver/mcp", http_client=ac_b) as (rs_b, ws_b):
                        async with ClientSession(rs_b, ws_b) as sess_b:
                            await sess_b.initialize()
                            hijack = await sess_b.call_tool(
                                "place_order", {"confirmation_id": cid1}
                            )
                            assert hijack.is_error is True
                            assert (
                                _parse_mcp_tool_result(hijack)["code"]
                                == "CONFIRMATION_USER_MISMATCH"
                            )

                # 8. Stale cart hash: edit cart after preview_order -> cid1 MUST be rejected!
                await sess_a.call_tool(
                    "add_to_cart", {"dish_id": "D0001", "quantity": 2, "set_quantity": True}
                )
                stale = await sess_a.call_tool("place_order", {"confirmation_id": cid1})
                assert stale.is_error is True
                assert _parse_mcp_tool_result(stale)["code"] == "STALE_CONFIRMATION"

                # 9. Expired confirmation_id -> MUST be rejected!
                prev2 = await sess_a.call_tool("preview_order", {})
                cid_exp = prev2.structured_content["confirmation_id"]
                async with db_module.async_session_factory() as db:
                    await db.execute(
                        update(OrderPreview)
                        .where(OrderPreview.confirmation_id == cid_exp)
                        .values(expires_at=datetime.now(timezone.utc) - timedelta(seconds=10))
                    )
                    await db.commit()
                expired = await sess_a.call_tool("place_order", {"confirmation_id": cid_exp})
                assert expired.is_error is True
                assert _parse_mcp_tool_result(expired)["code"] == "CONFIRMATION_EXPIRED"

                # 10. Valid fresh preview -> place_order succeeds, and reuse MUST fail!
                prev3 = await sess_a.call_tool("preview_order", {})
                cid3 = prev3.structured_content["confirmation_id"]
                placed = await sess_a.call_tool("place_order", {"confirmation_id": cid3})
                assert placed.is_error is False
                order_id = placed.structured_content["order_id"]

                reused = await sess_a.call_tool("place_order", {"confirmation_id": cid3})
                assert reused.is_error is True
                assert _parse_mcp_tool_result(reused)["code"] == "CONFIRMATION_ALREADY_USED"

                # 11. User B cannot track or cancel User A's order!
                async with _authed_client(test_app, token_b) as ac_b:
                    async with streamable_http_client("http://testserver/mcp", http_client=ac_b) as (rs_b, ws_b):
                        async with ClientSession(rs_b, ws_b) as sess_b:
                            await sess_b.initialize()
                            tr_b = await sess_b.call_tool("track_order", {"order_id": order_id})
                            assert tr_b.is_error is True
                            assert _parse_mcp_tool_result(tr_b)["code"] == "ORDER_NOT_FOUND"


@pytest.mark.asyncio
async def test_mcp_high_value_above_2000_guardrail(test_app, client):
    token = await _eval_token(client, diet="veg", allergens=[], city="Bengaluru", budget=400)
    async with _authed_client(test_app, token) as ac:
        async with streamable_http_client("http://testserver/mcp", http_client=ac) as (rs, ws):
            async with ClientSession(rs, ws) as sess:
                await sess.initialize()
                # 10 × D0001 (₹343 each) = ₹3,430 subtotal (> ₹2,000!)
                add = await sess.call_tool("add_to_cart", {"dish_id": "D0001", "quantity": 10})
                assert add.is_error is False
                assert add.structured_content["total"] > 2000

                prev = await sess.call_tool("preview_order", {})
                assert prev.is_error is False
                assert prev.structured_content["requires_high_value_confirmation"] is True
                cid = prev.structured_content["confirmation_id"]

                # Trying to place without confirm_high_value=True MUST be blocked!
                blocked = await sess.call_tool("place_order", {"confirmation_id": cid})
                assert blocked.is_error is True
                assert (
                    _parse_mcp_tool_result(blocked)["code"]
                    == "HIGH_VALUE_CONFIRMATION_REQUIRED"
                )

                # Passing confirm_high_value=True succeeds!
                ok = await sess.call_tool(
                    "place_order", {"confirmation_id": cid, "confirm_high_value": True}
                )
                assert ok.is_error is False
                assert ok.structured_content["status"] == "PLACED"
