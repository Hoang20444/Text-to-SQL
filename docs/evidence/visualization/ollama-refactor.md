# Ollama local sau đợt sửa

Máy local chạy Ollama 0.40.6 và PostgreSQL Chinook, đi qua Java và Python bằng mode API, giới hạn suy luận 35 giây. `qwen3:4b` chạy qua runner llamacpp. `qwen3.5:9b` chạy qua runner MLX và đã được tải vào máy. Các phép thử này dùng cùng nhóm câu hỏi trong [baseline](ollama-results.md). Kết quả của model và kết quả vẽ được đo riêng.

## Kết quả 22 câu với Qwen 3 4B

Lần chạy lặp lại thực hiện tuần tự sáu câu đầu, tối đa hai yêu cầu song song cho 16 câu còn lại.

| Trạng thái | Baseline | Sau sửa |
| --- | ---: | ---: |
| Snapshot thành công | 13 | 11 |
| Từ chối | 4 | 2 |
| Hết thời gian | 4 | 7 |
| Lỗi phản hồi | 1 | 1 |
| Ứng viên không đạt điều kiện câu hỏi | 0 | 1 |
| Tổng | 22 | 22 |

Mười snapshot mới phù hợp SQL đã yêu cầu. Câu waterfall vẫn sai khi trả giá trị kỳ trước dưới tên chênh lệch, dù SQL chạy được. Calendar đã bị chặn với `SQL_VALIDATION_ERROR` khi SQL không giữ được điều kiện năm hoặc cột ngày có kiểu yêu cầu. Kết quả SQL đúng và chọn đúng biểu đồ là hai tiêu chí riêng. Java có thể lưu biểu đồ dạng bảng khi metadata đề xuất không đạt, người dùng vẫn có thể chọn biểu đồ tương thích với snapshot. Lần chạy này chưa chứng minh model 4B tăng tỷ lệ hoàn thành.

## Qwen 3.5 9B

| Ca | Trước xử lý tương thích | Sau xử lý tương thích | Thời gian sau sửa |
| --- | --- | --- | --- |
| Cột Top 5 | Lỗi phản hồi | Hết thời gian | 37,29 s |
| Histogram | Lỗi phản hồi | Hết thời gian | 36,73 s |
| Scatter | Lỗi phản hồi | Hết thời gian | 36,63 s |
| Calendar | Lỗi phản hồi | Hết thời gian | 37,11 s |
| Pie | Lỗi phản hồi | Hết thời gian | 36,41 s |
| Cột nhóm | Lỗi phản hồi | Hết thời gian | 36,91 s |
| Box | Lỗi phản hồi | Hết thời gian | 36,78 s |

Gọi trực tiếp endpoint OpenAI-compatible trên local cho thấy model/runner này trả HTTP 501 với thông báo `structured output is unavailable` ở cả JSON Schema và JSON mode. Khi bỏ `response_format`, yêu cầu JSON tối giản đã trả `{"answer":5}`. Trên đường truy vấn đầy đủ, Python xử lý đúng lỗi 501 này bằng một lần gửi lại nguyên prompt và kiểm JSON/SQL như cũ. Bảy yêu cầu sau sửa đi đến giới hạn suy luận mà chưa có snapshot. Profile mặc định vẫn dùng `qwen3:4b`. Thời gian bảng gồm cả xử lý Java. [API Ollama tương thích OpenAI](https://docs.ollama.com/api/openai-compatibility) · [Qwen 3.5 9B](https://ollama.com/library/qwen3.5:9b)

Các sửa đổi ở lượt này nằm trong [nhận dạng ràng buộc câu hỏi](../../../ai-service/question_constraints.py) và [Python provider](../../../ai-service/app.py). Những giới hạn quan sát được thuộc model, runner, prompt và máy đã đo. Khoá của cấu hình online giữ nguyên, các phép thử ở đây chỉ dùng Ollama local.

## Kiểm tra lại 8 câu tuần tự với Qwen 3 4B

Có 3 câu trả snapshot phù hợp phạm vi đã yêu cầu gồm Pareto (24 quốc gia), pie (3 quốc gia) và cột nhóm (15 cặp năm–quốc gia). Hệ thống đề xuất Pareto đúng kiểu. Hai kiểu còn lại cần người dùng xác nhận hoặc chọn lại ánh xạ. Calendar và Box bị chặn bởi kiểm đầu ra, Scatter báo thiếu ngữ cảnh, còn Top 5 và Histogram hết thời gian. Pareto được mở lại từ lịch sử và đối chiếu trực tiếp trên Chrome. [Ảnh luồng đầu cuối](pareto-ollama-refactor.png)
