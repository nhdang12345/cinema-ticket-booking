import { toast } from 'sonner';
import { ApiError } from './api.js';

const DEFAULT_MESSAGES = {
  400: 'Dữ liệu không hợp lệ',
  401: 'Vui lòng đăng nhập lại',
  403: 'Bạn không có quyền thực hiện thao tác này',
  404: 'Không tìm thấy dữ liệu',
  409: 'Dữ liệu đã thay đổi, vui lòng thử lại',
  413: 'Dữ liệu gửi lên quá lớn',
  422: 'Dữ liệu không hợp lệ',
  429: 'Bạn thao tác quá nhanh, vui lòng thử lại sau',
};

export function getErrorMessage(error) {
  if (error instanceof ApiError) {
    return error.message || DEFAULT_MESSAGES[error.status] || 'Đã có lỗi xảy ra';
  }
  if (error?.name === 'TypeError') return 'Không kết nối được tới máy chủ';
  return 'Đã có lỗi xảy ra';
}

/** Dùng trong onError của useMutation: onError: toastError */
export function toastError(error) {
  toast.error(getErrorMessage(error));
}