import { Button } from '@/components/ui/button';
import { formatVND } from '@/lib/format.js';
import { MAX_SEATS } from './reducer.js';
import { SeatMap } from './SeatMap.jsx';
import { leavesOrphanSeat, SEAT_TYPE_LABELS, seatTotal } from './seats.js';

export function SeatStep({ seats, seatPrices, selectedIds, busy, retrying, onToggle, onSubmit }) {
  const selected = selectedIds.map((id) => seats.find((seat) => seat.id === id)).filter(Boolean);

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Chọn tối đa {MAX_SEATS} ghế, mỗi ghế đôi tính là một.{' '}
        {seatPrices.map((price) => `${SEAT_TYPE_LABELS[price.seatType]}: ${formatVND(price.amount)}`).join(' · ')}
      </p>
      <SeatMap seats={seats} selectedIds={selectedIds} onToggle={onToggle} disabled={busy} />

      {leavesOrphanSeat(seats, selectedIds) && (
        <p role="status" className="rounded-md border border-amber-600 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          Lựa chọn này có thể để lại một ghế trống lẻ và bị từ chối. Bạn nên chọn các ghế liền nhau.
        </p>
      )}

      <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
        <div aria-live="polite">
          <p className="text-sm">
            {selected.length ? `Ghế: ${selected.map((seat) => seat.label).join(', ')}` : 'Chưa chọn ghế nào'}
          </p>
          <p className="text-lg font-semibold">Tạm tính: {formatVND(seatTotal(selected, seatPrices))}</p>
        </div>
        <Button className="h-11 px-5" disabled={busy || !selected.length} onClick={onSubmit}>
          {busy ? 'Đang giữ ghế...' : retrying ? 'Thử lại' : 'Giữ ghế và tiếp tục'}
        </Button>
      </div>
    </div>
  );
}
