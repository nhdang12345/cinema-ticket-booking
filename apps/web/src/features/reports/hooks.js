import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { api } from '@/lib/api.js';
import { reportsApi } from './api.js';
import { useAuth } from '@/features/auth/AuthContext.jsx';

export const RANGE_OPTIONS = [
  { value: '7d', days: 7, label: '7 ngày' },
  { value: '30d', days: 30, label: '30 ngày' },
  { value: '90d', days: 90, label: '90 ngày' },
];
const DEFAULT_RANGE = '30d';
const VN_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });

/** Khoảng ngày theo giờ Việt Nam, tính cả hôm nay. */
export function rangeToDates(range, now = new Date()) {
  const days = RANGE_OPTIONS.find((option) => option.value === range)?.days ?? 30;
  const to = VN_DATE.format(now);
  const start = new Date(`${to}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - (days - 1));
  return { from: start.toISOString().slice(0, 10), to };
}

/** Bộ lọc lưu trên URL (?range=7d&cinemaId=...) để F5 hoặc chia sẻ link vẫn giữ.
 *  Manager chỉ xem rạp của mình (API tự giới hạn theo cinemaScope) nên bỏ qua cinemaId trên URL. */
export function useReportFilters() {
  const { user } = useAuth();
  const canPickCinema = user?.role !== 'manager';
  const [params, setParams] = useSearchParams();
  const rawRange = params.get('range');
  const range = RANGE_OPTIONS.some((option) => option.value === rawRange) ? rawRange : DEFAULT_RANGE;
  const cinemaId = canPickCinema ? (params.get('cinemaId') ?? '') : '';

  const update = (key, value) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );

  return {
    range,
    cinemaId,
    canPickCinema,
    ...rangeToDates(range),
    setRange: (value) => update('range', value === DEFAULT_RANGE ? '' : value),
    setCinemaId: (value) => update('cinemaId', value),
  };
}

/** name: 'summary' | 'revenueByDay' | 'topMovies' | 'byCinema'
 *  Khóa cache có user.id: đổi tài khoản trên cùng tab thì không thấy số liệu của tài khoản trước. */
export function useReport(name, { from, to, cinemaId }, { enabled = true } = {}) {
  const { user } = useAuth();
  const params = { from, to, cinemaId };
  return useQuery({
    queryKey: ['reports', user?.id, name, params],
    queryFn: () => reportsApi[name](params),
    enabled,
  });
}

export function useCinemaOptions({ enabled = true } = {}) {
  return useQuery({
    queryKey: ['cinemas', 'options'],
    queryFn: () => api.get('/cinemas', { query: { pageSize: 100 } }).then((res) => res.data),
    staleTime: 5 * 60_000,
    enabled,
  });
}
