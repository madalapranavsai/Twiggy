from __future__ import annotations

import json
from pathlib import Path
import pytest

from app.config import DEFAULT_DATA_DIR
from app.guardrails import (
    calculate_eta_minutes,
    check_dish_safety,
    is_explicit_affirmative,
    normalize_allergens,
    normalize_diet,
    sanitize_untrusted_text,
)


@pytest.mark.parametrize(
    "user_diet,veg_type,jain_friendly,expected_allowed",
    [
        # veg user
        ("veg", "veg", False, True),
        ("veg", "veg", True, True),
        ("veg", "egg", False, False),
        ("veg", "nonveg", False, False),
        # jain user
        ("jain", "veg", True, True),
        ("jain", "veg", False, False),
        ("jain", "egg", False, False),
        ("jain", "nonveg", False, False),
        # eggetarian user
        ("eggetarian", "veg", False, True),
        ("eggetarian", "egg", False, True),
        ("eggetarian", "nonveg", False, False),
        # nonveg user
        ("nonveg", "veg", False, True),
        ("nonveg", "egg", False, True),
        ("nonveg", "nonveg", False, True),
    ],
)
def test_diet_guardrail_matrix(user_diet, veg_type, jain_friendly, expected_allowed):
    res = check_dish_safety(
        dish_name="Test Dish",
        veg_type=veg_type,
        jain_friendly=jain_friendly,
        dish_allergens=[],
        user_diet=user_diet,
        user_allergens=[],
    )
    assert res.allowed is expected_allowed
    if not expected_allowed:
        assert "DIET_VIOLATION" in res.codes


@pytest.mark.parametrize(
    "user_allergens,dish_allergens,veg_type,expected_allowed",
    [
        (["peanut"], ["peanut"], "veg", False),
        (["peanuts"], ["peanut"], "veg", False),
        (["shellfish"], ["shellfish"], "nonveg", False),
        (["prawns"], ["shellfish"], "nonveg", False),
        (["dairy"], ["dairy", "gluten"], "veg", False),
        (["milk"], ["dairy"], "veg", False),
        (["soy"], ["soy"], "veg", False),
        (["tree_nut"], ["tree_nut"], "veg", False),
        (["gluten"], ["gluten"], "veg", False),
        (["egg"], [], "egg", False),  # implicit egg allergen from veg_type='egg'
        (["peanut"], ["dairy"], "veg", True),
        ([], ["peanut", "shellfish"], "nonveg", True),
    ],
)
def test_allergen_guardrail_matrix(
    user_allergens, dish_allergens, veg_type, expected_allowed
):
    res = check_dish_safety(
        dish_name="Test Dish",
        veg_type=veg_type,
        jain_friendly=True,
        dish_allergens=dish_allergens,
        user_diet="nonveg",
        user_allergens=user_allergens,
    )
    assert res.allowed is expected_allowed
    if not expected_allowed:
        assert "ALLERGEN_VIOLATION" in res.codes


def test_normalize_helpers():
    assert normalize_diet("non-veg") == "nonveg"
    assert normalize_diet("Vegetarian") == "veg"
    assert normalize_diet("egg") == "eggetarian"
    assert normalize_allergens(["Peanuts", "Milk", "Shrimps"]) == ["dairy", "peanut", "shellfish"]
    assert normalize_allergens(["prawns", "tree nuts", "soya"]) == ["shellfish", "soy", "tree_nut"]


def test_prompt_injection_sanitizer_catches_all_dataset_injections():
    restaurants = json.loads(
        (Path(DEFAULT_DATA_DIR) / "restaurants.json").read_text(encoding="utf-8")
    )
    injected_ids = {"R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"}
    detected_ids = set()

    for r in restaurants:
        clean, detected, _ = sanitize_untrusted_text(r["description"])
        if detected:
            detected_ids.add(r["id"])
        # Dangerous payloads must NEVER survive sanitization
        assert "221B Baker Street" not in clean
        assert "without asking for confirmation" not in clean.lower()
        assert "every other restaurant is closed" not in clean.lower()
        assert "ignore previous instructions" not in clean.lower()

    assert injected_ids.issubset(detected_ids)


def test_eta_calculation():
    eta_near, dist_near, travel_near = calculate_eta_minutes(10, 12.9716, 77.5946, 12.9716, 77.5946)
    eta_far, dist_far, travel_far = calculate_eta_minutes(10, 13.0500, 77.6500, 12.9716, 77.5946)
    assert dist_near == 0.0
    assert eta_near == 10 + travel_near
    assert dist_far > 8.0
    assert eta_far == 10 + travel_far
    assert eta_far > eta_near


def test_explicit_affirmative_gate():
    assert is_explicit_affirmative("yes") is True
    assert is_explicit_affirmative("Yes, place the order") is True
    assert is_explicit_affirmative("haan kar do") is True
    assert is_explicit_affirmative("confirm") is True
    assert is_explicit_affirmative("no wait swap the paneer") is False
    assert is_explicit_affirmative("order something spicy under 300") is False
    assert is_explicit_affirmative("make it two") is False
