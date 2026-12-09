import { afterEach, describe, expect, it, vi } from 'vitest';
import { startShowtimeJob } from '../src/modules/showtimes/job.js';

afterEach(() => { vi.useRealTimers(); });

describe('B5 showtime job lifecycle', () => {
  it('chạy ngay và mỗi 30 giây, dừng timer khi shutdown', async () => {
    vi.useFakeTimers();
    const service = { advanceDueShowtimes: vi.fn().mockResolvedValue(0) };
    const job = startShowtimeJob({ service, logger: { error: vi.fn() } });
    await vi.advanceTimersByTimeAsync(0);
    expect(service.advanceDueShowtimes).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(30000);
    expect(service.advanceDueShowtimes).toHaveBeenCalledTimes(2);
    await job.stop();
    await vi.advanceTimersByTimeAsync(60000);
    expect(service.advanceDueShowtimes).toHaveBeenCalledTimes(2);
  });
  it('không chồng lượt, stop chờ lượt đang chạy trước khi đóng DB', async () => {
    vi.useFakeTimers();
    let finish;
    const service = { advanceDueShowtimes: vi.fn(() => new Promise((resolve) => { finish = resolve; })) };
    const job = startShowtimeJob({ service, logger: { error: vi.fn() } });
    await vi.advanceTimersByTimeAsync(90000);
    expect(service.advanceDueShowtimes).toHaveBeenCalledTimes(1);
    const done = vi.fn();
    const stopping = job.stop().then(done);
    await Promise.resolve();
    expect(done).not.toHaveBeenCalled();
    finish(0);
    await stopping;
    expect(done).toHaveBeenCalledTimes(1);
  });
  it('ghi log lỗi và vẫn chạy lượt sau', async () => {
    vi.useFakeTimers();
    const error = new Error('DB unavailable');
    const service = { advanceDueShowtimes: vi.fn().mockRejectedValueOnce(error).mockResolvedValue(0) };
    const logger = { error: vi.fn() };
    const job = startShowtimeJob({ service, logger });
    await vi.advanceTimersByTimeAsync(30000);
    expect(logger.error).toHaveBeenCalledWith({ err: error }, expect.any(String));
    expect(service.advanceDueShowtimes).toHaveBeenCalledTimes(2);
    await job.stop();
  });
});
