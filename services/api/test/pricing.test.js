import { describe, expect, it } from 'vitest';
import { calculateSeatSubtotal } from '../src/modules/catalog/pricing.js';
import { getActiveCombos } from '../src/modules/catalog/service.js';

const seatPrices = [
  { seatType: 'standard', amount: 90000 },
  { seatType: 'vip', amount: 110000 },
  { seatType: 'double', amount: 180000 },
];

describe('B4 calculateSeatSubtotal', () => {
  it.each([
    [[], 0], [['standard'], 90000], [['vip'], 110000], [['double'], 180000],
    [['standard', 'standard'], 180000], [['double', 'double'], 360000],
    [['standard', 'vip', 'double'], 380000], [['vip', 'standard', 'vip'], 310000],
  ])('tính %j bằng đơn giá snapshot, double đã là giá cả cặp', (seatTypes, expected) => {
    expect(calculateSeatSubtotal({ seatTypes, seatPrices })).toBe(expected);
  });
  it('chỉ dùng snapshot được truyền, không cần DB và không sửa input', () => {
    const input = Object.freeze({
      seatTypes: Object.freeze(['standard']),
      seatPrices: Object.freeze([Object.freeze({ seatType: 'standard', amount: 12345 })]),
    });
    expect(calculateSeatSubtotal(input)).toBe(12345);
  });
  it('thiếu giá trả PRICE_RULE_MISSING thay vì tính 0', () => {
    expect(() => calculateSeatSubtotal({ seatTypes: ['double'], seatPrices: seatPrices.slice(0, 2) }))
      .toThrow(expect.objectContaining({ status: 409, code: 'PRICE_RULE_MISSING' }));
  });
  it('danh sách ghế và giá đều rỗng cho subtotal 0', () => {
    expect(calculateSeatSubtotal({ seatTypes: [], seatPrices: [] })).toBe(0);
  });
  it.each([
    undefined, {}, { seatTypes: ['normal'], seatPrices }, { seatTypes: 'standard', seatPrices },
    { seatTypes: ['standard'], seatPrices: [...seatPrices, seatPrices[0]] },
    ...[0, -1, 1.5, '90000', Infinity, NaN, 2147483648].map((amount) => ({
      seatTypes: ['standard'], seatPrices: [{ seatType: 'standard', amount }],
    })),
    { seatTypes: ['standard'], seatPrices, extra: true },
  ])('từ chối input sai: %j', (input) => {
    expect(() => calculateSeatSubtotal(input))
      .toThrow(expect.objectContaining({ status: 400, code: 'VALIDATION_ERROR' }));
  });
});

describe('B4 getActiveCombos contract', () => {
  it.each([
    { comboIds: [], trx: undefined }, { comboIds: [], trx: () => {} },
    { comboIds: ['bad-id'], trx: { isTransaction: true } },
  ])('yêu cầu transaction và UUID hợp lệ', async (input) => {
    await expect(getActiveCombos(input)).rejects.toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });
  });
});
