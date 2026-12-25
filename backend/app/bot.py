"""Demo liquidity: one account quotes prices, another trades against them."""
import asyncio
import logging
import os
import random
import time
from datetime import timedelta

from sqlalchemy import delete, select

from . import service
from .db import Session
from .models import Account, Instrument, Order, Position, Trade
from .stream import viewers

LEVELS = 15
KEEP = timedelta(minutes=int(os.getenv("KEEP_MINUTES", "30")))  # bot history
ONLY_WHEN_WATCHED = os.getenv("BOT_ONLY_WHEN_WATCHED") == "1"  # saves free hosting quota
log = logging.getLogger("bot")


async def accounts() -> tuple[int, int, list[str]]:
    async with Session.begin() as db:
        symbols = list(await db.scalars(
            select(Instrument.symbol).where(Instrument.exchange != "INDEX")))
        ids = []
        for code in ("BOT-MAKER", "BOT-TAKER"):
            account = await db.scalar(select(Account).where(Account.trader_code == code))
            if account is None:
                account = Account(trader_code=code, cash_balance=10**15)
                db.add(account)
                await db.flush()
                db.add_all(Position(account_id=account.id, symbol=s, quantity=10**9,
                                    avg_cost=1) for s in symbols)
            ids.append(account.id)
    return ids[0], ids[1], symbols


async def order(*args):
    try:
        await service.place_order(*args)
    except service.Rejected:
        pass  # e.g. it would match the bot's own quote


async def quote(maker: int, symbol: str):
    """Keep LEVELS prices on each side, close to the last price."""
    async with Session() as db:
        last = (await db.get(Instrument, symbol)).last_price
        mine = list(await db.scalars(select(Order).where(
            Order.account_id == maker, Order.symbol == symbol,
            Order.status.in_(service.OPEN))))

    step = max(1, round(last * 0.0002))
    live = []
    for o in mine:
        if abs(o.limit_price - last) > step * (LEVELS + 2):
            await service.cancel_order(maker, o.order_id)  # too far away now
        else:
            live.append(o)

    for side, sign in (("BUY", -1), ("SELL", 1)):
        taken = {round(abs(o.limit_price - last) / step) for o in live if o.side == side}
        for i in range(1, LEVELS + 1):
            if i not in taken:
                await order(maker, symbol, side, "LIMIT",
                            random.randint(20, 300), last + sign * i * step)


async def prune(bots: list[int]):
    """Delete old bot-to-bot history. Anything involving a real user stays."""
    cutoff = service.now() - KEEP
    users = select(Order.order_id).where(Order.account_id.not_in(bots))
    async with service.lock, Session.begin() as db:
        await db.execute(delete(Trade).where(
            Trade.executed_at < cutoff,
            Trade.buy_order_id.not_in(users), Trade.sell_order_id.not_in(users)))
        await db.execute(delete(Order).where(
            Order.account_id.in_(bots), Order.status.not_in(service.OPEN),
            Order.updated_at < cutoff,
            Order.order_id.not_in(select(Trade.buy_order_id)),
            Order.order_id.not_in(select(Trade.sell_order_id))))


async def run():
    maker, taker, symbols = await accounts()
    for symbol in symbols:
        await quote(maker, symbol)
    pruned = float("-inf")  # clean up as soon as the bot starts working
    while True:
        if ONLY_WHEN_WATCHED and not viewers:
            await asyncio.sleep(2)
            continue
        try:
            if time.monotonic() - pruned > 60:
                await prune([maker, taker])
                pruned = time.monotonic()
            for symbol in random.sample(symbols, min(4, len(symbols))):
                await order(taker, symbol, random.choice(["BUY", "SELL"]), "MARKET",
                            random.randint(1, 200), None)
                await quote(maker, symbol)
        except Exception:
            log.exception("bot step failed")
        await asyncio.sleep(random.uniform(0.5, 1.5))
