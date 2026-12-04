// API client dùng chung cho cả nhóm.
// - Tự gắn access token (lấy từ bộ nhớ, KHÔNG dùng localStorage).
// - Gửi kèm cookie (refresh token HttpOnly) với credentials: 'include'.
// - Gặp 401 thì gọi refresh một lần rồi thử lại (TV1 đăng ký hàm refresh qua configureAuth).
// - Lỗi luôn ném ra ApiError theo format chung { error: { code, message, details } }.

const BASE_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let getAccessToken = () => null;
let refreshSession = null; // async () => boolean
let refreshing = null;

/** TV1 gọi hàm này trong AuthProvider để nối API client với phiên đăng nhập. */
export function configureAuth({ getToken, refresh } = {}) {
  if (getToken) getAccessToken = getToken;
  if (refresh) refreshSession = refresh;
}

// Nhiều request cùng bị 401 thì chỉ refresh một lần.
function tryRefresh() {
  if (!refreshSession) return Promise.resolve(false);
  refreshing ??= refreshSession()
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

function buildUrl(path, query) {
  const url = new URL(BASE_URL + path, window.location.origin);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === '') continue;
      url.searchParams.set(key, String(value));
    }
  }
  return url.toString();
}

async function request(path, options = {}, retried = false) {
  const { method = 'GET', body, query, signal, headers = {} } = options;
  const token = getAccessToken();

  const res = await fetch(buildUrl(path, query), {
    method,
    signal,
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 401 && !retried && !path.startsWith('/auth/')) {
    const refreshed = await tryRefresh();
    if (refreshed) return request(path, options, true);
  }

  if (res.status === 204) return null;

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = data?.error ?? {};
    throw new ApiError(res.status, err.code ?? 'HTTP_ERROR', err.message ?? 'Đã có lỗi xảy ra', err.details);
  }
  return data;
}

export const api = {
  get: (path, options) => request(path, { ...options, method: 'GET' }),
  post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
  put: (path, body, options) => request(path, { ...options, method: 'PUT', body }),
  patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
  delete: (path, options) => request(path, { ...options, method: 'DELETE' }),
};