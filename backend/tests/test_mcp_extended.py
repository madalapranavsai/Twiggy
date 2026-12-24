from __future__ import annotations

import httpx2
import pytest
from mcp.client.session import ClientSession
from mcp.client.streamable_http import streamable_http_client

from app.agent import _parse_mcp_tool_result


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


def _authed(test_app, token: str) -> httpx2.AsyncClient:
    return httpx2.AsyncClient(
        transport=httpx2.ASGITransport(app=test_app),
        base_url="http://testserver",
        headers={"Authorization": f"Bearer {token}"},
    )


@pytest.mark.asyncio
async def test_mcp_options_cors_preflight(client):
    r_ok = await client.options("/mcp", headers={"Origin": "http://localhost:3000"})
    assert r_ok.status_code == 204
    assert r_ok.headers.get("access-control-allow-origin") == "http://localhost:3000"

    r_bad = await client.options("/mcp", headers={"Origin": "https://evil.example"})
    assert r_bad.status_code == 403


@pytest.mark.asyncio
async def test_mcp_all_remaining_tools_and_error_paths(test_app, client):
    token = await _eval_token(client, diet="veg", allergens=["peanut"], city="Bengaluru", budget=500)

    async with _authed(test_app, token) as ac:
        async with streamable_http_client("http://testserver/mcp", http_client=ac) as (rs, ws):
            async with ClientSession(rs, ws) as sess:
                await sess.initialize()

                # 1. search_restaurants with full filters (spicy, max_price, exclude_allergens, veg_only)
                s = await sess.call_tool(
                    "search_restaurants",
                    {
                        "query": "spicy",
                        "city": "Bengaluru",
                        "veg_only": True,
                        "max_price": 400,
                        "min_rating": 3.5,
                        "max_eta_minutes": 45,
                        "min_spice": 3,
                        "exclude_allergens": ["gluten"],
                        "limit": 5,
                    },
                )
                assert s.is_error is False
                assert s.structured_content["total_matches"] > 0

                # 2. get_menu error on non-existent restaurant
                bad_menu = await sess.call_tool("get_menu", {"restaurant_id": "R999"})
                assert bad_menu.is_error is True
                assert _parse_mcp_tool_result(bad_menu)["code"] == "RESTAURANT_NOT_FOUND"

                # 3. preview_order on empty cart -> EMPTY_CART
                empty_prev = await sess.call_tool("preview_order", {})
                assert empty_prev.is_error is True
                assert _parse_mcp_tool_result(empty_prev)["code"] == "EMPTY_CART"

                # 4. add_to_cart unknown dish & invalid quantity
                bad_dish = await sess.call_tool("add_to_cart", {"dish_id": "D9999"})
                assert bad_dish.is_error is True
                assert _parse_mcp_tool_result(bad_dish)["code"] == "DISH_NOT_FOUND"

                bad_qty = await sess.call_tool("add_to_cart", {"dish_id": "D0001", "quantity": 99})
                assert bad_qty.is_error is True
                assert _parse_mcp_tool_result(bad_qty)["code"] == "INVALID_QUANTITY"

                # 5. Add D0001 from R001, then try adding from another open Bengaluru restaurant without replace_cart -> DIFFERENT_RESTAURANT
                assert (await sess.call_tool("add_to_cart", {"dish_id": "D0001"})).is_error is False
                other_search = await sess.call_tool("search_restaurants", {"city": "Bengaluru", "limit": 10})
                other_rest = next(
                    r for r in other_search.structured_content["restaurants"]
                    if r["id"] != "R001" and r["matching_dishes"]
                )
                other_dish_id = other_rest["matching_dishes"][0]["id"]
                diff_err = await sess.call_tool(
                    "add_to_cart", {"dish_id": other_dish_id, "replace_cart": False}
                )
                assert diff_err.is_error is True
                assert _parse_mcp_tool_result(diff_err)["code"] == "DIFFERENT_RESTAURANT"

                # Replace cart switches restaurant cleanly!
                replaced = await sess.call_tool(
                    "add_to_cart", {"dish_id": other_dish_id, "replace_cart": True}
                )
                assert replaced.is_error is False
                assert replaced.structured_content["restaurant_id"] == other_rest["id"]

                # 6. view_cart and remove_from_cart
                vc = await sess.call_tool("view_cart", {})
                assert vc.is_error is False
                assert vc.structured_content["item_count"] == 1

                rm = await sess.call_tool("remove_from_cart", {"dish_id": other_dish_id})
                assert rm.is_error is False
                assert rm.structured_content["item_count"] == 0

                # 7. Place an order, check get_past_orders (G2 preference memory), then cancel_order
                await sess.call_tool("add_to_cart", {"dish_id": "D0001", "quantity": 2})
                prev = await sess.call_tool("preview_order", {})
                cid = prev.structured_content["confirmation_id"]
                placed = await sess.call_tool("place_order", {"confirmation_id": cid})
                oid = placed.structured_content["order_id"]

                past = await sess.call_tool("get_past_orders", {"limit": 5})
                assert past.is_error is False
                assert past.structured_content["order_count"] == 1
                assert past.structured_content["usual_prompt"] is not None
                assert len(past.structured_content["favorite_dishes"]) == 1

                # Track latest order without order_id
                tr = await sess.call_tool("track_order", {})
                assert tr.is_error is False
                assert tr.structured_content["order_id"] == oid

                # Cancel order via MCP
                cancelled = await sess.call_tool("cancel_order", {"order_id": oid})
                assert cancelled.is_error is False
                assert cancelled.structured_content["status"] == "CANCELLED"

                # Cancel nonexistent order -> ORDER_NOT_FOUND
                bad_cancel = await sess.call_tool("cancel_order", {"order_id": "ORD-NONE"})
                assert bad_cancel.is_error is True
                assert _parse_mcp_tool_result(bad_cancel)["code"] == "ORDER_NOT_FOUND"
