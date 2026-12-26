import { Button } from '@/components/ui/button';
import { formatVND } from '@/lib/format.js';
import { SEAT_TYPE_LABELS, seatTotal } from './seats.js';

export function ReviewStep({ seats, seatPrices, combosQuery, combos, contact, busy, retrying, onEdit, onSubmit }) {
  const chosen = Object.entries(combos);
  const lines = chosen
    .map(([id, quantity]) => ({ combo: combosQuery.data?.find((item) => item.id === id), quantity }))
    .filter((line) => line.combo);
  // Chưa có giá combo thì chưa cho đặt, để khách luôn thấy đúng tổng tiền.
  const complete = lines.length === chosen.length;
  const total = seatTotal(seats, seatPrices)
    + lines.reduce((sum, { combo, quantity }) => sum + combo.price * quantity, 0);

  return (
    <div className="space-y-5">
      <ul className="divide-y rounded-lg border">
        {seats.map((seat) => (
          <li key={seat.id} className="flex justify-between gap-3 p-3">
            <span>Ghế {seat.label} ({SEAT_TYPE_LABELS[seat.seatType]})</span>
            <span>{formatVND(seatTotal([seat], seatPrices))}</span>
          </li>
        ))}
        {lines.map(({ combo, quantity }) => (
          <li key={combo.id} className="flex justify-between gap-3 p-3">
            <span>{combo.name} × {quantity}</span>
            <span>{formatVND(combo.price * quantity)}</span>
          </li>
        ))}
        <li className="flex justify-between gap-3 p-3 text-base font-semibold">
          <span>Tổng cộng</span>
          <span>{complete ? formatVND(total) : '...'}</span>
        </li>
      </ul>
      {!complete && !combosQuery.isFetching && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
          <p>Chưa lấy được giá combo đã chọn.</p>
          <Button variant="outline" onClick={() => combosQuery.refetch()}>Tải lại combo</Button>
        </div>
      )}
      <div className="text-sm break-words">
        <h3 className="font-medium">Thông tin nhận vé</h3>
        <p>{contact.fullName}</p>
        <p>{contact.email}</p>
        {contact.phone && <p>{contact.phone}</p>}
      </div>
      <div className="flex flex-wrap gap-3">
        <Button className="h-11 px-5" disabled={busy || (!complete && !retrying)} onClick={onSubmit}>
          {busy ? 'Đang xử lý...' : retrying ? 'Thử lại' : 'Đặt vé'}
        </Button>
        {!retrying && (
          <Button variant="outline" className="h-11 px-5" disabled={busy} onClick={onEdit}>Sửa thông tin</Button>
        )}
      </div>
    </div>
  );
}
