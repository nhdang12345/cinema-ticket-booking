import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useSearchParams } from 'react-router';
import { api } from '@/lib/api.js';
import { formatDate, formatTime } from '@/lib/format.js';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ConfirmDialog } from '@/components/ConfirmDialog.jsx';
import { useAuth } from '@/features/auth/AuthContext.jsx';
import { AdminError, ResourceTable } from '@/features/admin-catalog/ResourceTable.jsx';
import { EditorField, EditorFooter, EditorSheet } from '@/features/admin-catalog/ResourceEditor.jsx';
import { useAdminMutation, useAdminOptions } from '@/features/admin-catalog/queries.js';
import { formatOptions, optionsFrom, requiredId } from '@/features/admin-catalog/fields.js';

const path = '/admin/showtimes';
const statusLabels = { draft: 'Nháp', on_sale: 'Đang bán', started: 'Đang chiếu', completed: 'Đã kết thúc' };
const statuses = Object.entries(statusLabels).map(([value, label]) => ({ value, label }));
const localFormatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const datetimeInput = (timestamp) => localFormatter.format(new Date(timestamp)).replace(' ', 'T');
const formatField = z.enum(['2D', '3D', 'IMAX'], 'Chọn định dạng.');
const showtimeSchema = z.object({
  cinemaId: requiredId,
  movieId: requiredId,
  roomId: requiredId,
  format: formatField,
  startsAt: z.iso.datetime({ local: true, precision: -1, message: 'Nhập ngày và giờ bắt đầu hợp lệ.' })
    .refine((value) => new Date(`${value}:00+07:00`).getUTCFullYear() >= 1, 'Năm chiếu phải từ 0001 đến 9999.'),
});

function ShowtimeEditor({ record, movies, cinemas, rooms, roomScope, onClose }) {
  const defaultStart = record.id ? datetimeInput(record.startsAt) : (record.date ? `${record.date}T19:00` : '');
  const { register, control, setValue, setError, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(showtimeSchema),
    defaultValues: {
      cinemaId: roomScope ?? record.cinemaId ?? '',
      movieId: record.movieId ?? '',
      roomId: record.roomId ?? '',
      format: record.format ?? '',
      startsAt: defaultStart,
    },
  });
  const cinemaId = useWatch({ control, name: 'cinemaId' });
  const roomId = useWatch({ control, name: 'roomId' });
  const eligibleRooms = (rooms.data ?? []).filter((room) => room.isActive && room.cinemaId === cinemaId);
  const room = eligibleRooms.find((item) => item.id === roomId);
  const availableCinemas = (cinemas.data ?? []).filter((cinema) => cinema.isActive);
  const availableMovies = (movies.data ?? []).filter((movie) => roomScope || movie.isActive);
  const blocked = movies.isPending || rooms.isPending || (!roomScope && cinemas.isPending);
  const failed = movies.isError || rooms.isError || (!roomScope && cinemas.isError);
  const save = useAdminMutation((body) => record.id ? api.patch(`${path}/${record.id}`, body) : api.post(path, body), {
    publicKeys: ['movies', 'showtimes'], success: 'Đã lưu suất chiếu.', onSuccess: onClose,
  });

  function submit(values) {
    if (blocked || failed || save.isPending) {
      return;
    }
    if (!availableMovies.some((movie) => movie.id === values.movieId)) {
      setError('movieId', { message: 'Chọn một phim đang hoạt động.' });
      return;
    }
    if (!room?.formats.includes(values.format)) {
      setError('format', { message: 'Chọn định dạng mà phòng đang hỗ trợ.' });
      return;
    }
    save.mutate({
      movieId: values.movieId, roomId: values.roomId, format: values.format,
      ...(record.id && values.startsAt === defaultStart ? {} : { startsAt: `${values.startsAt}:00+07:00` }),
    });
  }

  const fields = [
    { name: 'movieId', label: 'Phim', type: 'select', options: optionsFrom(availableMovies, 'title') },
    ...(!roomScope ? [{
      name: 'cinemaId', label: 'Cụm rạp', type: 'select', options: optionsFrom(availableCinemas),
      onChange: () => { setValue('roomId', ''); setValue('format', ''); },
    }] : []),
    {
      name: 'roomId', label: 'Phòng', type: 'select', options: optionsFrom(eligibleRooms), disabled: !cinemaId,
      onChange: () => setValue('format', ''),
    },
    {
      name: 'format', label: 'Định dạng', type: 'select', disabled: !room,
      options: formatOptions.filter(({ value }) => room?.formats.includes(value)),
    },
    { name: 'startsAt', label: 'Bắt đầu (giờ Việt Nam)', type: 'datetime-local' },
  ];
  return (
    <EditorSheet title={record.id ? 'Sửa suất chiếu' : 'Thêm suất chiếu'} description="Các trường có dấu * là bắt buộc." pending={save.isPending} onClose={onClose}>
      <form noValidate onSubmit={handleSubmit(submit)} className="flex min-h-0 flex-1 flex-col">
        <fieldset disabled={save.isPending || blocked || failed} className="min-w-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {blocked && <p role="status">Đang tải phim và phòng chiếu…</p>}
          {fields.map((field) => <EditorField key={field.name} field={field} register={register} error={errors[field.name]?.message} />)}
        </fieldset>
        <div className="space-y-2 px-5 pb-3">
          <AdminError query={movies} />
          <AdminError query={rooms} />
          {!roomScope && <AdminError query={cinemas} />}
          {save.isError && <p role="alert" className="text-destructive">{save.error.message}</p>}
        </div>
        <EditorFooter pending={save.isPending} disabled={blocked || failed} onClose={onClose} />
      </form>
    </EditorSheet>
  );
}

function PublishButton({ row, publish }) {
  return (
    <ConfirmDialog
      trigger={<Button type="button" size="sm" disabled={publish.isPending}>Mở bán</Button>}
      title="Mở bán suất chiếu?"
      description={`${row.movie.title} · ${formatTime(row.startsAt)} ${formatDate(row.startsAt)} · ${row.room.name}`}
      confirmText="Mở bán"
      onConfirm={() => publish.mutate(row.id)}
    />
  );
}

function ShowtimeList({ roomScope }) {
  const [editing, setEditing] = useState(null);
  const [params] = useSearchParams();
  const cinemas = useAdminOptions('/admin/cinemas', {}, !roomScope);
  const rooms = useAdminOptions('/admin/rooms', roomScope ? { cinemaId: roomScope } : {});
  const movies = useAdminOptions(roomScope ? '/movies' : '/admin/movies');
  const publish = useAdminMutation((id) => api.patch(`${path}/${id}/status`, { status: 'on_sale' }), {
    publicKeys: ['movies', 'showtimes'], success: 'Đã mở bán suất chiếu.',
  });
  const cinemaId = params.get('cinemaId');
  const cinemaNames = new Map(cinemas.data?.map((cinema) => [cinema.id, cinema.name]));
  const roomOptions = (rooms.data ?? [])
    .filter((room) => roomScope || !cinemaId || room.cinemaId === cinemaId)
    .map((room) => ({
      value: room.id,
      label: !roomScope && !cinemaId && cinemaNames.has(room.cinemaId)
        ? `${room.name} · ${cinemaNames.get(room.cinemaId)}`
        : room.name,
    }));
  const startCreate = (filters) => setEditing({
    cinemaId: roomScope ?? cinemas.data?.find((cinema) => cinema.id === filters.cinemaId && cinema.isActive)?.id,
    movieId: movies.data?.find((movie) => movie.id === filters.movieId && (roomScope || movie.isActive))?.id,
    date: z.iso.date().safeParse(filters.date).success ? filters.date : undefined,
  });
  return (
    <>
      {!roomScope && <AdminError query={cinemas} />}
      <AdminError query={rooms} />
      <AdminError query={movies} />
      {publish.isError && <p role="alert" className="text-sm text-destructive">{publish.error.message}</p>}
      <ResourceTable
        path={path} title="Lịch suất chiếu" singular="suất chiếu"
        defaultSort={{ key: 'startsAt', dir: 'desc' }}
        fixedFilters={roomScope ? { cinemaId: roomScope } : undefined}
        filters={[
          { name: 'date', label: 'Ngày chiếu', type: 'date' },
          ...(!roomScope ? [{ name: 'cinemaId', label: 'Cụm rạp', options: optionsFrom(cinemas.data), clears: 'roomId' }] : []),
          { name: 'roomId', label: 'Phòng', options: roomOptions },
          { name: 'movieId', label: 'Phim', options: optionsFrom(movies.data, 'title') },
          { name: 'format', label: 'Định dạng', options: formatOptions },
          { name: 'status', label: 'Trạng thái', options: statuses },
        ]}
        columns={[
          { key: 'movie', header: 'Phim', className: 'min-w-36 whitespace-normal', render: (row) => row.movie.title },
          { key: 'cinema', header: 'Cụm rạp', className: 'min-w-28 whitespace-normal', render: (row) => row.cinema.name },
          { key: 'room', header: 'Phòng', render: (row) => row.room.name },
          { key: 'format', header: 'Định dạng' },
          {
            key: 'startsAt', header: 'Giờ chiếu (VN)', sortable: true,
            render: ({ startsAt, endsAt }) => (
              <div>
                <p>{formatDate(startsAt)}</p>
                <p className="text-muted-foreground">{formatTime(startsAt)} – {formatTime(endsAt)}{formatDate(endsAt) !== formatDate(startsAt) && ` · ${formatDate(endsAt)}`}</p>
              </div>
            ),
          },
          { key: 'status', header: 'Trạng thái', render: (row) => <Badge variant={row.status === 'on_sale' ? 'default' : 'secondary'}>{statusLabels[row.status]}</Badge> },
        ]}
        onCreate={startCreate} onEdit={setEditing} canEdit={(row) => row.status === 'draft'}
        extraActions={(row) => row.status === 'draft' && <PublishButton row={row} publish={publish} />}
        publicKeys={['movies', 'showtimes']}
      />
      {editing && <ShowtimeEditor record={editing} movies={movies} cinemas={cinemas} rooms={rooms} roomScope={roomScope} onClose={() => setEditing(null)} />}
    </>
  );
}

export default function ShowtimesPage() {
  const { user } = useAuth();
  return (
    <section className="min-w-0 space-y-4">
      <h1 className="text-2xl font-semibold">Quản lý suất chiếu</h1>
      {user.role === 'manager' && !user.cinemaId
        ? <p role="status">Tài khoản chưa được gán rạp.</p>
        : <ShowtimeList key={`${user.id}:${user.role}:${user.cinemaId}`} roomScope={user.role === 'manager' ? user.cinemaId : undefined} />}
    </section>
  );
}
