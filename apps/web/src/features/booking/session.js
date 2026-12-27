// Lượt giữ/đơn hiện tại của tab, để tải lại trang không mất. Mỗi suất chiếu một mục.
const PREFIX = 'cinema.booking:';

function read(key) {
  try {
    const value = JSON.parse(sessionStorage.getItem(key));
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Trình duyệt chặn lưu trữ: vẫn đặt vé được, chỉ không khôi phục được sau khi tải lại.
  }
}

// Dữ liệu của tài khoản này không hiện cho người khác dùng chung tab; đơn vãng lai thì đi theo tab.
const belongsTo = (entry, userId) => !entry.userId || entry.userId === userId;

export function saveBookingSession(showtimeId, entry) {
  write(PREFIX + showtimeId, entry);
}

export function loadBookingSession(showtimeId, userId) {
  const entry = read(PREFIX + showtimeId);
  return entry?.hold && !entry.settled && belongsTo(entry, userId) ? entry : null;
}

export function clearBookingSession(showtimeId) {
  try {
    sessionStorage.removeItem(PREFIX + showtimeId);
  } catch {
    // Không có gì để xóa.
  }
}

export function findSessionByBooking(bookingId, userId) {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (!key.startsWith(PREFIX)) continue;
      const entry = read(key);
      if (entry?.booking?.id === bookingId && entry.contact?.email && belongsTo(entry, userId)) {
        return {
          showtimeId: key.slice(PREFIX.length),
          bookingCode: entry.booking.bookingCode,
          email: entry.contact.email,
        };
      }
    }
  } catch {
    // Không đọc được sessionStorage thì coi như không có.
  }
  return null;
}

/** Đơn đã có kết quả: bỏ token giữ ghế, chỉ giữ mã và email để trang kết quả tải lại được. */
export function settleBookingSession(showtimeId) {
  const entry = read(PREFIX + showtimeId);
  if (!entry || entry.settled) return;
  write(PREFIX + showtimeId, {
    settled: true, userId: entry.userId,
    booking: { id: entry.booking.id, bookingCode: entry.booking.bookingCode },
    contact: { email: entry.contact.email },
  });
}
