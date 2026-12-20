# Thử thách MV – Hướng dẫn

## Chạy trên máy tính
1. Cài Node.js bản 18 trở lên (https://nodejs.org).
2. Mở cửa sổ lệnh trong thư mục này và chạy:
   ```
   npm install
   npm start
   ```
3. Trang chơi: http://localhost:3000 · Trang quản trị: http://localhost:3000/admin

## Đổi mật khẩu admin (bắt buộc trước khi cho người khác chơi)
Mật khẩu mặc định là `admin123`. Đặt biến môi trường `ADMIN_PASSWORD`, ví dụ:
- macOS/Linux: `ADMIN_PASSWORD=matkhaucuaban npm start`
- Windows (PowerShell): `$env:ADMIN_PASSWORD="matkhaucuaban"; npm start`

## Dữ liệu
Toàn bộ MV, câu hỏi, người chơi và điểm nằm trong `data/db.json`.
Hãy sao lưu file này định kỳ. Có thể đổi vị trí bằng biến `DATA_FILE`.

## Đưa lên mạng
Cần một nơi chạy được Node.js **và giữ được file dữ liệu**:
- VPS (máy chủ ảo): chạy như trên, nên dùng `pm2` để luôn bật.
- Railway / Render / Fly.io: nhớ gắn ổ đĩa lưu trữ (volume/disk) rồi đặt
  `DATA_FILE` trỏ vào ổ đó, nếu không dữ liệu sẽ mất mỗi lần khởi động lại.

## Trang quản trị
- **Người chơi & điểm**: bảng xếp hạng, tìm theo tên/SĐT, bấm vào một người để
  xem từng câu đã chọn, xoá người chơi, xuất file CSV mở bằng Excel.
- **MV & câu hỏi**: thêm/sửa/xoá MV bằng link YouTube (ảnh đại diện lấy từ YouTube),
  nút "Lấy tên từ YouTube", soạn câu hỏi 2–6 đáp án, sắp xếp thứ tự bằng ↑ ↓.
  Đây là thứ tự hiển thị; người chơi làm MV nào trước cũng được.
