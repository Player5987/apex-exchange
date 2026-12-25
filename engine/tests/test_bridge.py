import apex_engine as ae

engine = ae.MatchingEngine()
engine.submit_order("S1", "BOT", "AAPL", ae.Side.SELL, ae.OrderType.LIMIT, 23412, 50)
engine.submit_order("B1", "BOT", "AAPL", ae.Side.BUY, ae.OrderType.LIMIT, 23408, 30)

stats = engine.get_stats("AAPL")
assert (stats.best_bid, stats.best_ask, stats.spread) == (23408, 23412, 4)

result = engine.submit_order("B2", "TRADER-04", "AAPL", ae.Side.BUY, ae.OrderType.MARKET, 0, 20)
assert result.status == ae.Status.FILLED
assert result.trades[0].price == 23412

book = engine.get_order_book("AAPL", tick=5)
assert (book.bids[0].price, book.asks[0].price) == (23405, 23415)
assert book.asks[0].qty == 30

assert engine.cancel_order("AAPL", "B1")
assert not engine.cancel_order("AAPL", "B1")
print("Bridge works")
