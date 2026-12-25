#include "order_book.hpp"
#include <cstdlib>
#include <iostream>

#define CHECK(x) \
    if (!(x)) { std::cerr << "FAILED line " << __LINE__ << ": " #x "\n"; std::exit(1); }

Order make(const std::string& id, Side side, std::int64_t price, std::int64_t qty,
           OrderType type = OrderType::Limit) {
    return {id, "U1", "AAPL", side, type, price, qty, qty, 0};
}

int main() {
    {  // full fill
        OrderBook book;
        auto s = make("S1", Side::Sell, 100, 10), b = make("B1", Side::Buy, 100, 10);
        book.submit(s);
        auto t = book.submit(b);
        CHECK(t.size() == 1 && t[0].quantity == 10);
        CHECK(b.status == Status::Filled);
        CHECK(book.depth(Side::Sell, 5).empty());
    }
    {  // partial fill, remainder rests
        OrderBook book;
        auto s = make("S1", Side::Sell, 100, 4), b = make("B1", Side::Buy, 101, 10);
        book.submit(s);
        auto t = book.submit(b);
        CHECK(t[0].price == 100);
        CHECK(b.status == Status::PartiallyFilled && b.remaining_qty == 6);
        CHECK(book.depth(Side::Buy, 5)[0].quantity == 6);
    }
    {  // market sweep
        OrderBook book;
        auto s1 = make("S1", Side::Sell, 100, 5), s2 = make("S2", Side::Sell, 102, 5);
        auto m = make("M1", Side::Buy, 0, 20, OrderType::Market);
        book.submit(s1);
        book.submit(s2);
        CHECK(book.submit(m).size() == 2);
        CHECK(m.remaining_qty == 10 && m.status == Status::Cancelled);
        CHECK(book.depth(Side::Buy, 5).empty());
    }
    {  // first in, first out
        OrderBook book;
        auto s1 = make("S1", Side::Sell, 100, 5), s2 = make("S2", Side::Sell, 100, 5);
        auto b = make("B1", Side::Buy, 100, 5);
        book.submit(s1);
        book.submit(s2);
        CHECK(book.submit(b)[0].sell_order_id == "S1");
    }
    {  // cancel
        OrderBook book;
        auto b = make("B1", Side::Buy, 100, 5);
        book.submit(b);
        CHECK(book.cancel("B1"));
        CHECK(!book.cancel("B1"));
        CHECK(book.depth(Side::Buy, 5).empty());
    }
    std::cout << "All tests passed\n";
}