import { useRef, useState } from 'react';
import { CircleCheck, CircleX, History, LoaderCircle, SearchX, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getErrorMessage } from '@/lib/errors.js';
import { ticketsApi } from './api.js';
import { CameraScanner } from './CameraScanner.jsx';

const QR_TOKEN = /^[\w-]{43}$/;
const BAD_FORMAT = { outcome: 'invalid', detail: 'Mã QR không đúng định dạng.' };

const OUTCOMES = {
  success: { title: 'Soát vé thành công', icon: CircleCheck, className: 'border-green-700 bg-green-50 text-green-900' },
  used: { title: 'Vé đã được soát trước đó', icon: History, className: 'border-amber-700 bg-amber-50 text-amber-900' },
  invalid: { title: 'Vé không hợp lệ', icon: CircleX, className: 'border-red-700 bg-red-50 text-red-900' },
  notFound: { title: 'Không tìm thấy vé', icon: SearchX, className: 'border-red-700 bg-red-50 text-red-900' },
  error: { title: 'Chưa soát được vé', icon: TriangleAlert, className: 'border-neutral-700 bg-neutral-50 text-neutral-900' },
};

function toResult(error) {
  if (error.code === 'TICKET_ALREADY_CHECKED_IN') {
    return { outcome: 'used', detail: 'Mỗi vé chỉ được vào cửa một lần.' };
  }
  if (error.code === 'TICKET_NOT_VALID') {
    return { outcome: 'invalid', detail: 'Vé đã bị hủy, hoặc suất chiếu không trong giờ soát vé.' };
  }
  if (error.status === 400) return BAD_FORMAT;
  if (error.status === 404) return { outcome: 'notFound', detail: 'Mã QR không thuộc suất chiếu đang chọn.' };
  return { outcome: 'error', detail: getErrorMessage(error) };
}

function Result({ result }) {
  const { title, icon: Icon, className } = OUTCOMES[result.outcome];
  return (
    <div className={`flex items-start gap-3 rounded-md border-2 p-3 ${className}`}>
      <Icon aria-hidden="true" className="size-6 shrink-0" />
      <div>
        <p className="font-semibold">{title}</p>
        <p className="text-sm">{result.detail}</p>
      </div>
    </div>
  );
}

/** Mã QR là bí mật của vé: gửi đi rồi xóa ngay, không đưa vào state, cache hay log. */
export function CheckInForm({ showtimeId, busy, onBusyChange, onSettled }) {
  const [result, setResult] = useState(null);
  const inputRef = useRef(null);
  const pendingRef = useRef(false);
  const resultId = useRef(0);

  // Đổi key mỗi lần để trình đọc màn hình đọc lại cả khi kết quả giống lần trước.
  function showResult(next) {
    resultId.current += 1;
    setResult({ ...next, id: resultId.current });
  }

  async function send(qrToken) {
    pendingRef.current = true;
    onBusyChange(true);
    let next;
    try {
      const ticket = await ticketsApi.checkIn(showtimeId, qrToken);
      next = { outcome: 'success', detail: `Ghế ${ticket.seatLabel}` };
    } catch (error) {
      next = toResult(error);
    }
    pendingRef.current = false;
    onBusyChange(false);
    showResult(next);
    onSettled();
  }

  /** Trả về false nếu bỏ qua mã vì đang soát vé khác. */
  function submit(rawToken) {
    const qrToken = rawToken.trim();
    if (pendingRef.current || !qrToken) return false;
    if (QR_TOKEN.test(qrToken)) send(qrToken);
    else showResult(BAD_FORMAT);
    return true;
  }

  function onSubmit(event) {
    event.preventDefault();
    const input = inputRef.current;
    const { value } = input;
    input.value = '';
    input.focus();
    submit(value);
  }

  return (
    <div className="space-y-4">
      <form onSubmit={onSubmit} className="space-y-1.5">
        <Label htmlFor="qr-token">Mã QR trên vé</Label>
        <div className="flex max-w-md gap-2">
          <Input
            ref={inputRef}
            id="qr-token"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-describedby="qr-token-hint"
            className="h-9"
          />
          <Button type="submit" size="lg">
            Soát vé
          </Button>
        </div>
        <p id="qr-token-hint" className="text-sm text-muted-foreground">
          Đặt con trỏ vào ô này rồi dùng máy quét, hoặc nhập mã và nhấn Enter.
        </p>
      </form>

      <CameraScanner onScan={submit} />

      <div role="status" aria-live="assertive" aria-atomic="true" className="min-h-16">
        {busy ? (
          <p className="flex items-center gap-2 p-3">
            <LoaderCircle aria-hidden="true" className="size-5 motion-safe:animate-spin" />
            Đang kiểm tra vé...
          </p>
        ) : (
          result && <Result key={result.id} result={result} />
        )}
      </div>
    </div>
  );
}
