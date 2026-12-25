import asyncio
import json

import websockets


async def main():
    async with websockets.connect("ws://localhost:8000/ws/stream") as ws:
        for channel in ("orderbook:AAPL", "trades:AAPL", "tickers"):
            await ws.send(json.dumps({"action": "subscribe", "channel": channel}))
        for _ in range(15):
            msg = json.loads(await asyncio.wait_for(ws.recv(), 20))
            print(msg["channel"], str(msg["data"])[:100])


asyncio.run(main())
