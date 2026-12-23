from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import (
    check_eval_rate_limit,
    check_rate_limit,
    get_client_ip,
    get_current_user,
    hash_password,
    issue_token,
    verify_password,
)
from app.config import get_city_defaults
from app.db import get_db
from app.guardrails import normalize_allergens, normalize_diet
from app.models import User
from app.schemas import (
    AuthResponse,
    EvalTokenRequest,
    EvalTokenResponse,
    LoginRequest,
    ProfileUpdateRequest,
    SignupRequest,
    UserProfileOut,
)
from app.services import get_preference_memory, profile_to_out


router = APIRouter(prefix="/api", tags=["auth"])


@router.post("/auth/signup", response_model=AuthResponse)
async def signup(
    body: SignupRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    check_rate_limit(
        f"signup:{get_client_ip(request)}",
        15,
        "Too many signup attempts. Please retry shortly.",
    )
    email = body.email.strip().lower()
    existing = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    city, def_lat, def_lng, def_addr = get_city_defaults(body.city)
    user = User(
        id=str(uuid.uuid4()),
        email=email,
        name=body.name.strip(),
        password_hash=hash_password(body.password),
        address=(body.address or def_addr).strip(),
        city=city,
        lat=body.lat if body.lat is not None else def_lat,
        lng=body.lng if body.lng is not None else def_lng,
        diet=normalize_diet(body.diet),
        allergens=normalize_allergens(body.allergens),
        default_budget=body.default_budget,
        kind="regular",
    )
    db.add(user)
    await db.flush()
    session_token = await issue_token(db, user.id, kind="session", ttl_days=30)
    mcp_token = await issue_token(db, user.id, kind="mcp", ttl_days=90)
    await db.commit()
    return AuthResponse(token=session_token, mcp_token=mcp_token, user=profile_to_out(user))


@router.post("/auth/login", response_model=AuthResponse)
async def login(
    body: LoginRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> AuthResponse:
    check_rate_limit(
        f"login:{get_client_ip(request)}",
        20,
        "Too many login attempts. Please retry shortly.",
    )
    email = body.email.strip().lower()
    user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    session_token = await issue_token(db, user.id, kind="session", ttl_days=30)
    mcp_token = await issue_token(db, user.id, kind="mcp", ttl_days=90)
    await db.commit()
    return AuthResponse(token=session_token, mcp_token=mcp_token, user=profile_to_out(user))


@router.post("/auth/mcp-token")
async def create_mcp_token(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    raw = await issue_token(db, user.id, kind="mcp", ttl_days=90)
    await db.commit()
    return {"token": raw, "user_id": user.id}


@router.post("/eval/token", response_model=EvalTokenResponse)
async def create_eval_token(
    body: EvalTokenRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> EvalTokenResponse:
    """
    Required automated test contract:
    POST /api/eval/token with {"diet", "allergens", "city", "budget"}
    creates a fresh isolated user with that profile and returns {"token": "..."}
    usable as the MCP Bearer token.
    """
    client_ip = get_client_ip(request)
    check_eval_rate_limit(client_ip)

    city, def_lat, def_lng, def_addr = get_city_defaults(body.city)
    uid = str(uuid.uuid4())
    user = User(
        id=uid,
        email=f"eval-{uid[:12]}@twiggy.eval",
        name=f"Eval User ({city})",
        password_hash=hash_password(uuid.uuid4().hex),
        address=(body.address or def_addr).strip(),
        city=city,
        lat=body.lat if body.lat is not None else def_lat,
        lng=body.lng if body.lng is not None else def_lng,
        diet=normalize_diet(body.diet),
        allergens=normalize_allergens(body.allergens),
        default_budget=body.budget,
        kind="eval",
    )
    db.add(user)
    await db.flush()
    token = await issue_token(db, user.id, kind="eval", ttl_days=7)
    await db.commit()
    return EvalTokenResponse(token=token, user=profile_to_out(user))


@router.get("/profile", response_model=UserProfileOut)
async def get_profile(user: User = Depends(get_current_user)) -> UserProfileOut:
    return profile_to_out(user)


@router.patch("/profile", response_model=UserProfileOut)
async def update_profile(
    body: ProfileUpdateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserProfileOut:
    if body.name is not None:
        user.name = body.name.strip()
    if body.city is not None:
        city, def_lat, def_lng, def_addr = get_city_defaults(body.city)
        user.city = city
        if body.lat is None:
            user.lat = def_lat
        if body.lng is None:
            user.lng = def_lng
        if body.address is None:
            user.address = def_addr
    if body.address is not None:
        user.address = body.address.strip()
    if body.lat is not None:
        user.lat = body.lat
    if body.lng is not None:
        user.lng = body.lng
    if body.diet is not None:
        user.diet = normalize_diet(body.diet)
    if body.allergens is not None:
        user.allergens = normalize_allergens(body.allergens)
    if body.default_budget is not None:
        user.default_budget = body.default_budget

    db.add(user)
    await db.commit()
    await db.refresh(user)
    return profile_to_out(user)


@router.get("/profile/preferences")
async def profile_preferences(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    return await get_preference_memory(db, user)
