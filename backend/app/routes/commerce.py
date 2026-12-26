from __future__ import annotations

import asyncio
import json

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession
from sse_starlette.sse import EventSourceResponse

from app.auth import check_rate_limit, get_client_ip, get_current_user
from app.config import get_city_defaults, settings
from app.db import get_db
from app.guardrails import GuardrailError, normalize_diet
from app.models import Order, User
from app.schemas import (
    CancelOrderOutput,
    CartOut,
    CreateGroupRequest,
    GroupAddItemRequest,
    GroupSessionOut,
    MenuOutput,
    OrderOut,
    PreviewOrderOutput,
    SearchRestaurantsOutput,
)
from app.services import (
    add_group_item,
    add_to_cart,
    cancel_order,
    clear_cart,
    create_group_session,
    get_contextual_suggestions,
    get_group_session,
    get_menu,
    list_orders,
    merge_group_to_host_cart,
    place_order,
    preview_order,
    remove_from_cart,
    remove_group_item,
    search_restaurants,
    track_order,
    view_cart,
)
from app.simulator import (
    STAGE_NOTES,
    advance_order_one_stage,
    compute_remaining_eta,
    order_event_bus,
    publish_pending_events,
    sync_order_by_elapsed_time,
)
from app import db as db_module
from sqlalchemy import select
from sqlalchemy.orm import selectinload


router = APIRouter(prefix="/api", tags=["commerce"])


def _handle_guardrail(err: GuardrailError) -> HTTPException:
    status = 404 if err.code.endswith("NOT_FOUND") else 400
    if err.code == "CONFIRMATION_USER_MISMATCH":
        status = 403
    return HTTPException(
        status_code=status,
        detail={"code": err.code, "message": err.message, "details": err.details},
    )


class AddToCartBody(BaseModel):
    dish_id: str
    quantity: int = Field(default=1)
    replace_cart: bool = False
    set_quantity: bool = False


class PreviewOrderBody(BaseModel):
    confirm_high_value: bool = False


class PlaceOrderBody(BaseModel):
    confirmation_id: str
    confirm_high_value: bool = False


@router.get("/restaurants", response_model=SearchRestaurantsOutput)
async def api_search_restaurants(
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
    include_closed: bool = True,
    limit: int = Query(default=20, ge=1, le=30),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SearchRestaurantsOutput:
    return await search_restaurants(
        db,
        user,
        query=query,
        city=city,
        cuisine=cuisine,
        veg_only=veg_only,
        jain_only=jain_only,
        max_price=max_price,
        min_rating=min_rating,
        max_eta_minutes=max_eta_minutes,
        min_spice=min_spice,
        max_spice=max_spice,
        include_closed=include_closed,
        limit=limit,
    )


@router.get("/restaurants/{restaurant_id}/menu", response_model=MenuOutput)
async def api_get_menu(
    restaurant_id: str,
    only_safe: bool = False,
    max_price: int | None = None,
    query: str | None = None,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MenuOutput:
    try:
        return await get_menu(
            db, user, restaurant_id, only_safe=only_safe, max_price=max_price, query=query
        )
    except GuardrailError as err:
        raise _handle_guardrail(err)


@router.get("/cart", response_model=CartOut)
async def api_view_cart(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CartOut:
    return await view_cart(db, user)


@router.post("/cart/items", response_model=CartOut)
async def api_add_to_cart(
    body: AddToCartBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CartOut:
    try:
        return await add_to_cart(
            db,
            user,
            dish_id=body.dish_id,
            quantity=body.quantity,
            replace_cart=body.replace_cart,
            set_quantity=body.set_quantity,
        )
    except GuardrailError as err:
        raise _handle_guardrail(err)


@router.delete("/cart/items/{dish_id}", response_model=CartOut)
async def api_remove_from_cart(
    dish_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CartOut:
    return await remove_from_cart(db, user, dish_id=dish_id)


@router.delete("/cart", response_model=CartOut)
async def api_clear_cart(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CartOut:
    return await clear_cart(db, user)


@router.post("/orders/preview", response_model=PreviewOrderOutput)
async def api_preview_order(
    body: PreviewOrderBody = PreviewOrderBody(),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PreviewOrderOutput:
    try:
        return await preview_order(db, user, confirm_high_value=body.confirm_high_value)
    except GuardrailError as err:
        raise _handle_guardrail(err)


@router.post("/orders", response_model=OrderOut)
async def api_place_order(
    body: PlaceOrderBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> OrderOut:
    try:
        return await place_order(
            db,
            user,
            confirmation_id=body.confirmation_id,
            confirm_high_value=body.confirm_high_value,
        )
    except GuardrailError as err:
        raise _handle_guardrail(err)


@router.get("/orders", response_model=list[OrderOut])
async def api_list_orders(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[OrderOut]:
    return await list_orders(db, user)


@router.get("/orders/stream")
async def api_orders_sse(
    request: Request,
    user: User = Depends(get_current_user),
):
    """G3: Live order status updates pushed over SSE into the chat & order tracker."""
    if not order_event_bus.can_subscribe(user.id):
        raise HTTPException(
            status_code=429,
            detail="Too many concurrent live order streams for this account.",
        )

    async def event_generator():
        q = None
        last_seen: dict[str, str] = {}
        ticks_since_ping = 0
        try:
            q = order_event_bus.subscribe(user.id)
            # Seed last_seen statuses from DB so reconnects/polling only emit new transitions
            async with db_module.async_session_factory() as init_session:
                existing = (
                    await init_session.execute(
                        select(Order)
                        .where(Order.user_id == user.id)
                        .order_by(Order.placed_at.desc())
                        .limit(10)
                    )
                ).scalars().all()
                for o in existing:
                    last_seen[o.id] = o.status

            yield {"event": "connected", "data": json.dumps({"user_id": user.id})}
            while True:
                if await request.is_disconnected():
                    break
                try:
                    msg = await asyncio.wait_for(q.get(), timeout=3.0)
                    oid = str(msg.get("order_id", ""))
                    st = str(msg.get("status", ""))
                    if oid and st and last_seen.get(oid) == st:
                        continue
                    if oid and st:
                        last_seen[oid] = st
                    ticks_since_ping = 0
                    yield {"event": "order_status", "data": json.dumps(msg)}
                except asyncio.TimeoutError:
                    # DB-backed sync & diff ensures live SSE transitions work even across
                    # multi-instance serverless deployments (e.g. Vercel Fluid Compute).
                    emitted = False
                    try:
                        async with db_module.async_session_factory() as poll_session:
                            rows = (
                                await poll_session.execute(
                                    select(Order)
                                    .options(selectinload(Order.events))
                                    .where(Order.user_id == user.id)
                                    .order_by(Order.placed_at.desc())
                                    .limit(10)
                                )
                            ).scalars().all()
                            any_changed = False
                            for o in rows:
                                if o.status not in ("DELIVERED", "CANCELLED"):
                                    if await sync_order_by_elapsed_time(poll_session, o, pending_events=[]):
                                        any_changed = True
                            if any_changed:
                                await poll_session.commit()
                            for o in rows:
                                if last_seen.get(o.id) != o.status:
                                    last_seen[o.id] = o.status
                                    payload = {
                                        "event": "order_status",
                                        "order_id": o.id,
                                        "restaurant_name": o.restaurant_name,
                                        "status": o.status,
                                        "note": STAGE_NOTES.get(o.status, f"Order is {o.status}."),
                                        "remaining_eta_minutes": compute_remaining_eta(o),
                                        "timestamp": o.updated_at.isoformat(),
                                    }
                                    emitted = True
                                    ticks_since_ping = 0
                                    yield {"event": "order_status", "data": json.dumps(payload)}
                    except Exception:
                        pass
                    if not emitted:
                        ticks_since_ping += 1
                        if ticks_since_ping >= 5:
                            ticks_since_ping = 0
                            yield {"event": "ping", "data": "{}"}
        finally:
            if q is not None:
                order_event_bus.unsubscribe(user.id, q)

    return EventSourceResponse(event_generator())


@router.get("/orders/{order_id}", response_model=OrderOut)
async def api_track_order(
    order_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> OrderOut:
    try:
        return await track_order(db, user, order_id=order_id)
    except GuardrailError as err:
        raise _handle_guardrail(err)


@router.post("/orders/{order_id}/cancel", response_model=CancelOrderOutput)
async def api_cancel_order(
    order_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CancelOrderOutput:
    try:
        return await cancel_order(db, user, order_id=order_id)
    except GuardrailError as err:
        raise _handle_guardrail(err)


@router.post("/orders/{order_id}/advance", response_model=OrderOut)
async def api_advance_order(
    order_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> OrderOut:
    """Helper endpoint for demoing order lifecycle transitions immediately."""
    if not settings.demo_endpoints_enabled:
        raise HTTPException(
            status_code=403,
            detail="Manual order advancement is disabled in this environment.",
        )
    order = (
        await db.execute(
            select(Order).where(Order.id == order_id.strip(), Order.user_id == user.id)
        )
    ).scalar_one_or_none()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    pending_events: list[tuple[str, dict]] = []
    await advance_order_one_stage(db, order, pending_events=pending_events)
    await db.commit()
    publish_pending_events(pending_events)
    return await track_order(db, user, order_id=order_id)


@router.get("/context/suggestions")
async def api_context_suggestions(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    return await get_contextual_suggestions(db, user)


# --- Bonus: Group Orders ---


@router.post("/groups", response_model=GroupSessionOut)
async def api_create_group(
    body: CreateGroupRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> GroupSessionOut:
    try:
        return await create_group_session(
            db, user, restaurant_id=body.restaurant_id, title=body.title
        )
    except GuardrailError as err:
        raise _handle_guardrail(err)


@router.get("/groups/{code}", response_model=GroupSessionOut)
async def api_get_group(
    code: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> GroupSessionOut:
    check_rate_limit(
        f"group_read:{get_client_ip(request)}",
        60,
        "Too many group requests. Please retry shortly.",
    )
    try:
        return await get_group_session(db, code)
    except GuardrailError as err:
        raise _handle_guardrail(err)


@router.get("/groups/{code}/menu")
async def api_get_group_menu(
    code: str,
    request: Request,
    diet: str = "nonveg",
    allergens: str = "",
    db: AsyncSession = Depends(get_db),
) -> MenuOutput:
    """Public menu for friends joining a group order via shared link, with live guardrail flags."""
    check_rate_limit(
        f"group_read:{get_client_ip(request)}",
        60,
        "Too many group requests. Please retry shortly.",
    )
    try:
        norm_diet = normalize_diet(diet, strict=True)
    except ValueError as err:
        raise HTTPException(status_code=422, detail=str(err))
    try:
        gs = await get_group_session(db, code)
        city, lat, lng, addr = get_city_defaults(gs.city)
        guest = User(
            id="guest",
            email="guest@twiggy.in",
            name="Guest",
            password_hash="",
            address=addr,
            city=city,
            lat=lat,
            lng=lng,
            diet=norm_diet,
            allergens=[a.strip() for a in allergens.split(",") if a.strip()][:20],
            default_budget=1000,
            kind="guest",
        )
        return await get_menu(db, guest, gs.restaurant_id)
    except GuardrailError as err:
        raise _handle_guardrail(err)


@router.post("/groups/{code}/items", response_model=GroupSessionOut)
async def api_add_group_item(
    code: str,
    body: GroupAddItemRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> GroupSessionOut:
    check_rate_limit(
        f"group_add:{get_client_ip(request)}",
        30,
        "Too many group item additions. Please retry shortly.",
    )
    try:
        return await add_group_item(
            db,
            code,
            participant_name=body.participant_name,
            participant_diet=body.participant_diet,
            participant_allergens=body.participant_allergens,
            dish_id=body.dish_id,
            quantity=body.quantity,
        )
    except GuardrailError as err:
        raise _handle_guardrail(err)


@router.delete("/groups/{code}/items/{item_id}", response_model=GroupSessionOut)
async def api_remove_group_item(
    code: str,
    item_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> GroupSessionOut:
    try:
        return await remove_group_item(db, user, code, item_id)
    except GuardrailError as err:
        raise _handle_guardrail(err)


@router.post("/groups/{code}/merge", response_model=CartOut)
async def api_merge_group(
    code: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CartOut:
    try:
        return await merge_group_to_host_cart(db, user, code)
    except GuardrailError as err:
        raise _handle_guardrail(err)
