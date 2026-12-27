import { useEffect, useRef, useState } from 'react';

/** Đếm ngược theo giờ máy chủ: serverOffset = giờ máy chủ - giờ máy khách. */
export function HoldCountdown({ label, expiresAt, serverOffset, paused, onExpire }) {
  const [now, setNow] = useState(() => Date.now());
  const remaining = Date.parse(expiresAt) - now - serverOffset;
  const seconds = Math.max(0, Math.floor(remaining / 1000));
  const expired = remaining <= 0;

  const expire = useRef(onExpire);
  useEffect(() => {
    expire.current = onExpire;
  });
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (expired && !paused) expire.current();
  }, [expired, paused]);

  return (
    <div className="rounded-lg border bg-muted px-3 py-2 text-sm">
      {label}{' '}
      <span role="timer" className="font-mono text-base font-semibold tabular-nums">
        {String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}
      </span>
      <span role="status" className="sr-only">
        {seconds <= 60 && !expired ? 'Còn chưa đến một phút' : ''}
      </span>
    </div>
  );
}
