export const SEAT_TYPE_LABELS = { standard: 'Thường', vip: 'VIP', double: 'Ghế đôi' };
export const SEAT_STATUS_LABELS = { available: 'còn trống', held: 'đang được giữ', booked: 'đã bán' };

export function seatTotal(seats, seatPrices) {
  const prices = new Map(seatPrices.map((price) => [price.seatType, price.amount]));
  return seats.reduce((sum, seat) => sum + (prices.get(seat.seatType) ?? 0), 0);
}

// Cùng quy tắc với services/api/src/modules/holds/orphan.js; ở đây chỉ để cảnh báo sớm, máy chủ quyết định.
export function leavesOrphanSeat(seats, selectedIds) {
  const selected = new Set(selectedIds);
  const free = seats.filter((seat) => seat.status === 'available' && seat.seatType !== 'double')
    .sort((a, b) => a.rowIndex - b.rowIndex || a.columnIndex - b.columnIndex);

  const segments = [];
  let previous;
  for (const seat of free) {
    const adjacent = previous?.rowIndex === seat.rowIndex && previous.columnIndex + 1 === seat.columnIndex;
    if (!adjacent) segments.push('');
    segments[segments.length - 1] += selected.has(seat.id) ? 'X' : '.';
    previous = seat;
  }
  return segments.some((segment) => {
    const gaps = segment.split('X');
    return gaps.length > 1 && gaps.join('').length !== 1 && gaps.includes('.');
  });
}
