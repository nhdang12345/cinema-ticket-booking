import { formatDate, formatTime } from '@/lib/format.js';

export const BOOKING_STATUS = {
  pending_payment: { label: 'Chờ thanh toán', tone: 'warning' },
  confirmed: { label: 'Đã xác nhận', tone: 'success' },
  payment_failed: { label: 'Thanh toán thất bại', tone: 'danger' },
  expired: { label: 'Hết hạn thanh toán', tone: 'neutral' },
  cancelled: { label: 'Đã hủy', tone: 'neutral' },
};

export const REFUND_STATUS = {
  none: { label: 'Không có', tone: 'neutral' },
  pending: { label: 'Đang hoàn tiền', tone: 'warning' },
  refunded: { label: 'Đã hoàn tiền', tone: 'success' },
  failed: { label: 'Hoàn tiền thất bại', tone: 'danger' },
};

export const TICKET_STATUS = {
  issued: { label: 'Chưa soát', tone: 'warning' },
  checked_in: { label: 'Đã soát', tone: 'success' },
  void: { label: 'Đã thu hồi', tone: 'neutral' },
};

export const SEAT_TYPE = { standard: 'Ghế thường', vip: 'Ghế VIP', double: 'Ghế đôi' };

export const toOptions = (statuses) => Object.entries(statuses).map(([value, { label }]) => ({ value, label }));

export const formatDateTime = (value) => `${formatTime(value)} ${formatDate(value)}`;
