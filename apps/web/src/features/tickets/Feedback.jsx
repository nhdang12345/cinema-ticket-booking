import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { getErrorMessage } from '@/lib/errors.js';

export function ErrorAlert({ children }) {
  return (
    <div
      role="alert"
      className="rounded-md border border-red-700 bg-red-50 px-3 py-2 text-sm text-red-900"
    >
      {children}
    </div>
  );
}

export function QueryError({ query }) {
  return (
    <div className="space-y-2">
      <ErrorAlert>{getErrorMessage(query.error)}</ErrorAlert>
      <Button variant="outline" size="sm" onClick={() => query.refetch()} disabled={query.isFetching}>
        Thử lại
      </Button>
    </div>
  );
}

export function PageLoading() {
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">Đang tải...</span>
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}
