from __future__ import annotations

import asyncio
import json
import logging

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from sse_starlette.sse import EventSourceResponse

from app.agent import stream_genie_turn
from app.auth import check_rate_limit, get_client_ip, get_current_user, get_current_user_and_token
from app.config import settings
from app.db import get_db
from app.models import ChatMessage, User


logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/chat", tags=["chat"])


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    persist_history: bool = True


def _enforce_chat_limits(request: Request, user: User) -> None:
    per_user_limit = (
        settings.eval_chat_rate_limit_per_min if user.kind == "eval" else 60
    )
    check_rate_limit(
        f"chat:{user.id}",
        per_user_limit,
        "Chat rate limit exceeded. Please pause a moment before sending more messages.",
    )
    check_rate_limit(
        f"chat_ip:{get_client_ip(request)}",
        120,
        "Too many chat requests from this network. Please retry shortly.",
    )


@router.post("")
async def chat_sse(
    body: ChatRequest,
    request: Request,
    auth_pair: tuple[User, str] = Depends(get_current_user_and_token),
):
    """
    Streams Genie's response as Server-Sent Events:
      event: tool_call | tool_result | cart | order_status | token | done
    """
    user, raw_token = auth_pair
    _enforce_chat_limits(request, user)

    async def event_stream():
        try:
            async for ev in stream_genie_turn(
                fastapi_app=request.app,
                user=user,
                raw_token=raw_token,
                user_message=body.message.strip(),
                persist_history=body.persist_history,
            ):
                if await request.is_disconnected():
                    break
                yield {
                    "event": ev["event"],
                    "data": json.dumps(ev["data"]),
                }
                if ev["event"] == "token":
                    await asyncio.sleep(0.012)
        except Exception:
            logger.exception("Error while streaming Genie turn for user %s", user.id)
            yield {
                "event": "error",
                "data": json.dumps(
                    {"message": "Unable to complete your request right now. Please try again."}
                ),
            }

    return EventSourceResponse(event_stream())


@router.post("/sync")
async def chat_sync(
    body: ChatRequest,
    request: Request,
    auth_pair: tuple[User, str] = Depends(get_current_user_and_token),
) -> dict:
    """Non-streaming JSON endpoint wrapping the exact same Genie turn (used by evals/run.py)."""
    user, raw_token = auth_pair
    _enforce_chat_limits(request, user)
    done_payload: dict = {}
    async for ev in stream_genie_turn(
        fastapi_app=request.app,
        user=user,
        raw_token=raw_token,
        user_message=body.message.strip(),
        persist_history=body.persist_history,
    ):
        if ev["event"] == "done":
            done_payload = ev["data"]
    return done_payload


@router.get("/history")
async def get_chat_history(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    res = await db.execute(
        select(ChatMessage)
        .where(ChatMessage.user_id == user.id)
        .order_by(ChatMessage.created_at.asc())
        .limit(100)
    )
    rows = res.scalars().all()
    return [
        {
            "id": r.id,
            "role": r.role,
            "content": r.content,
            "tool_calls": list(r.tool_calls_json or []),
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


@router.delete("/history")
async def clear_chat_history(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    await db.execute(delete(ChatMessage).where(ChatMessage.user_id == user.id))
    await db.commit()
    return {"cleared": True}
