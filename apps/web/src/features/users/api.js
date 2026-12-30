import { api } from '@/lib/api.js';

export function listUsers({ page, pageSize, q, role, cinemaId, status, signal }) {
  return api.get('/admin/users', {
    query: { page, pageSize, q, role, cinemaId, status },
    signal,
  });
}

export function updateUserAccess(userId, { role, cinemaId }) {
  return api.patch(`/admin/users/${userId}/access`, { role, cinemaId });
}

export function lockUser(userId) {
  return api.patch(`/admin/users/${userId}/lock`);
}

export function unlockUser(userId) {
  return api.patch(`/admin/users/${userId}/unlock`);
}

export async function listCinemaOptions({ signal }) {
  const pageSize = 100;
  const firstPage = await api.get('/admin/cinemas', {
    query: { page: 1, pageSize },
    signal,
  });
  const cinemas = [...firstPage.data];

  for (let page = 2; page <= firstPage.pagination.totalPages; page += 1) {
    const result = await api.get('/admin/cinemas', {
      query: { page, pageSize },
      signal,
    });
    cinemas.push(...result.data);
  }

  return cinemas;
}
