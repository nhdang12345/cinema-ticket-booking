/* global sessionStorage */
import { afterEach, describe, expect, it } from 'vitest';
import { bookingReducer, initialBookingState, restoreBookingState } from '@/features/booking/reducer.js';
import { leavesOrphanSeat, seatTotal } from '@/features/booking/seats.js';
import {
  findSessionByBooking, loadBookingSession, saveBookingSession, settleBookingSession,
} from '@/features/booking/session.js';

const run = (state, ...actions) => actions.reduce(bookingReducer, state);
const toggle = (seatId) => ({ type: 'seat_toggled', seatId });
const held = { type: 'held', hold: { holdId: 'h1' }, serverOffset: 5 };

describe('bookingReducer', () => {
  it('chọn, bỏ chọn và chặn ghế thứ 9', () => {
    const eight = run(initialBookingState, ...Array.from({ length: 8 }, (_, i) => toggle(`s${i}`)));
    expect(eight.selectedIds).toHaveLength(8);
    const ninth = run(eight, toggle('s8'));
    expect(ninth.selectedIds).toEqual(eight.selectedIds);
    expect(ninth.notice).toMatch(/tối đa 8 ghế/);
    expect(run(ninth, toggle('s0'))).toMatchObject({ notice: '', selectedIds: expect.not.arrayContaining(['s0']) });
  });

  it('bỏ chọn ghế vừa bị người khác lấy, giữ nguyên ghế còn lại', () => {
    const state = run(initialBookingState, toggle('a'), toggle('b'),
      { type: 'seats_taken', seats: [{ id: 'a', label: 'A1' }, { id: 'c', label: 'A3' }] });
    expect(state.selectedIds).toEqual(['b']);
    expect(state.notice).toContain('Ghế A1 vừa');
    expect(run(state, { type: 'seats_taken', seats: [{ id: 'c', label: 'A3' }] })).toBe(state);
  });

  it('hết lượt giữ thì về bước chọn ghế, giữ combo và liên hệ, tăng round', () => {
    const contact = { fullName: 'A', email: 'a@b.vn', phone: '' };
    const state = run(initialBookingState, toggle('a'), held, { type: 'combo_changed', comboId: 'c1', quantity: 2 },
      { type: 'details_submitted', contact }, { type: 'attempt_started', key: 'k' },
      { type: 'hold_ended', message: 'Hết giờ' });
    expect(state).toMatchObject({
      phase: 'seats', round: 1, hold: null, attemptKey: null, selectedIds: ['a'], combos: { c1: 2 }, contact, notice: 'Hết giờ',
    });
  });

  it('giới hạn combo từ 0 đến 10', () => {
    const many = run(initialBookingState, { type: 'combo_changed', comboId: 'c1', quantity: 11 });
    expect(many.combos).toEqual({ c1: 10 });
    expect(run(many, { type: 'combo_changed', comboId: 'c1', quantity: 0 }).combos).toEqual({});
  });

  it('không cho sửa thông tin khi lần tạo đơn trước chưa rõ kết quả', () => {
    const review = run(initialBookingState, held, { type: 'details_submitted', contact: {} });
    const uncertain = run(review, { type: 'attempt_started', key: 'k' });
    expect(run(uncertain, { type: 'details_reopened' }).phase).toBe('review');
    expect(run(uncertain, { type: 'attempt_rejected' }, { type: 'details_reopened' }).phase).toBe('details');
  });
});

describe('ghế', () => {
  const row = (types) => [...types].map((mark, columnIndex) => ({
    id: String(columnIndex), rowIndex: 0, columnIndex,
    seatType: mark === 'D' ? 'double' : 'standard', status: mark === '#' ? 'booked' : 'available',
  }));

  it('tính tiền theo loại ghế', () => {
    expect(seatTotal([{ seatType: 'vip' }, { seatType: 'double' }, { seatType: 'vip' }],
      [{ seatType: 'vip', amount: 100 }, { seatType: 'double', amount: 180 }])).toBe(380);
  });

  it('cảnh báo ghế lẻ đúng quy tắc của máy chủ', () => {
    expect(leavesOrphanSeat(row('....'), ['1'])).toBe(true);
    expect(leavesOrphanSeat(row('....'), ['0', '1'])).toBe(false);
    expect(leavesOrphanSeat(row('...'), ['0', '1'])).toBe(false);
    expect(leavesOrphanSeat(row('D.#..'), ['0'])).toBe(false);
  });
});

describe('phiên đặt vé trong sessionStorage', () => {
  afterEach(() => sessionStorage.clear());

  const entry = {
    phase: 'booked', hold: { holdId: 'h', holdToken: 'secret' }, userId: 'u1',
    booking: { id: 'b1', bookingCode: 'ABCDE12345' }, contact: { fullName: 'An', email: 'a@b.vn' },
  };

  it('chỉ trả dữ liệu cho đúng tài khoản', () => {
    saveBookingSession('s1', entry);
    expect(loadBookingSession('s1', 'u1')).toEqual(entry);
    expect(loadBookingSession('s1', 'u2')).toBeNull();
    expect(findSessionByBooking('b1', undefined)).toBeNull();
    expect(findSessionByBooking('b1', 'u1')).toEqual({ showtimeId: 's1', bookingCode: 'ABCDE12345', email: 'a@b.vn' });
  });

  it('đơn đã có kết quả thì bỏ token nhưng vẫn tra cứu được', () => {
    saveBookingSession('s1', entry);
    settleBookingSession('s1');
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('secret');
    expect(loadBookingSession('s1', 'u1')).toBeNull();
    expect(findSessionByBooking('b1', 'u1')).not.toBeNull();
  });

  it('bỏ qua dữ liệu hỏng', () => {
    sessionStorage.setItem('cinema.booking:s1', '{hỏng');
    expect(restoreBookingState(loadBookingSession('s1', null))).toBe(initialBookingState);
  });
});
