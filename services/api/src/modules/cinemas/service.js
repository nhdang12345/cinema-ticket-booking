import { randomUUID } from 'node:crypto';

export function apiError(status, code, message) {
  return Object.assign(new Error(message), { status, code });
}
const notFound = () => apiError(404, 'NOT_FOUND', 'Không tìm thấy tài nguyên');
const inUse = () => apiError(409, 'RESOURCE_IN_USE', 'Tài nguyên đang được sử dụng');

function cinemaDto(row, admin) {
  return {
    id: row.id, name: row.name, city: row.city, address: row.address,
    ...(admin ? { isActive: row.is_active } : {}),
  };
}

export function createCinemaService(db) {
  // Chỉ chuyển các lỗi constraint đã biết; lỗi nội bộ do middleware chung che thông tin.
  async function write(operation) {
    try {
      return await db.transaction(operation);
    } catch (err) {
      if (err.code === '23505') {
        throw apiError(409, 'DUPLICATE_RESOURCE', 'Tài nguyên đã tồn tại');
      }
      if (err.code === '23503') throw inUse();
      throw err;
    }
  }

  async function cinema(trx, id, { admin = true, lock = false } = {}) {
    const query = trx('cinemas').where({ id });
    if (!admin) query.where({ is_active: true });
    if (lock) query.forUpdate();
    const row = await query.first();
    if (!row) throw notFound();
    return row;
  }

  async function room(trx, id, auth, lock = false) {
    const query = trx('rooms').where({ id });
    if (auth?.role === 'manager') query.where({ cinema_id: auth.cinemaId });
    if (lock) query.forUpdate();
    const row = await query.first();
    if (!row) throw notFound();
    return row;
  }

  async function roomDto(trx, row) {
    return {
      id: row.id, cinemaId: row.cinema_id, name: row.name, isActive: row.is_active,
      formats: await trx('room_formats').where({ room_id: row.id }).orderBy('format').pluck('format'),
    };
  }

  async function paginate(query, input, toDto) {
    const { page, pageSize, sort } = input;
    const [field, direction] = sort.split(':');
    const [{ total }] = await query.clone().count('* AS total');
    const rows = await query.clone().select('*').orderBy(field, direction).orderBy('id')
      .limit(pageSize).offset((page - 1) * pageSize);
    return {
      data: await toDto(rows),
      pagination: { page, pageSize, total: Number(total), totalPages: Math.ceil(Number(total) / pageSize) },
    };
  }

  async function seatMap(trx, id) {
    const seats = await trx('seats').where({ room_id: id }).orderBy('row_index').orderBy('column_index');
    return {
      roomId: id,
      seats: seats.map((s) => ({
        id: s.id, roomId: s.room_id, label: s.label, rowIndex: s.row_index,
        columnIndex: s.column_index, seatType: s.seat_type, capacity: s.seat_type === 'double' ? 2 : 1,
      })),
    };
  }

  return {
    listCinemas(input, admin = false) {
      const query = db('cinemas');
      if (!admin) query.where({ is_active: true });
      if (admin && input.isActive !== undefined) query.where({ is_active: input.isActive });
      if (input.city !== undefined) query.where({ city: input.city });
      return paginate(query, input, async (rows) => rows.map((row) => cinemaDto(row, admin)));
    },
    async getCinema(id, admin = false) {
      return cinemaDto(await cinema(db, id, { admin }), admin);
    },
    createCinema(input) {
      return write(async (trx) => {
        const [row] = await trx('cinemas').insert({
          id: randomUUID(), name: input.name, city: input.city,
          address: input.address, is_active: input.isActive,
        }).returning('*');
        return cinemaDto(row, true);
      });
    },
    updateCinema(id, input) {
      return write(async (trx) => {
        await cinema(trx, id, { lock: true });
        if (input.isActive === false && await trx('showtimes AS s')
          .join('rooms AS r', 'r.id', 's.room_id').where('r.cinema_id', id)
          .whereIn('s.status', ['on_sale', 'started']).first('s.id')) throw inUse();
        const changes = { updated_at: trx.fn.now() };
        for (const key of ['name', 'city', 'address']) {
          if (input[key] !== undefined) changes[key] = input[key];
        }
        if (input.isActive !== undefined) changes.is_active = input.isActive;
        const [row] = await trx('cinemas').where({ id }).update(changes).returning('*');
        return cinemaDto(row, true);
      });
    },
    deleteCinema(id) {
      return write(async (trx) => {
        await cinema(trx, id, { lock: true });
        await trx('cinemas').where({ id }).del();
      });
    },
    listRooms(input, auth) {
      const query = db('rooms');
      if (auth.role === 'manager') {
        if (input.cinemaId && input.cinemaId.toLowerCase() !== auth.cinemaId.toLowerCase()) throw notFound();
        query.where({ cinema_id: auth.cinemaId });
      } else if (input.cinemaId) query.where({ cinema_id: input.cinemaId });
      if (input.isActive !== undefined) query.where({ is_active: input.isActive });
      return paginate(query, input, async (rows) => {
        // Một truy vấn bổ sung cho toàn bộ trang, tránh N+1.
        const formats = rows.length ? await db('room_formats')
          .whereIn('room_id', rows.map((r) => r.id)).orderBy('format') : [];
        return rows.map((r) => ({
          id: r.id, cinemaId: r.cinema_id, name: r.name, isActive: r.is_active,
          formats: formats.filter((f) => f.room_id === r.id).map((f) => f.format),
        }));
      });
    },
    async getRoom(id, auth) {
      return roomDto(db, await room(db, id, auth));
    },
    createRoom(input) {
      return write(async (trx) => {
        await cinema(trx, input.cinemaId);
        const [row] = await trx('rooms').insert({
          id: randomUUID(), cinema_id: input.cinemaId, name: input.name, is_active: input.isActive,
        }).returning('*');
        await trx('room_formats').insert(input.formats.map((format) => ({ room_id: row.id, format })));
        return roomDto(trx, row);
      });
    },
    updateRoom(id, input) {
      return write(async (trx) => {
        await room(trx, id, undefined, true);
        if (input.isActive === false && await trx('showtimes').where({ room_id: id })
          .whereIn('status', ['on_sale', 'started']).first('id')) throw inUse();
        if (input.formats) {
          // Giữ các cặp phòng–format được tham chiếu, kể cả suất completed.
          await trx('room_formats').where({ room_id: id }).whereNotIn('format', input.formats).del();
          await trx('room_formats').insert(input.formats.map((format) => ({ room_id: id, format })))
            .onConflict(['room_id', 'format']).ignore();
        }
        const changes = { updated_at: trx.fn.now() };
        if (input.name !== undefined) changes.name = input.name;
        if (input.isActive !== undefined) changes.is_active = input.isActive;
        const [row] = await trx('rooms').where({ id }).update(changes).returning('*');
        return roomDto(trx, row);
      });
    },
    deleteRoom(id) {
      return write(async (trx) => {
        await room(trx, id, undefined, true);
        if (await trx('showtimes').where({ room_id: id }).first('id')) throw inUse();
        await trx('seats').where({ room_id: id }).del();
        await trx('room_formats').where({ room_id: id }).del();
        await trx('rooms').where({ id }).del();
      });
    },
    async getSeatMap(id) {
      await room(db, id);
      return seatMap(db, id);
    },
    replaceSeatMap(id, input) {
      return write(async (trx) => {
        await room(trx, id, undefined, true);
        if (await trx('showtimes').where({ room_id: id }).whereNot({ status: 'draft' }).first('id')) {
          throw apiError(409, 'SEAT_MAP_LOCKED', 'Phòng đã mở bán, không thể thay sơ đồ ghế');
        }
        await trx('seats').where({ room_id: id }).del();
        if (input.seats.length) await trx('seats').insert(input.seats.map((s) => ({
          id: randomUUID(), room_id: id, label: s.label,
          row_index: s.rowIndex, column_index: s.columnIndex, seat_type: s.seatType,
        })));
        await trx('rooms').where({ id }).update({ updated_at: trx.fn.now() });
        return seatMap(trx, id);
      });
    },
  };
}
