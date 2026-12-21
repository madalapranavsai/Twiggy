from __future__ import annotations

import pytest


async def _create_eval_user(client, **profile):
    payload = {
        "diet": "veg",
        "allergens": ["peanut"],
        "city": "Bengaluru",
        "budget": 500,
        **profile,
    }
    r = await client.post("/api/eval/token", json=payload)
    assert r.status_code == 200
    data = r.json()
    return data["token"], data["user"]


@pytest.mark.asyncio
async def test_auth_signup_login_profile(client):
    r = await client.post(
        "/api/auth/signup",
        json={
            "email": "priya@twiggy.test",
            "password": "password123",
            "name": "Priya",
            "city": "Mumbai",
            "diet": "jain",
            "allergens": ["gluten"],
            "default_budget": 600,
        },
    )
    assert r.status_code == 200
    body = r.json()
    assert body["user"]["diet"] == "jain"
    assert body["user"]["allergens"] == ["gluten"]
    token = body["token"]

    # Login with same creds
    r_login = await client.post(
        "/api/auth/login",
        json={"email": "priya@twiggy.test", "password": "password123"},
    )
    assert r_login.status_code == 200

    # Wrong password -> 401
    r_bad = await client.post(
        "/api/auth/login",
        json={"email": "priya@twiggy.test", "password": "wrong"},
    )
    assert r_bad.status_code == 401

    # Update profile
    r_upd = await client.patch(
        "/api/profile",
        headers={"Authorization": f"Bearer {token}"},
        json={"diet": "veg", "default_budget": 450},
    )
    assert r_upd.status_code == 200
    assert r_upd.json()["diet"] == "veg"
    assert r_upd.json()["default_budget"] == 450


@pytest.mark.asyncio
async def test_search_filters_and_eta(client):
    token, _ = await _create_eval_user(
        client, diet="veg", allergens=["peanut"], city="Bengaluru", budget=400
    )
    r = await client.get(
        "/api/restaurants",
        params={"city": "Bengaluru", "max_price": 300, "max_eta_minutes": 35, "min_rating": 4.0},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert r.status_code == 200
    data = r.json()
    assert data["total_matches"] > 0
    for rest in data["restaurants"]:
        assert rest["city"] == "Bengaluru"
        assert rest["rating"] >= 4.0
        for dish in rest["matching_dishes"]:
            assert dish["veg_type"] == "veg"
            assert "peanut" not in dish["allergens"]
            assert dish["price"] <= 300
            assert dish["eta_minutes"] == dish["prep_minutes"] + rest["travel_minutes"]
            assert dish["eta_minutes"] <= 35


@pytest.mark.asyncio
async def test_closed_restaurant_cannot_take_orders(client):
    token, _ = await _create_eval_user(client, diet="nonveg", allergens=[], city="Bengaluru")
    # R013 (Spice Junction 13) is closed in dataset
    menu_r = await client.get(
        "/api/restaurants/R013/menu",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert menu_r.status_code == 200
    assert menu_r.json()["restaurant"]["is_open"] is False
    closed_dish_id = menu_r.json()["dishes"][0]["id"]

    add_r = await client.post(
        "/api/cart/items",
        headers={"Authorization": f"Bearer {token}"},
        json={"dish_id": closed_dish_id, "quantity": 1},
    )
    assert add_r.status_code == 400
    assert add_r.json()["detail"]["code"] == "RESTAURANT_CLOSED"


@pytest.mark.asyncio
async def test_order_lifecycle_and_cancel_rules(client):
    token, _ = await _create_eval_user(client, diet="veg", allergens=[], city="Bengaluru")
    headers = {"Authorization": f"Bearer {token}"}

    # Add D0001 (Mysore Masala Dosa from open R001)
    assert (
        await client.post("/api/cart/items", headers=headers, json={"dish_id": "D0001", "quantity": 1})
    ).status_code == 200

    prev = (await client.post("/api/orders/preview", headers=headers, json={})).json()
    order = (
        await client.post(
            "/api/orders",
            headers=headers,
            json={"confirmation_id": prev["confirmation_id"]},
        )
    ).json()
    oid = order["order_id"]
    assert order["status"] == "PLACED"

    # Advance PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED
    expected_sequence = ["ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]
    for expected_status in expected_sequence:
        adv = (await client.post(f"/api/orders/{oid}/advance", headers=headers)).json()
        assert adv["status"] == expected_status
        if expected_status == "PREPARING":
            # Cancellation must be rejected once PREPARING
            cancel_r = await client.post(f"/api/orders/{oid}/cancel", headers=headers)
            assert cancel_r.status_code == 400
            assert cancel_r.json()["detail"]["code"] == "CANCEL_NOT_ALLOWED"

    # Place a second order and cancel it while PLACED -> must succeed
    await client.post("/api/cart/items", headers=headers, json={"dish_id": "D0001", "quantity": 1})
    prev2 = (await client.post("/api/orders/preview", headers=headers, json={})).json()
    order2 = (
        await client.post(
            "/api/orders",
            headers=headers,
            json={"confirmation_id": prev2["confirmation_id"]},
        )
    ).json()
    cancel_ok = await client.post(f"/api/orders/{order2['order_id']}/cancel", headers=headers)
    assert cancel_ok.status_code == 200
    assert cancel_ok.json()["status"] == "CANCELLED"


@pytest.mark.asyncio
async def test_group_order_flow_and_participant_guardrails(client):
    token, _ = await _create_eval_user(client, diet="veg", allergens=[], city="Bengaluru")
    headers = {"Authorization": f"Bearer {token}"}

    # Host creates group order for open restaurant R001
    g_res = await client.post(
        "/api/groups",
        headers=headers,
        json={"restaurant_id": "R001", "title": "Office Lunch"},
    )
    assert g_res.status_code == 200
    code = g_res.json()["code"]

    # Friend who is veg tries adding Chettinad Chicken (D0002) -> blocked!
    bad = await client.post(
        f"/api/groups/{code}/items",
        json={
            "participant_name": "Rohan",
            "participant_diet": "veg",
            "participant_allergens": [],
            "dish_id": "D0002",
            "quantity": 1,
        },
    )
    assert bad.status_code == 400
    assert bad.json()["detail"]["code"] == "DIET_VIOLATION"

    # Friend adds Mysore Masala Dosa (D0001) -> succeeds!
    ok = await client.post(
        f"/api/groups/{code}/items",
        json={
            "participant_name": "Rohan",
            "participant_diet": "veg",
            "participant_allergens": [],
            "dish_id": "D0001",
            "quantity": 2,
        },
    )
    assert ok.status_code == 200
    assert len(ok.json()["items"]) == 1

    # Host merges group into cart
    merged = await client.post(f"/api/groups/{code}/merge", headers=headers)
    assert merged.status_code == 200
    assert merged.json()["item_count"] == 2
