import { useMemo, useRef, useState } from 'react';
import { Check, Clock, Star, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SEAT_STATUS_LABELS, SEAT_TYPE_LABELS } from './seats.js';

const STATUS_ICONS = { held: Clock, booked: X };

function seatClass({ seatType, status, selected }) {
  return cn(
    'flex h-10 w-full flex-col items-center justify-center rounded-md border text-xs leading-none font-medium',
    'outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-offset-2',
    seatType === 'vip' && 'border-2 border-amber-600 bg-amber-50 text-amber-950',
    seatType === 'double' && 'rounded-2xl border-2 border-sky-700 bg-sky-50 text-sky-950',
    seatType === 'standard' && 'border-foreground/50 bg-background',
    status === 'available' && !selected && 'cursor-pointer hover:brightness-90',
    status === 'held' && 'cursor-not-allowed border-dashed bg-muted text-foreground/70',
    status === 'booked' && 'cursor-not-allowed border-transparent bg-foreground/20 text-foreground/70',
    selected && 'cursor-pointer border-primary bg-primary text-primary-foreground',
  );
}

function SeatFace({ label, seatType, status, selected }) {
  const Icon = selected ? Check : (STATUS_ICONS[status] ?? (seatType === 'vip' ? Star : null));
  return (
    <>
      {Icon && <Icon aria-hidden="true" className="mb-0.5 size-3" />}
      {label}
    </>
  );
}

const LEGEND = [
  { text: 'Thường', seatType: 'standard', status: 'available' },
  { text: 'VIP (ngôi sao)', seatType: 'vip', status: 'available' },
  { text: 'Ghế đôi (bo tròn, 2 người)', seatType: 'double', status: 'available', label: 'Đôi' },
  { text: 'Đang chọn (dấu tích)', seatType: 'standard', status: 'available', selected: true },
  { text: 'Đang được giữ (đồng hồ)', seatType: 'standard', status: 'held' },
  { text: 'Đã bán (dấu X)', seatType: 'standard', status: 'booked' },
];

function Legend() {
  return (
    <ul aria-label="Chú thích" className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
      {LEGEND.map(({ text, ...seat }) => (
        <li key={text} className="flex items-center gap-2">
          <span aria-hidden="true" className="w-10">
            <span className={cn(seatClass(seat), 'cursor-default')}>
              <SeatFace {...seat} />
            </span>
          </span>
          {text}
        </li>
      ))}
    </ul>
  );
}

function nextSeat(rows, seat, key) {
  const rowAt = rows.findIndex((row) => row.includes(seat));
  const row = rows[rowAt];
  const at = row.indexOf(seat);
  if (key === 'ArrowLeft') return row[at - 1];
  if (key === 'ArrowRight') return row[at + 1];
  if (key === 'Home') return row[0];
  if (key === 'End') return row.at(-1);
  const target = rows[rowAt + (key === 'ArrowUp' ? -1 : 1)];
  const distance = (other) => Math.abs(other.columnIndex - seat.columnIndex);
  return target?.reduce((best, other) => (distance(other) < distance(best) ? other : best));
}

const NAVIGATION_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];

/** seats: ghế từ seat-map kèm status. Cả sơ đồ là một điểm Tab, dùng phím mũi tên để di chuyển. */
export function SeatMap({ seats, selectedIds, onToggle, disabled = false }) {
  const [activeId, setActiveId] = useState(null);
  const buttons = useRef(new Map());

  const { rows, spans, firstRow, columns } = useMemo(() => {
    const byRow = new Map();
    for (const seat of seats) byRow.set(seat.rowIndex, [...(byRow.get(seat.rowIndex) ?? []), seat]);
    const sorted = [...byRow.entries()].sort(([a], [b]) => a - b)
      .map(([, row]) => row.sort((a, b) => a.columnIndex - b.columnIndex));
    const taken = new Set(seats.map((seat) => `${seat.rowIndex}:${seat.columnIndex}`));
    // Ghế đôi rộng hai cột khi cột kế bên của mọi ghế đôi đều trống, để chúng luôn bằng nhau.
    const doubles = seats.filter((seat) => seat.seatType === 'double');
    const isWide = doubles.every((seat) => !taken.has(`${seat.rowIndex}:${seat.columnIndex + 1}`));
    const widths = new Map(seats.map((seat) => [seat.id, seat.seatType === 'double' && isWide ? 2 : 1]));
    return {
      rows: sorted, spans: widths, firstRow: sorted[0]?.[0].rowIndex ?? 0,
      columns: Math.max(1, ...seats.map((seat) => seat.columnIndex + widths.get(seat.id))),
    };
  }, [seats]);

  if (!seats.length) return <p>Phòng chiếu chưa có sơ đồ ghế.</p>;

  const tabStop = seats.some((seat) => seat.id === activeId) ? activeId : rows[0][0].id;

  const handleKeyDown = (event, seat) => {
    if (!NAVIGATION_KEYS.includes(event.key)) return;
    event.preventDefault();
    const target = nextSeat(rows, seat, event.key);
    if (target) buttons.current.get(target.id)?.focus();
  };

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto rounded-lg border p-3">
        <div className="mx-auto w-max">
          <div className="mb-6 rounded-t-full border-t-4 border-foreground/60 pt-2 text-center text-sm font-medium">
            Màn hình
          </div>
          <div
            role="group"
            aria-label="Sơ đồ ghế, dùng phím mũi tên để di chuyển"
            className="grid gap-1.5"
            style={{ gridTemplateColumns: `repeat(${columns}, 2.5rem)`, gridAutoRows: '2.5rem' }}
          >
            {rows.flat().map((seat) => {
              const selected = selectedIds.includes(seat.id);
              const blocked = disabled || seat.status !== 'available';
              return (
                <button
                  key={seat.id}
                  type="button"
                  ref={(node) => {
                    if (node) buttons.current.set(seat.id, node);
                    else buttons.current.delete(seat.id);
                  }}
                  aria-pressed={selected}
                  aria-disabled={blocked || undefined}
                  aria-label={`Ghế ${seat.label}, ${SEAT_TYPE_LABELS[seat.seatType]}, ${SEAT_STATUS_LABELS[seat.status]}`}
                  tabIndex={seat.id === tabStop ? 0 : -1}
                  onFocus={() => setActiveId(seat.id)}
                  onKeyDown={(event) => handleKeyDown(event, seat)}
                  onClick={() => !blocked && onToggle(seat.id)}
                  className={seatClass({ ...seat, selected })}
                  style={{
                    gridRow: seat.rowIndex - firstRow + 1,
                    gridColumn: `${seat.columnIndex + 1} / span ${spans.get(seat.id)}`,
                  }}
                >
                  <SeatFace {...seat} selected={selected} />
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <Legend />
    </div>
  );
}
