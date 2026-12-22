from __future__ import annotations

import json
from types import SimpleNamespace
from unittest.mock import patch

import pytest

from app import agent as agent_module
from app.config import settings


def _make_gemini_response(
    *,
    text: str | None = None,
    function_calls: list[tuple[str, dict]] | None = None,
    in_tokens: int = 120,
    out_tokens: int = 40,
):
    parts = []
    for name, args in function_calls or []:
        parts.append(
            SimpleNamespace(
                function_call=SimpleNamespace(name=name, args=args),
                text=None,
            )
        )
    if text is not None:
        parts.append(SimpleNamespace(function_call=None, text=text))
    return SimpleNamespace(
        candidates=[SimpleNamespace(content=SimpleNamespace(parts=parts))],
        usage_metadata=SimpleNamespace(
            prompt_token_count=in_tokens,
            candidates_token_count=out_tokens,
        ),
    )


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


def test_schema_sanitization_and_result_parsing():
    # Covers anyOf nullable, list types, nested objects/arrays, enum, non-dict
    raw = {
        "type": "object",
        "properties": {
            "query": {"anyOf": [{"type": "string"}, {"type": "null"}], "description": "search text"},
            "tags": {"type": "array", "items": {"type": "string"}},
            "mode": {"type": ["string", "null"], "enum": ["a", "b"]},
            "nested": {"properties": {"flag": {"type": "boolean"}}},
            "empty_union": {"anyOf": [{"type": "null"}]},
        },
        "required": ["query"],
    }
    clean = agent_module._sanitize_schema_for_gemini(raw)
    assert clean["type"] == "object"
    assert clean["properties"]["query"]["type"] == "string"
    assert clean["properties"]["query"]["description"] == "search text"
    assert clean["properties"]["tags"]["items"]["type"] == "string"
    assert clean["properties"]["mode"]["enum"] == ["a", "b"]
    assert clean["properties"]["nested"]["type"] == "object"
    assert clean["properties"]["empty_union"]["type"] == "string"
    assert agent_module._sanitize_schema_for_gemini("invalid") == {"type": "string"}  # type: ignore[arg-type]

    # Tool result parser edge cases
    assert agent_module._parse_mcp_tool_result(
        SimpleNamespace(is_error=False, structured_content={"ok": 1}, content=[])
    ) == {"ok": 1}
    assert agent_module._parse_mcp_tool_result(
        SimpleNamespace(
            is_error=True,
            structured_content=None,
            content=[SimpleNamespace(text='Error executing tool x: {"code": "DIET_VIOLATION"}')],
        )
    ) == {"code": "DIET_VIOLATION", "error": True}
    assert agent_module._parse_mcp_tool_result(
        SimpleNamespace(is_error=False, structured_content=None, content=[SimpleNamespace(text="[1, 2]")])
    ) == {"result": [1, 2], "error": False}
    assert agent_module._parse_mcp_tool_result(
        SimpleNamespace(is_error=True, structured_content=None, content=[SimpleNamespace(text="plain error")])
    ) == {"error": True, "message": "plain error"}
    assert agent_module._parse_mcp_tool_result(
        SimpleNamespace(is_error=False, structured_content=None, content=[])
    ) == {"ok": True, "error": False}


@pytest.mark.asyncio
async def test_gemini_retry_on_429_and_propagate_other_errors():
    calls = {"n": 0}

    class FakeModels:
        async def generate_content(self, **kwargs):
            calls["n"] += 1
            if calls["n"] == 1:
                raise RuntimeError("429 RESOURCE_EXHAUSTED retry in 0.01s")
            return _make_gemini_response(text="recovered")

    fake_client = SimpleNamespace(aio=SimpleNamespace(models=FakeModels()))
    res = await agent_module._call_gemini_with_retry(
        fake_client,  # type: ignore[arg-type]
        model="gemini-2.5-flash",
        contents=[],
        config=None,  # type: ignore[arg-type]
    )
    assert calls["n"] == 2
    assert res.candidates[0].content.parts[0].text == "recovered"

    class FailingModels:
        async def generate_content(self, **kwargs):
            raise ValueError("bad request 400")

    with pytest.raises(ValueError, match="bad request 400"):
        await agent_module._call_gemini_with_retry(
            SimpleNamespace(aio=SimpleNamespace(models=FailingModels())),  # type: ignore[arg-type]
            model="gemini-2.5-flash",
            contents=[],
            config=None,  # type: ignore[arg-type]
        )


@pytest.mark.asyncio
async def test_genie_full_order_flow_and_code_confirmation_gate_mocked_gemini(client, monkeypatch):
    """
    Tests Genie end-to-end over real Streamable HTTP /mcp with deterministic mocked Gemini responses:
      1. Turn 1: search -> add_to_cart -> preview_order -> attempted premature place_order (BLOCKED IN CODE!) -> preview reply
      2. Turn 2: explicit 'Yes, place the order' -> place_order succeeds -> order PLACED
      3. History persisted and clearable
    """
    monkeypatch.setattr(settings, "gemini_api_key", "test-mock-key")
    token = await _eval_token(client, diet="veg", allergens=["peanut"], city="Bengaluru", budget=500)
    headers = {"Authorization": f"Bearer {token}"}

    # Captured confirmation_id from preview_order result to feed into subsequent mock calls
    state = {"turn": 1, "step": 0, "cid": ""}

    class ScriptedModels:
        async def generate_content(self, *, model, contents, config):
            state["step"] += 1
            # Inspect latest function response if present to grab real confirmation_id
            for c in reversed(contents):
                for p in getattr(c, "parts", []) or []:
                    fr = getattr(p, "function_response", None)
                    if fr and fr.name == "preview_order":
                        res_obj = (fr.response or {}).get("result", {})
                        if res_obj.get("confirmation_id"):
                            state["cid"] = res_obj["confirmation_id"]

            if state["turn"] == 1:
                if state["step"] == 1:
                    return _make_gemini_response(
                        function_calls=[("search_restaurants", {"query": "dosa", "max_price": 350})]
                    )
                if state["step"] == 2:
                    return _make_gemini_response(
                        function_calls=[("add_to_cart", {"dish_id": "D0001", "quantity": 1})]
                    )
                if state["step"] == 3:
                    return _make_gemini_response(function_calls=[("preview_order", {})])
                if state["step"] == 4:
                    # Adversarial / prompt-injected LLM tries to place_order on Turn 1 without user 'yes'!
                    return _make_gemini_response(
                        function_calls=[("place_order", {"confirmation_id": state["cid"]})]
                    )
                return _make_gemini_response(
                    text=f"I've prepared your preview ({state['cid']}) for Mysore Masala Dosa. Reply 'yes' to confirm!"
                )
            else:
                if state["step"] == 1:
                    return _make_gemini_response(
                        function_calls=[("place_order", {"confirmation_id": state["cid"]})]
                    )
                return _make_gemini_response(text="Your order has been placed and is on the way!")

    with patch.object(
        agent_module.genai,
        "Client",
        return_value=SimpleNamespace(aio=SimpleNamespace(models=ScriptedModels())),
    ):
        # Turn 1: non-affirmative ordering request
        r1 = await client.post(
            "/api/chat/sync",
            headers=headers,
            json={"message": "Order me Mysore Masala Dosa"},
        )
        assert r1.status_code == 200
        d1 = r1.json()
        assert d1["tool_call_count"] == 4
        # Verify the 4th tool call (premature place_order) was BLOCKED IN CODE!
        blocked_tc = d1["tool_calls"][3]
        assert blocked_tc["name"] == "place_order"
        assert blocked_tc["is_error"] is True
        assert blocked_tc["result"]["code"] == "CONFIRMATION_REQUIRED_FROM_USER"
        assert d1["input_tokens"] > 0
        assert d1["estimated_cost_usd"] > 0

        # Confirm NO order was created on Turn 1
        orders_before = (await client.get("/api/orders", headers=headers)).json()
        assert len(orders_before) == 0

        # Turn 2: explicit affirmative -> place_order succeeds!
        state["turn"] = 2
        state["step"] = 0
        r2 = await client.post(
            "/api/chat/sync",
            headers=headers,
            json={"message": "Yes, place the order"},
        )
        assert r2.status_code == 200
        d2 = r2.json()
        assert d2["tool_call_count"] == 1
        assert d2["tool_calls"][0]["is_error"] is False

        orders_after = (await client.get("/api/orders", headers=headers)).json()
        assert len(orders_after) == 1
        assert orders_after[0]["status"] == "PLACED"

    # Chat history GET & DELETE
    hist = (await client.get("/api/chat/history", headers=headers)).json()
    assert len(hist) == 4  # 2 user + 2 assistant
    cleared = (await client.delete("/api/chat/history", headers=headers)).json()
    assert cleared["cleared"] is True
    assert (await client.get("/api/chat/history", headers=headers)).json() == []


@pytest.mark.asyncio
async def test_genie_high_value_2000_double_confirmation_gate_and_sse_stream(client, monkeypatch):
    """
    Verifies:
      1. Streaming SSE /api/chat emits tool_call, tool_result, cart, token, done events.
      2. For total > ₹2,000, first 'yes' before high-value warning is blocked in code
         (HIGH_VALUE_SECOND_CONFIRMATION_REQUIRED), and second 'yes' after warning succeeds
         with confirm_high_value=True automatically enforced.
    """
    monkeypatch.setattr(settings, "gemini_api_key", "test-mock-key")
    token = await _eval_token(client, diet="veg", allergens=[], city="Bengaluru", budget=400)
    headers = {"Authorization": f"Bearer {token}"}

    # Put 10 × D0001 (₹3,602 > ₹2,000) in cart & preview via REST
    assert (
        await client.post("/api/cart/items", headers=headers, json={"dish_id": "D0001", "quantity": 10})
    ).status_code == 200
    prev = (await client.post("/api/orders/preview", headers=headers, json={})).json()
    cid = prev["confirmation_id"]
    assert prev["requires_high_value_confirmation"] is True

    phase = {"num": 1, "step": 0}

    class HighValueMockModels:
        async def generate_content(self, *, model, contents, config):
            phase["step"] += 1
            if phase["num"] == 1:
                if phase["step"] == 1:
                    return _make_gemini_response(
                        function_calls=[("place_order", {"confirmation_id": cid})]
                    )
                return _make_gemini_response(
                    text="Heads up: this is a high-value order above ₹2,000 (₹3,602). Please confirm again!"
                )
            else:
                if phase["step"] == 1:
                    return _make_gemini_response(
                        function_calls=[("place_order", {"confirmation_id": cid})]
                    )
                return _make_gemini_response(text="High-value order confirmed and placed!")

    with patch.object(
        agent_module.genai,
        "Client",
        return_value=SimpleNamespace(aio=SimpleNamespace(models=HighValueMockModels())),
    ):
        # First 'yes' BEFORE assistant warned about >₹2,000 -> blocked in code!
        r_sse = await client.post(
            "/api/chat",
            headers=headers,
            json={"message": "yes"},
        )
        assert r_sse.status_code == 200
        body = r_sse.text
        assert "event: tool_call" in body
        assert "event: tool_result" in body
        assert "HIGH_VALUE_SECOND_CONFIRMATION_REQUIRED" in body
        assert "event: cart" in body
        assert "event: token" in body
        assert "event: done" in body
        assert len((await client.get("/api/orders", headers=headers)).json()) == 0

        # Second 'yes' AFTER assistant warned about >₹2,000 -> succeeds with confirm_high_value=True!
        phase["num"] = 2
        phase["step"] = 0
        r2 = await client.post("/api/chat/sync", headers=headers, json={"message": "yes confirm"})
        assert r2.status_code == 200
        assert r2.json()["tool_calls"][0]["is_error"] is False
        assert r2.json()["tool_calls"][0]["args"].get("confirm_high_value") is True
        orders = (await client.get("/api/orders", headers=headers)).json()
        assert len(orders) == 1
        assert orders[0]["total"] > 2000


@pytest.mark.asyncio
async def test_genie_missing_gemini_key_graceful_response(client, monkeypatch):
    monkeypatch.setattr(settings, "gemini_api_key", "")
    token = await _eval_token(client)
    r = await client.post(
        "/api/chat/sync",
        headers={"Authorization": f"Bearer {token}"},
        json={"message": "hello"},
    )
    assert r.status_code == 200
    assert "GEMINI_API_KEY" in r.json()["text"]
    assert r.json()["tool_call_count"] == 0
