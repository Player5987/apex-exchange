"""Sends live updates through Redis."""
import json
import logging
import os

from redis.asyncio import Redis

redis = Redis.from_url(os.getenv("REDIS_URL", "redis://localhost:6379"), decode_responses=True)
log = logging.getLogger("events")


async def publish(channel: str, data, cache_key: str | None = None):
    """A Redis problem must never make a saved order look like it failed."""
    try:
        text = json.dumps(data, default=str)
        if cache_key:
            await redis.set(cache_key, text)
        await redis.publish(channel, text)
    except Exception:
        log.exception("could not publish to %s", channel)
