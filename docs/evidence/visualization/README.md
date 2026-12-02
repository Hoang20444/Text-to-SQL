# Minh chứng đồ thị Level 1–3

Các ảnh được chụp từ màn **Kết quả truy vấn → Biểu đồ → Chọn kiểu biểu đồ** trong Chrome. Từng ca có hai đầu vào độc lập. Cột SQL lấy dữ liệu từ các câu `SELECT` chạy trên PostgreSQL trong transaction chỉ đọc. Cột đối chứng dùng dữ liệu nhỏ có đặc trưng đã xác định trước. Browser QA nạp hai nhóm vào ranh giới API trong tiến trình thử nghiệm và render bằng các component, thư viện và logic kiểm định thực của sản phẩm. Các ảnh luồng trực tiếp bên dưới đọc snapshot qua API Java và OIDC.

[SQL Chinook](chinook-qa.sql) · [SQL AAPL](finance-qa.sql) · [Thiết kế và cách dùng](../../contracts/visualization-levels.md) · [Kiểm toán renderer](../../contracts/visualization-audit.md) · [Đối chiếu gallery](../../contracts/visualization-gallery-review.md)

| Dạng biểu đồ | SQL thật | Đối chứng | Câu hỏi SQL |
| --- | --- | --- | --- |
| 01 · Cột | [5 dòng](01-column.png) | [Ảnh](fixtures/01-column.png) | Tổng giá trị hóa đơn theo 5 quốc gia thanh toán được chọn là bao nhiêu? |
| 02 · Đường | [24 dòng](02-line.png) | [Ảnh](fixtures/02-line.png) | Doanh số mỗi tháng từ năm 2024 thay đổi như thế nào? |
| 03 · Hình tròn | [5 dòng](03-pie.png) | [Ảnh](fixtures/03-pie.png) | Tỷ trọng tổng hóa đơn của mỗi quốc gia trong 5 quốc gia được chọn? |
| 04 · Vành khuyên | [5 dòng](04-donut.png) | [Ảnh](fixtures/04-donut.png) | Tỷ trọng đó hiển thị dạng vành khuyên như thế nào? |
| 05 · Diện tích | [12 dòng](05-area.png) | [Ảnh](fixtures/05-area.png) | Ba quốc gia đóng góp bao nhiêu vào doanh số từng tháng trong năm 2025? |
| 06 · Thẻ KPI | [1 dòng](06-number.png) | [Ảnh](fixtures/06-number.png) | Tổng tiền, số hóa đơn, số khách đã mua và giá trị hóa đơn trung bình là bao nhiêu? |
| 07 · Cột theo nhóm | [15 dòng](07-grouped-bar.png) | [Ảnh](fixtures/07-grouped-bar.png) | So sánh doanh số Canada, Pháp và Mỹ theo năm. |
| 08 · Cột chồng | [15 dòng](08-stacked-bar.png) | [Ảnh](fixtures/08-stacked-bar.png) | Ba quốc gia trên đóng góp bao nhiêu vào tổng được quan sát mỗi năm? |
| 09 · Phân tán | [94 dòng](09-scatter.png) | [Ảnh](fixtures/09-scatter.png) | Thời lượng và dung lượng đi cùng nhau thế nào giữa các loại media? |
| 10 · Histogram | [412 dòng](10-histogram.png) | [Ảnh](fixtures/10-histogram.png) | Giá trị một hóa đơn phân bố trong những khoảng nào? |
| 11 · Ma trận nhiệt | [84 dòng](11-heatmap.png) | [Ảnh](fixtures/11-heatmap.png) | Tổng doanh số phân bố ra sao theo tháng và thứ trong tuần? |
| 12 · Bong bóng | [20 dòng](12-bubble.png) | [Ảnh](fixtures/12-bubble.png) | Các thể loại theo thời lượng, dung lượng trung bình và số bài phân bố thế nào? |
| 13 · Cột kết hợp đường | [24 dòng](13-combo.png) | [Ảnh](fixtures/13-combo.png) | Doanh số và số hóa đơn thay đổi thế nào trên cùng trục tháng? |
| 14 · Bản đồ cây | [8 dòng](14-treemap.png) | [Ảnh](fixtures/14-treemap.png) | Số track theo nhóm thể loại và loại media phân bổ như thế nào? |
| 15 · Thác nước | [7 dòng](15-waterfall.png) | [Ảnh](fixtures/15-waterfall.png) | Hoá đơn ở các quốc gia đóng góp thế nào vào thay đổi doanh số từ 2024 sang 2025? |
| 16 · Pareto | [5 dòng](16-pareto.png) | [Ảnh](fixtures/16-pareto.png) | Những quốc gia nào đóng góp khoảng 80% tổng doanh số trong nhóm đã chọn? |
| 17 · Hộp phân phối | [182 dòng](17-box.png) | [Ảnh](fixtures/17-box.png) | Phân phối, trung vị và điểm xa của giá trị hóa đơn theo quốc gia? |
| 18 · Phễu chuyển đổi | [4 dòng](18-funnel.png) | [Ảnh](fixtures/18-funnel.png) | Trong cùng cohort từng mua hàng, bao nhiêu người đã chi ít nhất 40, 43 và 46 USD? |
| 19 · Diễn biến thứ hạng | [25 dòng](19-bump.png) | [Ảnh](fixtures/19-bump.png) | Thứ hạng doanh số của năm quốc gia này biến động thế nào qua các năm? |
| 20 · Nến OHLC | [22 dòng](20-candlestick.png) | [Ảnh](fixtures/20-candlestick.png) | Thân, râu và khối lượng của mỗi phiên AAPL thay đổi thế nào? |
| 21 · Điểm bất thường | [28 dòng](21-anomaly.png) | [Ảnh](fixtures/21-anomaly.png) | Trong tháng 2/2025, ngày nào có tổng doanh số bảy ngày gần nhất lệch khỏi median/MAD? |
| 22 · Lịch nhiệt | [140 dòng](22-calendar.png) | [Ảnh](fixtures/22-calendar.png) | Các ngày có giao dịch năm 2024–2025 tập trung ở thời điểm nào? |

## Đối chiếu dữ liệu

- Phễu dùng cùng 59 khách đã mua. Có 14 người chi ít nhất 40 USD, 8 người chi ít nhất 43 USD và 3 người chi ít nhất 46 USD. Ngưỡng lũy kế bảo đảm mỗi bước là tập con của bước trước. UI yêu cầu xác nhận cùng cohort trước khi vẽ.
- Bump đối chiếu hạng từng năm cho năm quốc gia. Canada dẫn đầu năm 2021–2023. Brazil dẫn năm 2024 và Canada trở lại năm 2025. Bộ đối chứng có hai nhóm đồng hạng nhất và các đường giao nhau.
- Thác nước bắt đầu từ tổng doanh số 2024 và thêm từng chênh lệch có dấu đến tổng doanh số 2025. Browser kiểm các loại bước `absolute`, `relative` và `total`.
- Nến OHLC có 22 phiên AAPL lịch sử, giá tính bằng USD và khối lượng tính bằng cổ phiếu. Tập Chinook không có giá mở/đóng cửa của một công cụ giao dịch. Dữ liệu AAPL lấy từ ví dụ Plotly được pin ở commit `0c447c47b757ad74edecab31f0d72f849d2e67c2` và kiểm SHA-256 trước khi đưa vào CTE. [Dữ liệu nguồn](https://github.com/plotly/datasets/blob/0c447c47b757ad74edecab31f0d72f849d2e67c2/finance-charts-apple.csv) · [Ví dụ Plotly](https://plotly.com/javascript/candlestick-charts/)
- Anomaly dùng tổng hóa đơn trong 7 ngày kết thúc ở từng ngày của tháng 2/2025. Ngày không có hóa đơn đóng góp 0. Median và MAD đều là 2,475 USD. Ngưỡng đánh dấu 5 ngày 2, 3, 4, 7 và 8 tháng 2. Các điểm chỉ phản ánh độ lệch thống kê trong cửa sổ đã chọn.
- Lịch nhiệt giữ riêng mỗi năm và căn cùng vị trí các tháng. Đối chứng có 29/02/2024, một ngày giá trị 0 và một ngày có ô dữ liệu rỗng.

## Luồng trực tiếp và thao tác

- [Pareto qua Java trên SQL Server Chinook](pareto-live-sql-server.png) đọc snapshot của báo cáo thật qua OIDC. [Tooltip khi rê chuột](hover-pareto.png) hiển thị dấu được trỏ và tỷ lệ lũy kế.
- [Điểm phân tán và dòng nguồn](scatter-point-inspection.png) · [Bật đường hồi quy theo nhóm](scatter-linear-fit.png). [Tooltip bong bóng](hover-bubble.png) từ kết quả SQL của Chinook cho thấy hai tọa độ và giá trị mã hóa bằng diện tích.
- [Báo cáo tháng](monthly-report.png) · [Bốn câu SQL đã chạy](monthly-report-sql.png). Với Chinook tháng 1/2025, số liệu đối chiếu ở ba engine là 37,62 USD và 7 hóa đơn. Kiểm thử hoàn trả bằng bảng riêng đối chiếu nguy cơ nhân dòng. [Quy trình và định nghĩa](../../contracts/monthly-report.md)
- [Lịch nhiệt trên màn 390 px](calendar-mobile.png) dùng cùng tuyến render. [Lịch tuần tiếng Anh trên màn 390 px](weather/calendar-mobile-en.png) dùng kết quả truy vấn thật. Mở tháng theo mặc định. Khi chọn năm, kiểm cuộn ngang trong đồ thị và giữ chiều rộng toàn trang ở 390 px. [Ma trận nhiệt ở 390 px](heatmap-mobile.png) phân trang theo cột với cùng thang màu.
- [Kết quả Ollama sau sửa](ollama-refactor.md) và [baseline](ollama-results.md). Baseline ghi 22 câu đã chạy của cấu hình trước refactor. [Pareto qua Ollama sau sửa](pareto-ollama-refactor.png) đọc 24 nhóm từ PostgreSQL Chinook. [Ảnh baseline](pareto-ollama-e2e.png) lưu lần chạy trước. Kết quả model được đo riêng với kết quả render.

## Schema khác và ba engine

| Ca | Dữ liệu và kết quả kiểm |
| --- | --- |
| [Seattle theo năm](weather/01-seattle-calendar.png), [tháng nhuận](weather/seattle-february.png), [tuần](weather/seattle-leap-week.png) | Cột ngày quan sát và nhiệt độ thấp nhất. Có 366 giá trị trong 2012, 29 ngày trong tháng 2, 1,1 °C vào 29/02. Tuần từ 27/02 đến 04/03 có 7 ngày ở cùng thang màu. |
| [Ma trận thời tiết Seattle](weather/02-seattle-heatmap.png) | 84 cặp tháng–thứ với nhiệt độ cao nhất do PostgreSQL tính. Browser so toàn bộ tọa độ, giá trị và tham chiếu dòng gốc. |
| [Box Plot hai cấp của Seattle](weather/03-seattle-grouped-box.png) | 368 mẫu nhiệt độ cao nhất trong tháng 6–8 theo năm và tình trạng mưa. Browser kiểm lớp mẫu gốc giữ đúng nhóm dưới các hộp và đánh dấu riêng điểm ngoài râu. |
| [Lịch tuần của truy vấn thật trên SQL Server](weather/calendar-live-sqlserver.png) | Qua Java và OIDC, PostgreSQL, MySQL và SQL Server cùng trả 10 ngày có giao dịch với tổng 65,34 USD trong 01/01–28/02/2025. Dùng metric `total_sales`, dimension `invoice_date`, lọc `[2025-01-01, 2025-03-01)`. Đối chiếu 10 cặp ngày–giá trị trong biểu đồ, sau đó lọc tháng 1 và tuần 13–19/01 trên từng snapshot đã lưu. |

Để chạy lại lịch Chinook, gửi payload dưới đây tới `POST /api/v1/datasets/{id}/semantic-query` với `ds-chinook-pg`, `ds-chinook-mysql` hoặc `ds-chinook-mssql`. Mở ID truy vấn trả về, chọn **Lịch nhiệt** và nhập ngày 15/01/2025. Chế độ **Tháng** hiển thị sáu ngày có hóa đơn, chế độ **Tuần** hiển thị một ngày 15/01 với 0,99 USD.

```json
{
  "metrics": ["total_sales"],
  "dimensions": ["invoice_date"],
  "filters": [
    {"dimension": "invoice_date", "operator": "GTE", "value": "2025-01-01"},
    {"dimension": "invoice_date", "operator": "LT", "value": "2025-03-01"}
  ],
  "limit": 100
}
```

Seattle dùng bốn năm quan trắc của `vega-datasets`. Script kiểm SHA-256, kiểu ngày/số và chạy SQL trên PostgreSQL với bảng nguồn `VALUES` trong transaction chỉ đọc. [CSV đã pin](https://github.com/vega/vega-datasets/blob/192178cf90a83fedccbab80c1f067c29cac6a697/data/seattle-weather.csv) · [Mã QA Seattle](weather_qa.py).

## Kiểm tooltip

Browser rê chuột trên cả 22 ca SQL, đọc tooltip thực do trình duyệt hiển thị và ghi giá trị vào `qa-run.json`. [KPI](tooltips/number.png) · [Histogram](tooltips/histogram.png) · [Waterfall](tooltips/waterfall.png) · [Nến OHLC và khối lượng](tooltips/candlestick.png).

[Tooltip bảy chuỗi](multiseries/light-seven-series.png) · [Tooltip nhiều chuỗi trên màn 390 px](multiseries/light-dense-mobile.png) · [Dải KPI](06-number.png) · [KPI trên màn 390 px](kpi-mobile.png).

## Bố cục màn biểu đồ

Chrome kiểm lại 73 ca với bố cục mới. Kết quả SQL và tooltip của 22 kiểu vẫn được đối chiếu. Trên snapshot SQL Server qua OIDC, phím Enter mở bộ chọn kiểu và chuyển focus vào danh sách. Phím Space mở hoặc đóng thiết lập cột. Phím Enter trên mục xem dữ liệu mở bảng nguồn. Quay về mặc định đặt focus tại nút chọn kiểu. Đã xuất SVG ở cả hai giao diện. Vùng vẽ chiếm đủ 1.065 px trên desktop tiếng Việt và 326 px trên màn tiếng Anh 390 px. Định dạng số theo locale trình duyệt.

[Phân tán](workbench-layout/scatter-vi.png) · [Hộp phân phối](workbench-layout/box-vi.png) · [Ma trận nhiệt 390 px](workbench-layout/heatmap-390-vi.png) · [Biểu đồ cột 390 px, tiếng Anh](workbench-layout/column-390-en.png).

## Ollama với câu hỏi phức tạp

[Lượt kiểm semantic mới nhất](ollama-semantic.md) đạt 6/6 trên PostgreSQL Chinook với Ollama local. Các ảnh, SQL đối chứng, ca lỗi trung gian và kết quả Chrome được lưu kèm.

[Ma trận sáu ca và cách chạy lại](ollama-complex.md) đối chiếu alias, snapshot đầy đủ và dữ liệu biểu đồ. [Pareto nhiều bảng](ollama-complex/pareto.png) · [Cột chồng nhiều chiều](ollama-complex/stacked-bar.png) · [Bong bóng đã phóng vùng tập trung](ollama-complex/bubble-focus.png).

## Nhiều chuỗi và nhiều đơn vị

| Ca | Dữ liệu | Điều đã kiểm |
| --- | --- | --- |
| [24 quốc gia, biểu đồ đường](multiseries/01-annual-24.png) | Chinook, 101 dòng trong 5 năm | 24 chuỗi trên cùng trục USD. Thiếu cặp quốc gia/năm thì điểm để trống. Chú giải cuộn được và bấm để ẩn/hiện chuỗi. |
| [7 quốc gia, cột theo nhóm](multiseries/02-annual-top-seven.png) | Chinook, 35 dòng | 7 nhóm mỗi năm với cùng phạm vi các quốc gia đã chọn cho cả giai đoạn. |
| [Doanh số và số hóa đơn](multiseries/03-monthly-sales-and-count.png) | Chinook, 12 dòng | Một trục USD, một trục số hóa đơn. Đối chiếu từng điểm với kết quả SQL. |
| [24 chuỗi cảm biến](multiseries/04-telemetry-24.png) | Đối chứng, 12 mốc ngày | Tám chuỗi trên mỗi trục °C, L/min và bar. Đối chiếu ba thang đo và từng giá trị trên 24 đường. [Màn 390 px](multiseries/telemetry-mobile.png) |

[Câu SQL tái lập](multiseries-qa.sql) · [Tooltip khi rê chuột trên đồ thị 24 chuỗi](multiseries/hover-annual-24.png)

## Chạy lại

1. Khởi động frontend bằng Vite dev với Java proxy, OIDC realm local và PostgreSQL Chinook theo README. Tạo một báo cáo tháng đã chạy với dataset SQL Server Chinook để kiểm thử tuyến truy vấn thật. Sử dụng Chrome và Playwright đã cài trong môi trường QA.
2. Sinh snapshot vào thư mục local. Nếu có CSV AAPL đã tải đúng SHA, truyền đường dẫn bằng `--aapl-csv`. Nếu đã tải CSV Seattle đúng SHA, dùng `--weather-csv`.

   ```sh
   python3 docs/evidence/visualization/build-cases.py \
     --container <postgres-container> --database nla_chinook \
     --multiseries --weather --rejects --out .local/qa-levels/snapshots.json
   ```

3. Cấp `CHART_QA_PASSWORD` từ môi trường local và `CHART_QA_REPORT_ID` từ báo cáo vừa chạy. Nếu Playwright nằm ngoài thư mục repo, đặt `CHART_QA_PLAYWRIGHT` thành đường dẫn package. Script nhận tùy chọn `CHART_QA_FRONTEND`, `CHART_QA_JAVA`, `CHART_QA_ISSUER`, `CHART_QA_USERNAME`, `CHART_QA_DATASET` và `CHART_QA_CHROME`.

   ```sh
   node docs/evidence/visualization/browser-qa.cjs \
     .local/qa-levels/snapshots.json .local/qa-levels/captures
   ```

Bộ chạy hoàn chỉnh có **73 ca** gồm 22 SQL, 22 đối chứng, 22 đầu vào phải từ chối, 4 ca nhiều chuỗi và 3 ca SQL về thời tiết Seattle. Mở `qa-run.json` trong thư mục đầu ra để đối chiếu mỗi ảnh, renderer, số dòng, kết quả resize thông báo với dữ liệu sai và lỗi trình duyệt nếu có. Bộ QA không cấp snapshot giả cho runtime sản phẩm. Các ảnh có dữ liệu đối chứng nằm riêng dưới `fixtures/`.
