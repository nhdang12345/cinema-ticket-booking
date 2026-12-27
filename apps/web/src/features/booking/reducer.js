export const MAX_SEATS = 8;
export const MAX_COMBO_QUANTITY = 10;

export const initialBookingState = {
  phase: 'seats', // seats → details → review → booked
  round: 0, // tăng mỗi lần quay lại chọn ghế để tải tình trạng ghế mới
  selectedIds: [],
  hold: null,
  serverOffset: 0,
  combos: {},
  contact: null,
  attemptKey: null, // Idempotency-Key của lần tạo đơn chưa rõ kết quả
  booking: null,
  notice: '',
};

export function restoreBookingState(saved) {
  if (!saved) return initialBookingState;
  const { phase, selectedIds, hold, serverOffset, combos, contact, attemptKey, booking } = saved;
  return { ...initialBookingState, phase, selectedIds, hold, serverOffset, combos, contact, attemptKey, booking };
}

export function bookingReducer(state, action) {
  switch (action.type) {
    case 'seat_toggled': {
      if (state.phase !== 'seats') return state;
      if (state.selectedIds.includes(action.seatId)) {
        return { ...state, notice: '', selectedIds: state.selectedIds.filter((id) => id !== action.seatId) };
      }
      if (state.selectedIds.length >= MAX_SEATS) {
        return { ...state, notice: `Mỗi lần chỉ chọn được tối đa ${MAX_SEATS} ghế.` };
      }
      return { ...state, notice: '', selectedIds: [...state.selectedIds, action.seatId] };
    }
    case 'seats_taken': {
      const taken = action.seats.filter((seat) => state.selectedIds.includes(seat.id));
      if (state.phase !== 'seats' || !taken.length) return state;
      const ids = taken.map((seat) => seat.id);
      return {
        ...state,
        selectedIds: state.selectedIds.filter((id) => !ids.includes(id)),
        notice: `Ghế ${taken.map((seat) => seat.label).join(', ')} vừa có người giữ hoặc đặt nên đã được bỏ chọn.`,
      };
    }
    case 'held':
      return { ...state, phase: 'details', hold: action.hold, serverOffset: action.serverOffset, notice: '' };
    case 'hold_ended':
      return {
        ...initialBookingState, round: state.round + 1, selectedIds: state.selectedIds,
        combos: state.combos, contact: state.contact, notice: action.message ?? '',
      };
    case 'combo_changed': {
      const { [action.comboId]: _removed, ...combos } = state.combos;
      const quantity = Math.min(action.quantity, MAX_COMBO_QUANTITY);
      return { ...state, combos: quantity > 0 ? { ...combos, [action.comboId]: quantity } : combos };
    }
    case 'details_submitted':
      return { ...state, phase: 'review', contact: action.contact, notice: '' };
    case 'details_reopened':
      // Lần gửi trước chưa rõ kết quả thì chỉ được gửi lại đúng nội dung đó.
      return state.attemptKey ? state : { ...state, phase: 'details', notice: action.message ?? '' };
    case 'attempt_started':
      return { ...state, attemptKey: action.key, notice: '' };
    case 'attempt_rejected':
      return { ...state, attemptKey: null };
    case 'booked':
      return { ...state, phase: 'booked', booking: action.booking, attemptKey: null, notice: '' };
    case 'notified':
      return { ...state, notice: action.message };
    default:
      return state;
  }
}
