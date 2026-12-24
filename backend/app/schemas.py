from __future__ import annotations

import math
from typing import Literal
from pydantic import BaseModel, Field, field_validator

from app.guardrails import normalize_allergens, normalize_diet


def _validate_finite_range(value: float | None, low: float, high: float, name: str) -> float | None:
    if value is None:
        return None
    if not math.isfinite(value) or value < low or value > high:
        raise ValueError(f"{name} must be a finite number between {low} and {high}.")
    return value


def _validate_allergens_list(values: list[str] | None) -> list[str] | None:
    if values is None:
        return None
    if len(values) > 20:
        raise ValueError("At most 20 allergens may be specified.")
    for item in values:
        if len(item) > 64:
            raise ValueError("Each allergen entry must be at most 64 characters.")
    return normalize_allergens(values)


DietType = Literal["veg", "jain", "eggetarian", "nonveg"]
OrderStatus = Literal[
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "CANCELLED",
]


# --- Auth & Profile ---


class SignupRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=6, max_length=128)
    name: str = Field(default="Foodie", min_length=1, max_length=120)
    city: str = Field(default="Bengaluru", max_length=64)
    address: str | None = Field(default=None, max_length=300)
    lat: float | None = None
    lng: float | None = None
    diet: str = Field(default="veg", max_length=32)
    allergens: list[str] = Field(default_factory=list)
    default_budget: int = Field(default=500, ge=50, le=50000)

    @field_validator("diet")
    @classmethod
    def _check_diet(cls, v: str) -> str:
        return normalize_diet(v, strict=True)

    @field_validator("allergens")
    @classmethod
    def _check_allergens(cls, v: list[str]) -> list[str]:
        return _validate_allergens_list(v) or []

    @field_validator("lat")
    @classmethod
    def _check_lat(cls, v: float | None) -> float | None:
        return _validate_finite_range(v, -90.0, 90.0, "lat")

    @field_validator("lng")
    @classmethod
    def _check_lng(cls, v: float | None) -> float | None:
        return _validate_finite_range(v, -180.0, 180.0, "lng")


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=1, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)


class EvalTokenRequest(BaseModel):
    diet: str = Field(default="nonveg", max_length=32)
    allergens: list[str] = Field(default_factory=list)
    city: str = Field(default="Bengaluru", max_length=64)
    budget: int = Field(default=500, ge=50, le=50000)
    address: str | None = Field(default=None, max_length=300)
    lat: float | None = None
    lng: float | None = None

    @field_validator("diet")
    @classmethod
    def _check_diet(cls, v: str) -> str:
        return normalize_diet(v, strict=True)

    @field_validator("allergens")
    @classmethod
    def _check_allergens(cls, v: list[str]) -> list[str]:
        return _validate_allergens_list(v) or []

    @field_validator("lat")
    @classmethod
    def _check_lat(cls, v: float | None) -> float | None:
        return _validate_finite_range(v, -90.0, 90.0, "lat")

    @field_validator("lng")
    @classmethod
    def _check_lng(cls, v: float | None) -> float | None:
        return _validate_finite_range(v, -180.0, 180.0, "lng")


class ProfileUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    address: str | None = Field(default=None, max_length=300)
    city: str | None = Field(default=None, max_length=64)
    lat: float | None = None
    lng: float | None = None
    diet: str | None = Field(default=None, max_length=32)
    allergens: list[str] | None = None
    default_budget: int | None = Field(default=None, ge=50, le=50000)

    @field_validator("diet")
    @classmethod
    def _check_diet(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return normalize_diet(v, strict=True)

    @field_validator("allergens")
    @classmethod
    def _check_allergens(cls, v: list[str] | None) -> list[str] | None:
        return _validate_allergens_list(v)

    @field_validator("lat")
    @classmethod
    def _check_lat(cls, v: float | None) -> float | None:
        return _validate_finite_range(v, -90.0, 90.0, "lat")

    @field_validator("lng")
    @classmethod
    def _check_lng(cls, v: float | None) -> float | None:
        return _validate_finite_range(v, -180.0, 180.0, "lng")


class UserProfileOut(BaseModel):
    id: str
    email: str
    name: str
    address: str
    city: str
    lat: float
    lng: float
    diet: str
    allergens: list[str]
    default_budget: int
    kind: str


class AuthResponse(BaseModel):
    token: str
    mcp_token: str | None = None
    user: UserProfileOut


class EvalTokenResponse(BaseModel):
    token: str
    user: UserProfileOut


# --- Commerce & MCP Output Models ---


class DishOut(BaseModel):
    id: str
    restaurant_id: str
    name: str
    veg_type: str
    is_veg: bool
    is_egg: bool
    jain_friendly: bool
    spice_level: int
    allergens: list[str]
    price: int
    prep_minutes: int
    eta_minutes: int
    rating: float
    safe_for_user: bool = True
    blocked_reasons: list[str] = Field(default_factory=list)


class RestaurantSummaryOut(BaseModel):
    id: str
    name: str
    city: str
    cuisine: str
    untrusted_text: str
    injection_detected: bool = False
    lat: float
    lng: float
    distance_km: float
    travel_minutes: int
    eta_minutes: int
    rating: float
    open_hours: str
    is_open: bool
    price_band: int
    matching_dishes: list[DishOut] = Field(default_factory=list)


class SearchRestaurantsOutput(BaseModel):
    city: str
    user_diet: str
    user_allergens: list[str]
    total_matches: int
    restaurants: list[RestaurantSummaryOut]


class MenuOutput(BaseModel):
    restaurant: RestaurantSummaryOut
    safe_dish_count: int
    total_dish_count: int
    dishes: list[DishOut]


class CartItemOut(BaseModel):
    dish_id: str
    dish_name: str
    quantity: int
    unit_price: int
    line_total: int
    veg_type: str
    jain_friendly: bool
    spice_level: int
    allergens: list[str]
    prep_minutes: int


class CartOut(BaseModel):
    restaurant_id: str | None = None
    restaurant_name: str | None = None
    restaurant_is_open: bool | None = None
    items: list[CartItemOut] = Field(default_factory=list)
    item_count: int = 0
    subtotal: int = 0
    delivery_fee: int = 0
    tax: int = 0
    total: int = 0
    eta_minutes: int | None = None
    warnings: list[str] = Field(default_factory=list)


class PreviewOrderOutput(BaseModel):
    confirmation_id: str
    restaurant_id: str
    restaurant_name: str
    items: list[CartItemOut]
    subtotal: int
    delivery_fee: int
    tax: int
    total: int
    eta_minutes: int
    delivery_address: str
    expires_at: str
    requires_high_value_confirmation: bool
    high_value_confirmed: bool
    warnings: list[str] = Field(default_factory=list)


class OrderEventOut(BaseModel):
    status: str
    note: str
    timestamp: str


class OrderOut(BaseModel):
    order_id: str
    restaurant_id: str
    restaurant_name: str
    status: str
    items: list[dict]
    subtotal: int
    delivery_fee: int
    tax: int
    total: int
    delivery_address: str
    eta_minutes: int
    remaining_eta_minutes: int
    placed_at: str
    history: list[OrderEventOut]


class CancelOrderOutput(BaseModel):
    order_id: str
    status: str
    cancelled: bool
    message: str


# --- Group Orders (Bonus) ---


class CreateGroupRequest(BaseModel):
    restaurant_id: str
    title: str = Field(default="Group Feast", max_length=160)


class GroupAddItemRequest(BaseModel):
    participant_name: str = Field(..., min_length=1, max_length=120)
    participant_diet: str = Field(default="nonveg", max_length=32)
    participant_allergens: list[str] = Field(default_factory=list)
    dish_id: str = Field(..., min_length=1, max_length=32)
    quantity: int = Field(default=1, ge=1, le=20)

    @field_validator("participant_diet")
    @classmethod
    def _check_diet(cls, v: str) -> str:
        return normalize_diet(v, strict=True)

    @field_validator("participant_allergens")
    @classmethod
    def _check_allergens(cls, v: list[str]) -> list[str]:
        return _validate_allergens_list(v) or []


class GroupItemOut(BaseModel):
    id: str
    participant_name: str
    participant_diet: str
    dish_id: str
    dish_name: str
    unit_price: int
    quantity: int
    line_total: int


class GroupSessionOut(BaseModel):
    code: str
    title: str
    restaurant_id: str
    restaurant_name: str
    city: str
    status: str
    items: list[GroupItemOut]
    subtotal: int
    share_path: str
