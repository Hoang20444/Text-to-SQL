# Kiểm thử câu hỏi qua Ollama

Đợt kiểm tra 02/12/2026 dùng Ollama local `qwen3:4b`, PostgreSQL Chinook, chế độ API, structured output bật và ngân sách model 35 giây. Sáu câu đầu chạy tuần tự. Mười sáu câu còn lại chạy tối đa hai yêu cầu song song trên máy local. Đây là kết quả quan sát của cấu hình này.

- **22** câu hỏi đã gửi qua Java và Python, mỗi kiểu một câu.
- **13** trả snapshot. Rà SQL theo yêu cầu câu hỏi thấy **10** ca đúng phạm vi và mức gom nhóm, 3 ca chạy được nhưng sai điều kiện hoặc grain.
- **5** snapshot có đúng tên biểu đồ yêu cầu trong metadata. Ca box plot trong số đó bị loại khi rà grain. UI có thể chuyển kiểu hoặc gán lại cột khi dữ liệu đưa về đủ.
- Bốn ca từ chối, bốn ca hết ngân sách, một ca lỗi phản hồi. Các ca này được giữ trong kết quả.

Lượt chạy sáu câu với JSON mode trước khi bật structured output không có snapshot thành công. Chạy lại với structured output dùng prompt đã bổ sung hướng dẫn histogram và một số ràng buộc biểu đồ. Kết quả khác nhau trong lần chạy không chứng minh tác dụng độc lập của riêng một thay đổi cấu hình.

[Ảnh Pareto từ Ollama thật](pareto-ollama-e2e.png) · [Ảnh 22 kiểu với SQL đối chiếu](README.md)

| Kiểu yêu cầu | Kết quả API | Metadata | Đối chiếu |
| --- | --- | --- | --- |
| column | SUCCESS | bar | Đúng tổng và Top 5. Metadata đề xuất thanh ngang, UI có thể dựng cột đứng. |
| line | SUCCESS | line | Đúng grain tháng. |
| pie | SUCCESS | table | Đúng ba nhóm, metadata về bảng. UI có thể dựng hình tròn từ hai cột. |
| donut | SUCCESS | table | Đúng ba nhóm, metadata về bảng. UI có thể dựng vành khuyên từ hai cột. |
| area | SUCCESS | area | Đúng grain tháng. |
| number | SUCCESS | number | Đúng tổng tiền và số hóa đơn trong một dòng. |
| grouped-bar | SUCCESS | bar | Thiếu lọc ba nước được yêu cầu. SQL trả 101 dòng. |
| stacked-bar | REJECTED (SQL_SECURITY_ERROR) | — | SQL bị cổng kiểm tra từ chối. |
| scatter | REJECTED (INSUFFICIENT_CONTEXT) | — | Model trả thiếu ngữ cảnh. |
| histogram | QUERY_ERROR (LLM_ERROR) | — | Phản hồi không qua kiểm tra ứng viên SQL/metadata. |
| heatmap | SUCCESS | table | Đúng grain nước × tháng. Metadata về bảng. |
| bubble | SUCCESS | table | Đủ ba phép đo trên mỗi thể loại. Metadata về bảng. |
| combo | SUCCESS | table | Đúng hai phép đo theo tháng. Metadata về bảng. |
| treemap | TIMEOUT (QUERY_TIMEOUT) | — | Hết ngân sách chạy. |
| waterfall | TIMEOUT (QUERY_TIMEOUT) | — | Hết ngân sách chạy. |
| pareto | SUCCESS | pareto | Đúng nhóm và thứ tự. Render trực tiếp từ lịch sử truy vấn. |
| box | SUCCESS | box | Đã gộp theo nước. Không còn quan sát từng hóa đơn cho hộp phân phối. |
| funnel | REJECTED (SQL_SECURITY_ERROR) | — | SQL bị cổng kiểm tra từ chối. |
| bump | REJECTED (SQL_SECURITY_ERROR) | — | SQL bị cổng kiểm tra từ chối. |
| candlestick | TIMEOUT (QUERY_TIMEOUT) | — | Hết ngân sách chạy. |
| anomaly | TIMEOUT (QUERY_TIMEOUT) | — | Hết ngân sách chạy. Dữ liệu ngày cũng cần đủ liên tiếp để gắn cờ. |
| calendar | SUCCESS | table | Thiếu giới hạn năm 2025. Không đạt yêu cầu dù SQL chạy. |

## Câu hỏi và câu SQL quan sát được

### column

Trong Chinook, tính tổng hóa đơn theo quốc gia thanh toán, lấy 5 quốc gia có doanh số cao nhất; đặt tên cột country và revenue, hiển thị biểu đồ cột đứng.

```sql
SELECT billing_country AS country, SUM(invoice.total) AS revenue FROM public.invoice GROUP BY billing_country ORDER BY revenue DESC LIMIT 5
```

### line

Từ bảng public.invoice, nhóm theo tháng của invoice_date (trả month_date kiểu DATE), tính SUM(total) AS revenue mỗi tháng. Vẽ biểu đồ đường.

```sql
SELECT DATE_TRUNC('month', invoice_date) AS month_date, SUM(total) AS revenue FROM public.invoice GROUP BY month_date ORDER BY month_date
```

### pie

Dùng public.invoice: tổng tiền total theo billing_country của Canada, France và USA. Trả country, revenue và gợi ý hình tròn.

```sql
SELECT billing_country AS country, SUM(total) AS revenue FROM public.invoice WHERE billing_country IN ('Canada', 'France', 'USA') GROUP BY billing_country
```

### donut

Nhóm public.invoice theo billing_country của Canada, France và USA. Tính tổng total theo nhóm, trả country, revenue và gợi ý donut.

```sql
SELECT billing_country AS country, SUM(total) AS revenue FROM public.invoice WHERE billing_country IN ('Canada', 'France', 'USA') GROUP BY billing_country ORDER BY revenue DESC
```

### area

Nhóm public.invoice theo tháng invoice_date và tính tổng total. Trả month_date kiểu DATE, revenue. Vẽ biểu đồ diện tích.

```sql
SELECT DATE_TRUNC('month', invoice_date) AS month_date, SUM(total) AS revenue FROM public.invoice GROUP BY month_date ORDER BY month_date
```

### number

Tổng tiền và số hóa đơn của public.invoice. Trả đúng một dòng gồm revenue và invoice_count để hiển thị KPI.

```sql
SELECT SUM(public.invoice.total) AS revenue, COUNT(public.invoice.invoice_id) AS invoice_count FROM public.invoice
```

### grouped-bar

So sánh tổng invoice.total theo năm invoice_date và invoice.billing_country trong Canada, France, USA. Trả year_date kiểu DATE, country, revenue. Gợi ý biểu đồ cột nhóm với country là group.

```sql
SELECT DATE_TRUNC('year', invoice_date) AS year_date, billing_country, SUM(total) AS revenue FROM public.invoice GROUP BY year_date, billing_country ORDER BY year_date, billing_country
```

### stacked-bar

Tính tổng invoice.total theo năm invoice_date và invoice.billing_country cho Canada, France, USA. Trả year_date kiểu DATE, country, revenue. Hiển thị cột chồng với country là group.

### scatter

Trong Chinook, với mỗi thể loại nhạc, lấy tên thể loại, thời lượng trung bình tính bằng mili giây và dung lượng trung bình tính bằng byte. Vẽ scatter với thời lượng trục X và dung lượng trục Y.

### histogram

Lấy một dòng cho mỗi hóa đơn trong Chinook, chỉ trả giá trị tổng tiền dưới tên invoice_total. Tôi muốn histogram phân phối giá trị hóa đơn, không gộp và không lấy top.

### heatmap

Từ public.invoice lấy hai cột billing_country và tháng của invoice_date, giới hạn Canada, France, USA và cộng total cho mỗi cặp. Trả country, month_number, revenue. Gợi ý heatmap.

```sql
SELECT billing_country, EXTRACT(MONTH FROM invoice_date) AS month_number, SUM(total) AS revenue FROM public.invoice WHERE billing_country IN ('Canada', 'France', 'USA') GROUP BY billing_country, month_number ORDER BY billing_country, month_number
```

### bubble

Từ public.track nối public.genre theo genre_id, cho mỗi genre tính trung bình track.milliseconds, trung bình track.bytes và số track. Trả genre, duration, file_size, track_count. Vẽ bubble theo ba cột số đó.

```sql
SELECT genre.name AS genre, AVG(track.milliseconds) AS duration, AVG(track.bytes) AS file_size, COUNT(track.track_id) AS track_count FROM public.genre JOIN public.track ON genre.genre_id = track.genre_id GROUP BY genre.name
```

### combo

Từ public.invoice nhóm theo tháng invoice_date, lấy month_date kiểu DATE, SUM(total) AS revenue, COUNT(*) AS invoice_count. Gợi ý combo với doanh thu là cột và số hóa đơn là đường.

```sql
SELECT DATE_TRUNC('month', invoice_date) AS month_date, SUM(total) AS revenue, COUNT(*) AS invoice_count FROM public.invoice GROUP BY month_date
```

### treemap

Trong public.track nối public.genre theo genre_id và public.media_type theo media_type_id. Đếm track theo genre và media_type cho các genre có genre_id từ 1 đến 5. Trả genre, media, track_count và gợi ý treemap nhóm theo genre.

### waterfall

Từ public.invoice nhóm theo tháng invoice_date và SUM(total). Dùng LAG để lấy chênh lệch với tháng trước, tháng đầu lấy giá trị gốc. Trả month_date, delta và step_number bằng ROW_NUMBER theo tháng. Gợi ý waterfall.

### pareto

Tính tổng tiền hóa đơn cho mỗi quốc gia thanh toán trong Chinook. Trả đúng hai cột country và revenue cho tất cả quốc gia, xếp revenue giảm dần để dựng biểu đồ Pareto.

```sql
SELECT billing_country AS country, SUM(public.invoice.total) AS revenue FROM public.invoice GROUP BY billing_country ORDER BY revenue DESC
```

### box

Từ public.invoice lấy từng hóa đơn billing_country AS country và total AS invoice_total của Canada, France, USA; giữ một dòng mỗi hóa đơn phục vụ box plot theo nước.

```sql
SELECT billing_country AS country, SUM(total) AS invoice_total FROM public.invoice GROUP BY billing_country
```

### funnel

Vẽ phễu mua lại của Chinook. Đếm khách hàng có từ 1, 3, 5 và 8 hóa đơn trở lên. Mỗi dòng là một bước với stage, stage_order, customers; sắp theo stage_order.

### bump

Tính SUM(public.invoice.total) theo năm của invoice_date và billing_country thuộc Canada, France, USA. Trả year_date kiểu DATE, country, revenue phục vụ biểu đồ thay đổi thứ hạng bump.

### candlestick

Dùng public.invoice tạo OHLC minh họa theo tháng cho total. Ngày hóa đơn invoice_date rồi invoice_id xác định mở và đóng; max total là high, min total là low. Trả month_date kiểu DATE cùng open, high, low, close.

### anomaly

Từ public.invoice, nhóm theo ngày invoice_date của tháng 1/2025 và tổng total. Trả invoice_day kiểu DATE, revenue rồi hiển thị anomaly để kiểm tra liệu chuỗi có đủ các ngày liên tục.

### calendar

Tính tổng tiền hóa đơn theo từng ngày trong năm 2025 của Chinook, trả invoice_day là kiểu date và revenue, sắp xếp theo ngày. Hiển thị bằng lịch nhiệt calendar.

```sql
SELECT invoice_date::DATE AS invoice_day, SUM(total) AS revenue FROM public.invoice GROUP BY invoice_day ORDER BY invoice_day
```
