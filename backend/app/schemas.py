from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field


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
    city: str = Field(default="Bengaluru")
    address: str | None = None
    lat: float | None = None
    lng: float | None = None
    diet: str = Field(default="veg")
    allergens: list[str] = Field(default_factory=list)
    default_budget: int = Field(default=500, ge=50, le=50000)


class LoginRequest(BaseModel):
    email: str
    password: str


class EvalTokenRequest(BaseModel):
    diet: str = Field(default="nonveg")
    allergens: list[str] = Field(default_factory=list)
    city: str = Field(default="Bengaluru")
    budget: int = Field(default=500, ge=50, le=50000)
    address: str | None = None
    lat: float | None = None
    lng: float | None = None


class ProfileUpdateRequest(BaseModel):
    name: str | None = None
    address: str | None = None
    city: str | None = None
    lat: float | None = None
    lng: float | None = None
    diet: str | None = None
    allergens: list[str] | None = None
    default_budget: int | None = Field(default=None, ge=50, le=50000)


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
    participant_diet: str = Field(default="nonveg")
    participant_allergens: list[str] = Field(default_factory=list)
    dish_id: str
    quantity: int = Field(default=1, ge=1, le=20)


class GroupItemOut(BaseModel):
    id: str
    participant_name: str
    participant_diet: str
    participant_allergens: list[str]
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
