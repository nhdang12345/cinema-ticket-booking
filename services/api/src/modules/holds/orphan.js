// Quy tắc đề xuất: không để lại đúng một ghế trống lẻ, trừ khi khách chọn kiểu nào cũng dư một ghế.
export function leavesOrphanSeat(seats, selectedIds) {
  const selected = new Set(selectedIds);
  const free = seats.filter((seat) => seat.available && seat.seatType !== 'double')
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
    const remaining = gaps.join('').length;
    return gaps.length > 1 && remaining !== 1 && gaps.includes('.');
  });
}
