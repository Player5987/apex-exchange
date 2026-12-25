#pragma once
#include "order.hpp"
#include <functional>
#include <list>
#include <map>
#include <unordered_map>
#include <vector>

struct Trade {
    std::string buy_order_id, sell_order_id;
    std::int64_t price, quantity;
};

struct Level {
    std::int64_t price, quantity, order_count;
};

// One OrderBook per symbol.
class OrderBook {
public:
    // Matches the order, updates it, and returns the trades made.
    std::vector<Trade> submit(Order& order);
    bool cancel(const std::string& order_id);
    // Best levels first for the chosen side.
    std::vector<Level> depth(Side side, std::size_t max_levels) const;

private:
    using Queue = std::list<Order>;  // oldest order at the front
    struct Location {
        Side side;
        std::int64_t price;
        Queue::iterator it;
    };

    std::map<std::int64_t, Queue, std::greater<std::int64_t>> bids_;  // highest first
    std::map<std::int64_t, Queue> asks_;                              // lowest first
    std::unordered_map<std::string, Location> index_;  // order_id -> where it rests

    template <class Book>
    void match(Order& incoming, Book& opposite, std::vector<Trade>& trades);
    template <class Book>
    void rest(const Order& order, Book& own);
};