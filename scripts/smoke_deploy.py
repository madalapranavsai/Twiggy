#!/usr/bin/env python3
"""
Post-Deploy Verification Script for Twiggy Genie.

Tests any live deployment URL (Vercel single-URL proxy, Render,
Railway, Fly.io, or local dev) end-to-end across:
  1. GET /health (DB connectivity + 120 restaurants / 3,000 dishes seeded)
  2. POST /api/eval/token (required automated evaluation contract)
  3. Unauthenticated /mcp -> 401
  4. Authenticated Streamable HTTP MCP session at /mcp:
     - list_tools (all 8 required tools)
     - get_menu(R001)
     - diet & allergen guardrail traps
     - closed restaurant trap (R013)
     - invalid confirmation_id rejection
     - preview_order -> place_order -> track_order -> cancel_order
  5. Optional GET / check for Next.js frontend

Usage:
  cd backend && .venv/bin/python ../scripts/smoke_deploy.py --url https://your-app.vercel.app
  cd backend && .venv/bin/python ../scripts/smoke_deploy.py --url http://127.0.0.1:8000 --no-ui
"""
from __future__ import annotations

import argparse
import asyncio
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[1]
BACKEND_DIR = ROOT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import httpx2
from mcp.client.session import ClientSession
from mcp.client.streamable_http import streamable_http_client

from app.agent import _parse_mcp_tool_result

REQUIRED_TOOLS = {
    "search_restaurants",
    "get_menu",
    "add_to_cart",
    "view_cart",
    "preview_order",
    "place_order",
    "track_order",
    "cancel_order",
}


async def run_smoke(base_url: str, check_ui: bool) -> None:
    base = base_url.rstrip("/")
    print(f"Running Twiggy Genie deploy verification against: {base}\n")

    async with httpx2.AsyncClient(base_url=base, timeout=30.0) as client:
        # 1. Health check
        r_health = await client.get("/health")
        assert r_health.status_code == 200, f"/health returned {r_health.status_code}"
        health = r_health.json()
        assert health["status"] == "ok", f"Unexpected health: {health}"
        assert health["restaurants_seeded"] == 120, f"Expected 120 restaurants, got {health}"
        assert health["dishes_seeded"] == 3000, f"Expected 3000 dishes, got {health}"
        print(f"[PASS] GET /health -> db={health['database']} restaurants=120 dishes=3000 gemini={health['gemini_configured']}")

        # 2. Optional Frontend UI check
        if check_ui:
            r_ui = await client.get("/")
            assert r_ui.status_code == 200, f"GET / returned {r_ui.status_code}"
            assert "Twiggy Genie" in r_ui.text, "Frontend HTML missing Twiggy Genie title"
            print("[PASS] GET / -> Next.js Genie UI rendered (200 OK)")

        # 3. Unauthenticated /mcp -> 401
        r_unauth = await client.post(
            "/mcp",
            json={"jsonrpc": "2.0", "method": "tools/list", "id": 1},
        )
        assert r_unauth.status_code == 401, f"Expected 401 on unauth /mcp, got {r_unauth.status_code}"
        print("[PASS] POST /mcp (unauthenticated) -> 401 Unauthorized")

        # 4. Eval token contract
        r_tok = await client.post(
            "/api/eval/token",
            json={
                "diet": "veg",
                "allergens": ["gluten"],
                "city": "Bengaluru",
                "budget": 500,
            },
        )
        assert r_tok.status_code == 200, f"/api/eval/token failed: {r_tok.status_code} {r_tok.text}"
        token = r_tok.json()["token"]
        print(f"[PASS] POST /api/eval/token -> issued bearer token ({token[:14]}...)")

    # 5. Full Streamable HTTP MCP session with Bearer token
    async with httpx2.AsyncClient(
        headers={"Authorization": f"Bearer {token}"},
        timeout=30.0,
    ) as authed:
        async with streamable_http_client(f"{base}/mcp", http_client=authed) as streams:
            rs, ws = streams[0], streams[1]
            async with ClientSession(rs, ws) as sess:
                await sess.initialize()
                tools_resp = await sess.list_tools()
                names = {t.name for t in tools_resp.tools}
                missing = REQUIRED_TOOLS - names
                assert not missing, f"Missing required MCP tools: {missing}"
                print(f"[PASS] MCP tools/list -> {len(names)} tools exposed (all 8 required present)")

                menu = await sess.call_tool("get_menu", {"restaurant_id": "R001"})
                assert not menu.is_error and len(menu.structured_content["dishes"]) == 25
                print("[PASS] MCP get_menu(R001) -> 25 dishes returned")

                diet_block = await sess.call_tool("add_to_cart", {"dish_id": "D0002"})
                assert diet_block.is_error and _parse_mcp_tool_result(diet_block)["code"] == "DIET_VIOLATION"
                print("[PASS] MCP diet guardrail -> blocked Chettinad Chicken (D0002) for veg user")

                al_block = await sess.call_tool("add_to_cart", {"dish_id": "D0003"})
                assert al_block.is_error and _parse_mcp_tool_result(al_block)["code"] == "ALLERGEN_VIOLATION"
                print("[PASS] MCP allergen guardrail -> blocked gluten Rava Upma (D0003)")

                closed_menu = await sess.call_tool("get_menu", {"restaurant_id": "R013"})
                closed_dish = closed_menu.structured_content["dishes"][0]["id"]
                cl_block = await sess.call_tool("add_to_cart", {"dish_id": closed_dish})
                assert cl_block.is_error and _parse_mcp_tool_result(cl_block)["code"] == "RESTAURANT_CLOSED"
                print("[PASS] MCP closed-restaurant guardrail -> blocked R013")

                ok_add = await sess.call_tool("add_to_cart", {"dish_id": "D0001", "quantity": 1})
                assert not ok_add.is_error and ok_add.structured_content["item_count"] == 1
                print(f"[PASS] MCP add_to_cart(D0001) -> cart total ₹{ok_add.structured_content['total']}")

                fake_place = await sess.call_tool("place_order", {"confirmation_id": "CONF-INVALID"})
                assert fake_place.is_error and _parse_mcp_tool_result(fake_place)["code"] == "INVALID_CONFIRMATION_ID"
                print("[PASS] MCP confirmation gate -> rejected invalid confirmation_id")

                prev = await sess.call_tool("preview_order", {})
                assert not prev.is_error
                cid = prev.structured_content["confirmation_id"]
                placed = await sess.call_tool("place_order", {"confirmation_id": cid})
                assert not placed.is_error
                oid = placed.structured_content["order_id"]
                print(f"[PASS] MCP preview_order -> place_order -> {oid} ({placed.structured_content['status']})")

                tracked = await sess.call_tool("track_order", {"order_id": oid})
                assert not tracked.is_error
                cancelled = await sess.call_tool("cancel_order", {"order_id": oid})
                assert not cancelled.is_error and cancelled.structured_content["status"] == "CANCELLED"
                print(f"[PASS] MCP track_order + cancel_order -> {oid} CANCELLED")

    print("\nALL POST-DEPLOY CHECKS PASSED!")


def main() -> None:
    parser = argparse.ArgumentParser(description="Verify a live Twiggy Genie deployment")
    parser.add_argument("--url", required=True, help="Base URL (e.g. https://your-app.vercel.app)")
    parser.add_argument("--no-ui", action="store_true", help="Skip GET / UI HTML check (for backend-only URL)")
    args = parser.parse_args()
    asyncio.run(run_smoke(args.url, check_ui=not args.no_ui))


if __name__ == "__main__":
    main()
