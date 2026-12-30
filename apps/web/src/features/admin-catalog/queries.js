import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api.js';
import { useTableParams } from '@/hooks/useTableParams.js';
import { useAuth } from '@/features/auth/AuthContext.jsx';
import { allPages } from '@/features/catalog/api.js';

export function useAdminScope() {
  const { user } = useAuth();
  return [user?.id, user?.role, user?.cinemaId];
}

export function useAdminList(path, filters, defaultSort, sortable, fixedFilters) {
  const scope = useAdminScope();
  const table = useTableParams({ allowedFilters: filters.map(({ name }) => name), defaultSort });
  const sort = sortable.includes(table.sort?.key) ? table.sort : defaultSort;
  const page = Math.min(2147483647, Math.trunc(table.page));
  const pageSize = Math.max(1, Math.trunc(table.pageSize));
  const query = {
    ...table.filters, ...fixedFilters, page, pageSize,
    sort: sort && `${sort.key}:${sort.dir}`,
  };
  const result = useQuery({
    queryKey: ['admin-catalog', path, scope, 'list', query],
    queryFn: ({ signal }) => api.get(path, { query, signal }),
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === path
      && scope.every((value, index) => value === previousQuery.queryKey[2][index])
        ? previous
        : undefined,
  });
  return { table: { ...table, page, pageSize, sort }, result };
}

export function useAdminOptions(path, filters = {}, enabled = true) {
  const scope = useAdminScope();
  return useQuery({
    queryKey: ['admin-catalog', path, scope, 'options', filters],
    queryFn: ({ signal }) => allPages(path, signal, filters),
    enabled,
  });
}

export function useAdminDetail(path) {
  const scope = useAdminScope();
  return useQuery({
    queryKey: ['admin-catalog', path, scope, 'detail'],
    queryFn: ({ signal }) => api.get(path, { signal }).then((response) => response.data),
  });
}

export function useAdminMutation(mutationFn, { publicKeys = [], success, onSuccess }) {
  const client = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['admin-catalog'] }),
        ...publicKeys.map((key) => client.invalidateQueries({ queryKey: [key] })),
      ]);
      toast.success(success);
      onSuccess?.();
    },
  });
}
