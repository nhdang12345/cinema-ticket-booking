// DỮ LIỆU MẪU cho dashboard trong lúc chờ API báo cáo (E4). Xóa file này khi E4 xong.
// Sinh số cố định theo ngày + rạp (không random) để giao diện và test ổn định.
const MOVIES = ['Phim mẫu 01', 'Phim mẫu 02', 'Phim mẫu 03', 'Phim mẫu 04', 'Phim mẫu 05'];
const SHARES = [0.32, 0.24, 0.18, 0.15, 0.11];
const TICKET_PRICE = 85_000;

function seeded(text) {
  let hash = 2166136261;
  for (const char of text) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) / 4294967295;
}

export function mockRevenueByDay({ from, to, cinemaId }) {
  const scope = cinemaId || 'all';
  const rows = [];
  const end = new Date(`${to}T00:00:00Z`);
  for (const day = new Date(`${from}T00:00:00Z`); day <= end; day.setUTCDate(day.getUTCDate() + 1)) {
    const date = day.toISOString().slice(0, 10);
    const base = scope === 'all' ? 300 : 110;
    const ticketsSold = Math.round(base * (0.6 + seeded(`${date}|${scope}`) * 0.8));
    rows.push({ date, ticketsSold, revenue: ticketsSold * TICKET_PRICE });
  }
  return rows;
}

export function mockSummary(params) {
  const rows = mockRevenueByDay(params);
  const revenue = rows.reduce((sum, row) => sum + row.revenue, 0);
  const ticketsSold = rows.reduce((sum, row) => sum + row.ticketsSold, 0);
  return {
    revenue,
    ticketsSold,
    bookings: Math.round(ticketsSold / 2.3),
    comboRevenue: Math.round((revenue * 0.18) / 1000) * 1000,
    occupancyRate: Math.round((0.4 + seeded(`${params.from}|${params.cinemaId || 'all'}`) * 0.35) * 1000) / 1000,
  };
}

export function mockTopMovies(params) {
  const { revenue, ticketsSold } = mockSummary(params);
  return MOVIES.map((title, index) => ({
    movieId: `mock-movie-${index + 1}`,
    title,
    revenue: Math.round((revenue * SHARES[index]) / 1000) * 1000,
    ticketsSold: Math.round(ticketsSold * SHARES[index]),
    occupancyRate: Math.round((0.78 - index * 0.09) * 1000) / 1000,
  }));
}