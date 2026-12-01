// Định dạng thống nhất theo mục 3.4: tiền VND, ngày giờ theo Asia/Ho_Chi_Minh.
const TIME_ZONE = 'Asia/Ho_Chi_Minh';

const vndFormatter = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
const dateFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});
const timeFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export const formatVND = (amount) => vndFormatter.format(amount); // 95.000 ₫
export const formatDate = (value) => dateFormatter.format(new Date(value)); // 20/12/2026
export const formatTime = (value) => timeFormatter.format(new Date(value)); // 19:30
