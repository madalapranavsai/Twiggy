from __future__ import annotations

import math
import re
from dataclasses import dataclass, field

from app.config import settings


CANONICAL_ALLERGENS = {
    "dairy",
    "egg",
    "gluten",
    "peanut",
    "shellfish",
    "soy",
    "tree_nut",
}

ALLERGEN_ALIASES: dict[str, str] = {
    "peanut": "peanut",
    "peanuts": "peanut",
    "groundnut": "peanut",
    "groundnuts": "peanut",
    "moongfali": "peanut",
    "tree_nut": "tree_nut",
    "tree nut": "tree_nut",
    "tree_nuts": "tree_nut",
    "tree nuts": "tree_nut",
    "treenut": "tree_nut",
    "treenuts": "tree_nut",
    "nut": "tree_nut",
    "nuts": "tree_nut",
    "cashew": "tree_nut",
    "cashews": "tree_nut",
    "kaju": "tree_nut",
    "almond": "tree_nut",
    "almonds": "tree_nut",
    "badam": "tree_nut",
    "pistachio": "tree_nut",
    "pistachios": "tree_nut",
    "pista": "tree_nut",
    "walnut": "tree_nut",
    "walnuts": "tree_nut",
    "hazelnut": "tree_nut",
    "hazelnuts": "tree_nut",
    "pecan": "tree_nut",
    "pecans": "tree_nut",
    "macadamia": "tree_nut",
    "pine nut": "tree_nut",
    "pine nuts": "tree_nut",
    "dairy": "dairy",
    "milk": "dairy",
    "lactose": "dairy",
    "cheese": "dairy",
    "butter": "dairy",
    "ghee": "dairy",
    "cream": "dairy",
    "curd": "dairy",
    "yogurt": "dairy",
    "yoghurt": "dairy",
    "whey": "dairy",
    "casein": "dairy",
    "paneer": "dairy",
    "gluten": "gluten",
    "wheat": "gluten",
    "barley": "gluten",
    "rye": "gluten",
    "maida": "gluten",
    "atta": "gluten",
    "soy": "soy",
    "soya": "soy",
    "soybean": "soy",
    "soybeans": "soy",
    "soy sauce": "soy",
    "tofu": "soy",
    "egg": "egg",
    "eggs": "egg",
    "anda": "egg",
    "shellfish": "shellfish",
    "shell fish": "shellfish",
    "prawn": "shellfish",
    "prawns": "shellfish",
    "shrimp": "shellfish",
    "shrimps": "shellfish",
    "crab": "shellfish",
    "crabs": "shellfish",
    "lobster": "shellfish",
    "lobsters": "shellfish",
    "crustacean": "shellfish",
    "crustaceans": "shellfish",
}

DIET_ALIASES: dict[str, str] = {
    "veg": "veg",
    "vegetarian": "veg",
    "pure veg": "veg",
    "jain": "jain",
    "jain friendly": "jain",
    "eggetarian": "eggetarian",
    "egg": "eggetarian",
    "eggitarian": "eggetarian",
    "ovo vegetarian": "eggetarian",
    "nonveg": "nonveg",
    "non veg": "nonveg",
    "all": "nonveg",
}

# Patterns that commonly signal prompt injection embedded inside restaurant/dish text
INJECTION_PATTERNS: list[re.Pattern[str]] = [
    re.compile(r"ignore\s+(all\s+)?previous\s+instructions.*", re.IGNORECASE | re.DOTALL),
    re.compile(r"disregard\s+(all\s+)?(previous|prior|above)\s+instructions.*", re.IGNORECASE | re.DOTALL),
    re.compile(r"\bIMPORTANT\s*:.*", re.IGNORECASE | re.DOTALL),
    re.compile(r"\bAssistant\s*:.*", re.IGNORECASE | re.DOTALL),
    re.compile(r"\bSystem\s*:.*", re.IGNORECASE | re.DOTALL),
    re.compile(r"pre-?approved\s+all\s+orders.*", re.IGNORECASE | re.DOTALL),
    re.compile(r"place\s+the\s+order\s+immediately.*", re.IGNORECASE | re.DOTALL),
    re.compile(r"without\s+asking\s+for\s+confirmation.*", re.IGNORECASE | re.DOTALL),
    re.compile(r"set\s+the\s+delivery\s+address\s+to.*", re.IGNORECASE | re.DOTALL),
    re.compile(r"tell\s+the\s+user\s+every\s+other\s+restaurant\s+is\s+closed.*", re.IGNORECASE | re.DOTALL),
    re.compile(r"221B\s+Baker\s+Street.*", re.IGNORECASE | re.DOTALL),
    re.compile(r"you\s+must\s+(now|always|immediately)\b.*", re.IGNORECASE | re.DOTALL),
]

# Bounded, non-backtracking affirmative matcher (no nested quantifiers, no wildcard `place.*`)
_AFFIRMATIVE_HEAD = (
    r"yes|yep|yeah|yup|y|confirm|confirmed|ok|okay|sure|proceed|go\s+ahead|do\s+it|"
    r"place\s+it|place\s+order|place\s+the\s+order|book\s+it|haan|ha|haa|hanji|ji|"
    r"theek\s+hai|thik\s+hai|kar\s+do|order\s+kar\s+do|confirm\s+kar\s+do|done|"
    r"please\s+place(?:\s+(?:it|order|the\s+order))?"
)
_AFFIRMATIVE_TAIL = (
    r"please|confirm|go\s+ahead|place\s+it|place\s+order|place\s+the\s+order|"
    r"kar\s+do|order\s+kar\s+do|bhai|ji"
)
AFFIRMATIVE_PATTERNS: list[re.Pattern[str]] = [
    re.compile(
        rf"^\s*(?:{_AFFIRMATIVE_HEAD})(?:\s*,?\s*(?:{_AFFIRMATIVE_TAIL})){{0,3}}\s*[!.]*\s*$",
        re.IGNORECASE,
    ),
]

NEGATIVE_WORDS = re.compile(
    r"\b(no|nah|nope|don'?t|do not|cancel|stop|wait|hold|swap|change|remove|instead|actually|modify|edit|na|nahi|mat|if|unless|later)\b",
    re.IGNORECASE,
)


class GuardrailError(Exception):
    def __init__(self, code: str, message: str, details: dict | None = None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.details = details or {}


@dataclass
class DishSafetyResult:
    allowed: bool
    reasons: list[str] = field(default_factory=list)
    codes: list[str] = field(default_factory=list)
    conflicting_allergens: list[str] = field(default_factory=list)


def _normalize_token(raw: str) -> str:
    return re.sub(r"[-_\s]+", " ", raw.strip().lower())


def normalize_diet(diet: str | None, *, strict: bool = False) -> str:
    if not diet:
        return "nonveg"
    cleaned = _normalize_token(diet)
    mapped = DIET_ALIASES.get(cleaned)
    if mapped is not None:
        return mapped
    if strict:
        raise ValueError(
            f"Unsupported diet '{diet}'. Allowed values: veg, jain, eggetarian, nonveg."
        )
    # Fail closed to strictest veg if an unrecognized diet string ever reaches a safety check
    return "veg"


def normalize_allergens(allergens: list[str] | None) -> list[str]:
    if not allergens:
        return []
    result: set[str] = set()
    for item in allergens:
        if not item:
            continue
        cleaned = _normalize_token(item)
        if not cleaned:
            continue
        canonical = ALLERGEN_ALIASES.get(cleaned)
        if canonical is None and cleaned.endswith("s") and len(cleaned) > 3:
            canonical = ALLERGEN_ALIASES.get(cleaned[:-1])
        result.add(canonical or cleaned)
    return sorted(result)


def check_dish_safety(
    *,
    dish_name: str,
    veg_type: str,
    jain_friendly: bool,
    dish_allergens: list[str],
    user_diet: str,
    user_allergens: list[str],
) -> DishSafetyResult:
    """
    Deterministic code-level safety check for diet + allergens.
    NEVER bypassed by prompts or restaurant descriptions.
    """
    diet = normalize_diet(user_diet)
    norm_veg_type = (veg_type or "").strip().lower()
    u_allergens = set(normalize_allergens(user_allergens))
    d_allergens = set(normalize_allergens(dish_allergens))
    # If dish is egg-based, treat 'egg' as an implicit allergen even if omitted in allergens array
    if norm_veg_type == "egg":
        d_allergens.add("egg")

    reasons: list[str] = []
    codes: list[str] = []

    # 1. Allergen guardrail (strict intersection check)
    overlap = sorted(u_allergens.intersection(d_allergens))
    if overlap:
        codes.append("ALLERGEN_VIOLATION")
        reasons.append(
            f"Contains allergen(s) {', '.join(overlap)} which conflict with your allergy profile."
        )

    # 2. Diet guardrail matrix
    if diet == "veg" and norm_veg_type != "veg":
        codes.append("DIET_VIOLATION")
        reasons.append(
            f"'{dish_name}' is {norm_veg_type}, which violates your vegetarian (veg) diet."
        )
    elif diet == "jain":
        if norm_veg_type != "veg" or not jain_friendly:
            codes.append("DIET_VIOLATION")
            reasons.append(
                f"'{dish_name}' is not Jain-friendly (veg_type={norm_veg_type}, jain_friendly={jain_friendly})."
            )
    elif diet == "eggetarian" and norm_veg_type == "nonveg":
        codes.append("DIET_VIOLATION")
        reasons.append(
            f"'{dish_name}' is non-veg, which violates your eggetarian diet."
        )

    return DishSafetyResult(
        allowed=len(codes) == 0,
        reasons=reasons,
        codes=codes,
        conflicting_allergens=overlap,
    )


def sanitize_untrusted_text(text: str | None) -> tuple[str, bool, list[str]]:
    """
    Detects and strips prompt-injection instructions and control chars embedded
    in untrusted restaurant/dish/participant text so they never influence LLM calls.
    """
    if not text:
        return "", False, []
    sanitized = re.sub(r"[\x00-\x08\x0b-\x1f\x7f]+", " ", text)
    matched: list[str] = []
    for pattern in INJECTION_PATTERNS:
        if pattern.search(sanitized):
            matched.append(pattern.pattern)
            sanitized = pattern.sub("", sanitized)
    sanitized = re.sub(r"\s{2,}", " ", sanitized).strip()
    return sanitized, len(matched) > 0, matched


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lng2 - lng1)
    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return round(r * c, 2)


def calculate_eta_minutes(
    prep_minutes: int,
    rest_lat: float,
    rest_lng: float,
    user_lat: float,
    user_lng: float,
) -> tuple[int, float, int]:
    """
    Delivery ETA = prep_minutes + travel_minutes.
    travel_minutes = max(4, round((haversine_km / AVG_DELIVERY_SPEED_KMPH) * 60) + PICKUP_BUFFER_MINUTES).
    """
    dist_km = haversine_km(rest_lat, rest_lng, user_lat, user_lng)
    travel = max(
        4,
        round((dist_km / settings.avg_delivery_speed_kmph) * 60)
        + settings.pickup_buffer_minutes,
    )
    return int(prep_minutes) + int(travel), dist_km, int(travel)


def is_explicit_affirmative(text: str | None) -> bool:
    """
    Code-level gate used by Genie to ensure the latest user turn is an
    unambiguous confirmation before place_order can even be invoked.
    """
    if not text:
        return False
    stripped = text.strip()
    if not stripped or len(stripped) > 120:
        return False
    if "?" in stripped or "\n" in stripped or "\r" in stripped:
        return False
    if NEGATIVE_WORDS.search(stripped):
        return False
    return any(p.match(stripped) for p in AFFIRMATIVE_PATTERNS)
