#include "engine.hpp"
#include <pybind11/pybind11.h>
#include <pybind11/stl.h>

namespace py = pybind11;

PYBIND11_MODULE(apex_engine, m) {
    py::enum_<Side>(m, "Side").value("BUY", Side::Buy).value("SELL", Side::Sell);
    py::enum_<OrderType>(m, "OrderType")
        .value("LIMIT", OrderType::Limit)
        .value("MARKET", OrderType::Market);
    py::enum_<Status>(m, "Status")
        .value("OPEN", Status::Open)
        .value("PARTIALLY_FILLED", Status::PartiallyFilled)
        .value("FILLED", Status::Filled)
        .value("CANCELLED", Status::Cancelled);

    py::class_<Trade>(m, "Trade")
        .def_readonly("buy_order_id", &Trade::buy_order_id)
        .def_readonly("sell_order_id", &Trade::sell_order_id)
        .def_readonly("price", &Trade::price)
        .def_readonly("quantity", &Trade::quantity);
    py::class_<ExecutionResult>(m, "ExecutionResult")
        .def_readonly("order_id", &ExecutionResult::order_id)
        .def_readonly("status", &ExecutionResult::status)
        .def_readonly("remaining_qty", &ExecutionResult::remaining_qty)
        .def_readonly("trades", &ExecutionResult::trades)
        .def_readonly("match_latency_us", &ExecutionResult::match_latency_us)
        .def_readonly("sequence_id", &ExecutionResult::sequence_id);
    py::class_<L2Level>(m, "L2Level")
        .def_readonly("price", &L2Level::price)
        .def_readonly("qty", &L2Level::qty)
        .def_readonly("order_count", &L2Level::order_count)
        .def_readonly("cumulative_qty", &L2Level::cumulative_qty);
    py::class_<L2Snapshot>(m, "L2Snapshot")
        .def_readonly("bids", &L2Snapshot::bids)
        .def_readonly("asks", &L2Snapshot::asks);
    py::class_<Stats>(m, "Stats")
        .def_readonly("best_bid", &Stats::best_bid)
        .def_readonly("best_ask", &Stats::best_ask)
        .def_readonly("spread", &Stats::spread)
        .def_readonly("mid_price", &Stats::mid_price)
        .def_readonly("sequence_id", &Stats::sequence_id);

    py::class_<MatchingEngine>(m, "MatchingEngine")
        .def(py::init<>())
        .def("submit_order", &MatchingEngine::submit_order, py::arg("order_id"),
             py::arg("user_id"), py::arg("symbol"), py::arg("side"), py::arg("type"),
             py::arg("price"), py::arg("quantity"))
        .def("cancel_order", &MatchingEngine::cancel_order, py::arg("symbol"),
             py::arg("order_id"))
        .def("get_order_book", &MatchingEngine::get_order_book, py::arg("symbol"),
             py::arg("depth") = 15, py::arg("tick") = 1)
        .def("get_stats", &MatchingEngine::get_stats, py::arg("symbol"));
}
