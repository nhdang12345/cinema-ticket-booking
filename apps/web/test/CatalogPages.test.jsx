import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cinemaId, clearCatalog, day, genreId, list, mockCatalog, movie, movieId, otherCinema, renderPage, response, showtime, upcoming } from './helpers/catalog.jsx';

let environment;
beforeEach(() => { environment = mockCatalog(); });
afterEach(clearCatalog);
const movieRequests = () => environment.requests.filter((request) => request.path === '/movies' && request.query.get('pageSize') !== '8');

describe('movie browsing layout', () => {
  it('links both current and upcoming movies to their details', async () => {
    renderPage('/');
    const current = screen.getByRole('region', { name: 'Phim đang chiếu' });
    const next = screen.getByRole('region', { name: 'Phim sắp chiếu' });
    expect(await within(current).findByRole('link', { name: /Đêm Trăng/ })).toHaveAttribute('href', `/movies/${movieId}`);
    expect(await within(next).findByRole('link', { name: /Hành Trình Mới/ })).toHaveAttribute('href', `/movies/${upcoming.id}`);
    expect(within(current).getByText('Xem chi tiết')).toBeInTheDocument();
    expect(within(next).getByText('Xem chi tiết')).toBeInTheDocument();
    expect(within(next).getByText('Khởi chiếu')).toBeInTheDocument();
    fireEvent.error(screen.getByAltText('Poster Đêm Trăng'));
    expect(screen.getByLabelText('Chưa có poster Đêm Trăng')).toBeInTheDocument();
    expect(screen.queryByText('T16')).not.toBeInTheDocument();
  });

  it('reserves the home page layout while movies are loading', async () => {
    let resolve;
    environment.handler = (path, query) => path === '/movies' ? new Promise((done) => { resolve = done; }) : environment.defaultHandler(path, query);
    renderPage('/');
    const current = screen.getByRole('region', { name: 'Phim đang chiếu' });
    expect(within(current).getByText('Đang tải kết quả…')).toHaveClass('sr-only');
    expect(current.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);

    await act(async () => resolve(response(list([movie, { ...movie, id: otherCinema.id, title: 'Phim Thứ Hai' }]))));
    expect(await within(current).findByAltText('Poster Phim Thứ Hai')).toHaveAttribute('loading', 'eager');
    expect(within(current).getByAltText('Poster Đêm Trăng')).toHaveAttribute('loading', 'lazy');
    expect(current.querySelector('[data-slot="skeleton"]')).toBeNull();
  });

  it('restores URL filters, applies toolbar choices and never forwards the UI view to the API', async () => {
    const user = userEvent.setup();
    renderPage(`/movies?q=Trăng&genreId=${genreId}&page=2&sort=title:asc&view=now`);
    await screen.findByRole('option', { name: 'Tâm lý' });
    expect(screen.getByLabelText('Thể loại')).toHaveValue(genreId);
    expect(screen.getByRole('combobox', { name: 'Tìm tên phim' })).toHaveValue('Trăng');
    await user.selectOptions(screen.getByLabelText('Sắp xếp'), 'title:desc');
    await waitFor(() => expect(movieRequests().at(-1).query.get('sort')).toBe('title:desc'));
    expect(screen.getByLabelText('Địa chỉ')).not.toHaveTextContent('page=2');
    expect(movieRequests().at(-1).query.has('view')).toBe(false);
    expect(movieRequests().at(-1).query.get('q')).toBe('Trăng');
    expect(screen.queryByLabelText('Độ tuổi')).not.toBeInTheDocument();
  });

  it('switches categories while preserving browser Back and the existing cache', async () => {
    const user = userEvent.setup();
    const router = renderPage();
    await screen.findByRole('link', { name: /Đêm Trăng/ });
    const search = screen.getByRole('combobox', { name: 'Tìm tên phim' });
    const before = movieRequests().length;
    await user.click(screen.getByRole('link', { name: 'Sắp chiếu', exact: true }));
    expect(await screen.findByRole('link', { name: /Hành Trình Mới/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Đêm Trăng', exact: true })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sắp chiếu', exact: true })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('combobox', { name: 'Tìm tên phim' })).toBe(search);
    expect(movieRequests()).toHaveLength(before);
    await act(() => router.navigate(-1));
    expect(await screen.findByRole('link', { name: /Đêm Trăng/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Đang chiếu', exact: true })).toHaveAttribute('aria-current', 'page');
  });

  it('keeps the previous cards while a new sort is loading and then replaces them', async () => {
    let resolve;
    environment.handler = (path, query) => path === '/movies' && query.get('sort') === 'title:asc'
      ? new Promise((done) => { resolve = done; }) : environment.defaultHandler(path, query);
    renderPage();
    const previousCard = await screen.findByRole('link', { name: /Đêm Trăng/ });
    await userEvent.setup().selectOptions(screen.getByLabelText('Sắp xếp'), 'title:asc');
    await screen.findByText('Đang cập nhật phim…');
    expect(previousCard).toBeInTheDocument();
    expect(previousCard.closest('[inert]')).not.toBeNull();
    expect(screen.queryByText('Đang tải kết quả…')).not.toBeInTheDocument();

    await act(async () => resolve(response(list([{ ...movie, title: 'Kết quả mới' }]))));
    expect(await screen.findByRole('link', { name: /Kết quả mới/ })).toBeInTheDocument();
    expect(screen.queryByText('Đang cập nhật phim…')).not.toBeInTheDocument();
  });

  it('submits and clears the query from the search input while staying in the selected phase', async () => {
    const user = userEvent.setup();
    renderPage('/movies?view=upcoming');
    await screen.findByRole('link', { name: /Hành Trình Mới/ });
    const search = screen.getByRole('combobox', { name: 'Tìm tên phim' });
    await user.type(search, 'Hành{Enter}');
    await waitFor(() => expect(movieRequests().at(-1).query.get('q')).toBe('Hành'));
    const updatedSearch = screen.getByRole('combobox', { name: 'Tìm tên phim' });
    await user.clear(updatedSearch);
    await user.type(updatedSearch, '{Enter}', { skipClick: true });
    await waitFor(() => expect(screen.getByLabelText('Địa chỉ')).not.toHaveTextContent('q='));
    expect(screen.getByLabelText('Địa chỉ')).toHaveTextContent('view=upcoming');
  });

  it('paginates the complete filtered collection without losing phase matches', async () => {
    const user = userEvent.setup();
    const rows = Array.from({ length: 13 }, (_, index) => ({ ...movie, id: `11111111-1111-4111-8111-${String(index).padStart(12, '0')}`, title: `Phim ${index + 1}` }));
    environment.handler = (path, query) => path === '/movies' ? response(list(rows)) : environment.defaultHandler(path, query);
    renderPage();
    await screen.findByRole('link', { name: /Phim 1\b/ });
    expect(screen.getAllByRole('link', { name: /Phim \d+\b/ })).toHaveLength(8);
    expect(screen.queryByRole('link', { name: /Phim 9\b/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Trang sau' }));
    expect(await screen.findByRole('link', { name: /Phim 13/ })).toBeInTheDocument();
    expect(screen.getByLabelText('Địa chỉ')).toHaveTextContent('page=2');
    expect(screen.getByRole('button', { name: 'Trang 2', exact: true })).toHaveAttribute('aria-current', 'page');
    expect(movieRequests()).toHaveLength(1);
  });

  it('blocks malformed URL parameters and recovers through reset', async () => {
    renderPage('/movies?page=1.5');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(movieRequests()).toHaveLength(0);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Xóa bộ lọc' }));
    await screen.findByRole('link', { name: /Đêm Trăng/ });
    expect(movieRequests()).toHaveLength(1);
  });

  it('renders the list synopsis inside the full card link without requesting movie details', async () => {
    renderPage();
    const card = await screen.findByRole('link', { name: /Đêm Trăng.*Nội dung phim Đêm Trăng/ });
    expect(card).toHaveAttribute('href', `/movies/${movie.id}`);
    expect(within(card).getByText(movie.synopsis)).toBeInTheDocument();
    expect(environment.requests.filter(({ path }) => path.startsWith('/movies/'))).toEqual([]);
    expect(within(card).getByText('01/01/2020')).toBeInTheDocument();
    expect(within(card).queryByText('Xem lịch chiếu')).not.toBeInTheDocument();
  });

  it('handles loading, API errors, retry and empty results', async () => {
    let resolve;
    environment.handler = (path, query) => path === '/movies' ? new Promise((done) => { resolve = done; }) : environment.defaultHandler(path, query);
    renderPage();
    expect(screen.getByText('Đang tải kết quả…')).toBeInTheDocument();
    await act(async () => resolve(response({ error: { code: 'INTERNAL_ERROR', message: 'private database error' } }, 500)));
    expect(await screen.findByRole('alert')).toHaveTextContent('Không tải được dữ liệu');
    expect(screen.queryByText('private database error')).not.toBeInTheDocument();
    environment.handler = () => response(list([], 1, 0));
    await userEvent.setup().click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Chưa tìm thấy phim phù hợp.')).toBeInTheDocument();
  });

  it('loads all server pages before grouping movies and populating genres', async () => {
    environment.handler = (path, query) => {
      if (path === '/movies') {
        return response(list(query.get('page') === '1' ? [movie] : [upcoming], Number(query.get('page')), 2));
      }
      if (path === '/genres') {
        return response(list(query.get('page') === '1' ? [{ id: movieId, name: 'Thể loại đầu' }] : movie.genres, Number(query.get('page')), 2));
      }
      return environment.defaultHandler(path, query);
    };
    renderPage('/movies?view=upcoming');
    expect(await screen.findByRole('link', { name: /Hành Trình Mới/ })).toBeInTheDocument();
    expect(await screen.findByRole('option', { name: 'Tâm lý' })).toBeInTheDocument();
    expect(movieRequests().map((request) => request.query.get('page'))).toEqual(['1', '2']);
  });

  it('debounces autocomplete and opens movie details on keyboard selection', async () => {
    const user = userEvent.setup();
    renderPage(`/movies?cinemaId=${cinemaId}&date=${day}`);
    await screen.findByRole('link', { name: /Đêm Trăng/ });
    const input = screen.getByRole('combobox', { name: 'Tìm tên phim' });
    await user.type(input, 'Trăng');
    expect(environment.requests.some((request) => request.query.get('pageSize') === '8')).toBe(false);
    await screen.findByRole('option', { name: /Đêm Trăng/ });
    await user.keyboard('{ArrowUp}{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    await user.keyboard('{ArrowDown}{Enter}');
    await screen.findByRole('heading', { name: movie.title, exact: true });
    expect(screen.getByLabelText('Địa chỉ')).toHaveTextContent(`/movies/${movieId}`);
  });

  it('aborts stale autocomplete requests and hides their response', async () => {
    const user = userEvent.setup();
    let resolveOld;
    environment.handler = (path, query) => path === '/movies' && query.get('q') === 'Cũ'
      ? new Promise((resolve) => { resolveOld = resolve; }) : environment.defaultHandler(path, query);
    renderPage();
    await screen.findByRole('link', { name: /Đêm Trăng/ });
    const input = screen.getByRole('combobox', { name: 'Tìm tên phim' });
    await user.type(input, 'Cũ');
    await waitFor(() => expect(resolveOld).toBeTypeOf('function'));
    const old = environment.requests.find((request) => request.query.get('q') === 'Cũ');
    await user.clear(input);
    await user.type(input, 'Mới');
    await screen.findByRole('option', { name: /Đêm Trăng/ });
    await act(async () => resolveOld(response(list([{ ...movie, title: 'Phim cũ' }]))));
    expect(old.signal.aborted).toBe(true);
    expect(within(screen.getByRole('listbox')).queryByRole('option', { name: /Phim cũ/ })).not.toBeInTheDocument();
  });

  it('opens movie details with a link to the movie booking entry point', async () => {
    renderPage(`/movies/${upcoming.id}`);
    expect(await screen.findByRole('heading', { name: upcoming.title })).toBeInTheDocument();
    expect(screen.getByText(upcoming.synopsis)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Đặt vé' })).toHaveAttribute('href', `/movies/${upcoming.id}/book`);
    expect(screen.queryByText('T16')).not.toBeInTheDocument();
  });

  it('uses all movie schedule pages and resets downstream choices when selecting a different city', async () => {
    const user = userEvent.setup();
    const second = { ...showtime, id: '44444444-4444-4444-8444-555555555555', cinemaId: otherCinema.id, cinema: otherCinema, format: 'IMAX' };
    environment.handler = (path, query) => path === '/showtimes'
      ? response(list(query.get('page') === '1' ? [showtime] : [second], Number(query.get('page')), 2))
      : environment.defaultHandler(path, query);
    renderPage('/movies');
    await user.click(await screen.findByRole('link', { name: /Đêm Trăng/ }));
    await user.click(await screen.findByRole('link', { name: 'Đặt vé' }));
    const dateGroup = await screen.findByRole('group', { name: 'Ngày chiếu' });
    expect(screen.getByRole('button', { name: 'Tiếp tục chọn ghế' })).toBeDisabled();
    await user.click(within(dateGroup).getByRole('button'));
    await user.click(within(screen.getByRole('group', { name: 'Thành phố' })).getByRole('button', { name: 'Hà Nội' }));
    await user.click(within(screen.getByRole('group', { name: 'Rạp chiếu' })).getByRole('button', { name: /Rạp Thủ Đô/ }));
    await user.click(within(screen.getByRole('group', { name: 'Suất chiếu' })).getByRole('button', { name: /18:30 · IMAX/ }));
    const summary = screen.getByRole('complementary', { name: 'Tóm tắt lựa chọn' });
    expect(within(summary).getByText('Hà Nội · Rạp Thủ Đô')).toBeInTheDocument();
    expect(within(summary).getByRole('link', { name: 'Tiếp tục chọn ghế' })).toHaveAttribute('href', `/booking/${second.id}`);

    await user.click(screen.getByRole('button', { name: 'Thành phố Hà Nội' }));
    await user.click(within(screen.getByRole('group', { name: 'Thành phố' })).getByRole('button', { name: 'TP.HCM' }));
    expect(within(summary).getByRole('button', { name: 'Tiếp tục chọn ghế' })).toBeDisabled();
    expect(screen.getByLabelText('Địa chỉ')).not.toHaveTextContent('showtimeId=');
    expect(within(screen.getByRole('group', { name: 'Rạp chiếu' })).queryByRole('button', { name: /Rạp Thủ Đô/ })).not.toBeInTheDocument();
    expect(environment.requests.filter((request) => request.path === '/showtimes').map(({ query }) => [
      query.get('movieId'), query.get('page'),
    ])).toEqual([[movie.id, '1'], [movie.id, '2']]);
  });

  it('keeps booking disabled when a movie has no public showtimes', async () => {
    environment.handler = (path, query) => path === '/showtimes'
      ? response(list([], 1, 0)) : environment.defaultHandler(path, query);
    renderPage(`/movies/${upcoming.id}/book`);
    expect(await screen.findByText('Phim chưa có suất chiếu mở bán.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tiếp tục chọn ghế' })).toBeDisabled();
  });

  it('waits for the grouped showtime search and clears results when resetting it', async () => {
    const user = userEvent.setup();
    const showtimeRequests = () => environment.requests.filter(({ path }) => path === '/showtimes');
    renderPage('/showtimes');

    const form = screen.getByRole('form', { name: 'Bộ lọc lịch chiếu' });
    const cinema = within(form).getByLabelText('Rạp chiếu');
    const search = within(form).getByRole('button', { name: 'Tìm kiếm', exact: true });
    await within(form).findByRole('option', { name: 'Chọn rạp', exact: true });
    expect(cinema).toHaveValue('');
    expect(cinema.selectedOptions[0]).toHaveTextContent('Chọn rạp');
    await user.click(search);
    expect(screen.getByText('Chọn thông tin để xem lịch chiếu')).toBeInTheDocument();
    expect(showtimeRequests()).toHaveLength(0);

    await user.selectOptions(cinema, cinemaId);
    const movieInput = within(form).getByRole('combobox', { name: 'Tìm tên phim' });
    await user.type(movieInput, 'Trăng');
    await user.click(await within(form).findByRole('option', { name: /Đêm Trăng/ }));
    expect(within(form).getByRole('button', { name: 'Bỏ chọn phim' })).toBeInTheDocument();
    expect(showtimeRequests()).toHaveLength(0);
    await user.click(search);
    expect(await screen.findByRole('link', { name: /Đặt vé Đêm Trăng/ })).toHaveAttribute('href', `/booking/${showtime.id}`);
    expect(showtimeRequests()).toHaveLength(1);
    expect(showtimeRequests()[0].query.get('movieId')).toBe(movieId);
    expect(showtimeRequests()[0].query.get('cinemaId')).toBe(cinemaId);
    expect(showtimeRequests()[0].query.has('q')).toBe(false);

    await user.click(within(form).getByRole('button', { name: 'Đặt lại' }));
    expect(screen.getByText('Chọn thông tin để xem lịch chiếu')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Đặt vé Đêm Trăng/ })).not.toBeInTheDocument();
    expect(showtimeRequests()).toHaveLength(1);
  });

  it('filters by cinema and date and links each showtime to its own booking route', async () => {
    const laterShowtime = {
      ...showtime,
      id: '44444444-4444-4444-8444-555555555555',
      startsAt: new Date(`${day}T21:00:00+07:00`).toISOString(),
      endsAt: new Date(`${day}T23:00:00+07:00`).toISOString(),
    };
    environment.handler = (path) => path === '/showtimes'
      ? response(list([showtime, laterShowtime])) : environment.defaultHandler(path);
    renderPage(`/showtimes?movieId=${movieId}&cinemaId=${cinemaId}&date=${day}&q=ignored&genreId=ignored`);
    const group = await screen.findByRole('region', { name: `Rạp Trung Tâm ${day}` });
    expect(within(group).getByRole('link', { name: /Đặt vé Đêm Trăng, 18:30/ })).toHaveAttribute('href', `/booking/${showtime.id}`);
    expect(within(group).getByRole('link', { name: /Đặt vé Đêm Trăng, 21:00/ })).toHaveAttribute('href', `/booking/${laterShowtime.id}`);
    const request = environment.requests.find((item) => item.path === '/showtimes');
    expect(request.query.get('movieId')).toBe(movieId);
    expect(request.query.get('cinemaId')).toBe(cinemaId);
    expect(request.query.get('date')).toBe(day);
    expect(request.query.has('q')).toBe(false);
    expect(request.query.has('genreId')).toBe(false);
  });
});
