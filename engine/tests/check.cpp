#include "order.hpp"
#include <iostream>

int main() {
    Order o{"ORD-1", "TRADER-04", "AAPL", Side::Buy,
            OrderType::Limit, 23410, 100, 100, 0};
    std::cout << o.symbol << " " << o.quantity << " @ " << o.price << "\n";
}