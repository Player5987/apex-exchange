"""WebSocket endpoint: forwards Redis messages to subscribed browsers."""
import asyncio
import json
import time

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy import select

from .db import Session
from .events import redis
from .models import Account

router = APIRouter()
viewers: set[WebSocket] = set()  # open browser tabs


def redis_channel(name: str, account_id: int) -> str | None:
    if name == "tickers":
        return "channel:tickers"
    if name == "user_orders":
        return f"channel:orders:{account_id}"
    kind, _, symbol = name.partition(":")
    if kind in ("orderbook", "trades") and symbol:
        return f"channel:{'book' if kind == 'orderbook' else 'trades'}:{symbol}"
    return None


@router.websocket("/ws/stream")
async def stream(ws: WebSocket):
    await ws.accept()
    viewers.add(ws)
    async with Session() as db:
        account_id = await db.scalar(
            select(Account.id).where(Account.trader_code == "TRADER-04"))
    wanted: dict[str, str] = {}  # redis channel -> name the client used
    pubsub = redis.pubsub()
    await pubsub.psubscribe("channel:*")

    async def receive():
        while True:
            try:
                msg = json.loads(await ws.receive_text())
                action = msg.get("action")
                if action == "ping":
                    await ws.send_json({"channel": "pong", "data": msg.get("t")})
                    continue
                name = str(msg.get("channel"))
            except (ValueError, AttributeError):
                continue
            channel = redis_channel(name, account_id)
            if channel and action == "subscribe":
                wanted[channel] = name
                if name.startswith("orderbook:"):  # send the current book at once
                    cached = await redis.get(f"book:{name.split(':', 1)[1]}")
                    if cached:
                        await ws.send_json({"channel": name, "data": json.loads(cached)})
            elif channel and action == "unsubscribe":
                wanted.pop(channel, None)

    async def forward():
        async for msg in pubsub.listen():
            if msg["type"] == "pmessage" and msg["channel"] in wanted:
                await ws.send_json({"channel": wanted[msg["channel"]],
                                    "data": json.loads(msg["data"])})

    async def heartbeat():
        while True:
            await ws.send_json({"channel": "heartbeat", "data": time.time()})
            await asyncio.sleep(5)

    tasks = [asyncio.create_task(f()) for f in (receive, forward, heartbeat)]
    try:
        done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        for t in done:
            if t.exception() and not isinstance(t.exception(), WebSocketDisconnect):
                raise t.exception()
    finally:
        viewers.discard(ws)
        for t in tasks:
            t.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        await pubsub.aclose()
