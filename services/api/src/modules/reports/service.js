import { notFound } from '../catalog/errors.js';

const TIME_ZONE = 'Asia/Ho_Chi_Minh';

// sold: đơn đã xác nhận, tính theo thời điểm xác nhận. Đơn đã hủy có status 'cancelled' nên không được tính.
// Số ghế đếm trong subquery để tiền của đơn không bị nhân lên theo số ghế.
const SOLD = `sold AS (
  SELECT b.total_amount, b.combo_total, b.confirmed_at, s.movie_id, r.cinema_id,
    (SELECT count(*) FROM booking_seats AS bs WHERE bs.booking_id = b.id) AS seats
  FROM bookings AS b
  JOIN showtimes AS s ON s.id = b.showtime_id
  JOIN rooms AS r ON r.id = s.room_id
  WHERE b.status = 'confirmed'
    AND b.confirmed_at >= :start AND b.confirmed_at < :end
    AND (CAST(:cinemaId AS uuid) IS NULL OR r.cinema_id = :cinemaId)
)`;

// shows: suất đã mở bán có giờ chiếu trong khoảng, kèm số ghế của phòng và số ghế đã bán (bán lúc nào cũng tính).
const SHOWS = `shows AS (
  SELECT s.movie_id, r.cinema_id, capacity.seats AS capacity, coalesce(filled.seats, 0) AS filled
  FROM showtimes AS s
  JOIN rooms AS r ON r.id = s.room_id
  JOIN (SELECT room_id, count(*) AS seats FROM seats GROUP BY room_id) AS capacity ON capacity.room_id = s.room_id
  LEFT JOIN (
    SELECT b.showtime_id, count(*) AS seats
    FROM bookings AS b
    JOIN showtimes AS t ON t.id = b.showtime_id
    JOIN booking_seats AS bs ON bs.booking_id = b.id
    WHERE b.status = 'confirmed' AND t.starts_at >= :start AND t.starts_at < :end
    GROUP BY b.showtime_id
  ) AS filled ON filled.showtime_id = s.id
  WHERE s.status <> 'draft'
    AND s.starts_at >= :start AND s.starts_at < :end
    AND (CAST(:cinemaId AS uuid) IS NULL OR r.cinema_id = :cinemaId)
)`;

const occupancy = (row) => {
  const capacity = Number(row.capacity);
  return capacity > 0 ? Math.round((Number(row.filled) / capacity) * 10_000) / 10_000 : 0;
};
const sales = (row) => ({ revenue: Number(row.revenue), ticketsSold: Number(row.tickets) });

/** 00:00 giờ Việt Nam của ngày đầu, tới trước 00:00 của ngày sau ngày cuối. */
function toBounds({ from, to }) {
  const start = new Date(`${from}T00:00:00+07:00`);
  const end = new Date(`${to}T00:00:00+07:00`);
  end.setUTCDate(end.getUTCDate() + 1);
  return { start, end };
}

export function createReportService(db) {
  // cinemaScope null là admin: xem được mọi rạp. Manager hỏi rạp khác thì coi như không tồn tại.
  function toParams(input, cinemaScope) {
    if (cinemaScope && input.cinemaId && input.cinemaId !== cinemaScope.toLowerCase()) throw notFound();
    return { ...toBounds(input), cinemaId: cinemaScope ?? input.cinemaId ?? null };
  }
  const select = async (sql, params) => (await db.raw(sql, params)).rows;

  // Doanh thu và lấp đầy tính trên hai tập dữ liệu khác nhau nên gộp riêng rồi mới ghép theo nhóm.
  const groupBy = (column) => `
    sales AS (
      SELECT ${column} AS id, sum(total_amount) AS revenue, sum(seats) AS tickets FROM sold GROUP BY ${column}
    ),
    fill AS (
      SELECT ${column} AS id, sum(capacity) AS capacity, sum(filled) AS filled FROM shows GROUP BY ${column}
    )`;

  return {
    async summary(input, cinemaScope) {
      const [row] = await select(`WITH ${SOLD}, ${SHOWS}
        SELECT sales.*, fill.*
        FROM (
          SELECT coalesce(sum(total_amount), 0) AS revenue, coalesce(sum(combo_total), 0) AS combo_revenue,
            coalesce(sum(seats), 0) AS tickets, count(*) AS bookings
          FROM sold
        ) AS sales
        CROSS JOIN (SELECT sum(capacity) AS capacity, sum(filled) AS filled FROM shows) AS fill`,
      toParams(input, cinemaScope));
      return {
        ...sales(row), bookings: Number(row.bookings), comboRevenue: Number(row.combo_revenue),
        occupancyRate: occupancy(row),
      };
    },

    /** Mỗi ngày trong khoảng có đúng một dòng, ngày không bán được là 0. */
    async revenueByDay(input, cinemaScope) {
      const rows = await select(`WITH ${SOLD}
        SELECT to_char(days.day, 'YYYY-MM-DD') AS date,
          coalesce(sum(sold.total_amount), 0) AS revenue, coalesce(sum(sold.seats), 0) AS tickets
        FROM generate_series(CAST(:from AS timestamp), CAST(:to AS timestamp), interval '1 day') AS days(day)
        LEFT JOIN sold ON CAST(sold.confirmed_at AT TIME ZONE '${TIME_ZONE}' AS date) = CAST(days.day AS date)
        GROUP BY days.day
        ORDER BY days.day`,
      { ...toParams(input, cinemaScope), from: input.from, to: input.to });
      return rows.map((row) => ({ date: row.date, ...sales(row) }));
    },

    /** Chỉ gồm phim có đơn trong khoảng. */
    async topMovies(input, cinemaScope) {
      const rows = await select(`WITH ${SOLD}, ${SHOWS}, ${groupBy('movie_id')}
        SELECT m.id, m.title, sales.revenue, sales.tickets, fill.capacity, fill.filled
        FROM sales
        JOIN movies AS m ON m.id = sales.id
        LEFT JOIN fill ON fill.id = sales.id
        ORDER BY sales.revenue DESC, m.title, m.id
        LIMIT :limit`,
      { ...toParams(input, cinemaScope), limit: input.limit });
      return rows.map((row) => ({ movieId: row.id, title: row.title, ...sales(row), occupancyRate: occupancy(row) }));
    },

    /** Gồm cả rạp chưa bán được vé, để thấy rạp nào đang bằng 0. */
    async byCinema(input, cinemaScope) {
      const rows = await select(`WITH ${SOLD}, ${SHOWS}, ${groupBy('cinema_id')}
        SELECT c.id, c.name, coalesce(sales.revenue, 0) AS revenue, coalesce(sales.tickets, 0) AS tickets,
          fill.capacity, fill.filled
        FROM cinemas AS c
        LEFT JOIN sales ON sales.id = c.id
        LEFT JOIN fill ON fill.id = c.id
        WHERE (CAST(:cinemaId AS uuid) IS NULL OR c.id = :cinemaId)
          AND (c.is_active OR sales.id IS NOT NULL OR fill.id IS NOT NULL)
        ORDER BY revenue DESC, c.name, c.id
        LIMIT :limit`,
      { ...toParams(input, cinemaScope), limit: input.limit });
      return rows.map((row) => ({ cinemaId: row.id, name: row.name, ...sales(row), occupancyRate: occupancy(row) }));
    },
  };
}
