import asyncio
import csv
import io
import os
from contextlib import asynccontextmanager
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from typing import Literal

from fastapi import FastAPI, HTTPException, Response
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import or_, select

from . import bot, service
from .stream import router
from .db import Session
from .models import Account, Candle, Instrument, Order, Position, Trade

TRADER = "TRADER-04"  # single demo user, no login


@asynccontextmanager
async def lifespan(app: FastAPI):
    await service.rebuild_book()
    task = asyncio.create_task(bot.run()) if os.getenv("BOT", "1") == "1" else None
    yield
    if task:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)


app = FastAPI(title="Apex Exchange", lifespan=lifespan)
app.include_router(router)


def money(minor: int | None):
    return None if minor is None else minor / 100


async def trader(db) -> Account:
    return await db.scalar(select(Account).where(Account.trader_code == TRADER))


class NewOrder(BaseModel):
    symbol: str
    side: Literal["BUY", "SELL"]
    type: Literal["LIMIT", "MARKET"]
    quantity: int = Field(gt=0, le=1_000_000)
    price: Decimal | None = Field(default=None, gt=0, le=10_000_000, decimal_places=2)

    @model_validator(mode="after")
    def price_matches_type(self):
        if (self.type == "LIMIT") != (self.price is not None):
            raise ValueError("LIMIT orders need a price; MARKET orders must not have one")
        return self


def order_out(o: Order) -> dict:
    return {"order_id": o.order_id, "symbol": o.symbol, "side": o.side, "type": o.order_type,
            "quantity": o.quantity, "executed_qty": o.executed_qty,
            "remaining_qty": o.remaining_qty, "limit_price": money(o.limit_price),
            "status": o.status, "created_at": o.created_at}


def instrument_out(i: Instrument) -> dict:
    return {"symbol": i.symbol, "name": i.name, "exchange": i.exchange, "currency": i.currency,
            "last_price": money(i.last_price), "open_price": money(i.open_price),
            "change": money(i.last_price - i.open_price),
            "change_pct": round((i.last_price / i.open_price - 1) * 100, 2),
            "high": money(i.high_24h), "low": money(i.low_24h),
            "volume": i.volume_24h, "vwap": money(i.vwap)}


async def instruments(where):
    async with Session() as db:
        rows = await db.scalars(select(Instrument).where(where).order_by(Instrument.symbol))
        return [instrument_out(i) for i in rows]


@app.get("/api/v1/market/indices")
async def indices():
    return await instruments(Instrument.exchange == "INDEX")


@app.get("/api/v1/market/watchlist")
async def watchlist():
    return await instruments(Instrument.exchange != "INDEX")


@app.get("/api/v1/market/candles/{symbol}")
async def candles(symbol: str, tf: Literal["1D", "1W", "1M", "3M", "1Y"] = "1D"):
    async with Session() as db:
        rows = await db.scalars(select(Candle).where(
            Candle.symbol == symbol, Candle.timeframe == tf).order_by(Candle.timestamp))
        return [{"time": int(c.timestamp.timestamp()), "open": money(c.open),
                 "high": money(c.high), "low": money(c.low), "close": money(c.close),
                 "volume": c.volume} for c in rows]


@app.get("/api/v1/orderbook/{symbol}")
async def orderbook(symbol: str, tick: float = 0.01, depth: int = 15):
    if not 0.01 <= tick <= 100 or not 1 <= depth <= 100:
        raise HTTPException(422, "tick or depth out of range")
    return service.book_snapshot(symbol, depth, round(tick * 100))


@app.post("/api/v1/orders", status_code=201)
async def create_order(body: NewOrder):
    async with Session() as db:
        account = await trader(db)
    price = None if body.price is None else int(body.price * 100)
    try:
        order = await service.place_order(
            account.id, body.symbol, body.side, body.type, body.quantity, price)
    except service.Rejected as e:
        raise HTTPException(400, str(e))
    return order_out(order)


@app.delete("/api/v1/orders/{order_id}")
async def delete_order(order_id: str):
    async with Session() as db:
        account = await trader(db)
    if not await service.cancel_order(account.id, order_id):
        raise HTTPException(404, "No open order with that ID")
    return {"cancelled": order_id}


@app.delete("/api/v1/orders")
async def delete_all_orders():
    async with Session() as db:
        account = await trader(db)
        ids = list(await db.scalars(select(Order.order_id).where(
            Order.account_id == account.id, Order.status.in_(service.OPEN))))
    return {"cancelled": [i for i in ids if await service.cancel_order(account.id, i)]}


@app.get("/api/v1/orders")
async def list_orders(status: str | None = None, side: str | None = None, q: str | None = None):
    async with Session() as db:
        account = await trader(db)
        query = select(Order).where(Order.account_id == account.id)
        if status:
            query = query.where(Order.status == status)
        if side:
            query = query.where(Order.side == side)
        if q:
            query = query.where(or_(Order.symbol.icontains(q), Order.order_id.icontains(q)))
        rows = await db.scalars(query.order_by(Order.created_at.desc()).limit(500))
        return [order_out(o) for o in rows]


async def my_trades(range: str | None, side: str | None, q: str | None, day: date | None):
    async with Session() as db:
        account = await trader(db)
        query = select(Trade, Order.side).join(Order, or_(
            Order.order_id == Trade.buy_order_id, Order.order_id == Trade.sell_order_id
        )).where(Order.account_id == account.id)
        today = datetime.combine(service.now().date(), time(), timezone.utc)
        starts = {"today": today, "7d": today - timedelta(days=6),
                  "30d": today - timedelta(days=29), "ytd": today.replace(month=1, day=1)}
        if range:
            if range.lower() not in starts:
                raise HTTPException(422, "range must be today, 7d, 30d or ytd")
            query = query.where(Trade.executed_at >= starts[range.lower()])
        if day:
            start = datetime.combine(day, time(), timezone.utc)
            query = query.where(Trade.executed_at >= start,
                                Trade.executed_at < start + timedelta(days=1))
        if side:
            query = query.where(Order.side == side)
        if q:
            query = query.where(or_(Trade.symbol.icontains(q), Trade.trade_id.icontains(q)))
        rows = await db.execute(query.order_by(Trade.executed_at.desc()).limit(5000))
        return [{"trade_id": t.trade_id, "executed_at": t.executed_at.isoformat(),
                 "symbol": t.symbol, "side": my_side, "quantity": t.quantity,
                 "price": money(t.execution_price), "total_value": money(t.total_value),
                 "fee": money(t.fee), "venue": t.venue} for t, my_side in rows]


@app.get("/api/v1/trades")
async def trades(range: str | None = None, side: str | None = None, q: str | None = None,
                 date: date | None = None):
    return await my_trades(range, side, q, date)


@app.get("/api/v1/trades/export")
async def export_trades(range: str | None = None, side: str | None = None,
                        q: str | None = None, date: date | None = None):
    rows = await my_trades(range, side, q, date)
    out = io.StringIO()
    writer = csv.DictWriter(out, fieldnames=[
        "trade_id", "executed_at", "symbol", "side", "quantity",
        "price", "total_value", "fee", "venue"])
    writer.writeheader()
    writer.writerows(rows)
    return Response(out.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": "attachment; filename=trades.csv"})


@app.get("/api/v1/portfolio")
async def portfolio():
    """All totals are in USD. The curve assumes today's holdings on past days."""
    async with Session() as db:
        account = await trader(db)
        rows = (await db.execute(select(Position, Instrument).join(
            Instrument, Instrument.symbol == Position.symbol).where(
            Position.account_id == account.id, Position.quantity > 0))).all()

        holdings, history = [], {}
        for p, i in rows:
            value = service.to_usd(p.quantity * i.last_price, i.currency)
            paid = service.to_usd(p.quantity * p.avg_cost, i.currency)
            day = service.to_usd(p.quantity * (i.last_price - i.open_price), i.currency)
            holdings.append({"symbol": p.symbol, "quantity": p.quantity, "currency": i.currency,
                             "avg_cost": money(p.avg_cost), "price": money(i.last_price),
                             "market_value": value, "unrealized_pnl": value - paid,
                             "day_pnl": day})
            for c in await db.scalars(select(Candle).where(
                    Candle.symbol == p.symbol, Candle.timeframe == "1M")):
                d = c.timestamp.date().isoformat()
                history[d] = history.get(d, 0) + service.to_usd(p.quantity * c.close, i.currency)

    invested = sum(h["market_value"] for h in holdings)
    total = invested + account.cash_balance
    day_pnl = sum(h["day_pnl"] for h in holdings)
    unrealized = sum(h["unrealized_pnl"] for h in holdings)
    for h in holdings:
        h["weight_pct"] = round(h["market_value"] / total * 100, 1)
        for key in ("market_value", "unrealized_pnl", "day_pnl"):
            h[key] = money(h[key])

    curve = [{"date": d, "value": money(v + account.cash_balance)}
             for d, v in sorted(history.items())]
    return {
        "total_value": money(total), "cash": money(account.cash_balance),
        "available_cash": money(account.cash_balance - account.reserved_cash),
        "invested_value": money(invested), "unrealized_pnl": money(unrealized),
        "day_pnl": money(day_pnl), "holdings": holdings, "equity_curve": curve,
        "daily_pnl": [{"date": b["date"], "value": round(b["value"] - a["value"], 2)}
                      for a, b in zip(curve, curve[1:])],
    }


@app.get("/healthz")
async def healthz():
    return {"ok": True}


# In production the same server also serves the built React app. Keep this last.
STATIC_DIR = os.getenv("STATIC_DIR")
if STATIC_DIR:
    app.mount("/assets", StaticFiles(directory=f"{STATIC_DIR}/assets"))

    @app.get("/{path:path}")
    async def spa(path: str):
        if path.startswith(("api/", "ws/")):
            raise HTTPException(404)
        return FileResponse(f"{STATIC_DIR}/index.html")
