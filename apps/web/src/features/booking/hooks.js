import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ApiError } from '@/lib/api.js';
import { queryKeys } from '@/lib/query-keys.js';
import { bookingApi } from './api.js';
import { findSessionByBooking } from './session.js';

const AVAILABILITY_INTERVAL = 5_000;
// Tra cứu chỉ được 30 lần/15 phút mỗi IP: giãn dần, tối đa 8 request trong khoảng một phút.
const RESULT_DELAYS = [1_500, 2_000, 3_000, 5_000, 10_000, 15_000, 20_000];

export function useShowtime(id) {
  return useQuery({ queryKey: queryKeys.showtimes.detail(id), queryFn: () => bookingApi.showtime(id) });
}

export function useSeatMap(id) {
  return useQuery({ queryKey: ['showtimes', id, 'seat-map'], queryFn: () => bookingApi.seatMap(id) });
}

export function useAvailability(id, { round, polling }) {
  return useQuery({
    queryKey: [...queryKeys.showtimes.seats(id), round],
    queryFn: () => bookingApi.availability(id),
    staleTime: 0,
    gcTime: 0,
    refetchInterval: polling && AVAILABILITY_INTERVAL,
    refetchOnWindowFocus: polling,
  });
}

export function useCombos() {
  return useQuery({ queryKey: ['combos', 'public'], queryFn: bookingApi.combos });
}

/** Chạy mỗi lúc một thao tác; ref chặn cả lần bấm thứ hai trước khi React kịp vẽ lại. */
export function useSingleAction() {
  const running = useRef(false);
  const [busy, setBusy] = useState('');
  const run = useCallback(async (name, action) => {
    if (running.current) return;
    running.current = true;
    setBusy(name);
    try {
      await action();
    } finally {
      running.current = false;
      setBusy('');
    }
  }, []);
  return { busy, run };
}

async function fetchResult({ bookingId, isCustomer, saved }) {
  if (!isCustomer) return bookingApi.lookup(saved);
  try {
    return await bookingApi.myBooking(bookingId);
  } catch (error) {
    // Đặt lúc chưa đăng nhập rồi mới đăng nhập: đơn không thuộc tài khoản nhưng tab này có mã.
    if (saved && error instanceof ApiError && error.status === 404) return bookingApi.lookup(saved);
    throw error;
  }
}

/** Kết quả lấy từ Core; việc được chuyển hướng về đây không chứng minh đã thanh toán. */
export function useBookingResult({ bookingId, user, ready }) {
  const [polls, setPolls] = useState(0);
  const isCustomer = user?.role === 'customer';
  const saved = ready && bookingId ? findSessionByBooking(bookingId, user?.id) : null;
  const canCheck = Boolean(ready && bookingId && (isCustomer || saved));
  const query = useQuery({
    queryKey: ['bookings', 'result', bookingId, user?.id ?? null],
    queryFn: () => fetchResult({ bookingId, isCustomer, saved }),
    enabled: canCheck,
    staleTime: 0,
    // Tự thử lại cũng tốn hạn mức; khi lỗi thì dừng và để khách bấm Thử lại.
    retry: false,
  });
  const { refetch } = query;

  const waiting = query.data?.status === 'pending_payment' && !query.isError;
  const polling = waiting && polls < RESULT_DELAYS.length;
  useEffect(() => {
    if (!polling) return undefined;
    const timer = setTimeout(() => refetch().then(() => setPolls((count) => count + 1)), RESULT_DELAYS[polls]);
    return () => clearTimeout(timer);
  }, [polling, polls, refetch]);

  const checkAgain = () => refetch().then(() => setPolls(0));
  return { query, saved, canCheck, polling, checkAgain };
}
