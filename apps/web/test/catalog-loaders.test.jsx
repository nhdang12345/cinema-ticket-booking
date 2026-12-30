import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { catalogApi } from '@/features/catalog/api.js';
import { createCatalogLoader } from '@/features/catalog/loaders.js';
import { catalogQueryOptions } from '@/features/catalog/queries.js';
import { readCatalogParams } from '@/features/catalog/params.js';

let client;
const result = { data: [{ title: 'Đêm Trăng' }], pagination: { page: 1, pageSize: 12, total: 1, totalPages: 1 } };
const request = (search = '') => ({ request: new Request(`http://localhost/movies${search}`) });

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { staleTime: 60000, retry: false } } });
});
afterEach(() => {
  client.clear();
  vi.restoreAllMocks();
});

describe('catalog route loaders', () => {
  it('shares one in-flight request between a route loader and its page', async () => {
    let resolve;
    const fetch = vi.spyOn(catalogApi, 'movies').mockImplementation(() => new Promise((done) => { resolve = done; }));
    const query = readCatalogParams(new URLSearchParams(), 'movies').query;
    function Page() {
      const movies = useQuery(catalogQueryOptions('movies', query));
      return <p>{movies.data?.data[0].title ?? 'Đang tải phim'}</p>;
    }
    const router = createMemoryRouter([{
      path: '/movies', Component: Page, loader: createCatalogLoader('movies', { client }),
      HydrateFallback: () => <p>Đang mở trang</p>,
    }], { initialEntries: ['/movies'] });
    render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>);
    await screen.findByText('Đang tải phim');
    expect(fetch).toHaveBeenCalledTimes(1);
    resolve(result);
    await screen.findByText('Đêm Trăng');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('reuses fresh cache when returning to a route', async () => {
    const fetch = vi.spyOn(catalogApi, 'movies').mockResolvedValue(result);
    const loader = createCatalogLoader('movies', { client });
    const query = readCatalogParams(new URLSearchParams(), 'movies').query;
    loader(request());
    await waitFor(() => expect(client.getQueryData(catalogQueryOptions('movies', query).queryKey)).toEqual(result));
    loader(request());
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('does not fetch invalid URL parameters', () => {
    const fetch = vi.spyOn(catalogApi, 'movies');
    createCatalogLoader('movies', { client })(request('?page=1.5'));
    expect(fetch).not.toHaveBeenCalled();
  });

  it('prefetches showtimes only after the URL has a search criterion', async () => {
    const fetch = vi.spyOn(catalogApi, 'showtimes').mockResolvedValue(result);
    const loader = createCatalogLoader('showtimes', { client });
    loader(request('?page=2&sort=startsAt:desc'));
    expect(fetch).not.toHaveBeenCalled();
    loader(request('?date=2026-12-28'));
    await waitFor(() => expect(fetch).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ date: '2026-12-28' }), expect.any(AbortSignal),
    ));
  });

  it('preserves page-level error handling when prefetch fails', async () => {
    vi.spyOn(catalogApi, 'movies').mockRejectedValue(new Error('offline'));
    const query = readCatalogParams(new URLSearchParams(), 'movies').query;
    expect(createCatalogLoader('movies', { client })(request())).toBeNull();
    await waitFor(() => expect(client.getQueryState(catalogQueryOptions('movies', query).queryKey)?.status).toBe('error'));
  });

  it('uses the homepage query independently of unrelated search parameters', async () => {
    const fetch = vi.spyOn(catalogApi, 'movies').mockResolvedValue(result);
    const query = { page: 1, pageSize: 8, sort: 'releaseDate:desc' };
    createCatalogLoader('movies', { client, query })(request('?page=invalid'));
    await waitFor(() => expect(fetch).toHaveBeenCalledWith(query, expect.any(AbortSignal)));
  });
});
