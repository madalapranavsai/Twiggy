"""
Frontend-to-Backend Contract Tests.

Prevents silent Next.js <-> FastAPI drift (such as query parameter bounds like
`limit=40` vs FastAPI `Query(le=30)`, dead `/api/*` paths, missing static food
assets, broken confirmation phrases, or response schema regressions).
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from app.guardrails import is_explicit_affirmative
from app.main import create_app


REPO_ROOT = Path(__file__).resolve().parents[2]
FRONTEND_SRC = REPO_ROOT / "frontend" / "src"
FRONTEND_PUBLIC = REPO_ROOT / "frontend" / "public"


def _iter_frontend_sources() -> list[Path]:
    return sorted(
        p for p in FRONTEND_SRC.rglob("*") if p.suffix in {".ts", ".tsx"} and p.is_file()
    )


def test_frontend_restaurants_limit_matches_openapi_bounds():
    """Every `limit` parameter sent by the frontend to /api/restaurants must fit FastAPI's OpenAPI bounds."""
    app = create_app()
    schema = app.openapi()
    params = schema["paths"]["/api/restaurants"]["get"]["parameters"]
    limit_param = next(p for p in params if p["name"] == "limit")
    min_limit = limit_param["schema"]["minimum"]
    max_limit = limit_param["schema"]["maximum"]

    found_limits: list[tuple[str, int]] = []
    for path in _iter_frontend_sources():
        text = path.read_text(encoding="utf-8")
        if "/api/restaurants" not in text:
            continue
        for m in re.finditer(r'limit\s*[:=]\s*["\']?(\d+)["\']?', text):
            found_limits.append((path.name, int(m.group(1))))

    assert found_limits, "Expected at least one /api/restaurants limit in frontend/src"
    for fname, val in found_limits:
        assert min_limit <= val <= max_limit, (
            f"{fname} sends limit={val} to /api/restaurants, "
            f"outside FastAPI bounds [{min_limit}, {max_limit}]"
        )


def test_frontend_api_routes_exist_in_backend_openapi():
    """Every `/api/...` endpoint path referenced in frontend/src must exist in FastAPI."""
    app = create_app()
    openapi_paths = set(app.openapi()["paths"].keys())

    # Convert OpenAPI templated paths like /api/groups/{code}/items/{item_id} into regexes
    route_regexes = [
        re.compile("^" + re.sub(r"\{[^}]+\}", "[^/]+", p) + "$")
        for p in openapi_paths
    ]

    discovered: set[str] = set()
    for path in _iter_frontend_sources():
        # Skip the Next.js catch-all proxy itself
        if "api/[...path]" in str(path):
            continue
        text = path.read_text(encoding="utf-8")
        # Match "/api/..." or `/api/...` (stopping before query string or quote)
        for m in re.finditer(r'["\'`](/api/[a-zA-Z0-9_${}().\-/]+)', text):
            raw = m.group(1).split("?")[0].rstrip("/")
            # Replace template interpolations ${...} with a placeholder segment
            normalized = re.sub(r"\$\{[^}]+\}", "PLACEHOLDER", raw)
            # Skip base prefix mentions like "/api/"
            if normalized == "/api":
                continue
            discovered.add(normalized)

    assert discovered, "Expected to discover /api/* paths in frontend/src"
    for endpoint in sorted(discovered):
        assert any(rx.match(endpoint) for rx in route_regexes), (
            f"Frontend references `{endpoint}`, which is not registered in FastAPI OpenAPI"
        )


def test_frontend_static_food_images_exist_and_are_valid():
    """Every `/images/*.jpg` referenced in frontend/src must exist on disk as a valid JPEG."""
    referenced: set[str] = set()
    for path in _iter_frontend_sources():
        text = path.read_text(encoding="utf-8")
        for m in re.finditer(r'["\'](/images/[a-zA-Z0-9_\-.]+)["\']', text):
            referenced.add(m.group(1))

    assert len(referenced) >= 12, f"Expected >= 12 food images, found {len(referenced)}"
    for rel in sorted(referenced):
        disk_path = FRONTEND_PUBLIC / rel.lstrip("/")
        assert disk_path.is_file(), f"Missing static image referenced by frontend: {rel}"
        header = disk_path.read_bytes()[:3]
        assert header == b"\xff\xd8\xff", f"{rel} is not a valid JPEG (magic={header!r})"


def test_frontend_security_and_confirmation_invariants():
    """Ensure no raw HTML sinks and quick-confirm phrases match backend guardrails."""
    for path in _iter_frontend_sources():
        text = path.read_text(encoding="utf-8")
        assert "dangerouslySetInnerHTML" not in text, f"XSS sink in {path}"
        assert ".innerHTML" not in text, f"XSS sink in {path}"

    # Verify the exact phrases sent by the Genie quick-confirm bar pass is_explicit_affirmative()
    page_text = (FRONTEND_SRC / "app" / "page.tsx").read_text(encoding="utf-8")
    for phrase in ("Yes, place the order", "Yes, confirm"):
        assert phrase in page_text, f"Expected quick-confirm phrase `{phrase}` in page.tsx"
        assert is_explicit_affirmative(phrase), f"Phrase `{phrase}` rejected by guardrail!"


@pytest.mark.asyncio
async def test_frontend_full_http_contract_flow(client):
    """Replay every exact HTTP request made by the Next.js UI across all tabs and modals."""
    # 1. AuthGate signup
    signup = await client.post(
        "/api/auth/signup",
        json={
            "email": "ui-contract@twiggy.in",
            "password": "password123",
            "name": "Contract User",
            "city": "Bengaluru",
            "diet": "veg",
            "allergens": ["peanut"],
            "default_budget": 500,
        },
    )
    assert signup.status_code == 200, signup.text
    auth_data = signup.json()
    token = auth_data["token"]
    headers = {"Authorization": f"Bearer {token}"}

    # 2. HomePage initial hydration batch
    for path in (
        "/api/profile",
        "/api/cart",
        "/api/orders",
        "/api/chat/history",
        "/api/context/suggestions",
    ):
        res = await client.get(path, headers=headers)
        assert res.status_code == 200, f"GET {path} failed: {res.status_code} {res.text}"

    # 3. CatalogueTab exact query
    rests_res = await client.get(
        "/api/restaurants?city=Bengaluru&include_closed=true&limit=30",
        headers=headers,
    )
    assert rests_res.status_code == 200, rests_res.text
    restaurants = rests_res.json()["restaurants"]
    assert len(restaurants) >= 10, f"Expected Bengaluru restaurants, got {len(restaurants)}"
    open_rest = next(r for r in restaurants if r["is_open"])

    # 4. CatalogueTab expanded menu
    menu_res = await client.get(
        f"/api/restaurants/{open_rest['id']}/menu", headers=headers
    )
    assert menu_res.status_code == 200, menu_res.text
    dishes = menu_res.json()["dishes"]
    assert len(dishes) > 0
    safe_dish = next(d for d in dishes if d["safe_for_user"])

    # 5. CatalogueTab Add + CartPanel qty stepper + Clear
    add_res = await client.post(
        "/api/cart/items",
        headers=headers,
        json={"dish_id": safe_dish["id"], "quantity": 1, "replace_cart": True},
    )
    assert add_res.status_code == 200, add_res.text
    assert add_res.json()["item_count"] == 1

    qty_res = await client.post(
        "/api/cart/items",
        headers=headers,
        json={"dish_id": safe_dish["id"], "quantity": 2, "set_quantity": True},
    )
    assert qty_res.status_code == 200, qty_res.text
    assert qty_res.json()["item_count"] == 2

    clear_res = await client.delete("/api/cart", headers=headers)
    assert clear_res.status_code == 200
    assert clear_res.json()["item_count"] == 0

    # 6. ProfileMcpModal save + MCP token rotate
    prof_res = await client.patch(
        "/api/profile",
        headers=headers,
        json={
            "name": "Contract User Updated",
            "city": "Bengaluru",
            "address": "42 12th Main, Indiranagar, Bengaluru",
            "diet": "veg",
            "allergens": ["peanut"],
            "default_budget": 600,
        },
    )
    assert prof_res.status_code == 200, prof_res.text
    assert prof_res.json()["default_budget"] == 600

    tok_res = await client.post("/api/auth/mcp-token", headers=headers)
    assert tok_res.status_code == 200
    assert tok_res.json()["token"].startswith("twg_mcp_")

    # 7. GroupOrderModal + public /group/[code] guest flow
    grp_rests = await client.get(
        "/api/restaurants?city=Bengaluru&include_closed=false&limit=25",
        headers=headers,
    )
    assert grp_rests.status_code == 200
    grp_create = await client.post(
        "/api/groups",
        headers=headers,
        json={"restaurant_id": open_rest["id"], "title": "Contract Lunch"},
    )
    assert grp_create.status_code == 200, grp_create.text
    code = grp_create.json()["code"]

    guest_get = await client.get(f"/api/groups/{code}")
    assert guest_get.status_code == 200
    guest_menu = await client.get(
        f"/api/groups/{code}/menu?diet=veg&allergens=peanut"
    )
    assert guest_menu.status_code == 200
    guest_add = await client.post(
        f"/api/groups/{code}/items",
        json={
            "participant_name": "Priya",
            "participant_diet": "veg",
            "participant_allergens": ["peanut"],
            "dish_id": safe_dish["id"],
            "quantity": 1,
        },
    )
    assert guest_add.status_code == 200, guest_add.text
    added_item = guest_add.json()["items"][0]
    assert "participant_allergens" not in added_item

    host_del = await client.delete(
        f"/api/groups/{code}/items/{added_item['id']}", headers=headers
    )
    assert host_del.status_code == 200
    assert host_del.json()["items"] == []

    expired = await client.get("/api/groups/INVALID_EXPIRED_CODE_999")
    assert expired.status_code == 404

    # 8. ProfileMcpModal Revoke All / Logout All
    logout_all = await client.post("/api/auth/logout-all", headers=headers)
    assert logout_all.status_code == 200
    after_revoke = await client.get("/api/profile", headers=headers)
    assert after_revoke.status_code == 401
