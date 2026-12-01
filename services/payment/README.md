# services/payment – Service thanh toán (TV3)

Giả lập cổng thanh toán: tạo giao dịch, trang thanh toán giả, gọi webhook về service lõi.
Webhook ký HMAC kèm timestamp (hạn 5 phút) và idempotency key.

```bash
npm install
npm run dev
npm test
```

| Method | Path | Mô tả |
| --- | --- | --- |
| GET | /health | Kiểm tra service còn sống |
