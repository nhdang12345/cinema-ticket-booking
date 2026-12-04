import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './api.js';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000, // dữ liệu "còn mới" trong 1 phút, không gọi lại API
      refetchOnWindowFocus: false,
      // Lỗi 4xx (sai dữ liệu, không có quyền...) thì không thử lại
      retry: (failureCount, error) =>
        !(error instanceof ApiError && error.status < 500) && failureCount < 2,
    },
  },
});