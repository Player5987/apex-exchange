#pragma once
#include "order_book.hpp"
#include <chrono>
#include <optional>
#include <stdexcept>

struct ExecutionResult {
    std::string order_id;
    Status status;
    std::int64_t remaining_qty;
    std::vector<Trade> trades;
    double match_latency_us;
    std::uint64_t sequence_id;
};

struct L2Level {
    std::int64_t price, qty, order_count, cumulative_qty;
};

struct L2Snapshot {
    std::vector<L2Level> bids, asks;
};

struct Stats {
    std::optional<std::int64_t> best_bid, best_ask, spread;
    std::optional<double> mid_price;
    std::uint64_t sequence_id;
};

// Holds one OrderBook per symbol. All prices are in cents/paise.
class MatchingEngine {
public:
    ExecutionResult submit_order(const std::string& order_id, const std::string& user_id,
                                 const std::string& symbol, Side side, OrderType type,
                                 std::int64_t price, std::int64_t quantity) {
        using clock = std::chrono::steady_clock;
        const auto now = std::chrono::system_clock::now().time_since_epoch();
        Order order{order_id, user_id, symbol, side, type, price, quantity, quantity,
                    std::chrono::duration_cast<std::chrono::nanoseconds>(now).count()};

        const auto start = clock::now();
        auto trades = books_[symbol].submit(order);
        const std::chrono::duration<double, std::micro> took = clock::now() - start;

        return {order_id, order.status, order.remaining_qty, std::move(trades),
                took.count(), ++sequence_};
    }

    bool cancel_order(const std::string& symbol, const std::string& order_id) {
        auto it = books_.find(symbol);
        if (it == books_.end() || !it->second.cancel(order_id)) return false;
        ++sequence_;
        return true;
    }

    L2Snapshot get_order_book(const std::string& symbol, std::size_t depth,
                              std::int64_t tick) const {
        if (tick <= 0) throw std::invalid_argument("tick must be positive");
        L2Snapshot snap;
        auto it = books_.find(symbol);
        if (it != books_.end()) {
            snap.bids = group(it->second, Side::Buy, depth, tick);
            snap.asks = group(it->second, Side::Sell, depth, tick);
        }
        return snap;
    }

    Stats get_stats(const std::string& symbol) const {
        Stats s{{}, {}, {}, {}, sequence_};
        auto it = books_.find(symbol);
        if (it == books_.end()) return s;
        const auto bid = it->second.depth(Side::Buy, 1);
        const auto ask = it->second.depth(Side::Sell, 1);
        if (!bid.empty()) s.best_bid = bid[0].price;
        if (!ask.empty()) s.best_ask = ask[0].price;
        if (s.best_bid && s.best_ask) {
            s.spread = *s.best_ask - *s.best_bid;
            s.mid_price = (*s.best_ask + *s.best_bid) / 2.0;
        }
        return s;
    }

private:
    // Merges price levels into buckets of size `tick`.
    static std::vector<L2Level> group(const OrderBook& book, Side side,
                                      std::size_t depth, std::int64_t tick) {
        std::vector<L2Level> out;
        std::int64_t total = 0;
        for (const Level& l : book.depth(side, static_cast<std::size_t>(-1))) {
            // Bids round down, asks round up.
            const auto price = side == Side::Buy
                                   ? l.price / tick * tick
                                   : (l.price + tick - 1) / tick * tick;
            if (out.empty() || out.back().price != price) {
                if (out.size() == depth) break;
                out.push_back({price, 0, 0, 0});
            }
            total += l.quantity;
            out.back().qty += l.quantity;
            out.back().order_count += l.order_count;
            out.back().cumulative_qty = total;
        }
        return out;
    }

    std::unordered_map<std::string, OrderBook> books_;
    std::uint64_t sequence_ = 0;
};
