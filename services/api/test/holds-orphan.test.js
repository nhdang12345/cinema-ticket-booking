import { describe, expect, it } from 'vitest';
import { leavesOrphanSeat } from '../src/modules/holds/orphan.js';

// . trống, X đang chọn, # đã giữ/bán, D ghế đôi trống, S ghế đôi đang chọn, _ lối đi (không có ghế)
function room(...rows) {
  const seats = [];
  const selected = [];
  rows.forEach((row, rowIndex) => [...row].forEach((mark, columnIndex) => {
    if (mark === '_') return;
    const id = `${rowIndex}-${columnIndex}`;
    seats.push({
      id, rowIndex, columnIndex, seatType: 'DS'.includes(mark) ? 'double' : 'standard', available: mark !== '#',
    });
    if ('XS'.includes(mark)) selected.push(id);
  }));
  return [seats, selected];
}

describe('quy tắc ghế lẻ', () => {
  it.each([
    ['X.', false], ['.X.', true], ['..X', false], ['.X..', true], ['X..X', false],
    ['X.X', false], ['X.X.', true], ['#.X#', false], ['...XX', false], ['..X..', false],
  ])('ví dụ trong đặc tả: %s → %s', (row, expected) => {
    expect(leavesOrphanSeat(...room(row))).toBe(expected);
  });

  it.each([
    ['lối đi ngắt đoạn, mỗi bên dư một ghế', '.X_X.', false],
    ['ghế bên kia lối đi không làm đoạn dài thêm', '.X_..', false],
    ['đoạn không có ghế được chọn thì bỏ qua', '._XX', false],
    ['ghế đã giữ ngắt đoạn', '.X#X.', false],
    ['ghế lẻ có sẵn ở đoạn khác không bị tính', '#.#XX', false],
    ['ghế lẻ sát ghế đã giữ', '#.X..#', true],
    ['ghế đôi ngắt đoạn', '.XDX.', false],
    ['ghế lẻ sát ghế đôi', 'D.X..', true],
    ['chọn ghế đôi không gây vi phạm', '.S.', false],
    ['ghế đôi còn trống không phải ghế lẻ', 'SDS', false],
    ['một đoạn hợp lệ, một đoạn vi phạm', 'X.#.X..', true],
    ['chọn hết đoạn', 'XXX', false],
  ])('%s: %s', (_name, row, expected) => {
    expect(leavesOrphanSeat(...room(row))).toBe(expected);
  });

  it('các hàng độc lập với nhau', () => {
    expect(leavesOrphanSeat(...room('.X', '..'))).toBe(false);
    expect(leavesOrphanSeat(...room('.X', 'X.'))).toBe(false);
    expect(leavesOrphanSeat(...room('..X', '.X..'))).toBe(true);
  });

  it.each([['.X..', true], ['..X..', false]])('không phụ thuộc thứ tự và không sửa đầu vào: %s', (row, expected) => {
    const [seats, selected] = room(row);
    const shuffled = Object.freeze([...seats.slice(2), ...seats.slice(0, 2)].map((seat) => Object.freeze(seat)));
    expect(leavesOrphanSeat(shuffled, new Set(selected))).toBe(expected);
  });

  it('không chọn ghế nào thì không vi phạm', () => {
    expect(leavesOrphanSeat(...room('.', '#.#'))).toBe(false);
    expect(leavesOrphanSeat([], [])).toBe(false);
  });
});
