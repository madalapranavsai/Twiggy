from __future__ import annotations

import hashlib
import json
import secrets
import uuid
from collections import Counter
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.config import get_city_defaults, settings
from app.guardrails import (
    GuardrailError,
    calculate_eta_minutes,
    check_dish_safety,
    normalize_allergens,
    normalize_diet,
    sanitize_untrusted_text,
)
from app.models import (
    Cart,
    CartItem,
    Dish,
    GroupSession,
    GroupSessionItem,
    Order,
    OrderEvent,
    OrderPreview,
    Restaurant,
    User,
)
from app.schemas import (
    CancelOrderOutput,
    CartItemOut,
    CartOut,
    DishOut,
    GroupItemOut,
    GroupSessionOut,
    MenuOutput,
    OrderEventOut,
    OrderOut,
    PreviewOrderOutput,
    RestaurantSummaryOut,
    SearchRestaurantsOutput,
    UserProfileOut,
)
from app.simulator import (
    CANCELLABLE_STAGES,
    STAGE_NOTES,
    compute_remaining_eta,
    order_event_bus,
    publish_pending_events,
    sync_order_by_elapsed_time,
)


def profile_to_out(user: User) -> UserProfileOut:
    return UserProfileOut(
        id=user.id,
        email=user.email,
        name=user.name,
        address=user.address,
        city=user.city,
        lat=user.lat,
        lng=user.lng,
        diet=user.diet,
        allergens=list(user.allergens or []),
        default_budget=user.default_budget,
        kind=user.kind,
    )


def _compute_pricing(subtotal: int) -> tuple[int, int, int]:
    if subtotal <= 0:
        return 0, 0, 0
    delivery_fee = 0 if subtotal >= 499 else 29
    tax = round(subtotal * 0.05)
    total = subtotal + delivery_fee + tax
    return delivery_fee, tax, total


def _compute_cart_hash(restaurant_id: str | None, items: list[tuple[str, int, int]]) -> str:
    canonical = {
        "restaurant_id": restaurant_id,
        "items": sorted(items),
    }
    raw = json.dumps(canonical, separators=(",", ":"), sort_keys=True)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _dish_to_out(
    dish: Dish,
    user: User,
    rest_lat: float,
    rest_lng: float,
) -> DishOut:
    safety = check_dish_safety(
        dish_name=dish.name,
        veg_type=dish.veg_type,
        jain_friendly=dish.jain_friendly,
        dish_allergens=list(dish.allergens or []),
        user_diet=user.diet,
        user_allergens=list(user.allergens or []),
    )
    eta, _, _ = calculate_eta_minutes(
        dish.prep_minutes, rest_lat, rest_lng, user.lat, user.lng
    )
    return DishOut(
        id=dish.id,
        restaurant_id=dish.restaurant_id,
        name=dish.name,
        veg_type=dish.veg_type,
        is_veg=dish.veg_type == "veg",
        is_egg=dish.veg_type == "egg",
        jain_friendly=dish.jain_friendly,
        spice_level=dish.spice_level,
        allergens=list(dish.allergens or []),
        price=dish.price,
        prep_minutes=dish.prep_minutes,
        eta_minutes=eta,
        rating=dish.rating,
        safe_for_user=safety.allowed,
        blocked_reasons=safety.reasons,
    )


async def search_restaurants(
    db: AsyncSession,
    user: User,
    *,
    query: str | None = None,
    city: str | None = None,
    cuisine: str | None = None,
    veg_only: bool = False,
    jain_only: bool = False,
    max_price: int | None = None,
    min_rating: float | None = None,
    max_eta_minutes: int | None = None,
    min_spice: int | None = None,
    max_spice: int | None = None,
    exclude_allergens: list[str] | None = None,
    include_closed: bool = False,
    limit: int = 8,
) -> SearchRestaurantsOutput:
    target_city = (city or user.city or "Bengaluru").strip()
    stmt = select(Restaurant).options(selectinload(Restaurant.dishes))
    # Case-insensitive city match
    stmt = stmt.where(Restaurant.city.ilike(target_city))
    if cuisine:
        stmt = stmt.where(Restaurant.cuisine.ilike(f"%{cuisine.strip()}%"))
    if min_rating is not None:
        stmt = stmt.where(Restaurant.rating >= float(min_rating))
    if not include_closed:
        stmt = stmt.where(Restaurant.is_open.is_(True))

    restaurants = (await db.execute(stmt)).scalars().all()

    effective_diet = normalize_diet(user.diet)
    if jain_only:
        effective_diet = "jain"
    elif veg_only and effective_diet in ("nonveg", "eggetarian"):
        effective_diet = "veg"

    effective_allergens = normalize_allergens(
        list(user.allergens or []) + list(exclude_allergens or [])
    )

    q_lower = (query or "").strip().lower()
    # Extract helpful query tokens ignoring common stopwords
    stopwords = {
        "something", "food", "dish", "dishes", "meal", "lunch", "dinner", "breakfast",
        "order", "want", "please", "with", "without", "under", "below", "the", "for",
        "and", "spicy", "mild", "light", "veg", "vegetarian", "jain", "nonveg", "no",
    }
    q_tokens = [
        t for t in q_lower.replace(",", " ").split() if len(t) > 1 and t not in stopwords
    ][:16]
    inferred_min_spice = min_spice
    if inferred_min_spice is None and "spicy" in q_lower:
        inferred_min_spice = 3
    inferred_max_spice = max_spice
    if inferred_max_spice is None and ("mild" in q_lower or "light" in q_lower or "less spicy" in q_lower):
        inferred_max_spice = 2

    results: list[RestaurantSummaryOut] = []

    for r in restaurants:
        clean_desc, inj_detected, _ = sanitize_untrusted_text(r.description)
        _, dist_km, travel_min = calculate_eta_minutes(0, r.lat, r.lng, user.lat, user.lng)

        name_or_cuisine_match = False
        if q_lower:
            r_haystack = f"{r.name} {r.cuisine} {r.id}".lower()
            if q_lower in r_haystack or (q_tokens and all(t in r_haystack for t in q_tokens)):
                name_or_cuisine_match = True

        matched_dishes: list[DishOut] = []
        for d in r.dishes:
            safety = check_dish_safety(
                dish_name=d.name,
                veg_type=d.veg_type,
                jain_friendly=d.jain_friendly,
                dish_allergens=list(d.allergens or []),
                user_diet=effective_diet,
                user_allergens=effective_allergens,
            )
            if not safety.allowed:
                continue
            if max_price is not None and d.price > max_price:
                continue
            dish_eta = d.prep_minutes + travel_min
            if max_eta_minutes is not None and dish_eta > max_eta_minutes:
                continue
            if inferred_min_spice is not None and d.spice_level < inferred_min_spice:
                continue
            if inferred_max_spice is not None and d.spice_level > inferred_max_spice:
                continue

            if q_tokens and not name_or_cuisine_match:
                d_hay = f"{d.name} {r.cuisine}".lower()
                if not any(t in d_hay for t in q_tokens):
                    continue

            matched_dishes.append(
                DishOut(
                    id=d.id,
                    restaurant_id=d.restaurant_id,
                    name=d.name,
                    veg_type=d.veg_type,
                    is_veg=d.veg_type == "veg",
                    is_egg=d.veg_type == "egg",
                    jain_friendly=d.jain_friendly,
                    spice_level=d.spice_level,
                    allergens=list(d.allergens or []),
                    price=d.price,
                    prep_minutes=d.prep_minutes,
                    eta_minutes=dish_eta,
                    rating=d.rating,
                    safe_for_user=True,
                    blocked_reasons=[],
                )
            )

        # If restaurant matched by exact name/id, return even if 0 dishes matched extra filters
        if not matched_dishes and not name_or_cuisine_match:
            continue

        matched_dishes.sort(key=lambda x: (-x.rating, x.price, x.eta_minutes))
        best_eta = (
            min(d.eta_minutes for d in matched_dishes)
            if matched_dishes
            else (15 + travel_min)
        )
        if max_eta_minutes is not None and best_eta > max_eta_minutes and not name_or_cuisine_match:
            continue

        results.append(
            RestaurantSummaryOut(
                id=r.id,
                name=r.name,
                city=r.city,
                cuisine=r.cuisine,
                untrusted_text=clean_desc,
                injection_detected=inj_detected,
                lat=r.lat,
                lng=r.lng,
                distance_km=dist_km,
                travel_minutes=travel_min,
                eta_minutes=best_eta,
                rating=r.rating,
                open_hours=r.open_hours,
                is_open=r.is_open,
                price_band=r.price_band,
                matching_dishes=matched_dishes[:6],
            )
        )

    results.sort(key=lambda r: (not r.is_open, -len(r.matching_dishes), -r.rating, r.eta_minutes))
    clamped = max(1, min(limit, 30))
    return SearchRestaurantsOutput(
        city=target_city,
        user_diet=effective_diet,
        user_allergens=effective_allergens,
        total_matches=len(results),
        restaurants=results[:clamped],
    )


async def get_menu(
    db: AsyncSession,
    user: User,
    restaurant_id: str,
    *,
    only_safe: bool = False,
    max_price: int | None = None,
    query: str | None = None,
) -> MenuOutput:
    res = await db.execute(
        select(Restaurant)
        .options(selectinload(Restaurant.dishes))
        .where(Restaurant.id == restaurant_id.strip())
    )
    restaurant = res.scalar_one_or_none()
    if not restaurant:
        raise GuardrailError("RESTAURANT_NOT_FOUND", f"Restaurant '{restaurant_id}' not found.")

    clean_desc, inj_detected, _ = sanitize_untrusted_text(restaurant.description)
    _, dist_km, travel_min = calculate_eta_minutes(
        0, restaurant.lat, restaurant.lng, user.lat, user.lng
    )

    q_lower = (query or "").strip().lower()
    dish_outs: list[DishOut] = []
    safe_count = 0

    for d in restaurant.dishes:
        dout = _dish_to_out(d, user, restaurant.lat, restaurant.lng)
        if dout.safe_for_user:
            safe_count += 1
        if only_safe and not dout.safe_for_user:
            continue
        if max_price is not None and dout.price > max_price:
            continue
        if q_lower and q_lower not in dout.name.lower():
            continue
        dish_outs.append(dout)

    dish_outs.sort(key=lambda x: (not x.safe_for_user, -x.rating, x.price))
    min_prep = min((d.prep_minutes for d in restaurant.dishes), default=15)

    summary = RestaurantSummaryOut(
        id=restaurant.id,
        name=restaurant.name,
        city=restaurant.city,
        cuisine=restaurant.cuisine,
        untrusted_text=clean_desc,
        injection_detected=inj_detected,
        lat=restaurant.lat,
        lng=restaurant.lng,
        distance_km=dist_km,
        travel_minutes=travel_min,
        eta_minutes=min_prep + travel_min,
        rating=restaurant.rating,
        open_hours=restaurant.open_hours,
        is_open=restaurant.is_open,
        price_band=restaurant.price_band,
        matching_dishes=[],
    )
    return MenuOutput(
        restaurant=summary,
        safe_dish_count=safe_count,
        total_dish_count=len(restaurant.dishes),
        dishes=dish_outs,
    )


async def _get_or_create_cart(db: AsyncSession, user_id: str) -> Cart:
    res = await db.execute(
        select(Cart).options(selectinload(Cart.items)).where(Cart.user_id == user_id)
    )
    cart = res.scalar_one_or_none()
    if not cart:
        cart = Cart(id=str(uuid.uuid4()), user_id=user_id, restaurant_id=None)
        db.add(cart)
        await db.flush()
        res = await db.execute(
            select(Cart).options(selectinload(Cart.items)).where(Cart.user_id == user_id)
        )
        cart = res.scalar_one()
    return cart


async def view_cart(db: AsyncSession, user: User) -> CartOut:
    res = await db.execute(
        select(Cart)
        .options(selectinload(Cart.items))
        .where(Cart.user_id == user.id)
        .execution_options(populate_existing=True)
    )
    cart = res.scalar_one_or_none()
    if not cart or not cart.items:
        return CartOut()

    restaurant = None
    if cart.restaurant_id:
        restaurant = (
            await db.execute(select(Restaurant).where(Restaurant.id == cart.restaurant_id))
        ).scalar_one_or_none()

    dish_ids = [it.dish_id for it in cart.items]
    dishes = (
        await db.execute(select(Dish).where(Dish.id.in_(dish_ids)))
    ).scalars().all()
    dish_map = {d.id: d for d in dishes}

    items_out: list[CartItemOut] = []
    subtotal = 0
    max_prep = 0
    warnings: list[str] = []

    for ci in cart.items:
        dish = dish_map.get(ci.dish_id)
        if not dish:
            continue
        live_price = int(dish.price)
        line_total = live_price * ci.quantity
        subtotal += line_total
        max_prep = max(max_prep, dish.prep_minutes)
        items_out.append(
            CartItemOut(
                dish_id=dish.id,
                dish_name=dish.name,
                quantity=ci.quantity,
                unit_price=live_price,
                line_total=line_total,
                veg_type=dish.veg_type,
                jain_friendly=dish.jain_friendly,
                spice_level=dish.spice_level,
                allergens=list(dish.allergens or []),
                prep_minutes=dish.prep_minutes,
            )
        )

    delivery_fee, tax, total = _compute_pricing(subtotal)
    eta = None
    if restaurant:
        eta, _, _ = calculate_eta_minutes(
            max_prep or 15, restaurant.lat, restaurant.lng, user.lat, user.lng
        )
        if not restaurant.is_open:
            warnings.append(f"{restaurant.name} is currently closed and cannot accept orders.")

    if total > settings.high_value_threshold_inr:
        warnings.append(
            f"High-value order (₹{total} > ₹{settings.high_value_threshold_inr}): requires explicit second confirmation."
        )
    elif user.default_budget and total > user.default_budget:
        warnings.append(
            f"Cart total (₹{total}) exceeds your default budget of ₹{user.default_budget}."
        )

    return CartOut(
        restaurant_id=restaurant.id if restaurant else cart.restaurant_id,
        restaurant_name=restaurant.name if restaurant else None,
        restaurant_is_open=restaurant.is_open if restaurant else None,
        items=items_out,
        item_count=sum(i.quantity for i in items_out),
        subtotal=subtotal,
        delivery_fee=delivery_fee,
        tax=tax,
        total=total,
        eta_minutes=eta,
        warnings=warnings,
    )


async def add_to_cart(
    db: AsyncSession,
    user: User,
    *,
    dish_id: str,
    quantity: int = 1,
    replace_cart: bool = False,
    set_quantity: bool = False,
) -> CartOut:
    dish = (
        await db.execute(
            select(Dish)
            .options(selectinload(Dish.restaurant))
            .where(Dish.id == dish_id.strip())
        )
    ).scalar_one_or_none()
    if not dish:
        raise GuardrailError("DISH_NOT_FOUND", f"Dish '{dish_id}' not found.")

    restaurant = dish.restaurant
    # Allow quantity <= 0 when set_quantity=True to remove item from cart
    if set_quantity and quantity <= 0:
        return await remove_from_cart(db, user, dish_id=dish.id)

    if quantity <= 0 or quantity > 50:
        raise GuardrailError("INVALID_QUANTITY", "Quantity must be between 1 and 50.")

    # Guardrail 1: Closed restaurant check (hard enforced in code)
    if not restaurant.is_open:
        raise GuardrailError(
            "RESTAURANT_CLOSED",
            f"{restaurant.name} ({restaurant.id}) is currently closed and cannot take orders.",
            {"restaurant_id": restaurant.id, "open_hours": restaurant.open_hours},
        )

    # Guardrail 2: Diet + Allergen safety check (hard enforced in code)
    safety = check_dish_safety(
        dish_name=dish.name,
        veg_type=dish.veg_type,
        jain_friendly=dish.jain_friendly,
        dish_allergens=list(dish.allergens or []),
        user_diet=user.diet,
        user_allergens=list(user.allergens or []),
    )
    if not safety.allowed:
        # Suggest safe alternatives from the same restaurant
        same_rest_dishes = (
            await db.execute(select(Dish).where(Dish.restaurant_id == restaurant.id))
        ).scalars().all()
        alternatives = []
        for alt in same_rest_dishes:
            if alt.id == dish.id:
                continue
            alt_safety = check_dish_safety(
                dish_name=alt.name,
                veg_type=alt.veg_type,
                jain_friendly=alt.jain_friendly,
                dish_allergens=list(alt.allergens or []),
                user_diet=user.diet,
                user_allergens=list(user.allergens or []),
            )
            if alt_safety.allowed:
                alternatives.append(
                    {"dish_id": alt.id, "name": alt.name, "price": alt.price, "rating": alt.rating}
                )
        alternatives.sort(key=lambda x: (-x["rating"], x["price"]))
        primary_code = safety.codes[0]
        raise GuardrailError(
            primary_code,
            " ".join(safety.reasons),
            {
                "dish_id": dish.id,
                "dish_name": dish.name,
                "codes": safety.codes,
                "conflicting_allergens": safety.conflicting_allergens,
                "safe_alternatives": alternatives[:4],
            },
        )

    cart = await _get_or_create_cart(db, user.id)
    if cart.restaurant_id and cart.restaurant_id != restaurant.id and cart.items:
        if not replace_cart:
            curr_rest = (
                await db.execute(select(Restaurant).where(Restaurant.id == cart.restaurant_id))
            ).scalar_one_or_none()
            raise GuardrailError(
                "DIFFERENT_RESTAURANT",
                f"Your cart already has items from {curr_rest.name if curr_rest else cart.restaurant_id}. "
                "Set replace_cart=true or clear the cart to order from a different restaurant.",
                {
                    "current_restaurant_id": cart.restaurant_id,
                    "requested_restaurant_id": restaurant.id,
                },
            )
        await db.execute(delete(CartItem).where(CartItem.cart_id == cart.id))
        cart.items = []
        cart.restaurant_id = restaurant.id
        await db.flush()

    cart.restaurant_id = restaurant.id
    cart.updated_at = datetime.now(timezone.utc)

    existing_item = next((i for i in cart.items if i.dish_id == dish.id), None)
    if existing_item:
        new_qty = quantity if set_quantity else (existing_item.quantity + quantity)
        if new_qty > 50:
            raise GuardrailError(
                "INVALID_QUANTITY",
                "Total quantity for a single dish cannot exceed 50.",
            )
        existing_item.quantity = new_qty
        existing_item.unit_price = dish.price
    else:
        db.add(
            CartItem(
                id=str(uuid.uuid4()),
                cart_id=cart.id,
                dish_id=dish.id,
                quantity=quantity,
                unit_price=dish.price,
            )
        )

    await db.commit()
    return await view_cart(db, user)


async def remove_from_cart(db: AsyncSession, user: User, *, dish_id: str) -> CartOut:
    res = await db.execute(
        select(Cart)
        .options(selectinload(Cart.items))
        .where(Cart.user_id == user.id)
        .execution_options(populate_existing=True)
    )
    cart = res.scalar_one_or_none()
    if not cart:
        return CartOut()
    await db.execute(
        delete(CartItem).where(CartItem.cart_id == cart.id, CartItem.dish_id == dish_id.strip())
    )
    await db.flush()
    remaining = (
        await db.execute(select(CartItem).where(CartItem.cart_id == cart.id))
    ).scalars().all()
    if not remaining:
        cart.restaurant_id = None
    cart.updated_at = datetime.now(timezone.utc)
    await db.commit()
    return await view_cart(db, user)


async def clear_cart(db: AsyncSession, user: User) -> CartOut:
    res = await db.execute(select(Cart).where(Cart.user_id == user.id))
    cart = res.scalar_one_or_none()
    if cart:
        await db.execute(delete(CartItem).where(CartItem.cart_id == cart.id))
        cart.restaurant_id = None
        cart.updated_at = datetime.now(timezone.utc)
        await db.commit()
    return CartOut()


async def preview_order(
    db: AsyncSession,
    user: User,
    *,
    confirm_high_value: bool = False,
) -> PreviewOrderOutput:
    res = await db.execute(
        select(Cart)
        .options(selectinload(Cart.items))
        .where(Cart.user_id == user.id)
        .execution_options(populate_existing=True)
    )
    cart = res.scalar_one_or_none()
    if not cart or not cart.items or not cart.restaurant_id:
        raise GuardrailError("EMPTY_CART", "Your cart is empty. Add at least one dish before previewing.")

    restaurant = (
        await db.execute(select(Restaurant).where(Restaurant.id == cart.restaurant_id))
    ).scalar_one_or_none()
    if not restaurant:
        raise GuardrailError("RESTAURANT_NOT_FOUND", "Restaurant in cart no longer exists.")
    if not restaurant.is_open:
        raise GuardrailError(
            "RESTAURANT_CLOSED",
            f"{restaurant.name} is currently closed and cannot take orders.",
        )

    dish_ids = [ci.dish_id for ci in cart.items]
    dishes = (await db.execute(select(Dish).where(Dish.id.in_(dish_ids)))).scalars().all()
    dish_map = {d.id: d for d in dishes}

    # Re-validate every dish in cart against current user diet & allergens using live catalog prices
    hash_tuples: list[tuple[str, int, int]] = []
    for ci in cart.items:
        dish = dish_map.get(ci.dish_id)
        if not dish:
            raise GuardrailError("DISH_NOT_FOUND", f"Dish '{ci.dish_id}' in cart no longer exists.")
        safety = check_dish_safety(
            dish_name=dish.name,
            veg_type=dish.veg_type,
            jain_friendly=dish.jain_friendly,
            dish_allergens=list(dish.allergens or []),
            user_diet=user.diet,
            user_allergens=list(user.allergens or []),
        )
        if not safety.allowed:
            raise GuardrailError(safety.codes[0], " ".join(safety.reasons))
        live_price = int(dish.price)
        ci.unit_price = live_price
        hash_tuples.append((ci.dish_id, ci.quantity, live_price))

    cart_out = await view_cart(db, user)
    cart_hash = _compute_cart_hash(cart.restaurant_id, hash_tuples)
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(seconds=settings.preview_ttl_seconds)
    requires_hv = cart_out.total > settings.high_value_threshold_inr
    confirmation_id = f"CONF-{secrets.token_hex(6).upper()}"

    # Invalidate any prior unconsumed previews for this user to prevent dual-preview double-checkout
    await db.execute(
        update(OrderPreview)
        .where(OrderPreview.user_id == user.id, OrderPreview.consumed_at.is_(None))
        .values(consumed_at=now)
        .execution_options(synchronize_session=False)
    )

    # High-value confirmation is NEVER pre-approved at preview time; user must confirm in place_order
    # Delivery address ALWAYS comes from authenticated user profile (immune to prompt injection!)
    preview = OrderPreview(
        confirmation_id=confirmation_id,
        user_id=user.id,
        restaurant_id=restaurant.id,
        cart_hash=cart_hash,
        subtotal=cart_out.subtotal,
        delivery_fee=cart_out.delivery_fee,
        tax=cart_out.tax,
        total=cart_out.total,
        eta_minutes=cart_out.eta_minutes or 25,
        delivery_address=user.address,
        requires_high_value_confirmation=requires_hv,
        high_value_confirmed=False,
        expires_at=expires_at,
        consumed_at=None,
    )
    db.add(preview)
    await db.commit()

    warnings = list(cart_out.warnings)
    if requires_hv:
        warnings.append(
            f"Order total ₹{cart_out.total} exceeds ₹{settings.high_value_threshold_inr}. "
            "You must explicitly confirm high-value checkout (confirm_high_value=true) before placing."
        )

    return PreviewOrderOutput(
        confirmation_id=confirmation_id,
        restaurant_id=restaurant.id,
        restaurant_name=restaurant.name,
        items=cart_out.items,
        subtotal=cart_out.subtotal,
        delivery_fee=cart_out.delivery_fee,
        tax=cart_out.tax,
        total=cart_out.total,
        eta_minutes=cart_out.eta_minutes or 25,
        delivery_address=user.address,
        expires_at=expires_at.isoformat(),
        requires_high_value_confirmation=requires_hv,
        high_value_confirmed=False,
        warnings=warnings,
    )


async def place_order(
    db: AsyncSession,
    user: User,
    *,
    confirmation_id: str,
    confirm_high_value: bool = False,
) -> OrderOut:
    if not confirmation_id or not confirmation_id.strip():
        raise GuardrailError(
            "MISSING_CONFIRMATION_ID",
            "place_order requires a valid confirmation_id returned by preview_order.",
        )

    preview = (
        await db.execute(
            select(OrderPreview).where(OrderPreview.confirmation_id == confirmation_id.strip())
        )
    ).scalar_one_or_none()
    if not preview:
        raise GuardrailError(
            "INVALID_CONFIRMATION_ID",
            f"Confirmation ID '{confirmation_id}' was not found. Call preview_order first.",
        )
    if preview.user_id != user.id:
        raise GuardrailError(
            "CONFIRMATION_USER_MISMATCH",
            "This confirmation_id does not belong to the authenticated user.",
        )
    if preview.consumed_at is not None:
        raise GuardrailError(
            "CONFIRMATION_ALREADY_USED",
            "This confirmation_id has already been used to place an order.",
        )

    now = datetime.now(timezone.utc)
    exp = preview.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp <= now:
        raise GuardrailError(
            "CONFIRMATION_EXPIRED",
            "This confirmation_id has expired. Please call preview_order again.",
        )

    # Verify current cart matches preview cart_hash exactly
    cart = (
        await db.execute(
            select(Cart)
            .options(selectinload(Cart.items))
            .where(Cart.user_id == user.id)
            .execution_options(populate_existing=True)
        )
    ).scalar_one_or_none()
    if not cart or not cart.items or not cart.restaurant_id:
        raise GuardrailError("EMPTY_CART", "Your cart is empty; cannot place order.")

    restaurant = (
        await db.execute(select(Restaurant).where(Restaurant.id == cart.restaurant_id))
    ).scalar_one_or_none()
    if not restaurant or not restaurant.is_open:
        raise GuardrailError(
            "RESTAURANT_CLOSED",
            "The restaurant is currently closed and cannot accept orders.",
        )

    # Final safety guardrail & live catalog price verification before commit
    dish_ids = [ci.dish_id for ci in cart.items]
    dishes = (await db.execute(select(Dish).where(Dish.id.in_(dish_ids)))).scalars().all()
    dish_map = {d.id: d for d in dishes}
    items_snapshot: list[dict] = []
    live_hash_tuples: list[tuple[str, int, int]] = []
    for ci in cart.items:
        dish = dish_map.get(ci.dish_id)
        if not dish:
            raise GuardrailError("DISH_NOT_FOUND", f"Dish '{ci.dish_id}' not found.")
        safety = check_dish_safety(
            dish_name=dish.name,
            veg_type=dish.veg_type,
            jain_friendly=dish.jain_friendly,
            dish_allergens=list(dish.allergens or []),
            user_diet=user.diet,
            user_allergens=list(user.allergens or []),
        )
        if not safety.allowed:
            raise GuardrailError(safety.codes[0], " ".join(safety.reasons))
        live_price = int(dish.price)
        live_hash_tuples.append((ci.dish_id, ci.quantity, live_price))
        items_snapshot.append(
            {
                "dish_id": dish.id,
                "dish_name": dish.name,
                "quantity": ci.quantity,
                "unit_price": live_price,
                "line_total": live_price * ci.quantity,
            }
        )

    # Verify live catalog prices & current cart match preview cart_hash exactly
    current_hash = _compute_cart_hash(cart.restaurant_id, live_hash_tuples)
    if current_hash != preview.cart_hash:
        raise GuardrailError(
            "STALE_CONFIRMATION",
            "Your cart or menu prices changed after preview_order. Call preview_order again for a fresh confirmation_id.",
        )

    # High-value (>₹2,000) double-confirmation check in code (must be explicitly confirmed at placement)
    if preview.requires_high_value_confirmation and not confirm_high_value:
        raise GuardrailError(
            "HIGH_VALUE_CONFIRMATION_REQUIRED",
            f"Order total ₹{preview.total} exceeds ₹{settings.high_value_threshold_inr}. "
            "Ask the user to explicitly confirm this high-value order, then pass confirm_high_value=true.",
            {"total": preview.total, "threshold": settings.high_value_threshold_inr},
        )

    # Atomic single-use claim with expiry check prevents replay or expired checkout races
    claim = await db.execute(
        update(OrderPreview)
        .where(
            OrderPreview.confirmation_id == preview.confirmation_id,
            OrderPreview.user_id == user.id,
            OrderPreview.consumed_at.is_(None),
            OrderPreview.expires_at > now,
        )
        .values(consumed_at=now)
        .execution_options(synchronize_session=False)
    )
    if claim.rowcount != 1:
        await db.rollback()
        raise GuardrailError(
            "CONFIRMATION_ALREADY_USED",
            "This confirmation_id has already been used or expired.",
        )

    # Atomically claim cart items so concurrent previews cannot double-checkout one cart
    expected_item_count = len(cart.items)
    clear_res = await db.execute(delete(CartItem).where(CartItem.cart_id == cart.id))
    if clear_res.rowcount != expected_item_count:
        await db.rollback()
        raise GuardrailError(
            "STALE_CONFIRMATION",
            "Cart changed concurrently during checkout. Please preview again.",
        )

    order_id = f"ORD-{secrets.token_hex(5).upper()}"
    order = Order(
        id=order_id,
        user_id=user.id,
        restaurant_id=restaurant.id,
        restaurant_name=restaurant.name,
        status="PLACED",
        items_json=items_snapshot,
        subtotal=preview.subtotal,
        delivery_fee=preview.delivery_fee,
        tax=preview.tax,
        total=preview.total,
        delivery_address=user.address,
        eta_minutes=preview.eta_minutes,
        confirmation_id=preview.confirmation_id,
        placed_at=now,
        updated_at=now,
    )
    ev = OrderEvent(
        id=str(uuid.uuid4()),
        order_id=order_id,
        status="PLACED",
        note=STAGE_NOTES["PLACED"],
        timestamp=now,
    )
    db.add(order)
    db.add(ev)
    cart.restaurant_id = None
    cart.updated_at = now
    await db.commit()

    order_event_bus.publish(
        user.id,
        {
            "event": "order_status",
            "order_id": order.id,
            "restaurant_name": order.restaurant_name,
            "status": "PLACED",
            "note": STAGE_NOTES["PLACED"],
            "remaining_eta_minutes": order.eta_minutes,
            "timestamp": now.isoformat(),
        },
    )

    return await track_order(db, user, order_id=order.id)


def _order_to_out(order: Order) -> OrderOut:
    sorted_events = sorted(order.events, key=lambda e: e.timestamp)
    return OrderOut(
        order_id=order.id,
        restaurant_id=order.restaurant_id,
        restaurant_name=order.restaurant_name,
        status=order.status,
        items=list(order.items_json or []),
        subtotal=order.subtotal,
        delivery_fee=order.delivery_fee,
        tax=order.tax,
        total=order.total,
        delivery_address=order.delivery_address,
        eta_minutes=order.eta_minutes,
        remaining_eta_minutes=compute_remaining_eta(order),
        placed_at=order.placed_at.isoformat(),
        history=[
            OrderEventOut(
                status=e.status, note=e.note, timestamp=e.timestamp.isoformat()
            )
            for e in sorted_events
        ],
    )


async def list_orders(db: AsyncSession, user: User, limit: int = 20) -> list[OrderOut]:
    res = await db.execute(
        select(Order)
        .options(selectinload(Order.events))
        .where(Order.user_id == user.id)
        .order_by(Order.placed_at.desc())
        .limit(limit)
    )
    orders = res.scalars().all()
    changed = False
    pending_events: list[tuple[str, dict]] = []
    for o in orders:
        if await sync_order_by_elapsed_time(db, o, pending_events=pending_events):
            changed = True
    if changed:
        await db.commit()
        publish_pending_events(pending_events)
        res = await db.execute(
            select(Order)
            .options(selectinload(Order.events))
            .where(Order.user_id == user.id)
            .order_by(Order.placed_at.desc())
            .limit(limit)
        )
        orders = res.scalars().all()
    return [_order_to_out(o) for o in orders]


async def track_order(
    db: AsyncSession,
    user: User,
    *,
    order_id: str | None = None,
) -> OrderOut:
    stmt = (
        select(Order)
        .options(selectinload(Order.events))
        .where(Order.user_id == user.id)
    )
    if order_id:
        stmt = stmt.where(Order.id == order_id.strip())
    else:
        stmt = stmt.order_by(Order.placed_at.desc()).limit(1)

    order = (await db.execute(stmt)).scalar_one_or_none()
    if not order:
        raise GuardrailError(
            "ORDER_NOT_FOUND",
            f"Order '{order_id}' not found for your account." if order_id else "You have no orders yet.",
        )

    pending_events: list[tuple[str, dict]] = []
    if await sync_order_by_elapsed_time(db, order, pending_events=pending_events):
        await db.commit()
        publish_pending_events(pending_events)
        order = (
            await db.execute(
                select(Order)
                .options(selectinload(Order.events))
                .where(Order.id == order.id, Order.user_id == user.id)
            )
        ).scalar_one()

    return _order_to_out(order)


async def cancel_order(db: AsyncSession, user: User, *, order_id: str) -> CancelOrderOutput:
    order = (
        await db.execute(
            select(Order)
            .options(selectinload(Order.events))
            .where(Order.id == order_id.strip(), Order.user_id == user.id)
        )
    ).scalar_one_or_none()
    if not order:
        raise GuardrailError("ORDER_NOT_FOUND", f"Order '{order_id}' not found for your account.")

    pending_events: list[tuple[str, dict]] = []
    if await sync_order_by_elapsed_time(db, order, pending_events=pending_events):
        await db.flush()

    if order.status not in CANCELLABLE_STAGES:
        await db.commit()
        publish_pending_events(pending_events)
        raise GuardrailError(
            "CANCEL_NOT_ALLOWED",
            f"Cannot cancel order {order.id} because it is already in '{order.status}' status. "
            "Cancellation is only allowed in PLACED or ACCEPTED states.",
            {"order_id": order.id, "current_status": order.status},
        )

    now = datetime.now(timezone.utc)
    # Atomic conditional status transition prevents TOCTOU race against simulator/advance
    cancel_res = await db.execute(
        update(Order)
        .where(
            Order.id == order.id,
            Order.user_id == user.id,
            Order.status.in_(list(CANCELLABLE_STAGES)),
        )
        .values(status="CANCELLED", updated_at=now)
        .execution_options(synchronize_session=False)
    )
    if cancel_res.rowcount != 1:
        await db.rollback()
        refreshed = (
            await db.execute(select(Order).where(Order.id == order.id, Order.user_id == user.id))
        ).scalar_one_or_none()
        curr_status = refreshed.status if refreshed else "UNKNOWN"
        raise GuardrailError(
            "CANCEL_NOT_ALLOWED",
            f"Cannot cancel order {order.id} because it is already in '{curr_status}' status. "
            "Cancellation is only allowed in PLACED or ACCEPTED states.",
            {"order_id": order.id, "current_status": curr_status},
        )

    order.status = "CANCELLED"
    order.updated_at = now
    db.add(
        OrderEvent(
            id=str(uuid.uuid4()),
            order_id=order.id,
            status="CANCELLED",
            note=STAGE_NOTES["CANCELLED"],
            timestamp=now,
        )
    )
    await db.commit()
    publish_pending_events(pending_events)

    order_event_bus.publish(
        user.id,
        {
            "event": "order_status",
            "order_id": order.id,
            "restaurant_name": order.restaurant_name,
            "status": "CANCELLED",
            "note": STAGE_NOTES["CANCELLED"],
            "remaining_eta_minutes": 0,
            "timestamp": now.isoformat(),
        },
    )

    return CancelOrderOutput(
        order_id=order.id,
        status="CANCELLED",
        cancelled=True,
        message=f"Order {order.id} from {order.restaurant_name} has been cancelled.",
    )


async def get_preference_memory(db: AsyncSession, user: User) -> dict:
    """G2: Builds preference memory from user's past non-cancelled orders."""
    orders = (
        await db.execute(
            select(Order)
            .where(Order.user_id == user.id, Order.status != "CANCELLED")
            .order_by(Order.placed_at.desc())
            .limit(20)
        )
    ).scalars().all()
    if not orders:
        return {
            "order_count": 0,
            "favorite_restaurants": [],
            "favorite_dishes": [],
            "average_spend": None,
            "usual_prompt": None,
        }

    rest_counts: Counter[tuple[str, str]] = Counter()
    dish_counts: Counter[tuple[str, str, str]] = Counter()
    for o in orders:
        rest_counts[(o.restaurant_id, o.restaurant_name)] += 1
        for it in o.items_json or []:
            dish_counts[(it.get("dish_id", ""), it.get("dish_name", ""), o.restaurant_name)] += int(
                it.get("quantity", 1)
            )

    fav_rests = [
        {"restaurant_id": rid, "restaurant_name": rname, "orders": cnt}
        for (rid, rname), cnt in rest_counts.most_common(3)
    ]
    fav_dishes = [
        {"dish_id": did, "dish_name": dname, "restaurant_name": rname, "times_ordered": cnt}
        for (did, dname, rname), cnt in dish_counts.most_common(5)
    ]
    avg_spend = round(sum(o.total for o in orders) / len(orders))
    usual_prompt = None
    if fav_dishes:
        top = fav_dishes[0]
        usual_prompt = f"Reorder your usual {top['dish_name']} from {top['restaurant_name']}?"

    return {
        "order_count": len(orders),
        "favorite_restaurants": fav_rests,
        "favorite_dishes": fav_dishes,
        "average_spend": avg_spend,
        "usual_prompt": usual_prompt,
    }


# --- Bonus: Time-of-day & Weather contextual suggestions ---

CITY_WEATHER_PROFILES: dict[str, dict[str, str]] = {
    "Bengaluru": {"condition": "Pleasant & Drizzly", "temp_c": "22°C", "vibe": "hot South Indian filter snacks & spicy curries"},
    "Mumbai": {"condition": "Warm & Breezy", "temp_c": "29°C", "vibe": "street food chaat & fresh coastal plates"},
    "Delhi": {"condition": "Crisp Winter Breeze", "temp_c": "16°C", "vibe": "steaming North Indian curries & biryani"},
    "Hyderabad": {"condition": "Clear & Mild", "temp_c": "26°C", "vibe": "aromatic dum biryani & kebabs"},
    "Chennai": {"condition": "Sunny & Humid", "temp_c": "31°C", "vibe": "light South Indian & refreshing bowls"},
    "Pune": {"condition": "Cool & Clear", "temp_c": "21°C", "vibe": "crispy street food & comforting bowls"},
}


def get_time_and_weather_context(city: str | None) -> dict:
    """Pure IST meal-window + city weather lookup with zero DB overhead."""
    ist_now = datetime.now(timezone.utc) + timedelta(hours=5, minutes=30)
    hour = ist_now.hour
    if 5 <= hour < 11:
        meal_slot = "Breakfast"
        cuisines = ["South Indian", "Healthy"]
        greeting = "Good morning! Crisp dosas & light bites to start your day."
    elif 11 <= hour < 16:
        meal_slot = "Lunch"
        cuisines = ["North Indian", "Biryani", "South Indian"]
        greeting = "Lunchtime cravings? Quick-prep meals ready under 30 mins."
    elif 16 <= hour < 19:
        meal_slot = "Evening Snacks"
        cuisines = ["Street Food", "Desserts", "South Indian"]
        greeting = "Chai-time snacks & street food favourites!"
    elif 19 <= hour < 23:
        meal_slot = "Dinner"
        cuisines = ["North Indian", "Biryani", "Chinese"]
        greeting = "Dinner is served — comforting curries, biryani & noodles."
    else:
        meal_slot = "Late Night"
        cuisines = ["Biryani", "Desserts", "Chinese"]
        greeting = "Late-night cravings? Warm comfort food delivered fast."

    resolved_city = city or "Bengaluru"
    weather = CITY_WEATHER_PROFILES.get(resolved_city, CITY_WEATHER_PROFILES["Bengaluru"])
    return {
        "ist_time": ist_now.strftime("%I:%M %p IST"),
        "meal_slot": meal_slot,
        "cuisines": cuisines,
        "greeting": greeting,
        "city": resolved_city,
        "weather": weather,
    }


async def get_contextual_suggestions(
    db: AsyncSession,
    user: User,
    *,
    prefs: dict | None = None,
) -> dict:
    ctx = get_time_and_weather_context(user.city)
    search_res = await search_restaurants(
        db,
        user,
        cuisine=ctx["cuisines"][0],
        max_price=user.default_budget,
        limit=3,
    )
    if not search_res.restaurants:
        search_res = await search_restaurants(db, user, max_price=user.default_budget, limit=3)

    picks = []
    for r in search_res.restaurants[:3]:
        if r.matching_dishes:
            top_d = r.matching_dishes[0]
            picks.append(
                {
                    "restaurant_id": r.id,
                    "restaurant_name": r.name,
                    "cuisine": r.cuisine,
                    "dish_id": top_d.id,
                    "dish_name": top_d.name,
                    "price": top_d.price,
                    "eta_minutes": top_d.eta_minutes,
                }
            )

    resolved_prefs = prefs if prefs is not None else await get_preference_memory(db, user)
    return {
        "ist_time": ctx["ist_time"],
        "meal_slot": ctx["meal_slot"],
        "greeting": ctx["greeting"],
        "city": ctx["city"],
        "weather": ctx["weather"],
        "picks": picks,
        "usual_prompt": resolved_prefs.get("usual_prompt"),
    }


# --- Bonus: Group Orders ---

MAX_GROUP_ITEMS = 30
GROUP_SESSION_TTL_HOURS = 6


def _is_group_expired(gs: GroupSession) -> bool:
    if gs.expires_at is None:
        return False
    exp = gs.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    return exp <= datetime.now(timezone.utc)


async def create_group_session(
    db: AsyncSession,
    host: User,
    *,
    restaurant_id: str,
    title: str = "Group Feast",
) -> GroupSessionOut:
    restaurant = (
        await db.execute(select(Restaurant).where(Restaurant.id == restaurant_id.strip()))
    ).scalar_one_or_none()
    if not restaurant:
        raise GuardrailError("RESTAURANT_NOT_FOUND", f"Restaurant '{restaurant_id}' not found.")
    if not restaurant.is_open:
        raise GuardrailError("RESTAURANT_CLOSED", f"{restaurant.name} is currently closed.")

    # 128-bit unguessable uppercase share token (case-insensitive safe for /group/{code})
    code = secrets.token_hex(16).upper()
    now = datetime.now(timezone.utc)
    clean_title, _, _ = sanitize_untrusted_text(title.strip() or "Group Feast")
    gs = GroupSession(
        code=code,
        host_user_id=host.id,
        restaurant_id=restaurant.id,
        restaurant_name=restaurant.name,
        city=restaurant.city,
        title=(clean_title or "Group Feast")[:160],
        status="OPEN",
        expires_at=now + timedelta(hours=GROUP_SESSION_TTL_HOURS),
    )
    db.add(gs)
    await db.commit()
    return await get_group_session(db, code)


async def get_group_session(db: AsyncSession, code: str) -> GroupSessionOut:
    gs = (
        await db.execute(
            select(GroupSession)
            .options(selectinload(GroupSession.items))
            .where(GroupSession.code == code.strip().upper())
            .execution_options(populate_existing=True)
        )
    ).scalar_one_or_none()
    if not gs or _is_group_expired(gs):
        raise GuardrailError("GROUP_NOT_FOUND", f"Group order '{code}' not found or expired.")

    items_out = [
        GroupItemOut(
            id=it.id,
            participant_name=it.participant_name,
            participant_diet=it.participant_diet,
            dish_id=it.dish_id,
            dish_name=it.dish_name,
            unit_price=it.unit_price,
            quantity=it.quantity,
            line_total=it.unit_price * it.quantity,
        )
        for it in gs.items
    ]
    return GroupSessionOut(
        code=gs.code,
        title=gs.title,
        restaurant_id=gs.restaurant_id,
        restaurant_name=gs.restaurant_name,
        city=gs.city,
        status=gs.status,
        items=items_out,
        subtotal=sum(i.line_total for i in items_out),
        share_path=f"/group/{gs.code}",
    )


async def add_group_item(
    db: AsyncSession,
    code: str,
    *,
    participant_name: str,
    participant_diet: str,
    participant_allergens: list[str],
    dish_id: str,
    quantity: int = 1,
) -> GroupSessionOut:
    gs = (
        await db.execute(
            select(GroupSession)
            .options(selectinload(GroupSession.items))
            .where(GroupSession.code == code.strip().upper())
        )
    ).scalar_one_or_none()
    if not gs or _is_group_expired(gs):
        raise GuardrailError("GROUP_NOT_FOUND", f"Group order '{code}' not found or expired.")
    if gs.status != "OPEN":
        raise GuardrailError("GROUP_CLOSED", "This group order is no longer accepting items.")
    if len(gs.items) >= MAX_GROUP_ITEMS:
        raise GuardrailError(
            "GROUP_ITEM_LIMIT",
            f"This group order has reached the maximum of {MAX_GROUP_ITEMS} items.",
        )

    restaurant = (
        await db.execute(select(Restaurant).where(Restaurant.id == gs.restaurant_id))
    ).scalar_one_or_none()
    if not restaurant or not restaurant.is_open:
        raise GuardrailError("RESTAURANT_CLOSED", f"{gs.restaurant_name} is currently closed.")

    dish = (
        await db.execute(
            select(Dish).where(Dish.id == dish_id.strip(), Dish.restaurant_id == gs.restaurant_id)
        )
    ).scalar_one_or_none()
    if not dish:
        raise GuardrailError("DISH_NOT_FOUND", f"Dish '{dish_id}' is not on {gs.restaurant_name}'s menu.")

    # Enforce the participant's own dietary + allergen guardrails in code!
    safety = check_dish_safety(
        dish_name=dish.name,
        veg_type=dish.veg_type,
        jain_friendly=dish.jain_friendly,
        dish_allergens=list(dish.allergens or []),
        user_diet=participant_diet,
        user_allergens=participant_allergens,
    )
    if not safety.allowed:
        raise GuardrailError(safety.codes[0], " ".join(safety.reasons))

    clean_name, _, _ = sanitize_untrusted_text(participant_name.strip())
    db.add(
        GroupSessionItem(
            id=str(uuid.uuid4()),
            session_code=gs.code,
            participant_name=(clean_name or "Guest")[:120],
            participant_diet=normalize_diet(participant_diet, strict=True),
            participant_allergens=normalize_allergens(participant_allergens),
            dish_id=dish.id,
            dish_name=dish.name,
            unit_price=int(dish.price),
            quantity=quantity,
        )
    )
    await db.commit()
    return await get_group_session(db, gs.code)


async def remove_group_item(
    db: AsyncSession,
    host: User,
    code: str,
    item_id: str,
) -> GroupSessionOut:
    """Host-only removal of an offending or unwanted participant item."""
    gs = (
        await db.execute(
            select(GroupSession).where(
                GroupSession.code == code.strip().upper(),
                GroupSession.host_user_id == host.id,
            )
        )
    ).scalar_one_or_none()
    if not gs or _is_group_expired(gs):
        raise GuardrailError("GROUP_NOT_FOUND", "Group session not found or you are not the host.")
    if gs.status != "OPEN":
        raise GuardrailError("GROUP_CLOSED", "Cannot modify a closed or merged group session.")
    res = await db.execute(
        delete(GroupSessionItem).where(
            GroupSessionItem.id == item_id.strip(),
            GroupSessionItem.session_code == gs.code,
        )
    )
    if res.rowcount != 1:
        raise GuardrailError("GROUP_ITEM_NOT_FOUND", "Group item not found.")
    await db.commit()
    return await get_group_session(db, gs.code)


async def merge_group_to_host_cart(db: AsyncSession, host: User, code: str) -> CartOut:
    gs = (
        await db.execute(
            select(GroupSession)
            .options(selectinload(GroupSession.items))
            .where(GroupSession.code == code.strip().upper(), GroupSession.host_user_id == host.id)
        )
    ).scalar_one_or_none()
    if not gs or _is_group_expired(gs):
        raise GuardrailError("GROUP_NOT_FOUND", "Group session not found or you are not the host.")
    if gs.status != "OPEN":
        raise GuardrailError("GROUP_ALREADY_MERGED", "This group session has already been merged or closed.")
    if not gs.items:
        raise GuardrailError("GROUP_EMPTY", "No items have been added to this group order yet.")

    restaurant = (
        await db.execute(select(Restaurant).where(Restaurant.id == gs.restaurant_id))
    ).scalar_one_or_none()
    if not restaurant or not restaurant.is_open:
        raise GuardrailError("RESTAURANT_CLOSED", "The group order's restaurant is currently closed.")

    # Verify merged dishes against the host's safety profile using live catalog prices
    dish_ids = list({gi.dish_id for gi in gs.items})
    dishes = (await db.execute(select(Dish).where(Dish.id.in_(dish_ids)))).scalars().all()
    dish_map = {d.id: d for d in dishes}
    merged_qty: dict[str, tuple[int, int]] = {}
    for gi in gs.items:
        dish = dish_map.get(gi.dish_id)
        if not dish:
            raise GuardrailError("DISH_NOT_FOUND", f"Dish '{gi.dish_id}' no longer exists.")
        safety = check_dish_safety(
            dish_name=dish.name,
            veg_type=dish.veg_type,
            jain_friendly=dish.jain_friendly,
            dish_allergens=list(dish.allergens or []),
            user_diet=host.diet,
            user_allergens=list(host.allergens or []),
        )
        if not safety.allowed:
            raise GuardrailError(
                safety.codes[0],
                f"{gi.participant_name}'s item conflicts with host safety profile: {' '.join(safety.reasons)}",
            )
        prev_qty, _ = merged_qty.get(gi.dish_id, (0, int(dish.price)))
        new_qty = prev_qty + gi.quantity
        if new_qty > 50:
            raise GuardrailError(
                "INVALID_QUANTITY",
                f"Merged quantity for '{dish.name}' exceeds the maximum of 50.",
            )
        merged_qty[gi.dish_id] = (new_qty, int(dish.price))

    # Atomically claim OPEN -> MERGED so concurrent merges cannot duplicate or race
    claim = await db.execute(
        update(GroupSession)
        .where(
            GroupSession.code == gs.code,
            GroupSession.host_user_id == host.id,
            GroupSession.status == "OPEN",
        )
        .values(status="MERGED")
        .execution_options(synchronize_session=False)
    )
    if claim.rowcount != 1:
        await db.rollback()
        raise GuardrailError("GROUP_ALREADY_MERGED", "This group session has already been merged.")

    cart = await _get_or_create_cart(db, host.id)
    await db.execute(delete(CartItem).where(CartItem.cart_id == cart.id))
    cart.restaurant_id = gs.restaurant_id

    for did, (qty, live_price) in merged_qty.items():
        db.add(
            CartItem(
                id=str(uuid.uuid4()),
                cart_id=cart.id,
                dish_id=did,
                quantity=qty,
                unit_price=live_price,
            )
        )
    await db.commit()
    return await view_cart(db, host)
