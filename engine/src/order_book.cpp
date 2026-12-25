#include "order_book.hpp"
#include <algorithm>
#include <stdexcept>

template <class Book>
void OrderBook::match(Order& in, Book& opposite, std::vector<Trade>& trades) {
    while (in.remaining_qty > 0 && !opposite.empty()) {
        auto level = opposite.begin();  // best price
        const std::int64_t price = level->first;

        // A limit order stops when the best price is worse than its limit.
        if (in.type == OrderType::Limit) {
            if (in.side == Side::Buy && price > in.price) break;
            if (in.side == Side::Sell && price < in.price) break;
        }

        Queue& queue = level->second;
        while (in.remaining_qty > 0 && !queue.empty()) {
            Order& resting = queue.front();
            const auto qty = std::min(in.remaining_qty, resting.remaining_qty);
            in.remaining_qty -= qty;
            resting.remaining_qty -= qty;

            const bool buying = in.side == Side::Buy;
            trades.push_back({buying ? in.order_id : resting.order_id,
                              buying ? resting.order_id : in.order_id,
                              price,  // the resting order sets the price
                              qty});

            if (resting.remaining_qty == 0) {
                index_.erase(resting.order_id);
                queue.pop_front();
            } else {
                resting.status = Status::PartiallyFilled;
            }
        }
        if (queue.empty()) opposite.erase(level);
    }
}

template <class Book>
void OrderBook::rest(const Order& order, Book& own) {
    Queue& queue = own[order.price];
    queue.push_back(order);
    index_[order.order_id] = {order.side, order.price, std::prev(queue.end())};
}

std::vector<Trade> OrderBook::submit(Order& order) {
    if (order.quantity <= 0) throw std::invalid_argument("quantity must be positive");
    if (order.type == OrderType::Limit && order.price <= 0)
        throw std::invalid_argument("limit price must be positive");
    if (index_.count(order.order_id)) throw std::invalid_argument("duplicate order_id");

    order.remaining_qty = order.quantity;
    order.status = Status::Open;
    std::vector<Trade> trades;

    if (order.side == Side::Buy) match(order, asks_, trades);
    else match(order, bids_, trades);

    if (order.remaining_qty == 0) {
        order.status = Status::Filled;
    } else if (order.type == OrderType::Market) {
        order.status = Status::Cancelled;  // leftover never rests
    } else {
        if (order.remaining_qty < order.quantity) order.status = Status::PartiallyFilled;
        if (order.side == Side::Buy) rest(order, bids_);
        else rest(order, asks_);
    }
    return trades;
}

bool OrderBook::cancel(const std::string& order_id) {
    auto found = index_.find(order_id);
    if (found == index_.end()) return false;
    const Location loc = found->second;

    auto remove = [&](auto& book) {
        auto level = book.find(loc.price);
        level->second.erase(loc.it);
        if (level->second.empty()) book.erase(level);
    };
    if (loc.side == Side::Buy) remove(bids_);
    else remove(asks_);

    index_.erase(found);
    return true;
}

std::vector<Level> OrderBook::depth(Side side, std::size_t max_levels) const {
    std::vector<Level> out;
    auto collect = [&](const auto& book) {
        for (const auto& [price, queue] : book) {
            if (out.size() == max_levels) break;
            Level level{price, 0, 0};
            for (const auto& o : queue) {
                level.quantity += o.remaining_qty;
                ++level.order_count;
            }
            out.push_back(level);
        }
    };
    if (side == Side::Buy) collect(bids_);
    else collect(asks_);
    return out;
}