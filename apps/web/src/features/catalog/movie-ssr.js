import { z } from 'zod';

export const movieIdSchema = z.uuid();
export const movieNotFound = 'Không tìm thấy thông tin phim';
export const movieDetailPath = 'movies/:id';
