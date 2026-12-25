from __future__ import annotations

import asyncio
import json
import uuid
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import hash_password
from app.config import get_city_defaults, settings
from app.db import async_session_factory, init_db
from app.models import Dish, Restaurant, User


async def seed_database(db: AsyncSession, data_dir: Path | None = None) -> dict[str, int]:
    """
    Idempotently seeds the 120 restaurants (R001-R120) and 3,000 dishes (D0001-D3000)
    plus a ready-to-use demo user account. Preserves all dataset IDs verbatim.
    """
    base = data_dir or Path(settings.data_dir)
    rest_count = (await db.execute(select(func.count()).select_from(Restaurant))).scalar_one()
    dish_count = (await db.execute(select(func.count()).select_from(Dish))).scalar_one()

    inserted_r = 0
    inserted_d = 0

    if rest_count == 0:
        restaurants_raw = json.loads((base / "restaurants.json").read_text(encoding="utf-8"))
        for r in restaurants_raw:
            db.add(
                Restaurant(
                    id=r["id"],
                    name=r["name"],
                    city=r["city"],
                    cuisine=r["cuisine"],
                    description=r.get("description", ""),
                    lat=float(r["lat"]),
                    lng=float(r["lng"]),
                    rating=float(r["rating"]),
                    open_hours=r.get("open_hours", "10:00-23:00"),
                    is_open=bool(r.get("is_open", True)),
                    price_band=int(r.get("price_band", 2)),
                )
            )
            inserted_r += 1
        await db.flush()

    if dish_count == 0:
        dishes_raw = json.loads((base / "dishes.json").read_text(encoding="utf-8"))
        batch: list[Dish] = []
        for d in dishes_raw:
            batch.append(
                Dish(
                    id=d["id"],
                    restaurant_id=d["restaurant_id"],
                    name=d["name"],
                    veg_type=d["veg_type"],
                    jain_friendly=bool(d.get("jain_friendly", False)),
                    spice_level=int(d.get("spice_level", 2)),
                    allergens=list(d.get("allergens", [])),
                    price=int(d["price"]),
                    prep_minutes=int(d.get("prep_minutes", 15)),
                    rating=float(d.get("rating", 4.0)),
                )
            )
            inserted_d += 1
        db.add_all(batch)
        await db.flush()

    # Seed demo user ONLY when opted in (default: local dev SQLite only; never hardcoded in prod DB)
    demo_password = settings.demo_user_password.strip() or (
        "" if settings.is_production_db else "twiggy123"
    )
    if settings.should_seed_demo_user and demo_password:
        demo_email = "demo@twiggy.in"
        existing_demo = (
            await db.execute(select(User).where(User.email == demo_email))
        ).scalar_one_or_none()
        if not existing_demo:
            city, lat, lng, addr = get_city_defaults("Bengaluru")
            db.add(
                User(
                    id=str(uuid.uuid4()),
                    email=demo_email,
                    name="Aarav Sharma",
                    password_hash=hash_password(demo_password),
                    address=addr,
                    city=city,
                    lat=lat,
                    lng=lng,
                    diet="veg",
                    allergens=["peanut"],
                    default_budget=500,
                    kind="regular",
                )
            )

    try:
        await db.commit()
    except IntegrityError:
        # Another cold-start instance seeded concurrently; roll back cleanly.
        await db.rollback()
    return {
        "restaurants_inserted": inserted_r,
        "dishes_inserted": inserted_d,
        "restaurants_total": rest_count or inserted_r,
        "dishes_total": dish_count or inserted_d,
    }


async def main() -> None:
    await init_db()
    async with async_session_factory() as session:
        stats = await seed_database(session)
        print("Seed complete:", stats)


if __name__ == "__main__":
    asyncio.run(main())
