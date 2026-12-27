/** Rời SPA để sang trang thanh toán; chỉ chấp nhận http/https. */
export function redirectTo(url) {
  if (!/^https?:$/.test(new URL(url).protocol)) throw new Error('Địa chỉ thanh toán không hợp lệ');
  window.location.assign(url);
}
