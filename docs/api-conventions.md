# Quy ước API chung (`api-conventions`)

## 1. Định dạng lỗi thống nhất

Mọi lỗi trả về từ API đều tuân theo cấu trúc JSON:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Dữ liệu đầu vào không hợp lệ",
    "details": [
      {
        "location": "body",
        "field": "email",
        "message": "Email không hợp lệ"
      }
    ]
  }
}
```

- `details` là tùy chọn (thường dùng cho lỗi `400 VALIDATION_ERROR`).
- Lỗi `500 INTERNAL_ERROR` không bao giờ trả stack trace hay thông báo lỗi CSDL.

## 2. Kiểm chứng đầu vào (`validate`)

Sử dụng middleware `validate({ body, query, params })` từ `services/api/src/middlewares/validate.js`. Dữ liệu sau khi parse bằng Zod được gắn vào `req.valid.body`, `req.valid.query`, `req.valid.params`.

## 3. Bảo mật & Header chuẩn

- Giới hạn JSON body: `/api/auth` tối đa 10 KB, các route khác tối đa 100 KB. Vượt giới hạn trả `413 PAYLOAD_TOO_LARGE`.
- API áp dụng rate limit toàn cục trước khi đọc JSON. Khi vượt hạn mức, API trả `429 RATE_LIMITED`. Hai endpoint health check được miễn giới hạn này.
- `x-request-id`: tự động sinh UUID hoặc giữ lại từ request để truy vết log xuyên dịch vụ.
- Các endpoint nhạy cảm (`/api/auth/*`) luôn gắn `Cache-Control: no-store`.
- CORS chỉ cho phép danh sách `CORS_ORIGINS` (bật `credentials: true`, không dùng `*`).
