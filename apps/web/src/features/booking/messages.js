import { ApiError } from '@/lib/api.js';
import { getErrorMessage } from '@/lib/errors.js';

const INVALID_HOLD =
  'Lượt giữ ghế này không còn dùng được, có thể bạn đã đặt vé hoặc nhả ghế ở tab khác. Vui lòng chọn lại ghế.';
const MESSAGES = {
  SEAT_UNAVAILABLE: 'Ghế bạn chọn vừa có người giữ hoặc đặt. Vui lòng chọn ghế khác.',
  ORPHAN_SEAT: 'Lựa chọn này để lại một ghế trống lẻ. Vui lòng chọn lại để không chừa đúng một ghế.',
  HOLD_EXPIRED: 'Đã hết thời gian giữ ghế. Vui lòng chọn lại ghế.',
  INVALID_HOLD_STATE: INVALID_HOLD,
  // Đơn đã được tạo bằng nội dung khác từ lượt giữ này.
  IDEMPOTENCY_CONFLICT: INVALID_HOLD,
  SHOWTIME_NOT_BOOKABLE: 'Suất chiếu không còn nhận đặt vé.',
  SERVICE_UNAVAILABLE: 'Hệ thống thanh toán đang tạm gián đoạn. Đơn của bạn vẫn được giữ, vui lòng thử lại sau ít phút.',
};

// Các mã khác, gồm RATE_LIMITED, dùng thông báo của máy chủ vì nó nói rõ giới hạn nào bị vượt.
export const bookingErrorMessage = (error) => MESSAGES[error?.code] ?? getErrorMessage(error);

/** Không biết máy chủ đã xử lý hay chưa: gửi lại phải dùng đúng Idempotency-Key cũ. */
export const isUncertain = (error) => !(error instanceof ApiError) || error.status >= 500;
