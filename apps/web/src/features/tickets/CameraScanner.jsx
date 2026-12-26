import { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff } from 'lucide-react';
import { Button } from '@/components/ui/button';

const SCAN_INTERVAL_MS = 250;
const RESCAN_AFTER_MS = 2000;

const isSupported = () => Boolean(window.BarcodeDetector && navigator.mediaDevices?.getUserMedia);

/** onScan(value) trả về true nếu mã được nhận xử lý. */
export function CameraScanner({ onScan }) {
  const [active, setActive] = useState(false);
  const [error, setError] = useState('');
  const videoRef = useRef(null);
  const onScanRef = useRef(onScan);

  useEffect(() => {
    onScanRef.current = onScan;
  });

  useEffect(() => {
    if (!active) return undefined;
    let stopped = false;
    let stream;
    let timer;
    // Vé vẫn nằm trước camera sau khi soát: bỏ qua cho tới khi rời khung hình.
    let last = { value: null, seenAt: 0 };

    const stopCamera = () => stream?.getTracks().forEach((track) => track.stop());

    async function start() {
      try {
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (stopped) {
          stopCamera();
          return;
        }
        const video = videoRef.current;
        video.srcObject = stream;
        await video.play();

        const scan = async () => {
          // Khung hình chưa sẵn sàng thì detect() báo lỗi: thử lại ở lượt sau.
          const codes = await detector.detect(video).catch(() => []);
          if (stopped) return;
          const value = codes[0]?.rawValue;
          const now = Date.now();
          if (value) {
            const repeated = value === last.value && now - last.seenAt < RESCAN_AFTER_MS;
            if (repeated || onScanRef.current(value)) last = { value, seenAt: now };
          }
          timer = setTimeout(scan, SCAN_INTERVAL_MS);
        };
        if (!stopped) await scan();
      } catch {
        if (stopped) return;
        setError('Không mở được camera. Hãy kiểm tra quyền truy cập hoặc nhập mã bằng tay.');
        setActive(false);
      }
    }
    start();

    return () => {
      stopped = true;
      clearTimeout(timer);
      stopCamera();
    };
  }, [active]);

  if (!isSupported()) return null;

  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        onClick={() => {
          setError('');
          setActive(!active);
        }}
      >
        {active ? <CameraOff aria-hidden="true" /> : <Camera aria-hidden="true" />}
        {active ? 'Tắt camera' : 'Quét bằng camera'}
      </Button>
      {active && (
        <video
          ref={videoRef}
          muted
          playsInline
          aria-label="Hình ảnh từ camera quét mã QR"
          className="aspect-video w-full max-w-md rounded-md bg-black object-cover"
        />
      )}
      {error && (
        <p role="alert" className="text-sm text-red-800">
          {error}
        </p>
      )}
    </div>
  );
}
