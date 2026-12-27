import { api } from '@/lib/api.js';

const unwrap = (promise) => promise.then((res) => res.data);

export const ticketsApi = {
  // Mã đặt chỗ và email chỉ đi trong body, không ghép vào URL.
  lookup: (credentials) => unwrap(api.post('/bookings/lookup', credentials)),
  cancelGuest: (credentials) => unwrap(api.post('/bookings/cancel', credentials)),

  myBookings: (query) => api.get('/me/bookings', { query }),
  myBooking: (id) => unwrap(api.get(`/me/bookings/${encodeURIComponent(id)}`)),
  cancelMine: (id) => unwrap(api.post(`/me/bookings/${encodeURIComponent(id)}/cancel`)),
  createPaymentSession: (id) => unwrap(api.post(`/bookings/${encodeURIComponent(id)}/payment-sessions`)),

  checkInShowtimes: () => unwrap(api.get('/admin/check-in/showtimes')),
  attendees: (showtimeId, query) => api.get(`/admin/showtimes/${showtimeId}/attendees`, { query }),
  checkIn: (showtimeId, qrToken) => unwrap(api.post(`/admin/showtimes/${showtimeId}/check-ins`, { qrToken })),
};

/** Chuyển sang trang thanh toán ở ngoài SPA. */
export function openCheckout(url) {
  window.location.assign(url);
}
