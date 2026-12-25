#pragma once
#include <cstdint>
#include <string>

enum class Side { Buy, Sell };
enum class OrderType { Limit, Market };
enum class Status { Open, PartiallyFilled, Filled, Cancelled };

struct Order {
    std::string order_id, user_id, symbol;
    Side side;
    OrderType type;
    std::int64_t price;   // cents/paise: 234.10 -> 23410
    std::int64_t quantity;
    std::int64_t remaining_qty;
    std::int64_t timestamp_ns;
    Status status = Status::Open;
};