import { useId, useState } from 'react';
import { z } from 'zod';
import { FormField } from '@/components/FormField.jsx';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api.js';
import { EditorFooter, EditorSheet } from './ResourceEditor.jsx';
import { AdminError } from './ResourceTable.jsx';
import { requiredText, seatOptions, seatTypes } from './fields.js';
import { useAdminDetail, useAdminMutation } from './queries.js';

const MAX_SEATS = 500;
const GRID_SIZE = 50;
const seatColors = {
  standard: 'border-slate-300 bg-slate-100 text-slate-900',
  vip: 'border-amber-500 bg-amber-100 text-amber-950',
  double: 'border-rose-400 bg-rose-100 text-rose-950',
};
const coordinate = z.string().regex(/^\d{1,2}$/, 'Hàng và cột phải là số từ 1 đến 50.')
  .transform((value) => Number(value) - 1)
  .pipe(z.number().min(0, 'Hàng và cột phải từ 1 đến 50.').max(49, 'Hàng và cột phải từ 1 đến 50.'));
const positionKey = (seat) => `${seat.rowIndex}:${seat.columnIndex}`;
const seatMap = z.array(z.object({
  label: requiredText(20), rowIndex: coordinate, columnIndex: coordinate,
  seatType: z.enum(['standard', 'vip', 'double']),
})).max(MAX_SEATS)
  .refine((seats) => new Set(seats.map((seat) => seat.label)).size === seats.length, 'Nhãn ghế bị trùng.')
  .refine((seats) => new Set(seats.map(positionKey)).size === seats.length, 'Vị trí ghế bị trùng.');

function draftSeat(row, column, label, seatType = 'standard', key = crypto.randomUUID()) {
  return { key, label, rowIndex: String(row), columnIndex: String(column), seatType };
}

function isGridCoordinate(value) {
  return /^\d{1,2}$/.test(value) && Number(value) >= 1 && Number(value) <= GRID_SIZE;
}

function SeatPreview({ seats, selected, onSelect }) {
  const positioned = seats.filter((seat) => isGridCoordinate(seat.rowIndex) && isGridCoordinate(seat.columnIndex));
  const width = Math.max(1, ...positioned.map((seat) => Number(seat.columnIndex)));
  return (
    <div className="rounded-lg border bg-muted/30 p-3">
      <p className="mx-auto mb-4 max-w-72 border-b-2 border-foreground/70 pb-1 text-center text-xs font-medium">
        Màn hình
      </p>
      <div className="overflow-x-auto py-1">
        {positioned.length > 0 ? (
          <div
            className="mx-auto grid w-max gap-1.5"
            style={{ gridTemplateColumns: `repeat(${width}, 2.75rem)`, gridAutoRows: '2rem' }}
          >
            {positioned.map((seat) => (
              <button
                key={seat.key} type="button"
                className={`truncate rounded border px-1 text-xs font-medium focus-visible:outline-2 aria-pressed:ring-2 aria-pressed:ring-primary ${seatColors[seat.seatType]}`}
                style={{ gridRow: Number(seat.rowIndex), gridColumn: Number(seat.columnIndex) }}
                aria-label={`Ghế ${seat.label}, hàng ${seat.rowIndex}, cột ${seat.columnIndex}, ${seatTypes[seat.seatType]}`}
                aria-pressed={selected === seat.key}
                title={seat.label}
                onClick={() => onSelect(seat.key)}
              >
                {seat.label || '?'}
              </button>
            ))}
          </div>
        ) : <p className="text-center text-sm text-muted-foreground">Chưa có ghế trên sơ đồ</p>}
      </div>
      <div className="mt-3 flex flex-wrap justify-center gap-3 text-xs">
        {seatOptions.map(({ value, label }) => (
          <span key={value} className="inline-flex items-center gap-1.5">
            <span className={`size-3 rounded-sm border ${seatColors[value]}`} aria-hidden="true" /> {label}
          </span>
        ))}
      </div>
    </div>
  );
}

function SeatMapForm({ map, path, room, onClose }) {
  const [seats, setSeats] = useState(() => map.seats.map((seat) =>
    draftSeat(seat.rowIndex + 1, seat.columnIndex + 1, seat.label, seat.seatType, seat.id)));
  const [selected, setSelected] = useState(null);
  const [gridRows, setGridRows] = useState('6');
  const [gridColumns, setGridColumns] = useState('10');
  const [error, setError] = useState('');
  const selectionId = useId();
  const typeId = useId();
  const seat = seats.find((item) => item.key === selected);
  const save = useAdminMutation((body) => api.put(path, body), {
    publicKeys: ['showtimes'], success: 'Đã lưu sơ đồ ghế.', onSuccess: onClose,
  });

  function addSeat() {
    const taken = new Set(seats.map(({ rowIndex, columnIndex }) => `${Number(rowIndex)}:${Number(columnIndex)}`));
    const labels = new Set(seats.map((item) => item.label.trim()));
    const firstFree = Array.from({ length: GRID_SIZE ** 2 }, (_, index) => ({
      row: Math.floor(index / GRID_SIZE) + 1, column: index % GRID_SIZE + 1,
    })).find(({ row, column }) => !taken.has(`${row}:${column}`));
    const { row, column } = firstFree;
    const base = `H${row}-${column}`;
    let label = base;
    for (let suffix = 2; labels.has(label); suffix += 1) {
      label = `${base}-${suffix}`;
    }
    const next = draftSeat(row, column, label);
    setSeats([...seats, next]);
    setSelected(next.key);
    setError('');
  }

  function generate() {
    const rows = Number(gridRows);
    const columns = Number(gridColumns);
    if (!isGridCoordinate(gridRows) || !isGridCoordinate(gridColumns) || rows * columns > MAX_SEATS) {
      setError('Mỗi chiều cần từ 1 đến 50 và tổng số ghế tối đa là 500.');
      return;
    }
    setSeats(Array.from({ length: rows * columns }, (_, index) => {
      const row = Math.floor(index / columns) + 1;
      const column = index % columns + 1;
      return draftSeat(row, column, `H${row}-${column}`);
    }));
    setError('');
  }

  function updateSeat(patch) {
    setSeats(seats.map((item) => item.key === selected ? { ...item, ...patch } : item));
    setError('');
  }

  function submit(event) {
    event.preventDefault();
    if (save.isPending) {
      return;
    }
    const parsed = seatMap.safeParse(seats);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      if (typeof issue.path[0] === 'number') {
        setSelected(seats[issue.path[0]].key);
      }
      setError(issue.message);
      return;
    }
    setError('');
    save.mutate({ seats: parsed.data });
  }

  return (
    <EditorSheet title={`Sơ đồ ghế · ${room.name}`} description="Chọn ghế trên sơ đồ để sửa nhãn, vị trí hoặc loại ghế." pending={save.isPending} onClose={onClose} wide>
      <form noValidate onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
        <fieldset disabled={save.isPending} className="min-w-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-medium">{seats.length} ghế</h3>
            <Button type="button" variant="outline" onClick={addSeat} disabled={seats.length >= MAX_SEATS}>Thêm ghế</Button>
          </div>
          {seats.length === 0 && (
            <div className="flex flex-wrap items-end gap-2">
              <FormField label="Số hàng" type="number" min={1} max={50} value={gridRows} onChange={(event) => setGridRows(event.target.value)} />
              <FormField label="Số cột" type="number" min={1} max={50} value={gridColumns} onChange={(event) => setGridColumns(event.target.value)} />
              <Button type="button" variant="outline" onClick={generate}>Tạo lưới ghế</Button>
            </div>
          )}
          <SeatPreview seats={seats} selected={selected} onSelect={setSelected} />
          {seats.length > 0 && (
            <FormField label="Ghế cần chỉnh" id={selectionId}>
              <select id={selectionId} className="w-full rounded-md border bg-background px-3 py-2" value={selected ?? ''} onChange={(event) => setSelected(event.target.value)}>
                <option value="">Chọn ghế</option>
                {seats.map((item) => (
                  <option key={item.key} value={item.key}>{item.label || 'Ghế chưa có nhãn'} ({item.rowIndex}, {item.columnIndex})</option>
                ))}
              </select>
            </FormField>
          )}
          {seat && (
            <div className="grid gap-3 rounded-md border p-3 sm:grid-cols-2">
              <FormField label="Nhãn ghế" value={seat.label} maxLength={20} onChange={(event) => updateSeat({ label: event.target.value })} />
              <FormField label="Loại ghế" id={typeId}>
                <select id={typeId} className="w-full rounded-md border bg-background px-3 py-2" value={seat.seatType} onChange={(event) => updateSeat({ seatType: event.target.value })}>
                  {seatOptions.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                </select>
              </FormField>
              <FormField label="Hàng" type="number" min={1} max={50} value={seat.rowIndex} onChange={(event) => updateSeat({ rowIndex: event.target.value })} />
              <FormField label="Cột" type="number" min={1} max={50} value={seat.columnIndex} onChange={(event) => updateSeat({ columnIndex: event.target.value })} />
              <Button type="button" variant="outline" className="w-fit" onClick={() => {
                setSeats(seats.filter((item) => item.key !== selected));
                setSelected(null);
                setError('');
              }}>Bỏ ghế khỏi sơ đồ</Button>
            </div>
          )}
          {error && <p role="alert" className="text-destructive">{error}</p>}
          {save.isError && <p role="alert" className="text-destructive">{save.error.message}</p>}
        </fieldset>
        <EditorFooter pending={save.isPending} onClose={onClose} />
      </form>
    </EditorSheet>
  );
}

export function SeatMapEditor({ room, onClose }) {
  const path = `/admin/rooms/${room.id}/seat-map`;
  const map = useAdminDetail(path);
  if (!map.data) {
    return (
      <EditorSheet title={`Sơ đồ ghế · ${room.name}`} description="Tải dữ liệu ghế của phòng chiếu." onClose={onClose} wide>
        <div className="space-y-3 px-5 py-4">
          {map.isPending && <p role="status">Đang tải sơ đồ…</p>}
          <AdminError query={map} />
          <Button type="button" variant="outline" onClick={onClose}>Đóng</Button>
        </div>
      </EditorSheet>
    );
  }
  return <SeatMapForm map={map.data} path={path} room={room} onClose={onClose} />;
}
