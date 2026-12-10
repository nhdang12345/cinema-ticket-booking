import nodemailer from 'nodemailer';
import QRCode from 'qrcode';

const htmlEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (value) => value.replace(/[&<>"']/g, (character) => htmlEntities[character]);
const showtimeFormat = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
});

export async function renderEmail({ template, data }, notificationId) {
  if (template === 'verify_email') {
    const { fullName, verificationUrl } = data;
    return {
      subject: 'Xác thực tài khoản Cinema',
      text: `Xin chào ${fullName},\n\nXác thực email của bạn tại ${verificationUrl}\n`,
      html: `<p>Xin chào ${escapeHtml(fullName)},</p>`
        + `<p><a href="${escapeHtml(verificationUrl)}">Xác thực email</a></p>`,
    };
  }

  const { bookingCode, showtime, tickets } = data;
  const startsAt = showtimeFormat.format(new Date(showtime.startsAt));
  const attachments = await Promise.all(tickets.map(async ({ qrToken }, index) => ({
    filename: `ve-${index + 1}.png`,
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
        return `<p>Ghế ${label}<br><img src="cid:${attachments[index].cid}" alt="Mã QR ghế ${label}" width="220" height="220"></p>`;
      }).join(''),
    attachments,
  };
}

export function createEmailSender(config) {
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
