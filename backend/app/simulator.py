from __future__ import annotations

import asyncio
import time
import uuid
from collections import defaultdict
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.config import settings
from app import db as db_module
from app.models import ApiToken, Order, OrderEvent, User


LIFECYCLE_STAGES = [
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
]

CANCELLABLE_STAGES = {"PLACED", "ACCEPTED"}

STAGE_NOTES = {
    "PLACED": "Order placed and sent to restaurant.",
    "ACCEPTED": "Restaurant accepted your order.",
    "PREPARING": "Chef is preparing your dishes fresh.",
    "OUT_FOR_DELIVERY": "Delivery partner picked up your order and is on the way!",
    "DELIVERED": "Order delivered. Enjoy your meal!",
    "CANCELLED": "Order was cancelled by user.",
}


class OrderEventBus:
    """In-process pub/sub fan-out pushing live order_status events to SSE clients."""

    def __init__(self) -> None:
        self._subscribers: dict[str, set[asyncio.Queue]] = defaultdict(set)

    def subscribe(self, user_id: str) -> asyncio.Queue:
        q: asyncio.Queue = asyncio.Queue(maxsize=100)
        self._subscribers[user_id].add(q)
        return q

    def unsubscribe(self, user_id: str, q: asyncio.Queue) -> None:
        self._subscribers[user_id].discard(q)
        if not self._subscribers[user_id]:
            self._subscribers.pop(user_id, None)

    def publish(self, user_id: str, payload: dict) -> None:
        for q in list(self._subscribers.get(user_id, ())):
            try:
                q.put_nowait(payload)
            except asyncio.QueueFull:
                pass


order_event_bus = OrderEventBus()


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def compute_remaining_eta(order: Order) -> int:
    if order.status in ("DELIVERED", "CANCELLED"):
        return 0
    idx = LIFECYCLE_STAGES.index(order.status) if order.status in LIFECYCLE_STAGES else 0
    fraction_left = max(0.0, (len(LIFECYCLE_STAGES) - 1 - idx) / (len(LIFECYCLE_STAGES) - 1))
    return max(1, round(order.eta_minutes * fraction_left))


async def advance_order_one_stage(db: AsyncSession, order: Order) -> bool:
    if order.status in ("DELIVERED", "CANCELLED"):
        return False
    if order.status not in LIFECYCLE_STAGES:
        return False
    idx = LIFECYCLE_STAGES.index(order.status)
    if idx + 1 >= len(LIFECYCLE_STAGES):
        return False

    next_status = LIFECYCLE_STAGES[idx + 1]
    now = datetime.now(timezone.utc)
    order.status = next_status
    order.updated_at = now
    ev = OrderEvent(
        id=str(uuid.uuid4()),
        order_id=order.id,
        status=next_status,
        note=STAGE_NOTES[next_status],
        timestamp=now,
    )
    db.add(ev)
    await db.flush()

    order_event_bus.publish(
        order.user_id,
        {
            "event": "order_status",
            "order_id": order.id,
            "restaurant_name": order.restaurant_name,
            "status": next_status,
            "note": STAGE_NOTES[next_status],
            "remaining_eta_minutes": compute_remaining_eta(order),
            "timestamp": now.isoformat(),
        },
    )
    return True


async def sync_order_by_elapsed_time(db: AsyncSession, order: Order) -> bool:
    """
    Deterministic time-based advancement so lifecycle stays accurate across
    restarts or rapid track_order calls.
    """
    if order.status in ("DELIVERED", "CANCELLED"):
        return False
    now = datetime.now(timezone.utc)
    elapsed = (now - _as_utc(order.placed_at)).total_seconds()
    stage_sec = max(1.0, settings.simulator_stage_seconds)
    target_idx = min(len(LIFECYCLE_STAGES) - 1, int(elapsed // stage_sec))
    curr_idx = LIFECYCLE_STAGES.index(order.status) if order.status in LIFECYCLE_STAGES else 0
    changed = False
    while curr_idx < target_idx:
        if await advance_order_one_stage(db, order):
            changed = True
            curr_idx += 1
        else:
            break
    return changed


async def prune_expired_tokens_and_eval_users(db: AsyncSession) -> None:
    """Deletes expired API tokens and eval users older than 7 days to keep DB lean."""
    now = datetime.now(timezone.utc)
    await db.execute(
        delete(ApiToken).where(
            ApiToken.expires_at.is_not(None),
            ApiToken.expires_at <= now,
        )
    )
    cutoff = now - timedelta(days=7)
    await db.execute(
        delete(User).where(User.kind == "eval", User.created_at <= cutoff)
    )


async def run_simulator_loop(stop_event: asyncio.Event) -> None:
    """Background task advancing active orders through the delivery lifecycle."""
    last_prune = time.monotonic()
    while not stop_event.is_set():
        try:
            async with db_module.async_session_factory() as db:
                res = await db.execute(
                    select(Order)
                    .options(selectinload(Order.events))
                    .where(Order.status.notin_(["DELIVERED", "CANCELLED"]))
                )
                active_orders = res.scalars().all()
                any_changed = False
                for order in active_orders:
                    if await sync_order_by_elapsed_time(db, order):
                        any_changed = True
                if (time.monotonic() - last_prune) >= 3600.0:
                    await prune_expired_tokens_and_eval_users(db)
                    last_prune = time.monotonic()
                    any_changed = True
                if any_changed:
                    await db.commit()
        except Exception:
            # Keep background loop resilient even during transient DB reconnects
            pass

        try:
            await asyncio.wait_for(stop_event.wait(), timeout=2.0)
        except asyncio.TimeoutError:
            pass
