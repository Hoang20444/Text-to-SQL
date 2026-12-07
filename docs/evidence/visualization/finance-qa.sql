-- Historical AAPL OHLCV is supplied as the aapl table by build-cases.py.
-- Source and checksum are documented in README.md and build-cases.py.

-- 20 candlestick
-- Thân, râu và khối lượng của mỗi phiên AAPL thay đổi thế nào?
SELECT trading_day AS period, open, high, low, close, volume
FROM aapl
WHERE trading_day BETWEEN DATE '2017-01-18' AND DATE '2017-02-16'
ORDER BY trading_day;
