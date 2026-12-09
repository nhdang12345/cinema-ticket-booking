// Một lượt chạy tại một thời điểm trong mỗi process; khóa DB phối hợp các process khác.
export function startShowtimeJob({ service, logger, intervalMs = 30000 }) {
  let stopped = false;
  let running;
  function run() {
    if (stopped || running) return;
    running = Promise.resolve().then(() => service.advanceDueShowtimes())
      .catch((err) => logger.error({ err }, 'Không thể cập nhật trạng thái suất chiếu'))
      .finally(() => { running = undefined; });
  }
  const timer = setInterval(run, intervalMs);
  timer.unref?.();
  run();
  return {
    async stop() {
      stopped = true;
      clearInterval(timer);
      await running;
    },
  };
}
