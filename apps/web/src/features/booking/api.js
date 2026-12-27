import { api } from '@/lib/api.js';

const data = (response) => response.data;
const holdHeader = (holdToken) => (holdToken ? { 'X-Hold-Token': holdToken } : {});

export const bookingApi = {
  showtime: (id) => api.get(`/showtimes/${id}`).then(data),
  seatMap: (id) => api.get(`/showtimes/${id}/seat-map`).then(data),
  // serverOffset: độ lệch giữa giờ máy chủ và giờ máy khách tại lúc nhận phản hồi.
  availability: (id) => api.get(`/showtimes/${id}/seat-availability`).then(data)
    .then((value) => ({ ...value, serverOffset: Date.parse(value.asOf) - Date.now() })),
  combos: () => api.get('/combos', { query: { pageSize: 100 } }).then(data),
  createHold: ({ showtimeId, seatIds, idempotencyKey }) =>
    api.post(`/showtimes/${showtimeId}/holds`, { seatIds }, { headers: { 'Idempotency-Key': idempotencyKey } })
      .then(data),
  releaseHold: ({ holdId, holdToken }) => api.delete(`/holds/${holdId}`, { headers: holdHeader(holdToken) }),
  createBooking: ({ holdToken, idempotencyKey, ...body }) =>
    api.post('/bookings', body, { headers: { ...holdHeader(holdToken), 'Idempotency-Key': idempotencyKey } })
      .then(data),
  createPaymentSession: ({ bookingId, holdToken }) =>
    api.post(`/bookings/${bookingId}/payment-sessions`, undefined, { headers: holdHeader(holdToken) }).then(data),
  myBooking: (id) => api.get(`/me/bookings/${encodeURIComponent(id)}`).then(data),
  lookup: ({ bookingCode, email }) => api.post('/bookings/lookup', { bookingCode, email }).then(data),
};
