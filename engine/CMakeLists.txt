cmake_minimum_required(VERSION 3.18)
project(apex_engine LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(pybind11 CONFIG REQUIRED)
pybind11_add_module(apex_engine src/order_book.cpp src/bindings.cpp)
target_include_directories(apex_engine PRIVATE include)
install(TARGETS apex_engine DESTINATION .)
