const labels = {
  pending: 'Đang chờ thanh toán',
  succeeded: 'Thanh toán thành công',
  failed: 'Thanh toán thất bại',
  expired: 'Phiên thanh toán đã hết hạn',
};

const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
const time = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
});
const htmlEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => htmlEntities[character]);

export function renderCheckout(session, returnUrl) {
  const actions = session.status === 'pending'
    ? `<form method="post">
         <button type="submit" name="result" value="succeeded">Mô phỏng thành công</button>
         <button type="submit" name="result" value="failed">Mô phỏng thất bại</button>
       </form>`
    : `<p><a href="${escapeHtml(returnUrl)}">Quay về trang đặt vé</a></p>`;

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Thanh toán giả lập · Cinema</title>
  <style>
    :root { color-scheme: light; font-family: system-ui, sans-serif; color: #182233; background: #f3f5fa; }
    body { margin: 0; display: grid; place-items: center; min-height: 100vh; padding: 1rem; box-sizing: border-box; }
    main { width: min(100%, 30rem); box-sizing: border-box; padding: clamp(1.25rem, 5vw, 2.5rem); background: white; border: 1px solid #bfc9d9; border-radius: 1rem; }
    h1 { font-size: 1.65rem; margin: 0; }
    dl { display: grid; grid-template-columns: 1fr auto; gap: .75rem; margin: 1.5rem 0; }
    dd { margin: 0; font-weight: 600; text-align: right; }
    form { display: flex; gap: .65rem; flex-wrap: wrap; }
    button { flex: 1 1 12rem; font: inherit; padding: .65rem 1rem; border-radius: .4rem; cursor: pointer; border: 1px solid #1a47a3; }
    button[value="succeeded"] { background: #1a47a3; color: white; }
    button[value="failed"] { background: white; color: #1a47a3; }
    a { color: #1a47a3; }
    :focus-visible { outline: 3px solid #b0440c; outline-offset: 3px; }
  </style>
</head>
<body>
  <main>
    <h1>Thanh toán giả lập</h1>
    <p>Phiên mô phỏng dùng để kiểm thử đặt vé.</p>
    <dl>
      <dt>Số tiền</dt><dd>${escapeHtml(money.format(session.amount))}</dd>
      <dt>Hạn thanh toán</dt><dd>${escapeHtml(time.format(new Date(session.expiresAt)))}</dd>
      <dt>Trạng thái</dt><dd>${escapeHtml(labels[session.status])}</dd>
    </dl>
    ${actions}
  </main>
</body>
</html>`;
}
