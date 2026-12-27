import { randomUUID } from 'node:crypto';
import { apiError, inUse, invalidInput, notFound } from './errors.js';
import { comboIdsInput } from './schemas.js';
import { applyScheduleFilters, onlyBookableShowtimes, readClock, scheduleFilters } from '../showtimes/filters.js';

const genreDto = (row) => ({ id: row.id, name: row.name });
const priceRuleDto = (row) => ({
  id: row.id, cinemaId: row.cinema_id, format: row.format, seatType: row.seat_type,
  amount: row.amount, isActive: row.is_active,
});
const comboDto = (row, admin = false) => ({
  id: row.id, name: row.name, description: row.description, imageUrl: row.image_url, price: row.price,
  ...(admin ? { isActive: row.is_active } : {}),
});
const movieColumns = {
  title: 'title', synopsis: 'synopsis', durationMinutes: 'duration_minutes',
  releaseDate: 'release_date', posterUrl: 'poster_url', trailerUrl: 'trailer_url', isActive: 'is_active',
};

// TV3 truyền transaction đang dùng để khóa giá/active đến khi ghi snapshot đơn xong.
export async function getActiveCombos({ comboIds, trx }) {
  const parsed = comboIdsInput.safeParse(comboIds);
  if (!parsed.success || typeof trx !== 'function' || !trx.isTransaction) throw invalidInput();
  if (!parsed.data.length) return [];
  const rows = await trx('combos').whereIn('id', parsed.data).where({ is_active: true })
    .orderBy('id').forShare();
  if (rows.length !== parsed.data.length) throw notFound();
  const byId = new Map(rows.map((row) => [row.id, comboDto(row)]));
  return parsed.data.map((id) => byId.get(id));
}

export function createCatalogService(db, { now } = {}) {
  async function write(operation) {
    try {
      return await db.transaction(operation);
    } catch (err) {
      if (err.code === '23505') throw apiError(409, 'DUPLICATE_RESOURCE', 'Tài nguyên đã tồn tại');
      if (err.code === '23503') throw inUse();
      throw err;
    }
  }

  async function record(trx, table, id, { lock = false, active = false } = {}) {
    const query = trx(table).where({ id });
    if (active) query.where({ is_active: true });
    if (lock) query.forUpdate();
    // DATE trả dạng text để ngày phát hành không bị đổi khi timezone của Node khác DB.
    query.select('*');
    if (table === 'movies') query.select(trx.raw('release_date::text AS release_date'));
    const row = await query.first();
    if (!row) throw notFound();
    return row;
  }

  async function lockGenres(trx, ids) {
    const rows = await trx('genres').whereIn('id', ids).orderBy('id').forShare();
    if (rows.length !== ids.length) throw notFound();
  }

  async function moviesDto(trx, rows, { admin = false, detail = false } = {}) {
    const genres = rows.length ? await trx('movie_genres AS mg')
      .join('genres AS g', 'g.id', 'mg.genre_id').whereIn('mg.movie_id', rows.map((row) => row.id))
      .select('mg.movie_id', 'g.id', 'g.name').orderBy('g.name').orderBy('g.id') : [];
    const byMovie = new Map();
    for (const genre of genres) {
      if (!byMovie.has(genre.movie_id)) byMovie.set(genre.movie_id, []);
      byMovie.get(genre.movie_id).push(genreDto(genre));
    }
    return rows.map((row) => ({
      id: row.id, title: row.title, posterUrl: row.poster_url, durationMinutes: row.duration_minutes,
      releaseDate: row.release_date, genres: byMovie.get(row.id) ?? [], synopsis: row.synopsis,
      ...(admin || detail ? { trailerUrl: row.trailer_url } : {}),
      ...(admin ? { isActive: row.is_active } : {}),
    }));
  }

  async function paginate(query, input, toDto, columns = {}) {
    const { page, pageSize, sort } = input;
    const [field, direction] = sort.split(':');
    const [{ total }] = await query.clone().count('* AS total');
    const rowsQuery = query.clone().select('*').orderBy(columns[field] ?? field, direction)
      .orderBy('id').limit(pageSize).offset((page - 1) * pageSize);
    if (columns.releaseDate) rowsQuery.select(db.raw('release_date::text AS release_date'));
    const rows = await rowsQuery;
    return {
      data: await toDto(rows),
      pagination: { page, pageSize, total: Number(total), totalPages: Math.ceil(Number(total) / pageSize) },
    };
  }

  function activeQuery(table, input, admin) {
    const query = db(table);
    if (!admin) query.where({ is_active: true });
    else if (input.isActive !== undefined) query.where({ is_active: input.isActive });
    return query;
  }

  function changes(input, columns) {
    return Object.fromEntries(Object.entries(columns)
      .filter(([key]) => input[key] !== undefined).map(([key, column]) => [column, input[key]]));
  }

  return {
    listGenres(input) {
      return paginate(db('genres'), input, async (rows) => rows.map(genreDto));
    },
    async getGenre(id) {
      return genreDto(await record(db, 'genres', id));
    },
    createGenre(input) {
      return write(async (trx) => {
        const [row] = await trx('genres').insert({ id: randomUUID(), name: input.name }).returning('*');
        return genreDto(row);
      });
    },
    updateGenre(id, input) {
      return write(async (trx) => {
        await record(trx, 'genres', id, { lock: true });
        const [row] = await trx('genres').where({ id })
          .update({ name: input.name, updated_at: trx.fn.now() }).returning('*');
        return genreDto(row);
      });
    },
    deleteGenre(id) {
      return write(async (trx) => {
        await record(trx, 'genres', id, { lock: true });
        await trx('genres').where({ id }).del();
      });
    },
    async listMovies(input, admin = false) {
      const query = activeQuery('movies', input, admin);
      if (input.q !== undefined) {
        const escaped = input.q.replace(/[\\%_]/g, '\\$&');
        query.whereILike('title', `%${escaped}%`);
      }
      if (input.genreId) query.whereExists(db('movie_genres')
        .select(db.raw('1')).whereColumn('movie_id', 'movies.id').where({ genre_id: input.genreId }));
      if (!admin && Object.keys(scheduleFilters).some((key) => input[key] !== undefined)) {
        const showtimes = db('showtimes AS s').join('rooms AS r', 'r.id', 's.room_id')
          .join('cinemas AS c', 'c.id', 'r.cinema_id').join('movies AS m', 'm.id', 's.movie_id')
          .select(db.raw('1')).whereColumn('s.movie_id', 'movies.id');
        applyScheduleFilters(showtimes, input);
        onlyBookableShowtimes(showtimes, await readClock(db, now));
        query.whereExists(showtimes);
      }
      return paginate(query, input, (rows) => moviesDto(db, rows, { admin }), {
        releaseDate: 'movies.release_date', title: 'movies.title',
      });
    },
    async getMovie(id, admin = false) {
      const row = await record(db, 'movies', id, { active: !admin });
      return (await moviesDto(db, [row], { admin, detail: true }))[0];
    },
    createMovie(input) {
      return write(async (trx) => {
        await lockGenres(trx, input.genreIds);
        const [row] = await trx('movies').insert({ id: randomUUID(), ...changes(input, movieColumns) })
          .returning(['*', trx.raw('release_date::text AS release_date')]);
        await trx('movie_genres').insert(input.genreIds.map((genreId) => ({ movie_id: row.id, genre_id: genreId })));
        return (await moviesDto(trx, [row], { admin: true }))[0];
      });
    },
    updateMovie(id, input) {
      return write(async (trx) => {
        const current = await record(trx, 'movies', id, { lock: true });
        if (input.durationMinutes !== undefined && input.durationMinutes !== current.duration_minutes
          && await trx('showtimes').where({ movie_id: id }).whereNot({ status: 'completed' }).first('id')) {
          throw inUse();
        }
        if (input.isActive === false && await trx('showtimes').where({ movie_id: id })
          .whereIn('status', ['on_sale', 'started']).first('id')) throw inUse();
        if (input.genreIds) {
          await lockGenres(trx, input.genreIds);
          await trx('movie_genres').where({ movie_id: id }).del();
          await trx('movie_genres').insert(input.genreIds.map((genreId) => ({ movie_id: id, genre_id: genreId })));
        }
        const [row] = await trx('movies').where({ id })
          .update({ ...changes(input, movieColumns), updated_at: trx.fn.now() })
          .returning(['*', trx.raw('release_date::text AS release_date')]);
        return (await moviesDto(trx, [row], { admin: true }))[0];
      });
    },
    deleteMovie(id) {
      return write(async (trx) => {
        await record(trx, 'movies', id, { lock: true });
        if (await trx('showtimes').where({ movie_id: id }).first('id')) throw inUse();
        await trx('movie_genres').where({ movie_id: id }).del();
        await trx('movies').where({ id }).del();
      });
    },
    listPriceRules(input) {
      const query = db('price_rules');
      for (const [key, column] of Object.entries({
        cinemaId: 'cinema_id', format: 'format', seatType: 'seat_type', isActive: 'is_active',
      })) if (input[key] !== undefined) query.where(column, input[key]);
      return paginate(query, input, async (rows) => rows.map(priceRuleDto));
    },
    async getPriceRule(id) {
      return priceRuleDto(await record(db, 'price_rules', id));
    },
    createPriceRule(input) {
      return write(async (trx) => {
        if (!await trx('cinemas').where({ id: input.cinemaId }).forShare().first('id')) throw notFound();
        const [row] = await trx('price_rules').insert({
          id: randomUUID(), cinema_id: input.cinemaId, format: input.format, seat_type: input.seatType,
          amount: input.amount, is_active: input.isActive,
        }).returning('*');
        return priceRuleDto(row);
      });
    },
    updatePriceRule(id, input) {
      return write(async (trx) => {
        await record(trx, 'price_rules', id, { lock: true });
        if (input.cinemaId && !await trx('cinemas').where({ id: input.cinemaId }).forShare().first('id')) {
          throw notFound();
        }
        const [row] = await trx('price_rules').where({ id }).update({
          ...changes(input, { cinemaId: 'cinema_id', format: 'format', seatType: 'seat_type', amount: 'amount', isActive: 'is_active' }),
          updated_at: trx.fn.now(),
        }).returning('*');
        return priceRuleDto(row);
      });
    },
    deletePriceRule(id) {
      return write(async (trx) => {
        await record(trx, 'price_rules', id, { lock: true });
        await trx('price_rules').where({ id }).del();
      });
    },
    listCombos(input, admin = false) {
      return paginate(activeQuery('combos', input, admin), input,
        async (rows) => rows.map((row) => comboDto(row, admin)));
    },
    async getCombo(id) {
      return comboDto(await record(db, 'combos', id), true);
    },
    createCombo(input) {
      return write(async (trx) => {
        const [row] = await trx('combos').insert({
          id: randomUUID(), name: input.name, description: input.description,
          image_url: input.imageUrl, price: input.price, is_active: input.isActive,
        }).returning('*');
        return comboDto(row, true);
      });
    },
    updateCombo(id, input) {
      return write(async (trx) => {
        await record(trx, 'combos', id, { lock: true });
        const [row] = await trx('combos').where({ id }).update({
          ...changes(input, { name: 'name', description: 'description', imageUrl: 'image_url', price: 'price', isActive: 'is_active' }),
          updated_at: trx.fn.now(),
        }).returning('*');
        return comboDto(row, true);
      });
    },
    deleteCombo(id) {
      return write(async (trx) => {
        await record(trx, 'combos', id, { lock: true });
        await trx('combos').where({ id }).del();
      });
    },
  };
}
