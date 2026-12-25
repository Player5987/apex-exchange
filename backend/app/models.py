"""All money columns are whole cents (USD) or paise (INR)."""
from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, func
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    type_annotation_map = {int: BigInteger, datetime: DateTime(timezone=True)}


class Account(Base):
    __tablename__ = "accounts"
    id: Mapped[int] = mapped_column(primary_key=True)
    trader_code: Mapped[str] = mapped_column(unique=True)
    cash_balance: Mapped[int]
    reserved_cash: Mapped[int] = mapped_column(default=0)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class Instrument(Base):
    __tablename__ = "instruments"
    symbol: Mapped[str] = mapped_column(primary_key=True)
    name: Mapped[str]
    exchange: Mapped[str]
    currency: Mapped[str]
    last_price: Mapped[int]
    open_price: Mapped[int]
    high_24h: Mapped[int]
    low_24h: Mapped[int]
    volume_24h: Mapped[int] = mapped_column(default=0)
    vwap: Mapped[int]


class Order(Base):
    __tablename__ = "orders"
    order_id: Mapped[str] = mapped_column(primary_key=True)
    account_id: Mapped[int] = mapped_column(ForeignKey("accounts.id"), index=True)
    symbol: Mapped[str] = mapped_column(ForeignKey("instruments.symbol"))
    side: Mapped[str]
    order_type: Mapped[str]
    quantity: Mapped[int]
    executed_qty: Mapped[int] = mapped_column(default=0)
    remaining_qty: Mapped[int]
    limit_price: Mapped[int | None] = mapped_column(BigInteger)
    status: Mapped[str] = mapped_column(index=True)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(server_default=func.now(), onupdate=func.now())


class Trade(Base):
    __tablename__ = "trades"
    trade_id: Mapped[str] = mapped_column(primary_key=True)
    buy_order_id: Mapped[str]
    sell_order_id: Mapped[str]
    symbol: Mapped[str] = mapped_column(ForeignKey("instruments.symbol"), index=True)
    side: Mapped[str]
    execution_price: Mapped[int]
    quantity: Mapped[int]
    total_value: Mapped[int]
    fee: Mapped[int]
    venue: Mapped[str] = mapped_column(default="APEX")
    executed_at: Mapped[datetime] = mapped_column(server_default=func.now(), index=True)


class Position(Base):
    __tablename__ = "positions"
    account_id: Mapped[int] = mapped_column(ForeignKey("accounts.id"), primary_key=True)
    symbol: Mapped[str] = mapped_column(ForeignKey("instruments.symbol"), primary_key=True)
    quantity: Mapped[int]
    avg_cost: Mapped[int]


class Candle(Base):
    __tablename__ = "candles"
    symbol: Mapped[str] = mapped_column(ForeignKey("instruments.symbol"), primary_key=True)
    timeframe: Mapped[str] = mapped_column(primary_key=True)
    timestamp: Mapped[datetime] = mapped_column(primary_key=True)
    open: Mapped[int]
    high: Mapped[int]
    low: Mapped[int]
    close: Mapped[int]
    volume: Mapped[int]
