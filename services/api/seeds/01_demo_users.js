import bcrypt from 'bcrypt';
import { demoCinemaReplacements } from '../src/booking-demo-data.js';

const [cinemaA, cinemaB] = demoCinemaReplacements;
export const DEMO_CINEMA_A_ID = cinemaA.legacyId;
export const DEMO_CINEMA_B_ID = cinemaB.legacyId;

/**
 * Seed 5 tài khoản demo cho các vai trò (mật khẩu chung: Demo@1234).
 * @param {import('knex').Knex} knex
 */
export async function seed(knex) {
  const cost = Number(process.env.BCRYPT_COST ?? 10);
  const passwordHash = await bcrypt.hash('Demo@1234', cost);
  const now = new Date();
  const cinemas = new Set(await knex('cinemas').whereIn('id', [DEMO_CINEMA_A_ID, DEMO_CINEMA_B_ID]).pluck('id'));
  const preferredId = ({ legacyId, replacementId }) => cinemas.has(legacyId) ? legacyId : replacementId;

  const demoUsers = [
    {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
      email: 'admin@cinema.local',
      password_hash: passwordHash,
      full_name: 'Quản trị viên Hệ thống',
      phone: '0900000001',
      role: 'admin',
      cinema_id: null,
      email_verified_at: now,
    },
    {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
      email: 'manager.a@cinema.local',
      password_hash: passwordHash,
      full_name: 'Quản lý Rạp A',
      phone: '0900000002',
      role: 'manager',
      cinema_id: preferredId(cinemaA),
      email_verified_at: now,
    },
    {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
      email: 'manager.b@cinema.local',
      password_hash: passwordHash,
      full_name: 'Quản lý Rạp B',
      phone: '0900000003',
      role: 'manager',
      cinema_id: preferredId(cinemaB),
      email_verified_at: now,
    },
    {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',
      email: 'staff.a@cinema.local',
      password_hash: passwordHash,
      full_name: 'Nhân viên Soát vé Rạp A',
      phone: '0900000004',
      role: 'staff',
      cinema_id: preferredId(cinemaA),
      email_verified_at: now,
    },
    {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5',
      email: 'customer@cinema.local',
      password_hash: passwordHash,
      full_name: 'Khách hàng Demo',
      phone: '0900000005',
      role: 'customer',
      cinema_id: null,
      email_verified_at: now,
    },
  ];

  await knex('users').insert(demoUsers).onConflict('id').merge();
}
