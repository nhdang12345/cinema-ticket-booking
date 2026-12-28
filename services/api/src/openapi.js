import { API_BASE_PATH } from './api-path.js';
import { buildPasswordResetOpenApi } from './modules/auth/password-reset-openapi.js';
import { buildBookingManageOpenApi } from './modules/bookings/manage-openapi.js';
import { buildBookingOpenApi } from './modules/bookings/openapi.js';
import { buildCatalogOpenApi } from './modules/catalog/openapi.js';
import { buildCinemaOpenApi } from './modules/cinemas/openapi.js';
import { buildHoldOpenApi } from './modules/holds/openapi.js';
import { buildPaymentWebhookOpenApi } from './modules/payments/openapi.js';
import { buildReportOpenApi } from './modules/reports/openapi.js';
import { buildShowtimeOpenApi } from './modules/showtimes/openapi.js';

export function buildApiOpenApi() {
  const fragments = [
    buildCinemaOpenApi(),
    buildCatalogOpenApi(),
    buildShowtimeOpenApi(),
    buildHoldOpenApi(),
    buildBookingOpenApi(),
    buildBookingManageOpenApi(),
    buildPaymentWebhookOpenApi(),
    buildPasswordResetOpenApi(),
    buildReportOpenApi(),
  ];
  const paths = {};

  for (const fragment of fragments) {
    for (const [path, operations] of Object.entries(fragment.paths)) {
      paths[path] ??= {};
      for (const [method, operation] of Object.entries(operations)) {
        if (Object.hasOwn(paths[path], method)) {
          throw new Error(`Trùng OpenAPI operation: ${method.toUpperCase()} ${path}`);
        }
        paths[path][method] = operation;
      }
    }
  }

  return {
    openapi: '3.1.0',
    info: {
      title: 'Cinema Ticket Booking API',
      version: '0.1.0',
      description: 'API lõi cho rạp, phòng, phim, combo, suất chiếu, giữ ghế, đặt vé, báo cáo và webhook thanh toán. '
        + 'Các route quản trị cần middleware xác thực của TV1. '
        + 'Khi vượt hạn mức request, API trả 429 RATE_LIMITED trước khi đọc JSON.',
    },
    servers: [{ url: API_BASE_PATH }],
    tags: fragments.flatMap(({ tags }) => tags),
    paths,
    // Fragments share the same bearer scheme and API error response.
    components: fragments[0].components,
  };
}
