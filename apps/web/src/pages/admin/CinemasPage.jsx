import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/AuthContext.jsx';
import { AdminError, AdminSections, ResourceTable } from '@/features/admin-catalog/ResourceTable.jsx';
import { SeatMapEditor } from '@/features/admin-catalog/SeatMapEditor.jsx';
import { useAdminDetail, useAdminOptions } from '@/features/admin-catalog/queries.js';
import {
  activeColumn, activeField, activeFilter, formatOptions, optionsFrom, requiredId, requiredText,
} from '@/features/admin-catalog/fields.js';

const cinemasPath = '/admin/cinemas';
const roomsPath = '/admin/rooms';
const sortByName = { key: 'name', dir: 'asc' };
const sections = [
  { key: 'cinemas', name: 'Cụm rạp', to: cinemasPath },
  { key: 'rooms', name: 'Phòng chiếu', to: `${cinemasPath}?section=rooms` },
];
const cinemaEditor = {
  schema: z.object({ name: requiredText(100), city: requiredText(100), address: requiredText(300), isActive: z.boolean() }),
  fields: [
    { name: 'name', label: 'Tên cụm rạp' },
    { name: 'city', label: 'Tỉnh / thành phố' },
    { name: 'address', label: 'Địa chỉ' },
    activeField,
  ],
  defaults: ({ name = '', city = '', address = '', isActive = true }) => ({ name, city, address, isActive }),
};
const roomSchema = z.object({
  cinemaId: requiredId, name: requiredText(80), isActive: z.boolean(),
  formats: z.array(z.enum(['2D', '3D', 'IMAX'])).min(1, 'Chọn ít nhất một định dạng.'),
});
const roomColumns = [
  { key: 'name', header: 'Phòng', sortable: true },
  { key: 'formats', header: 'Định dạng', render: (room) => room.formats.join(', ') },
  activeColumn,
];

function CinemaList() {
  return (
    <ResourceTable
      path={cinemasPath} title="Danh sách cụm rạp" singular="cụm rạp" editor={cinemaEditor}
      filters={[{ name: 'city', label: 'Tỉnh / thành phố', type: 'search' }, activeFilter]}
      defaultSort={sortByName}
      columns={[
        { key: 'name', header: 'Cụm rạp', sortable: true },
        { key: 'city', header: 'Tỉnh / thành phố' },
        { key: 'address', header: 'Địa chỉ', className: 'whitespace-normal min-w-36' },
        activeColumn,
      ]}
      publicKeys={['cinemas', 'showtimes']}
      extraActions={(row) => (
        <Button asChild variant="outline" size="sm">
          <Link to={`${cinemasPath}?section=rooms&cinemaId=${row.id}`}>Phòng chiếu</Link>
        </Button>
      )}
    />
  );
}

function RoomList() {
  const cinemas = useAdminOptions(cinemasPath);
  const [seatRoom, setSeatRoom] = useState(null);
  const cinemaOptions = optionsFrom(cinemas.data);
  const cinemaNames = new Map(cinemaOptions.map(({ value, label }) => [value, label]));
  const editor = {
    schema: roomSchema,
    fields: [
      { name: 'cinemaId', label: 'Cụm rạp', type: 'select', options: cinemaOptions, createOnly: true },
      { name: 'name', label: 'Tên phòng' },
      { name: 'formats', label: 'Định dạng', type: 'checks', options: formatOptions },
      activeField,
    ],
    defaults: ({ name = '', cinemaId = '', formats = [], isActive = true }) => ({ name, cinemaId, formats, isActive }),
    toBody: ({ cinemaId, ...room }, record) => record.id ? room : { cinemaId, ...room },
    unavailable: cinemas.isPending ? 'Đang tải danh sách rạp…' : cinemas.isError ? 'Không tải được danh sách rạp.' : undefined,
  };
  return (
    <>
      <AdminError query={cinemas} />
      <ResourceTable
        path={roomsPath} title="Danh sách phòng chiếu" singular="phòng"
        editor={editor} defaultSort={sortByName}
        prepareNew={({ cinemaId }) => ({ cinemaId: cinemaNames.has(cinemaId) ? cinemaId : '' })}
        filters={[{ name: 'cinemaId', label: 'Cụm rạp', options: cinemaOptions }, activeFilter]}
        columns={[
          ...roomColumns.slice(0, 1),
          { key: 'cinemaId', header: 'Cụm rạp', render: (room) => cinemaNames.get(room.cinemaId) ?? '—' },
          ...roomColumns.slice(1),
        ]}
        publicKeys={['showtimes']}
        extraActions={(room) => (
          <Button type="button" variant="outline" size="sm" onClick={() => setSeatRoom(room)}>Sơ đồ ghế</Button>
        )}
      />
      {seatRoom && <SeatMapEditor room={seatRoom} onClose={() => setSeatRoom(null)} />}
    </>
  );
}

function AssignedCinema({ cinemaId }) {
  const cinema = useAdminDetail(`/cinemas/${cinemaId}`);
  return (
    <>
      {cinema.data && (
        <div className="border-l-2 pl-3">
          <p className="font-medium">{cinema.data.name}</p>
          <p className="text-sm text-muted-foreground">{cinema.data.address} · {cinema.data.city}</p>
        </div>
      )}
      {cinema.isPending && <p role="status" className="text-sm text-muted-foreground">Đang tải rạp được phân công…</p>}
      {cinema.error?.status === 404 ? (
        <p className="text-sm text-muted-foreground">Rạp được phân công hiện không có trong danh sách công khai.</p>
      ) : <AdminError query={cinema} />}
      <ResourceTable
        path={roomsPath} title="Phòng chiếu tại rạp được phân công" singular="phòng"
        defaultSort={sortByName} fixedFilters={{ cinemaId }} filters={[activeFilter]} columns={roomColumns}
      />
    </>
  );
}

export default function CinemasPage() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const section = params.get('section') === 'rooms' ? 'rooms' : 'cinemas';
  return (
    <section className="min-w-0 space-y-4">
      <h1 className="text-2xl font-semibold">Quản lý rạp và phòng chiếu</h1>
      {user.role === 'admin' ? (
        <>
          <AdminSections label="Quản lý rạp" sections={sections} selected={section} />
          {section === 'rooms' ? <RoomList /> : <CinemaList />}
        </>
      ) : user.cinemaId ? (
        <AssignedCinema key={user.cinemaId} cinemaId={user.cinemaId} />
      ) : <p role="status">Tài khoản chưa được gán rạp.</p>}
    </section>
  );
}
