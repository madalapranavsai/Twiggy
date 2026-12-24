from __future__ import annotations

import asyncio
import hashlib
import ipaddress
import secrets
import time
import uuid
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import Depends, Header, HTTPException, Request
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.db import get_db
from app.models import ApiToken, User


ph = PasswordHasher()
# Precomputed dummy hash for constant-work login verification when email is unknown
_DUMMY_PASSWORD_HASH: str = ph.hash("twiggy-dummy-timing-guard-not-a-secret")

# Sliding-window in-memory rate-limit buckets keyed by "<scope>:<client>"
_rate_buckets: dict[str, deque[float]] = defaultdict(deque)
# Kept as alias for backwards compatibility in tests
_eval_rate_buckets = _rate_buckets
_MAX_RATE_BUCKETS = 10_000
_SWEEP_THRESHOLD = 1_024
_LAST_SWEEP_AT = 0.0


def hash_password(password: str) -> str:
    return ph.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    if not password_hash or password_hash.startswith("!"):
        return False
    try:
        return ph.verify(password_hash, password)
    except VerifyMismatchError:
        return False
    except Exception:
        return False


async def hash_password_async(password: str) -> str:
    return await asyncio.to_thread(hash_password, password)


async def verify_password_async(password: str, password_hash: str) -> bool:
    return await asyncio.to_thread(verify_password, password, password_hash)


def generate_token(prefix: str = "twg") -> tuple[str, str]:
    raw = f"{prefix}_{secrets.token_urlsafe(32)}"
    token_hash = hashlib.sha256(raw.encode("utf-8")).hexdigest()
    return raw, token_hash


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _parse_ip(raw: str) -> ipaddress.IPv4Address | ipaddress.IPv6Address | None:
    try:
        return ipaddress.ip_address(raw.strip())
    except ValueError:
        return None


def _is_trusted_proxy(raw_ip: str) -> bool:
    parsed = _parse_ip(raw_ip)
    if parsed is None:
        return False
    return any(parsed in net for net in settings.trusted_proxy_networks)


def get_client_ip(request: Request) -> str:
    """
    Proxy-safe client IP extraction:
    - Ignores X-Forwarded-For unless the direct peer is in TRUSTED_PROXIES.
    - Walks X-Forwarded-For from RIGHT to LEFT to pick the first non-proxy valid IP,
      preventing leftmost header spoofing.
    """
    direct_host = request.client.host if request.client and request.client.host else "unknown"
    if not _is_trusted_proxy(direct_host):
        parsed_direct = _parse_ip(direct_host)
        return str(parsed_direct) if parsed_direct is not None else "unknown"

    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        parts = [p.strip() for p in forwarded.split(",") if p.strip()]
        for candidate in reversed(parts):
            parsed = _parse_ip(candidate)
            if parsed is None:
                continue
            if not _is_trusted_proxy(str(parsed)):
                return str(parsed)
        # All hops were valid trusted proxies; fall back to rightmost valid IP
        for candidate in reversed(parts):
            parsed = _parse_ip(candidate)
            if parsed is not None:
                return str(parsed)
    return direct_host


def _sweep_rate_buckets(now: float, window: float = 60.0) -> None:
    global _LAST_SWEEP_AT
    if len(_rate_buckets) < _SWEEP_THRESHOLD and (now - _LAST_SWEEP_AT) < 60.0:
        return
    _LAST_SWEEP_AT = now
    stale_keys = [
        k for k, dq in list(_rate_buckets.items())
        if not dq or (now - dq[-1]) > window
    ]
    for k in stale_keys:
        _rate_buckets.pop(k, None)
    while len(_rate_buckets) >= _MAX_RATE_BUCKETS:
        oldest_key = next(iter(_rate_buckets))
        _rate_buckets.pop(oldest_key, None)


def check_rate_limit(
    bucket_key: str,
    limit_per_min: int,
    detail: str = "Rate limit exceeded. Please retry shortly.",
) -> None:
    now = time.monotonic()
    window = 60.0
    _sweep_rate_buckets(now, window)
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
        f"eval:{client_key}",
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
        revoked_at=None,
    )
    db.add(row)
    await db.flush()
    return raw


async def resolve_user_and_token(
    db: AsyncSession,
    raw_token: str,
) -> tuple[User, ApiToken] | None:
    if not raw_token:
        return None
    hashed = hash_token(raw_token.strip())
    result = await db.execute(select(ApiToken).where(ApiToken.token_hash == hashed))
    token_row = result.scalar_one_or_none()
    if not token_row:
        return None
    if token_row.revoked_at is not None:
        return None
    if token_row.expires_at is not None:
        exp = token_row.expires_at
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp <= datetime.now(timezone.utc):
            return None
    user_res = await db.execute(select(User).where(User.id == token_row.user_id))
    user = user_res.scalar_one_or_none()
    if not user:
        return None
    return user, token_row


async def resolve_user_from_token(
    db: AsyncSession,
    raw_token: str,
    *,
    allowed_kinds: set[str] | None = None,
) -> User | None:
    pair = await resolve_user_and_token(db, raw_token)
    if not pair:
        return None
    user, token_row = pair
    if allowed_kinds is not None and token_row.kind not in allowed_kinds:
        return None
    return user


async def revoke_token(db: AsyncSession, token_row: ApiToken) -> None:
    token_row.revoked_at = datetime.now(timezone.utc)
    db.add(token_row)
    await db.flush()


async def revoke_all_user_tokens(db: AsyncSession, user_id: str) -> None:
    now = datetime.now(timezone.utc)
    await db.execute(
        update(ApiToken)
        .where(ApiToken.user_id == user_id, ApiToken.revoked_at.is_(None))
        .values(revoked_at=now)
        .execution_options(synchronize_session=False)
    )


def extract_bearer_token(authorization: str | None) -> str | None:
    if not authorization:
        return None
    parts = authorization.strip().split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip()
    return None


async def _authenticate(
    authorization: str | None,
    db: AsyncSession,
    *,
    allowed_kinds: set[str],
) -> tuple[User, ApiToken, str]:
    raw = extract_bearer_token(authorization)
    if not raw:
        raise HTTPException(status_code=401, detail="Missing Authorization Bearer token")
    pair = await resolve_user_and_token(db, raw)
    if not pair:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    user, token_row = pair
    if token_row.kind not in allowed_kinds:
        raise HTTPException(
            status_code=403,
            detail=f"Token of kind '{token_row.kind}' is not authorized for this endpoint.",
        )
    return user, token_row, raw


async def get_current_user(
    authorization: str | None = Header(default=None),
    db: AsyncSession = Depends(get_db),
) -> User:
    """Standard REST auth: accepts session & eval tokens; blocks MCP integration tokens."""
    user, _, _ = await _authenticate(authorization, db, allowed_kinds={"session", "eval"})
    return user


async def get_session_user(
    authorization: str | None = Header(default=None),
    db: AsyncSession = Depends(get_db),
) -> User:
    """Interactive session-only auth: required for profile mutations & token management."""
    user, _, _ = await _authenticate(authorization, db, allowed_kinds={"session"})
    return user


async def get_current_user_and_token(
    authorization: str | None = Header(default=None),
    db: AsyncSession = Depends(get_db),
) -> tuple[User, str]:
    user, _, raw = await _authenticate(authorization, db, allowed_kinds={"session", "eval"})
    return user, raw


async def get_any_token_for_logout(
    authorization: str | None = Header(default=None),
    db: AsyncSession = Depends(get_db),
) -> tuple[User, ApiToken]:
    user, token_row, _ = await _authenticate(
        authorization, db, allowed_kinds={"session", "mcp", "eval"}
    )
    return user, token_row
