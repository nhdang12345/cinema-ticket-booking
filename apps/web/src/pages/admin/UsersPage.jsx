import { useEffect, useId, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/ConfirmDialog.jsx';
import { DataTable } from '@/components/DataTable.jsx';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  listCinemaOptions,
  listUsers,
  lockUser,
  unlockUser,
  updateUserAccess,
} from '@/features/users/api.js';

const PAGE_SIZE = 20;
const USERS_QUERY_KEY = ['admin', 'users'];
const EMPTY_FILTERS = { q: '', role: '', cinemaId: '', status: '' };
const ROLE_LABELS = {
  customer: 'Khách hàng',
  staff: 'Nhân viên',
  manager: 'Quản lý rạp',
  admin: 'Quản trị viên',
};
const EDITABLE_ROLES = ['customer', 'staff', 'manager'];
const SELECT_CLASS = 'w-full rounded-md border bg-background px-3 py-2';

function UserAccessForm({ user, cinemas, cinemasLoading, cinemasFailed, onClose }) {
  const roleId = useId();
  const roleInput = useRef(null);
  const cinemaInputId = useId();
  const [role, setRole] = useState(user.role);
  const [cinemaId, setCinemaId] = useState(user.cinemaId ?? '');
  const queryClient = useQueryClient();

  const needsCinema = role === 'staff' || role === 'manager';
  const hasCinema = cinemas.some((cinema) => cinema.id === cinemaId);
  const canSave = !needsCinema || (!cinemasLoading && !cinemasFailed && hasCinema);
  const update = useMutation({
    mutationFn: (access) => updateUserAccess(user.id, access),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: USERS_QUERY_KEY });
      toast.success('Đã cập nhật quyền người dùng');
      onClose();
    },
  });

  useEffect(() => {
    roleInput.current?.focus();
  }, []);

  function handleSubmit(event) {
    event.preventDefault();
    if (!canSave || update.isPending) return;

    update.mutate({ role, cinemaId: needsCinema ? cinemaId : null });
  }

  return (
    <section className="max-w-lg rounded-md border bg-background p-4">
      <h2 className="mb-4 break-words text-lg font-semibold">Chỉnh quyền cho {user.fullName}</h2>
      <form className="space-y-4" onSubmit={handleSubmit}>
        <div className="space-y-1">
          <label htmlFor={roleId} className="block text-sm font-medium">Vai trò</label>
          <select
            id={roleId}
            ref={roleInput}
            className={SELECT_CLASS}
            value={role}
            disabled={update.isPending}
            onChange={(event) => {
              const nextRole = event.target.value;
              setRole(nextRole);
              if (nextRole === 'customer') setCinemaId('');
            }}
          >
            {EDITABLE_ROLES.map((option) => (
              <option key={option} value={option}>{ROLE_LABELS[option]}</option>
            ))}
          </select>
        </div>

        {needsCinema && (
          <div className="space-y-1">
            <label htmlFor={cinemaInputId} className="block text-sm font-medium">Cụm rạp</label>
            <select
              id={cinemaInputId}
              className={SELECT_CLASS}
              value={hasCinema ? cinemaId : ''}
              onChange={(event) => setCinemaId(event.target.value)}
              disabled={cinemasLoading || cinemasFailed || update.isPending}
              required
            >
              <option value="">Chọn cụm rạp</option>
              {cinemas.map((cinema) => (
                <option key={cinema.id} value={cinema.id}>{cinema.name}</option>
              ))}
            </select>
            {cinemasLoading && <p role="status">Đang tải danh sách rạp…</p>}
            {cinemasFailed && <p role="alert" className="text-destructive">Không thể tải danh sách rạp.</p>}
          </div>
        )}

        {update.isError && (
          <p role="alert" className="text-destructive">{update.error.message}</p>
        )}

        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={!canSave || update.isPending}>
            {update.isPending ? 'Đang lưu…' : 'Lưu thay đổi'}
          </Button>
          <Button type="button" variant="outline" onClick={onClose} disabled={update.isPending}>
            Hủy
          </Button>
        </div>
      </form>
    </section>
  );
}

export default function UsersPage() {
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const [draftFilters, setDraftFilters] = useState(EMPTY_FILTERS);
  const [filters, setFilters] = useState(EMPTY_FILTERS);

  const queryClient = useQueryClient();

  const changeLockStatus = useMutation({
    mutationFn: ({ userId, locked }) => locked ? unlockUser(userId) : lockUser(userId),
    onSuccess: async (_result, { locked }) => {
      await queryClient.invalidateQueries({ queryKey: USERS_QUERY_KEY });
      toast.success(locked ? 'Đã mở khóa tài khoản' : 'Đã khóa tài khoản');
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  const users = useQuery({
    queryKey: [...USERS_QUERY_KEY, page, PAGE_SIZE, filters],
    queryFn: ({ signal }) => listUsers({ page, pageSize: PAGE_SIZE, ...filters, signal }),
  });
  const cinemaOptions = useQuery({
    queryKey: ['admin', 'cinema-options'],
    queryFn: ({ signal }) => listCinemaOptions({ signal }),
  });
  const cinemas = cinemaOptions.data ?? [];
  const cinemaNames = new Map(cinemas.map((cinema) => [cinema.id, cinema.name]));

  const totalUsers = users.data?.pagination.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(totalUsers / PAGE_SIZE));
  if (users.isSuccess && page > lastPage) {
    setPage(lastPage);
  }

  function updateDraftFilter(name, value) {
    setDraftFilters((current) => ({ ...current, [name]: value }));
  }

  function applyFilters(event) {
    event.preventDefault();
    setFilters({ ...draftFilters, q: draftFilters.q.trim() });
    setPage(1);
  }

  function clearFilters() {
    setDraftFilters(EMPTY_FILTERS);
    setFilters(EMPTY_FILTERS);
    setPage(1);
  }

  const columns = [
    { key: 'fullName', header: 'Họ và tên' },
    { key: 'email', header: 'Email' },
    { key: 'role', header: 'Vai trò', render: (user) => ROLE_LABELS[user.role] ?? user.role },
    {
      key: 'cinemaId',
      header: 'Cụm rạp',
      render: (user) => {
        if (!user.cinemaId) return 'Chưa gán';
        return cinemaNames.get(user.cinemaId) ?? (cinemaOptions.isPending ? 'Đang tải…' : 'Không rõ tên rạp');
      },
    },
    {
      key: 'lockedAt',
      header: 'Trạng thái',
      render: (user) => user.lockedAt ? 'Đã khóa' : 'Đang mở',
    },
    {
      key: 'actions',
      header: 'Thao tác',
      render: (user) => {
        if (user.role === 'admin') return '—';

        const locked = Boolean(user.lockedAt);
        const actionLabel = locked ? 'Mở khóa' : 'Khóa';
        const pending = changeLockStatus.isPending
          && changeLockStatus.variables?.userId === user.id;
        const disabled = Boolean(editing) || changeLockStatus.isPending;
        const changeLock = () => changeLockStatus.mutate({ userId: user.id, locked });
        const lockButton = (
          <Button
            type="button"
            variant={locked ? 'outline' : 'destructive'}
            size="sm"
            aria-label={`${actionLabel} tài khoản ${user.fullName}`}
            onClick={locked ? changeLock : undefined}
            disabled={disabled}
          >
            {pending ? 'Đang xử lý…' : actionLabel}
          </Button>
        );

        return (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Chỉnh quyền cho ${user.fullName}`}
              onClick={() => setEditing(user)}
              disabled={disabled}
            >
              Chỉnh quyền
            </Button>
            {locked ? lockButton : (
              <ConfirmDialog
                trigger={lockButton}
                title={`Khóa tài khoản ${user.fullName}?`}
                description="Người này sẽ bị đăng xuất và không đăng nhập lại được cho đến khi bạn mở khóa."
                confirmText="Khóa tài khoản"
                destructive
                onConfirm={changeLock}
              />
            )}
          </div>
        );
      },
    },
  ];

  return (
    <section className="min-w-0 space-y-4">
      <h1 className="text-2xl font-semibold">Quản lý người dùng</h1>

      <form
        aria-label="Bộ lọc người dùng"
        className="grid gap-3 rounded-md border bg-background p-4 sm:grid-cols-2 xl:grid-cols-4"
        onSubmit={applyFilters}
      >
        <label className="min-w-0 space-y-1">
          <span className="block text-sm font-medium">Tên hoặc email</span>
          <Input
            type="search"
            maxLength={100}
            value={draftFilters.q}
            onChange={(event) => updateDraftFilter('q', event.target.value)}
          />
        </label>

        <label className="min-w-0 space-y-1">
          <span className="block text-sm font-medium">Lọc theo vai trò</span>
          <select
            className={SELECT_CLASS}
            value={draftFilters.role}
            onChange={(event) => updateDraftFilter('role', event.target.value)}
          >
            <option value="">Tất cả vai trò</option>
            {Object.entries(ROLE_LABELS).map(([role, label]) => (
              <option key={role} value={role}>{label}</option>
            ))}
          </select>
        </label>

        <label className="min-w-0 space-y-1">
          <span className="block text-sm font-medium">Lọc theo cụm rạp</span>
          <select
            className={SELECT_CLASS}
            value={draftFilters.cinemaId}
            disabled={cinemaOptions.isPending || cinemaOptions.isError}
            onChange={(event) => updateDraftFilter('cinemaId', event.target.value)}
          >
            <option value="">Tất cả cụm rạp</option>
            {cinemas.map((cinema) => (
              <option key={cinema.id} value={cinema.id}>{cinema.name}</option>
            ))}
          </select>
        </label>

        <label className="min-w-0 space-y-1">
          <span className="block text-sm font-medium">Lọc theo trạng thái</span>
          <select
            className={SELECT_CLASS}
            value={draftFilters.status}
            onChange={(event) => updateDraftFilter('status', event.target.value)}
          >
            <option value="">Tất cả trạng thái</option>
            <option value="active">Đang mở</option>
            <option value="locked">Đã khóa</option>
          </select>
        </label>

        {cinemaOptions.isError && (
          <p className="text-sm text-destructive sm:col-span-2 xl:col-span-4">
            Không thể tải bộ lọc cụm rạp.
          </p>
        )}

        <div className="flex flex-wrap gap-2 sm:col-span-2 xl:col-span-4">
          <Button type="submit">Áp dụng</Button>
          <Button type="button" variant="outline" onClick={clearFilters}>
            Xóa bộ lọc
          </Button>
        </div>
      </form>

      {editing && (
        <UserAccessForm
          key={editing.id}
          user={editing}
          cinemas={cinemas}
          cinemasLoading={cinemaOptions.isPending}
          cinemasFailed={cinemaOptions.isError}
          onClose={() => setEditing(null)}
        />
      )}

      {users.isError ? (
        <div className="space-y-2">
          <p role="alert" className="text-destructive">{users.error.message}</p>
          <Button type="button" variant="outline" onClick={() => users.refetch()} disabled={users.isFetching}>
            Tải lại danh sách
          </Button>
        </div>
      ) : (
        <DataTable
          caption="Danh sách người dùng"
          columns={columns}
          rows={users.data?.data ?? []}
          total={totalUsers}
          page={page}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
          isLoading={users.isPending}
          emptyText="Không tìm thấy người dùng phù hợp"
        />
      )}
    </section>
  );
}
