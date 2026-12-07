import { seatSubtotalInput } from './schemas.js';
import { apiError, invalidInput } from './errors.js';

// Giá được truyền từ showtime_prices; một phần tử double là một cặp ghế được bán.
export function calculateSeatSubtotal(input) {
  const parsed = seatSubtotalInput.safeParse(input);
  if (!parsed.success) throw invalidInput();
  const prices = new Map(parsed.data.seatPrices.map((price) => [price.seatType, price.amount]));
  let total = 0;
  for (const type of parsed.data.seatTypes) {
    if (!prices.has(type)) {
      throw apiError(409, 'PRICE_RULE_MISSING', 'Thiếu giá cho loại ghế');
    }
    total += prices.get(type);
    if (!Number.isSafeInteger(total)) throw invalidInput();
  }
  return total;
}
