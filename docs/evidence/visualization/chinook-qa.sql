-- PostgreSQL Chinook. Each statement is independent.
-- Case 21 is an intentional synthetic anomaly control.

-- 01 column
-- Tổng giá trị hóa đơn theo 5 quốc gia thanh toán được chọn là bao nhiêu?
SELECT
  billing_country AS category,
  SUM(total) AS revenue
FROM invoice
WHERE
  billing_country IN ('Canada', 'France', 'India', 'USA', 'United Kingdom')
GROUP BY
  billing_country
ORDER BY
  2 DESC;

-- 02 line
-- Doanh số mỗi tháng từ năm 2024 thay đổi như thế nào?
SELECT
  CAST(DATE_TRUNC('MONTH', invoice_date) AS DATE) AS period,
  SUM(total) AS revenue,
  COUNT(*) AS invoices
FROM invoice
WHERE
  invoice_date >= '2024-01-01'
GROUP BY
  1
ORDER BY
  1;

-- 03 pie
-- Tỷ trọng tổng hóa đơn của mỗi quốc gia trong 5 quốc gia được chọn?
SELECT
  billing_country AS category,
  SUM(total) AS revenue
FROM invoice
WHERE
  billing_country IN ('Canada', 'France', 'India', 'USA', 'United Kingdom')
GROUP BY
  billing_country
ORDER BY
  2 DESC;

-- 04 donut
-- Tỷ trọng đó hiển thị dạng vành khuyên như thế nào?
SELECT
  billing_country AS category,
  SUM(total) AS revenue
FROM invoice
WHERE
  billing_country IN ('Canada', 'France', 'India', 'USA', 'United Kingdom')
GROUP BY
  billing_country
ORDER BY
  2 DESC;

-- 05 area
-- Diễn biến doanh số tháng từ năm 2024 nếu đọc theo diện tích?
SELECT
  CAST(DATE_TRUNC('MONTH', invoice_date) AS DATE) AS period,
  SUM(total) AS revenue,
  COUNT(*) AS invoices
FROM invoice
WHERE
  invoice_date >= '2024-01-01'
GROUP BY
  1
ORDER BY
  1;

-- 06 number
-- Tổng tiền và số hóa đơn của toàn bộ Chinook?
SELECT
  SUM(total) AS revenue,
  COUNT(*) AS invoices
FROM invoice;

-- 07 grouped-bar
-- So sánh doanh số Canada, Pháp và Mỹ theo năm.
SELECT
  CAST(DATE_TRUNC('YEAR', invoice_date) AS DATE) AS period,
  billing_country AS category,
  SUM(total) AS revenue
FROM invoice
WHERE
  billing_country IN ('Canada', 'France', 'USA')
GROUP BY
  1,
  2
ORDER BY
  1,
  2;

-- 08 stacked-bar
-- Ba quốc gia trên đóng góp bao nhiêu vào tổng được quan sát mỗi năm?
SELECT
  CAST(DATE_TRUNC('YEAR', invoice_date) AS DATE) AS period,
  billing_country AS category,
  SUM(total) AS revenue
FROM invoice
WHERE
  billing_country IN ('Canada', 'France', 'USA')
GROUP BY
  1,
  2
ORDER BY
  1,
  2;

-- 09 scatter
-- Thời lượng và kích thước file trung bình theo thể loại tương quan ra sao?
SELECT
  g.name AS category,
  AVG(t.milliseconds) AS duration,
  AVG(t.bytes) AS bytes,
  COUNT(*) AS tracks
FROM track AS t
JOIN genre AS g
  USING (genre_id)
GROUP BY
  1
ORDER BY
  4 DESC;

-- 10 histogram
-- Giá trị một hóa đơn phân bố trong những khoảng nào?
SELECT
  total AS revenue
FROM invoice;

-- 11 heatmap
-- Tháng nào và thứ mấy trong tuần ghi nhận giá trị hóa đơn cao?
SELECT
  CAST(EXTRACT(MONTH FROM invoice_date) AS TEXT) AS period,
  CAST(EXTRACT(DOW FROM invoice_date) AS TEXT) AS category,
  SUM(total) AS revenue
FROM invoice
GROUP BY
  1,
  2
ORDER BY
  1,
  2;

-- 12 bubble
-- Mối liên hệ giữa thời lượng, dung lượng trung bình và số bài theo thể loại?
SELECT
  g.name AS category,
  AVG(t.milliseconds) AS duration,
  AVG(t.bytes) AS bytes,
  COUNT(*) AS tracks
FROM track AS t
JOIN genre AS g
  USING (genre_id)
GROUP BY
  1
ORDER BY
  4 DESC;

-- 13 combo
-- Doanh số và số hóa đơn thay đổi thế nào trên cùng trục tháng?
SELECT
  CAST(DATE_TRUNC('MONTH', invoice_date) AS DATE) AS period,
  SUM(total) AS revenue,
  COUNT(*) AS invoices
FROM invoice
WHERE
  invoice_date >= '2024-01-01'
GROUP BY
  1
ORDER BY
  1;

-- 14 treemap
-- Số track theo nhóm thể loại và loại media phân bổ như thế nào?
SELECT
  g.name AS category,
  m.name AS media,
  COUNT(*) AS tracks
FROM track AS t
JOIN genre AS g
  USING (genre_id)
JOIN media_type AS m
  USING (media_type_id)
WHERE
  t.genre_id IN (1, 2, 3, 4, 5)
GROUP BY
  1,
  2
ORDER BY
  3 DESC;

-- 15 waterfall
-- Các tháng làm tăng hoặc giảm doanh số bao nhiêu so với tháng liền trước?
SELECT
  CAST(period AS TEXT) AS category,
  revenue - COALESCE(LAG(revenue) OVER (ORDER BY period), 0) AS change,
  ROW_NUMBER() OVER (ORDER BY period) AS stage_order
FROM (
  SELECT
    CAST(DATE_TRUNC('MONTH', invoice_date) AS DATE) AS period,
    SUM(total) AS revenue,
    COUNT(*) AS invoices
  FROM invoice
  WHERE
    invoice_date >= '2024-01-01'
  GROUP BY
    1
  ORDER BY
    1
) AS s;

-- 16 pareto
-- Những quốc gia nào đóng góp khoảng 80% tổng doanh số trong nhóm đã chọn?
SELECT
  billing_country AS category,
  SUM(total) AS revenue
FROM invoice
WHERE
  billing_country IN ('Canada', 'France', 'India', 'USA', 'United Kingdom')
GROUP BY
  billing_country
ORDER BY
  2 DESC;

-- 17 box
-- Phân phối, trung vị và điểm xa của giá trị hóa đơn theo quốc gia?
SELECT
  billing_country AS category,
  total AS revenue
FROM invoice
WHERE
  billing_country IN ('Canada', 'France', 'USA')
ORDER BY
  1;

-- 18 funnel
-- Còn bao nhiêu khách đạt ngưỡng 1, 3, 5 và 8 lần mua?
WITH n AS (
  SELECT
    customer_id,
    COUNT(*) AS invoices
  FROM invoice
  GROUP BY
    1
)
SELECT
  steps.category,
  steps.stage_order,
  COUNT(*) FILTER(WHERE
    n.invoices >= steps.min_invoices) AS buyers
FROM n
CROSS JOIN (VALUES
  ('First purchase', 1, 1),
  ('Three purchases', 2, 3),
  ('Five purchases', 3, 5),
  ('Eight purchases', 4, 8)) AS steps(category, stage_order, min_invoices)
GROUP BY
  1,
  2
ORDER BY
  2;

-- 19 bump
-- Thứ hạng doanh thu ba quốc gia thay đổi thế nào qua các năm?
SELECT
  CAST(DATE_TRUNC('YEAR', invoice_date) AS DATE) AS period,
  billing_country AS category,
  SUM(total) AS revenue
FROM invoice
WHERE
  billing_country IN ('Canada', 'France', 'USA')
GROUP BY
  1,
  2
ORDER BY
  1,
  2;

-- 20 candlestick
-- Giá trị hóa đơn đầu, cuối, lớn nhất và nhỏ nhất theo tháng năm 2025?
SELECT
  CAST(DATE_TRUNC('MONTH', invoice_date) AS DATE) AS period,
  (
    ARRAY_AGG(total ORDER BY invoice_date, invoice_id)
  )[1] AS open,
  MAX(total) AS high,
  MIN(total) AS low,
  (
    ARRAY_AGG(total ORDER BY invoice_date DESC, invoice_id DESC)
  )[1] AS close
FROM invoice
WHERE
  invoice_date >= '2025-01-01'
GROUP BY
  1
ORDER BY
  1;

-- 21 anomaly
-- Ngày nào trong chuỗi kiểm thử có mức cao khác thường theo median/MAD?
SELECT
  CAST('2025-01-01' AS DATE) + i AS period,
  amount AS revenue
FROM (VALUES
  (0, 10),
  (1, 11),
  (2, 9),
  (3, 10),
  (4, 17),
  (5, 12),
  (6, 75),
  (7, 12),
  (8, 13),
  (9, 9)) AS t(i, amount);

-- 22 calendar
-- Những ngày có giao dịch trong năm 2025 tập trung ở thời điểm nào?
SELECT
  CAST(invoice_date AS DATE) AS period,
  SUM(total) AS revenue
FROM invoice
WHERE
  invoice_date >= '2025-01-01'
GROUP BY
  1
ORDER BY
  1;
