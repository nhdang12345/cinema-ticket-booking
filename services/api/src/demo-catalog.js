const dayMs = 24 * 60 * 60 * 1000;
const hourMs = 60 * 60 * 1000;
const offsetMs = 7 * hourMs; // Asia/Ho_Chi_Minh cho khoảng lịch mẫu hiện tại.
const groups = {
  cinema: '21', genre: '22', movie: '23', combo: '24',
  room: '25', seat: '26', price: '27', showtime: '28',
};

export function buildDemoCatalog(now = new Date()) {
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) {
    throw new Error('Thời điểm tạo dữ liệu mẫu không hợp lệ');
  }
  const localDay = Math.floor((now.getTime() + offsetMs) / dayMs) * dayMs;
  const timestamp = now.toISOString();

  function record(group, index) {
    const suffix = (index + 1).toString(16).padStart(12, '0');
    return {
      id: `${groups[group]}000000-0000-4000-8000-${suffix}`,
      created_at: timestamp,
      updated_at: timestamp,
    };
  }

  const cinemas = ['Hồ Chí Minh', 'Hà Nội', 'Đà Nẵng'].map((city, index) => ({
    ...record('cinema', index), name: `Cụm rạp mẫu ${index + 1}`, city,
    address: `Địa chỉ minh họa ${index + 1}`, is_active: true,
  }));
  const genres = [
    'Hành động', 'Phiêu lưu', 'Hài', 'Tâm lý',
    'Khoa học viễn tưởng', 'Hoạt hình', 'Gia đình', 'Kinh dị',
  ].map((name, index) => ({ ...record('genre', index), name }));
  const movies = Array.from({ length: 30 }, (_, index) => ({
    ...record('movie', index), title: `Phim mẫu ${String(index + 1).padStart(2, '0')}`,
    synopsis: `Nội dung minh họa cho phim mẫu ${index + 1}.`,
    duration_minutes: 90 + (index % 4) * 15,
    release_date: new Date(localDay - 30 * dayMs).toISOString().slice(0, 10),
    poster_url: `https://example.com/posters/movie-${index + 1}.jpg`,
    trailer_url: null, is_active: true,
  }));
  const combos = Array.from({ length: 6 }, (_, index) => ({
    ...record('combo', index), name: `Combo mẫu ${index + 1}`,
    description: 'Bắp và nước uống minh họa.',
    image_url: `https://example.com/combos/combo-${index + 1}.jpg`,
    price: 50000 + index * 10000, is_active: true,
  }));
  const rooms = Array.from({ length: 6 }, (_, index) => ({
    ...record('room', index), cinema_id: cinemas[Math.floor(index / 2)].id,
    name: `Phòng ${index % 2 + 1}`, is_active: true,
  }));
  const movieGenres = movies.flatMap((movie, index) => [
    { movie_id: movie.id, genre_id: genres[index % genres.length].id },
    { movie_id: movie.id, genre_id: genres[(index + 1) % genres.length].id },
  ]);
  const priceRules = cinemas.flatMap((cinema, cinemaIndex) => (
    ['2D', '3D', 'IMAX'].flatMap((format, formatIndex) => (
      ['standard', 'vip', 'double'].map((seatType, typeIndex) => ({
        ...record('price', cinemaIndex * 9 + formatIndex * 3 + typeIndex),
        cinema_id: cinema.id, format, seat_type: seatType,
        amount: [90000, 110000, 180000][typeIndex]
          + formatIndex * 30000 * (seatType === 'double' ? 2 : 1),
        is_active: true,
      }))
    ))
  ));
  const roomFormats = rooms.flatMap((room, index) => [
    { room_id: room.id, format: '2D' },
    { room_id: room.id, format: index % 2 === 0 ? '3D' : 'IMAX' },
  ]);
  const seats = rooms.flatMap((room, roomIndex) => (
    Array.from({ length: 80 }, (_, index) => {
      const row = Math.floor(index / 10);
      const column = index % 10;
      const double = row === 7 && column >= 5;
      const rowLabel = String.fromCharCode(65 + row);
      return {
        ...record('seat', roomIndex * 80 + index), room_id: room.id,
        label: double ? `H${6 + (column - 5) * 2}-H${7 + (column - 5) * 2}`
          : `${rowLabel}${column + 1}`,
        row_index: row, column_index: column,
        seat_type: row < 5 ? 'standard' : double ? 'double' : 'vip',
      };
    })
  ));
  const hours = [8, 11, 14, 17, 20];
  const showtimes = Array.from({ length: 500 }, (_, index) => {
    const roomIndex = Math.floor(index / hours.length) % rooms.length;
    const slot = index % hours.length;
    const day = Math.floor(index / (rooms.length * hours.length)) - 2;
    const movie = movies[(day + 2 + roomIndex * 5 + slot) % movies.length];
    const startsAt = localDay - offsetMs + day * dayMs + hours[slot] * hourMs;
    const endsAt = startsAt + movie.duration_minutes * 60 * 1000;
    let status = 'on_sale';
    if (endsAt <= now.getTime()) status = 'completed';
    else if (startsAt <= now.getTime()) status = 'started';
    else if (slot === hours.length - 1) status = 'draft';
    return {
      ...record('showtime', index), movie_id: movie.id, room_id: rooms[roomIndex].id,
      format: slot % 2 === 0 ? '2D' : roomIndex % 2 === 0 ? '3D' : 'IMAX',
      starts_at: new Date(startsAt).toISOString(), ends_at: new Date(endsAt).toISOString(),
      status,
    };
  });
  const roomById = new Map(rooms.map((room) => [room.id, room]));
  const showtimePrices = showtimes.filter((showtime) => showtime.status !== 'draft')
    .flatMap((showtime) => (
      priceRules.filter((rule) => (
        rule.cinema_id === roomById.get(showtime.room_id).cinema_id
        && rule.format === showtime.format
      )).map((rule) => ({
        showtime_id: showtime.id, seat_type: rule.seat_type, amount: rule.amount,
      }))
    ));

  // Thứ tự này đồng thời là thứ tự INSERT theo phụ thuộc FK.
  return {
    cinemas, genres, movies, combos, rooms,
    movie_genres: movieGenres, price_rules: priceRules, room_formats: roomFormats,
    seats, showtimes, showtime_prices: showtimePrices,
  };
}
