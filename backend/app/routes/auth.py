from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import (
    _DUMMY_PASSWORD_HASH,
    check_eval_rate_limit,
    check_rate_limit,
    get_any_token_for_logout,
    get_client_ip,
    get_current_user,
    get_session_user,
    hash_password_async,
    issue_token,
    revoke_all_user_tokens,
    revoke_token,
    verify_password_async,
)
from app.config import get_city_defaults
from app.db import get_db
from app.guardrails import normalize_allergens, normalize_diet
from app.models import ApiToken, User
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
MAX_ACTIVE_MCP_TOKENS = 10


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
    pw_hash = await hash_password_async(body.password)
    user = User(
        id=str(uuid.uuid4()),
        email=email,
        name=body.name.strip(),
        password_hash=pw_hash,
        address=(body.address or def_addr).strip(),
        city=city,
        lat=body.lat if body.lat is not None else def_lat,
        lng=body.lng if body.lng is not None else def_lng,
        diet=normalize_diet(body.diet, strict=True),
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
    client_ip = get_client_ip(request)
    email = body.email.strip().lower()
    check_rate_limit(
        f"login:{client_ip}",
        20,
        "Too many login attempts. Please retry shortly.",
    )
    check_rate_limit(
        f"login_email:{email}",
        20,
        "Too many login attempts for this account. Please retry shortly.",
    )
    user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    # Always run Argon2 verification (against dummy hash if unknown) to eliminate timing oracle
    candidate_hash = user.password_hash if user else _DUMMY_PASSWORD_HASH
    password_ok = await verify_password_async(body.password, candidate_hash)
    if not user or not password_ok:
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    session_token = await issue_token(db, user.id, kind="session", ttl_days=30)
    mcp_token = await issue_token(db, user.id, kind="mcp", ttl_days=90)
    await db.commit()
    return AuthResponse(token=session_token, mcp_token=mcp_token, user=profile_to_out(user))


@router.post("/auth/logout")
async def logout(
    auth_pair: tuple[User, ApiToken] = Depends(get_any_token_for_logout),
    db: AsyncSession = Depends(get_db),
) -> dict:
    _, token_row = auth_pair
    await revoke_token(db, token_row)
    await db.commit()
    return {"revoked": True}


@router.post("/auth/logout-all")
async def logout_all(
    user: User = Depends(get_session_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    await revoke_all_user_tokens(db, user.id)
    await db.commit()
    return {"revoked_all": True}


@router.post("/auth/mcp-token")
async def create_mcp_token(
    user: User = Depends(get_session_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    check_rate_limit(
        f"mcp_token:{user.id}",
        10,
        "Too many MCP token requests. Please wait a moment.",
    )
    now = datetime.now(timezone.utc)
    active_count = int(
        (
            await db.execute(
                select(func.count())
                .select_from(ApiToken)
                .where(
                    ApiToken.user_id == user.id,
                    ApiToken.kind == "mcp",
                    ApiToken.revoked_at.is_(None),
                    (ApiToken.expires_at.is_(None)) | (ApiToken.expires_at > now),
                )
            )
        ).scalar_one()
    )
    if active_count >= MAX_ACTIVE_MCP_TOKENS:
        raise HTTPException(
            status_code=429,
            detail=(
                f"Maximum of {MAX_ACTIVE_MCP_TOKENS} active MCP tokens reached. "
                "Call POST /api/auth/logout-all to revoke older tokens."
            ),
        )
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
        # Unusable sentinel hash avoids Argon2 CPU work on non-loginable eval users
        password_hash="!disabled",
        address=(body.address or def_addr).strip(),
        city=city,
        lat=body.lat if body.lat is not None else def_lat,
        lng=body.lng if body.lng is not None else def_lng,
        diet=normalize_diet(body.diet, strict=True),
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
    user: User = Depends(get_session_user),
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
        user.diet = normalize_diet(body.diet, strict=True)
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
