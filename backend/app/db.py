import os
from urllib.parse import urlsplit, urlunsplit

from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine


def async_url(url: str) -> tuple[str, dict]:
    """Turn a hosted postgresql://...?sslmode=require URL into what asyncpg accepts."""
    parts = urlsplit(url)
    args = {"ssl": True} if "sslmode=require" in parts.query else {}
    return urlunsplit(("postgresql+asyncpg", parts.netloc, parts.path, "", "")), args


DATABASE_URL, CONNECT_ARGS = async_url(
    os.getenv("DATABASE_URL", "postgresql://apex:apex@localhost:5432/apex"))

engine = create_async_engine(DATABASE_URL, connect_args=CONNECT_ARGS, pool_pre_ping=True)
Session = async_sessionmaker(engine, expire_on_commit=False)
