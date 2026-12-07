-- PostgreSQL Chinook. Each statement is independent.
-- Case 20 uses historical AAPL observations in finance-qa.sql.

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
-- Ba quốc gia đóng góp bao nhiêu vào doanh số từng tháng trong năm 2025?
SELECT
  DATE_TRUNC('month', invoice_date)::date AS period,
  COALESCE(SUM(total) FILTER (WHERE billing_country = 'USA'), 0) AS usa,
  COALESCE(SUM(total) FILTER (WHERE billing_country = 'Canada'), 0) AS canada,
  COALESCE(SUM(total) FILTER (WHERE billing_country = 'France'), 0) AS france
FROM invoice
WHERE invoice_date >= DATE '2025-01-01' AND invoice_date < DATE '2026-01-01'
GROUP BY 1
ORDER BY 1;

-- 06 number
-- Tổng tiền, số hóa đơn, số khách đã mua và giá trị hóa đơn trung bình là bao nhiêu?
SELECT
  SUM(total) AS revenue,
  COUNT(*) AS invoices,
  COUNT(DISTINCT customer_id) AS buyers,
  ROUND(AVG(total), 2) AS average_invoice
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
-- Thời lượng và dung lượng đi cùng nhau thế nào giữa các loại media?
SELECT
  t.name AS category,
  m.name AS media,
  ROUND(t.milliseconds / 1000.0, 2) AS duration,
  ROUND(t.bytes / 1000000.0, 2) AS bytes
FROM track AS t
JOIN media_type AS m USING (media_type_id)
WHERE t.track_id % 37 = 0 AND t.bytes IS NOT NULL
ORDER BY t.track_id;

-- 10 histogram
-- Giá trị một hóa đơn phân bố trong những khoảng nào?
SELECT
  total AS revenue
FROM invoice;

-- 11 heatmap
-- Tổng doanh số phân bố ra sao theo tháng và thứ trong tuần?
SELECT
  TO_CHAR(invoice_date, 'MM') AS period,
  CASE EXTRACT(ISODOW FROM invoice_date)
    WHEN 1 THEN 'T2' WHEN 2 THEN 'T3' WHEN 3 THEN 'T4' WHEN 4 THEN 'T5'
    WHEN 5 THEN 'T6' WHEN 6 THEN 'T7' WHEN 7 THEN 'CN'
  END AS category,
  SUM(total) AS revenue
FROM invoice
GROUP BY 1, 2, EXTRACT(ISODOW FROM invoice_date)
ORDER BY EXTRACT(ISODOW FROM invoice_date), period;

-- 12 bubble
-- Các thể loại theo thời lượng, dung lượng trung bình và số bài phân bố thế nào?
SELECT
  g.name AS category,
  ROUND(AVG(t.milliseconds) / 1000.0, 2) AS duration,
  ROUND(AVG(t.bytes) / 1000000.0, 2) AS bytes,
  COUNT(*) AS tracks
FROM track AS t
JOIN genre AS g USING (genre_id)
WHERE t.media_type_id IN (1, 2, 4, 5) AND t.bytes IS NOT NULL
GROUP BY 1
ORDER BY 4 DESC, 1;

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
-- Hoá đơn ở các quốc gia đóng góp thế nào vào thay đổi doanh số từ 2024 sang 2025?
WITH periods AS (
  SELECT
    CASE WHEN billing_country IN ('USA', 'Canada', 'France', 'United Kingdom')
      THEN billing_country ELSE 'Others' END AS category,
    COALESCE(SUM(total) FILTER (WHERE invoice_date < DATE '2025-01-01'), 0) AS prior,
    COALESCE(SUM(total) FILTER (WHERE invoice_date >= DATE '2025-01-01'), 0) AS current
  FROM invoice
  WHERE invoice_date >= DATE '2024-01-01' AND invoice_date < DATE '2026-01-01'
  GROUP BY 1
),
movements AS (
  SELECT '2024' AS category, SUM(prior) AS change, 1 AS stage_order, 'absolute' AS movement
  FROM periods
  UNION ALL
  SELECT category, current - prior, (1 + ROW_NUMBER() OVER (ORDER BY current - prior DESC, category))::integer,
    'relative'
  FROM periods
  UNION ALL
  SELECT '2025', NULL::numeric, 7, 'total'
)
SELECT * FROM movements ORDER BY stage_order;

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
-- Trong cùng cohort từng mua hàng, bao nhiêu người đã chi ít nhất 40, 43 và 46 USD?
WITH spend AS (
  SELECT customer_id, SUM(total) AS lifetime_spend
  FROM invoice
  GROUP BY customer_id
)
SELECT
  step.category,
  step.stage_order,
  COUNT(*) FILTER (WHERE spend.lifetime_spend >= step.minimum) AS buyers
FROM spend
CROSS JOIN (VALUES
  ('Đã mua hàng', 1, 0), ('Đạt 40 USD', 2, 40), ('Đạt 43 USD', 3, 43), ('Đạt 46 USD', 4, 46)
) AS step(category, stage_order, minimum)
GROUP BY step.category, step.stage_order
ORDER BY step.stage_order;

-- 19 bump
-- Thứ hạng doanh số của năm quốc gia này biến động thế nào qua các năm?
SELECT
  DATE_TRUNC('year', invoice_date)::date AS period,
  billing_country AS category,
  SUM(total) AS revenue
FROM invoice
WHERE billing_country IN ('Canada', 'France', 'Germany', 'Brazil', 'United Kingdom')
GROUP BY 1, 2
ORDER BY 1, 2;

-- 21 anomaly
-- Trong tháng 2/2025, ngày nào có tổng doanh số bảy ngày gần nhất lệch khỏi median/MAD?
-- Có lịch giao dịch đầy đủ trong giai đoạn này. Ngày không có hóa đơn đóng góp 0.
WITH daily AS (
  SELECT calendar_day::date AS period, COALESCE(SUM(invoice.total), 0) AS total
  FROM GENERATE_SERIES(TIMESTAMP '2025-01-26', TIMESTAMP '2025-02-28', INTERVAL '1 day') AS calendar_day
  LEFT JOIN invoice ON invoice.invoice_date::date = calendar_day::date
  GROUP BY 1
),
rolling AS (
  SELECT
    period,
    SUM(total) OVER (ORDER BY period ROWS BETWEEN 6 PRECEDING AND CURRENT ROW) AS revenue
  FROM daily
)
SELECT period, revenue FROM rolling WHERE period >= DATE '2025-02-01' ORDER BY period;

-- 22 calendar
-- Các ngày có giao dịch năm 2024–2025 tập trung ở thời điểm nào?
SELECT invoice_date::date AS period, SUM(total) AS revenue
FROM invoice
WHERE invoice_date >= DATE '2024-01-01' AND invoice_date < DATE '2026-01-01'
GROUP BY 1
ORDER BY 1;
