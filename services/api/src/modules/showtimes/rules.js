import { apiError, invalidInput } from '../catalog/errors.js';

export const TURNAROUND_MINUTES = 15;

export function calculateEndsAt(startsAt, durationMinutes) {
  const start = new Date(startsAt);
  const end = new Date(start.getTime() + durationMinutes * 60000);
  if (!Number.isFinite(start.getTime()) || start.getUTCFullYear() < 1 || start.getUTCFullYear() > 9999
    || !Number.isInteger(durationMinutes) || durationMinutes <= 0
    || !Number.isFinite(end.getTime()) || end.getUTCFullYear() < 1 || end.getUTCFullYear() > 9999) {
    throw invalidInput();
  }
  return end;
}

export function scheduledStatus(row, now) {
  if (!['on_sale', 'started'].includes(row.status)) return row.status;
  if (new Date(row.ends_at) <= now) return 'completed';
  if (row.status === 'on_sale' && new Date(row.starts_at) <= now) return 'started';
  return row.status;
}

export function assertTransition(row, target, now) {
  if (row.status === target) return;
  const next = { draft: 'on_sale', on_sale: 'started', started: 'completed' }[row.status];
  const tooEarly = (target === 'started' && new Date(row.starts_at) > now)
    || (target === 'completed' && new Date(row.ends_at) > now);
  const tooLate = target === 'on_sale' && new Date(row.starts_at) <= now;
  if (target !== next || tooEarly || tooLate) {
    throw apiError(409, 'INVALID_SHOWTIME_TRANSITION', 'Không thể chuyển trạng thái suất chiếu lúc này');
  }
}
