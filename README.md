# Apex Exchange

A simulated stock exchange with its own C++20 order matching engine, a FastAPI backend and a live React trading terminal.

**Live demo:** https://apex-exchange-kohv.onrender.com

> Simulation only. No real money and no real market data.
> The demo sleeps when idle, so the first visit can take about a minute.
> There is no login: all visitors share one demo account.

## Features

- **Matching engine:** price-time priority (FIFO), limit and market orders, partial fills, cancellation
- **Trading Terminal:** candlestick chart, watchlist, order entry, open and executed orders
- **Order Book:** live 15-level depth, spread, mid-price, depth chart, time and sales
- **Account pages:** dashboard, order management, portfolio, trade history with CSV export
- **Live updates:** WebSocket streaming through Redis Pub/Sub
- **Liquidity bot:** quotes and trades so the market keeps moving

## Tech stack

| Layer    | Tools |
|----------|-------|
| Engine   | C++20, pybind11, CMake |
| Backend  | Python, FastAPI, SQLAlchemy (async), PostgreSQL, Redis |
| Frontend | React, TypeScript, Vite, Tailwind CSS, Zustand, Lightweight Charts, ECharts |
| Deploy   | Docker, Render, Neon |

## How an order flows

```mermaid
flowchart LR
    UI[React] -->|REST| API[FastAPI]
    API -->|check funds| DB[(PostgreSQL)]
    API -->|match| ENG[C++ engine]
    ENG -->|fills| API
    API -->|save| DB
    API -->|publish| R[(Redis)]
    R -->|WebSocket| UI
```

## Design decisions

- **Integer prices** (cents and paise) avoid floating-point rounding errors.
- **A linked list at each price level** plus an order index lets a resting order be removed without searching the queue.
- **One server process**, because the order book is held in memory.
- **Recovery:** on restart, the book is rebuilt from open orders in PostgreSQL.

## Run locally

Requires Docker.

```bash
docker compose up --build
```

Then open http://localhost:8000. API docs are at http://localhost:8000/docs.

For frontend development, keep the stack running and in another terminal:

```bash
cd frontend
npm ci
npm run dev
```

## Engine tests

```bash
g++ -std=c++20 -Wall -Wextra -Iengine/include engine/src/order_book.cpp engine/tests/test_order_book.cpp -o /tmp/test && /tmp/test
```

## Project structure

```
engine/    C++ order book, Python bindings, tests
backend/   FastAPI app, database models, WebSocket stream, bot
frontend/  React app
```

## Limitations

- No authentication; not built for real trading.
- Chart history is randomly generated and index values are static.
- Rupee stocks use a fixed exchange rate.
- The equity curve applies today's holdings to past prices.
