"""Order handling: check funds -> match in C++ -> settle -> save.

Run only ONE server process, because the order book lives in memory.
"""
import asyncio
import uuid
from datetime import datetime, timezone

import apex_engine as ae
from sqlalchemy import select

from .db import Session
from .events import publish
from .models import Account, Instrument, Order, Position, Trade

INR_PER_USD = 83.96  # fixed demo rate
FEE_BPS = 2
OPEN = ("OPEN", "PARTIALLY_FILLED")

engine = ae.MatchingEngine()
lock = asyncio.Lock()  # one order change at a time
latency_us: dict[str, float] = {}  # last C++ match time per symbol


class Rejected(Exception):
    pass


def now() -> datetime:
    return datetime.now(timezone.utc)


def to_usd(amount: int, currency: str) -> int:
    """Cents stay cents; paise are converted to cents."""
    return amount if currency == "USD" else round(amount / INR_PER_USD)


def fee_on(value: int) -> int:
    return round(value * FEE_BPS / 10_000)


def cost(value: int, currency: str) -> int:
    """USD cents needed to buy something worth `value`, fee included."""
    return to_usd(value + fee_on(value), currency)


def send_to_engine(order: Order, qty: int):
    result = engine.submit_order(
        order.order_id, str(order.account_id), order.symbol,
        getattr(ae.Side, order.side), getattr(ae.OrderType, order.order_type),
        order.limit_price or 0, qty)
    latency_us[order.symbol] = result.match_latency_us
    return result


async def rebuild_book():
    """Put all open orders from the database back into a fresh engine."""
    global engine
    engine = ae.MatchingEngine()
    async with Session() as db:
        rows = await db.scalars(
            select(Order).where(Order.status.in_(OPEN)).order_by(Order.created_at))
        for order in rows:
            if order.remaining_qty <= 0:
               continue
            send_to_engine(order, order.remaining_qty)


async def check(db, account: Account, inst: Instrument, side: str, order_type: str,
                qty: int, price: int | None):
    own = list(await db.scalars(select(Order).where(
        Order.account_id == account.id, Order.symbol == inst.symbol,
        Order.status.in_(OPEN))))

    for other in own:  # stop an account trading with itself
        if other.side != side and (
                price is None
                or (side == "BUY" and price >= other.limit_price)
                or (side == "SELL" and price <= other.limit_price)):
            raise Rejected("Order would match your own open order")

    if side == "SELL":
        position = await db.get(Position, (account.id, inst.symbol))
        held = position.quantity if position else 0
        already_selling = sum(o.remaining_qty for o in own if o.side == "SELL")
        if qty > held - already_selling:
            raise Rejected("Not enough shares")
        return

    if order_type == "LIMIT":
        value = price * qty
    else:  # walk the sell side to price a market order
        value, left = 0, qty
        for level in engine.get_order_book(inst.symbol, 100_000, 1).asks:
            take = min(left, level.qty)
            value += take * level.price
            left -= take
            if left == 0:
                break
    if cost(value, inst.currency) > account.cash_balance - account.reserved_cash:
        raise Rejected("Not enough available cash")


async def settle(db, order: Order, inst: Instrument, qty: int, price: int):
    """Apply one fill to one side: cash, shares and order status."""
    account = await db.get(Account, order.account_id)
    position = await db.get(Position, (account.id, inst.symbol))
    if position is None:
        position = Position(account_id=account.id, symbol=inst.symbol, quantity=0, avg_cost=0)
        db.add(position)
        await db.flush()

    value = price * qty
    before = order.remaining_qty
    order.remaining_qty -= qty
    order.executed_qty += qty
    order.status = "FILLED" if order.remaining_qty == 0 else "PARTIALLY_FILLED"

    if order.side == "BUY":
        if order.order_type == "LIMIT":  # release the matching reservation
            account.reserved_cash -= (cost(order.limit_price * before, inst.currency)
                                      - cost(order.limit_price * order.remaining_qty, inst.currency))
        account.cash_balance -= cost(value, inst.currency)
        total = position.quantity + qty
        position.avg_cost = round((position.quantity * position.avg_cost + value) / total)
        position.quantity = total
    else:
        account.cash_balance += to_usd(value - fee_on(value), inst.currency)
        position.quantity -= qty


def book_snapshot(symbol: str, depth: int = 15, tick: int = 1) -> dict:
    snap = engine.get_order_book(symbol, depth, tick)

    def side(levels):
        return [{"price": l.price / 100, "qty": l.qty, "order_count": l.order_count,
                 "cumulative_qty": l.cumulative_qty} for l in levels]

    return {"symbol": symbol, "bids": side(snap.bids), "asks": side(snap.asks),
            "latency_us": latency_us.get(symbol)}


async def announce(symbol: str, orders: list[Order], trades: list[Trade]):
    await publish(f"channel:book:{symbol}", book_snapshot(symbol), f"book:{symbol}")
    for o in orders:
        await publish(f"channel:orders:{o.account_id}", {
            "order_id": o.order_id, "symbol": o.symbol, "side": o.side,
            "status": o.status, "executed_qty": o.executed_qty,
            "remaining_qty": o.remaining_qty})
    for t in trades:
        await publish(f"channel:trades:{symbol}", {
            "trade_id": t.trade_id, "price": t.execution_price / 100,
            "quantity": t.quantity, "side": t.side, "time": t.executed_at.isoformat()})
    if trades:
        last = {"symbol": symbol, "price": trades[-1].execution_price / 100}
        await publish("channel:tickers", last, f"ticker:{symbol}")


async def place_order(account_id: int, symbol: str, side: str, order_type: str,
                      qty: int, price: int | None) -> Order:
    async with lock:
        touched, made = {}, []
        try:
            async with Session.begin() as db:
                inst = await db.get(Instrument, symbol)
                if inst is None or inst.exchange == "INDEX":
                    raise Rejected("Unknown or non-tradable symbol")
                account = await db.get(Account, account_id)
                await check(db, account, inst, side, order_type, qty, price)

                stamp = now()
                order = Order(order_id=f"ORD-{uuid.uuid4().hex[:10].upper()}",
                              account_id=account_id, symbol=symbol, side=side,
                              order_type=order_type, quantity=qty, executed_qty=0,
                              remaining_qty=qty, limit_price=price, status="OPEN",
                              created_at=stamp, updated_at=stamp)
                db.add(order)
                if side == "BUY" and order_type == "LIMIT":
                    account.reserved_cash += cost(price * qty, inst.currency)
                await db.flush()

                result = send_to_engine(order, qty)
                for fill in result.trades:
                    other_id = fill.sell_order_id if side == "BUY" else fill.buy_order_id
                    other = await db.get(Order, other_id)
                    touched[other.order_id] = other
                    for o in (order, other):
                        await settle(db, o, inst, fill.quantity, fill.price)
                        o.updated_at = now()

                    value = fill.price * fill.quantity
                    trade = Trade(
                        trade_id=f"TRD-{uuid.uuid4().hex[:10].upper()}",
                        buy_order_id=fill.buy_order_id, sell_order_id=fill.sell_order_id,
                        symbol=symbol, side=side, execution_price=fill.price,
                        quantity=fill.quantity, total_value=value, fee=fee_on(value),
                        venue="APEX", executed_at=now())
                    db.add(trade)
                    made.append(trade)

                    inst.vwap = round((inst.vwap * inst.volume_24h + value)
                                      / (inst.volume_24h + fill.quantity))
                    inst.volume_24h += fill.quantity
                    inst.last_price = fill.price
                    inst.high_24h = max(inst.high_24h, fill.price)
                    inst.low_24h = min(inst.low_24h, fill.price)

                if order_type == "MARKET" and order.remaining_qty:
                    order.status = "CANCELLED"
            await announce(symbol, [order, *touched.values()], made)
            return order
        except Rejected:
            raise
        except Exception:
            await rebuild_book()  # database rolled back, so reset the engine too
            raise


async def cancel_order(account_id: int, order_id: str) -> bool:
    async with lock:
        async with Session.begin() as db:
            order = await db.get(Order, order_id)
            if order is None or order.account_id != account_id or order.status not in OPEN:
                return False
            if order.side == "BUY":
                account = await db.get(Account, account_id)
                inst = await db.get(Instrument, order.symbol)
                account.reserved_cash -= cost(order.limit_price * order.remaining_qty, inst.currency)
            order.status = "CANCELLED"
            order.updated_at = now()
        engine.cancel_order(order.symbol, order_id)
        await announce(order.symbol, [order], [])
        return True
