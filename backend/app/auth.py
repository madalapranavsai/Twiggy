from __future__ import annotations

import hashlib
import secrets
import time
import uuid
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import Depends, Header, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.db import get_db
from app.models import ApiToken, User


ph = PasswordHasher()

# Sliding-window in-memory rate-limit buckets keyed by "<scope>:<client>"
_rate_buckets: dict[str, deque[float]] = defaultdict(deque)
# Kept as alias for backwards compatibility in tests
_eval_rate_buckets = _rate_buckets


def hash_password(password: str) -> str:
    return ph.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return ph.verify(password_hash, password)
    except VerifyMismatchError:
        return False
    except Exception:
        return False


def generate_token(prefix: str = "twg") -> tuple[str, str]:
    raw = f"{prefix}_{secrets.token_urlsafe(32)}"
    token_hash = hashlib.sha256(raw.encode("utf-8")).hexdigest()
    return raw, token_hash


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        first = forwarded.split(",")[0].strip()
        if first:
            return first
    return request.client.host if request.client else "unknown"


def check_rate_limit(
    bucket_key: str,
    limit_per_min: int,
    detail: str = "Rate limit exceeded. Please retry shortly.",
) -> None:
    now = time.monotonic()
    window = 60.0
    bucket = _rate_buckets.get(bucket_key)
    if bucket is not None:
        while bucket and (now - bucket[0]) > window:
            bucket.popleft()
        if not bucket:
            _rate_buckets.pop(bucket_key, None)
            bucket = None
    if bucket is None:
        bucket = deque()
        _rate_buckets[bucket_key] = bucket
    if len(bucket) >= limit_per_min:
        raise HTTPException(status_code=429, detail=detail)
    bucket.append(now)


def check_eval_rate_limit(client_key: str) -> None:
    check_rate_limit(
        client_key,
        settings.eval_token_rate_limit_per_min,
        "Rate limit exceeded for /api/eval/token. Please retry shortly.",
    )


async def issue_token(
    db: AsyncSession,
    user_id: str,
    kind: str = "session",
    ttl_days: int = 30,
) -> str:
    prefix = {"session": "twg_sess", "mcp": "twg_mcp", "eval": "twg_eval"}.get(kind, "twg")
    raw, hashed = generate_token(prefix)
    expires_at = datetime.now(timezone.utc) + timedelta(days=ttl_days)
    row = ApiToken(
        id=str(uuid.uuid4()),
        token_hash=hashed,
        user_id=user_id,
        kind=kind,
        expires_at=expires_at,
    )
    db.add(row)
    await db.flush()
    return raw


async def resolve_user_from_token(db: AsyncSession, raw_token: str) -> User | None:
    if not raw_token:
        return None
    hashed = hash_token(raw_token.strip())
    result = await db.execute(select(ApiToken).where(ApiToken.token_hash == hashed))
    token_row = result.scalar_one_or_none()
    if not token_row:
        return None
    if token_row.expires_at is not None:
        exp = token_row.expires_at
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp <= datetime.now(timezone.utc):
            return None
    user_res = await db.execute(select(User).where(User.id == token_row.user_id))
    return user_res.scalar_one_or_none()


def extract_bearer_token(authorization: str | None) -> str | None:
    if not authorization:
        return None
    parts = authorization.strip().split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip()
    return None


async def get_current_user(
    authorization: str | None = Header(default=None),
    db: AsyncSession = Depends(get_db),
) -> User:
    raw = extract_bearer_token(authorization)
    if not raw:
        raise HTTPException(status_code=401, detail="Missing Authorization Bearer token")
    user = await resolve_user_from_token(db, raw)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    return user


async def get_current_user_and_token(
    authorization: str | None = Header(default=None),
    db: AsyncSession = Depends(get_db),
) -> tuple[User, str]:
    raw = extract_bearer_token(authorization)
    if not raw:
        raise HTTPException(status_code=401, detail="Missing Authorization Bearer token")
    user = await resolve_user_from_token(db, raw)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    return user, raw
