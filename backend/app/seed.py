"""Creates the tables and fills them. Run: python -m app.seed"""
import asyncio
import random
from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from .db import Session, engine
from .models import Account, Base, Candle, Instrument, Position


def cents(x: float) -> int:
    return round(x * 100)


# symbol, name, exchange, currency, last price, % change
INSTRUMENTS = [
    ("NVDA", "NVIDIA Corp.", "NASDAQ", "USD", 138.45, 2.14),
    ("AAPL", "Apple Inc.", "NASDAQ", "USD", 234.10, 1.18),
    ("MSFT", "Microsoft Corp.", "NASDAQ", "USD", 438.12, -0.50),
    ("AMZN", "Amazon.com", "NASDAQ", "USD", 224.80, 0.84),
    ("GOOGL", "Alphabet Inc.", "NASDAQ", "USD", 194.25, -0.32),
    ("META", "Meta Platforms", "NASDAQ", "USD", 602.40, 1.42),
    ("TSLA", "Tesla Inc.", "NASDAQ", "USD", 421.65, -1.15),
    ("RELIANCE", "Reliance Ind.", "NSE", "INR", 1248.60, 1.15),
    ("TCS", "Tata Consultancy", "NSE", "INR", 4162.30, -0.44),
    ("HDFCBANK", "HDFC Bank Ltd.", "NSE", "INR", 1794.55, 1.25),
    ("NIFTY 50", "NIFTY 50", "INDEX", "INR", 24812.40, 0.58),
    ("SENSEX", "SENSEX", "INDEX", "INR", 81420.15, 0.51),
    ("NASDAQ", "NASDAQ", "INDEX", "USD", 19642.80, -0.43),
    ("S&P 500", "S&P 500", "INDEX", "USD", 6048.25, 0.31),
]

# symbol, quantity, average cost
POSITIONS = [("NVDA", 3041, 112.40), ("AAPL", 1400, 198.60),
             ("MSFT", 629, 382.15), ("RELIANCE", 13050, 1092.00)]

TIMEFRAMES = {"1D": timedelta(minutes=30), "1W": timedelta(hours=4),
              "1M": timedelta(days=1), "3M": timedelta(days=1), "1Y": timedelta(weeks=1)}
COUNTS = {"1D": 14, "1W": 42, "1M": 30, "3M": 90, "1Y": 52}


def candles(symbol: str, last: int):
    """Made-up history that ends at the current price."""
    rng = random.Random(symbol)
    now = datetime.now(timezone.utc).replace(second=0, microsecond=0)
    for timeframe, step in TIMEFRAMES.items():
        close = last
        for i in range(COUNTS[timeframe]):  # build backwards from today
            open_ = round(close * (1 + rng.uniform(-0.006, 0.006)))
            yield Candle(symbol=symbol, timeframe=timeframe, timestamp=now - step * i,
                         open=open_, close=close,
                         high=round(max(open_, close) * 1.002),
                         low=round(min(open_, close) * 0.998),
                         volume=rng.randint(100_000, 900_000))
            close = open_


async def main():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with Session.begin() as db:
        if await db.scalar(select(Account).limit(1)):
            print("Already seeded")
        else:
            account = Account(trader_code="TRADER-04", cash_balance=cents(264012))
            db.add(account)
            for symbol, name, exchange, currency, price, change in INSTRUMENTS:
                last = cents(price)
                open_ = cents(price / (1 + change / 100))
                db.add(Instrument(symbol=symbol, name=name, exchange=exchange,
                                  currency=currency, last_price=last, open_price=open_,
                                  high_24h=max(open_, last), low_24h=min(open_, last),
                                  vwap=(open_ + last) // 2))
            await db.flush()
            for symbol, qty, cost in POSITIONS:
                db.add(Position(account_id=account.id, symbol=symbol,
                                quantity=qty, avg_cost=cents(cost)))
            for symbol, *_, price, _change in INSTRUMENTS:
                db.add_all(candles(symbol, cents(price)))
            print("Seeded")
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
