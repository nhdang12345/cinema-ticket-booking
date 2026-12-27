import { z } from 'zod';
import * as s from './schemas.js';

const jsonSchema = (schema) => {
  const { $schema, ...rest } = z.toJSONSchema(schema, { io: 'input' });
  return rest;
};
const error = { $ref: '#/components/responses/ApiError' };

const scopeNote = 'Admin xem mọi rạp hoặc lọc bằng cinemaId. Manager luôn chỉ xem rạp của mình, gửi cinemaId khác trả 404. ';
const salesNote = 'Doanh thu gồm vé và combo của đơn đã xác nhận, tính theo ngày xác nhận (giờ Việt Nam); không tính đơn đã hủy. ';
const occupancyNote = 'occupancyRate = ghế đã bán / tổng ghế của các suất đã mở bán có giờ chiếu trong khoảng, từ 0 đến 1; '
  + 'ghế đôi tính là một ghế. ';

export function buildReportOpenApi() {
  const paths = {};
  function add(path, operationId, summary, description, query, dto) {
    const { properties, required = [] } = jsonSchema(query);
    paths[`/admin/reports/${path}`] = { get: {
      operationId, summary, description: description.trim(), tags: ['Reports'],
      security: [{ bearerAuth: [] }], 'x-roles': ['admin', 'manager'], 'x-reject-unknown-query': true,
      parameters: Object.entries(properties).map(([name, schema]) => ({
        name, in: 'query', required: required.includes(name), schema,
      })),
      responses: {
        200: { description: 'Thành công', content: { 'application/json': { schema: jsonSchema(dto) } } },
        400: error, 401: error, 403: error, 404: error, 500: error,
      },
    } };
  }

  const rangeNote = `Khoảng from–to tính cả hai đầu, tối đa ${s.MAX_RANGE_DAYS} ngày. `;
  add('summary', 'getReportSummary', 'Tổng doanh thu, số vé và tỉ lệ lấp đầy',
    salesNote + occupancyNote + scopeNote + rangeNote, s.reportQuery, s.summaryDto);
  add('revenue-by-day', 'getRevenueByDay', 'Doanh thu theo ngày',
    `${salesNote}Ngày không bán được vé vẫn có dòng với giá trị 0. ${scopeNote}${rangeNote}`,
    s.reportQuery, s.revenueByDayDto);
  add('top-movies', 'getTopMovies', 'Phim có doanh thu cao nhất',
    `${salesNote}Chỉ gồm phim có đơn trong khoảng. ${occupancyNote}${scopeNote}${rangeNote}`,
    s.topMoviesQuery, s.topMoviesDto);
  add('by-cinema', 'getRevenueByCinema', 'Doanh thu theo rạp',
    `${salesNote}Gồm cả rạp chưa bán được vé. ${occupancyNote}${scopeNote}${rangeNote}`,
    s.byCinemaQuery, s.byCinemaDto);

  return {
    tags: [{ name: 'Reports', description: 'Thống kê doanh thu, số vé và tỉ lệ lấp đầy' }],
    paths,
  };
}
