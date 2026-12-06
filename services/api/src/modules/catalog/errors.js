export function apiError(status, code, message) {
  return Object.assign(new Error(message), { status, code });
}

export const notFound = () => apiError(404, 'NOT_FOUND', 'Không tìm thấy tài nguyên');
export const inUse = () => apiError(409, 'RESOURCE_IN_USE', 'Tài nguyên đang được sử dụng');
export const invalidInput = () => apiError(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ');
