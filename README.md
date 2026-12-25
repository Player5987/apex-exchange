# Apex Exchange

A simulated stock exchange with its own C++20 price-time priority matching engine.
No real money or market data: prices come from a liquidity bot.

## Stack
C++20 and pybind11, FastAPI, PostgreSQL, Redis, WebSockets, React, TypeScript, Tailwind.

## Order flow
Browser -> FastAPI -> balance check -> C++ engine -> PostgreSQL -> Redis -> WebSocket -> browser

## Run
    docker compose up --build
Then open http://localhost:8000

## Limitations
- One shared demo user and no login.
- One server process, because the order book is in memory.
- Chart history and index values are made up.
- Fixed exchange rate for rupee stocks.
