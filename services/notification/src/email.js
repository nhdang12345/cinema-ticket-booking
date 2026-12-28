import nodemailer from 'nodemailer';
import QRCode from 'qrcode';
import { parseSender } from './config.js';

const htmlEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (value) => value.replace(/[&<>"']/g, (character) => htmlEntities[character]);
const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';
const showtimeFormat = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
});

/** inlineImages = false: mã QR là file đính kèm, dùng khi nhà cung cấp không hỗ trợ ảnh nhúng (cid). */
export async function renderEmail({ template, data }, notificationId, { inlineImages = true } = {}) {
  if (template === 'verify_email') {
    const { fullName, verificationUrl } = data;
    return {
      subject: 'Xác thực tài khoản Cinema',
      text: `Xin chào ${fullName},\n\nXác thực email của bạn tại ${verificationUrl}\n`,
      html: `<p>Xin chào ${escapeHtml(fullName)},</p>`
        + `<p><a href="${escapeHtml(verificationUrl)}">Xác thực email</a></p>`
        + `<p>Nếu không bấm được, hãy sao chép địa chỉ này vào trình duyệt:<br>${escapeHtml(verificationUrl)}</p>`,
    };
  }

  if (template === 'password_reset') {
    const { fullName, resetUrl } = data;
    const subject = 'Đặt lại mật khẩu Cinema';
    const note = 'Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua email này.';
    return {
      subject,
      text: `Xin chào ${fullName},\n\nĐặt lại mật khẩu tại ${resetUrl}\n\n${note}\n`,
      html: `<p>Xin chào ${escapeHtml(fullName)},</p>`
        + `<p><a href="${escapeHtml(resetUrl)}">Đặt lại mật khẩu</a></p>`
        + `<p>Nếu không bấm được, hãy sao chép địa chỉ này vào trình duyệt:<br>${escapeHtml(resetUrl)}</p>`
        + `<p>${note}</p>`,
    };
  }

  const { bookingCode, showtime, tickets } = data;
  const startsAt = showtimeFormat.format(new Date(showtime.startsAt));
  const attachments = await Promise.all(tickets.map(async ({ seatLabel, qrToken }, index) => ({
    filename: `ve-${index + 1}-ghe-${seatLabel.replace(/[^A-Za-z0-9]+/g, '-')}.png`,
    cid: `ticket-${index + 1}-${notificationId}@cinema.local`,
    content: await QRCode.toBuffer(qrToken, { type: 'png', width: 300, errorCorrectionLevel: 'M' }),
    contentType: 'image/png',
  })));

  return {
    subject: 'Vé điện tử Cinema',
    text: [
      `Mã đặt chỗ: ${bookingCode}`,
      `Phim: ${showtime.movieTitle}`,
      `Suất chiếu: ${startsAt} · ${showtime.cinemaName} · ${showtime.roomName}`,
      `Ghế: ${tickets.map(({ seatLabel }) => seatLabel).join(', ')}`,
      'Xuất trình mã QR trong email khi vào rạp.',
    ].join('\n'),
    html: `<h1>Vé điện tử Cinema</h1><p>Mã đặt chỗ: <strong>${escapeHtml(bookingCode)}</strong></p>`
      + `<p>${escapeHtml(showtime.movieTitle)} · ${escapeHtml(startsAt)}<br>`
      + `${escapeHtml(showtime.cinemaName)} · ${escapeHtml(showtime.roomName)}</p>`
      + tickets.map(({ seatLabel }, index) => {
        const label = escapeHtml(seatLabel);
        if (!inlineImages) return `<p>Ghế ${label}: mã QR trong file đính kèm <strong>${attachments[index].filename}</strong></p>`;
        return `<p>Ghế ${label}<br><img src="cid:${attachments[index].cid}" alt="Mã QR ghế ${label}" width="220" height="220"></p>`;
      }).join(''),
    attachments,
  };
}

// Brevo coi {{ }} và {% %} trong nội dung là cú pháp template. Tên người dùng, tên phim không được chạy như template.
const literalHtml = (html) => html.replaceAll('{', '&#123;');
const literalText = (text) => text.replace(/\{(?=[{%#])/g, '{ ');

/** Gửi qua HTTPS vì Render gói miễn phí chặn các cổng SMTP. */
function createBrevoSender({ BREVO_API_KEY, MAIL_FROM }) {
  const sender = parseSender(MAIL_FROM);

  return async (payload, notificationId) => {
    const { subject, html, text, attachments = [] } = await renderEmail(payload, notificationId, { inlineImages: false });
    const response = await fetch(BREVO_URL, {
      method: 'POST',
      headers: { 'api-key': BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        sender,
        to: [{ email: payload.recipient }],
        subject,
        htmlContent: literalHtml(html),
        textContent: literalText(text),
        ...(attachments.length > 0 && {
          attachment: attachments.map(({ filename, content }) => ({ name: filename, content: content.toString('base64') })),
        }),
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) {
      await response.body?.cancel();
      return;
    }

    // Chỉ giữ mã lỗi để ghi log. Thông báo của Brevo có thể chứa địa chỉ email.
    const body = await response.json().catch(() => null);
    const reason = /^[a-z_]{1,40}$/.test(body?.code ?? '') ? `_${body.code}` : '';
    throw Object.assign(new Error('Brevo từ chối email'), { code: `BREVO_${response.status}${reason}` });
  };
}

function createSmtpSender(config) {
  const transport = nodemailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_PORT === 465,
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 10000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });

  return async (payload, notificationId) => {
    const message = await renderEmail(payload, notificationId);
    await transport.sendMail({
      ...message,
      from: config.MAIL_FROM,
      to: payload.recipient,
      messageId: `<${notificationId}@cinema.local>`,
    });
  };
}

export function createEmailSender(config) {
  return config.BREVO_API_KEY ? createBrevoSender(config) : createSmtpSender(config);
}
