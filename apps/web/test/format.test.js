import { describe, expect, it } from 'vitest';
import { formatDate, formatTime, formatVND } from '../src/lib/format.js';

describe('format', () => {
  it('định dạng tiền VND', () => {
    expect(formatVND(95000)).toMatch(/^95\.000\s₫$/);
  });

  it('định dạng ngày giờ theo giờ Việt Nam', () => {
    const utc = '2026-12-20T12:30:00Z'; // = 19:30 giờ Việt Nam
    expect(formatDate(utc)).toBe('20/12/2026');
    expect(formatTime(utc)).toBe('19:30');
  });
});
