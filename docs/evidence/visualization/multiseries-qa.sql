-- PostgreSQL Chinook 1.4.5. Each statement is independent and read-only.
-- All years refer to the dates in the seeded warehouse.

-- 01 annual-24
-- So sánh tổng hóa đơn của 24 quốc gia theo 5 năm từ 2021 đến 2025.
-- Map invoice_year to the period, country to the series and total_sales to its value.
-- A period without invoices for a country is absent from the result.
SELECT
  DATE_TRUNC('year', invoice_date)::date AS invoice_year,
  billing_country AS country,
  SUM(total) AS total_sales
FROM invoice
WHERE invoice_date >= DATE '2021-01-01' AND invoice_date < DATE '2026-01-01'
GROUP BY
  DATE_TRUNC('year', invoice_date)::date,
  billing_country
ORDER BY
  invoice_year,
  country;

-- 02 annual-top-seven
-- So sánh bảy quốc gia có tổng giá trị hóa đơn cao nhất trong cả giai đoạn 2021–2025.
-- Select the same seven countries in every year so changing composition cannot distort comparisons.
WITH top_countries AS (
  SELECT billing_country
  FROM invoice
  WHERE invoice_date >= DATE '2021-01-01' AND invoice_date < DATE '2026-01-01'
  GROUP BY billing_country
  ORDER BY SUM(total) DESC, billing_country
  LIMIT 7
)
SELECT
  DATE_TRUNC('year', i.invoice_date)::date AS invoice_year,
  i.billing_country AS country,
  SUM(i.total) AS total_sales
FROM invoice AS i
JOIN top_countries AS c ON c.billing_country = i.billing_country
WHERE i.invoice_date >= DATE '2021-01-01' AND i.invoice_date < DATE '2026-01-01'
GROUP BY
  DATE_TRUNC('year', i.invoice_date)::date,
  i.billing_country
ORDER BY
  invoice_year,
  country;

-- 03 monthly-sales-and-count
-- Trong năm 2025, tổng giá trị hóa đơn và số hóa đơn biến động thế nào theo tháng?
-- Map total_sales (USD) and invoice_count (count) to independent value axes.
-- Keeping one row per invoice before grouping preserves both sums and counts.
SELECT
  DATE_TRUNC('month', invoice_date)::date AS invoice_month,
  SUM(total) AS total_sales,
  COUNT(*) AS invoice_count
FROM invoice
WHERE invoice_date >= DATE '2025-01-01' AND invoice_date < DATE '2026-01-01'
GROUP BY DATE_TRUNC('month', invoice_date)::date
ORDER BY invoice_month;
