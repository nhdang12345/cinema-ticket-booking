import { useSearchParams } from 'react-router';
import { z } from 'zod';
import { formatDate } from '@/lib/format.js';
import { AdminError, AdminSections, ResourceTable } from '@/features/admin-catalog/ResourceTable.jsx';
import { useAdminOptions } from '@/features/admin-catalog/queries.js';
import {
  activeColumn, activeField, activeFilter, optionsFrom, positiveInteger, requiredId, requiredText, webUrl,
} from '@/features/admin-catalog/fields.js';

const genresPath = '/admin/genres';
const sections = [
  { key: 'movies', name: 'Phim', to: '/admin/movies' },
  { key: 'genres', name: 'Thể loại', to: '/admin/movies?section=genres' },
];
const genreEditor = {
  schema: z.object({ name: requiredText(80) }),
  fields: [{ name: 'name', label: 'Tên thể loại' }],
  defaults: ({ name = '' }) => ({ name }),
};
const movieSchema = z.object({
  title: requiredText(200),
  synopsis: requiredText(5000),
  durationMinutes: positiveInteger,
  releaseDate: z.iso.date('Nhập ngày khởi chiếu hợp lệ.')
    .refine((value) => !value.startsWith('0000-'), 'Năm khởi chiếu phải từ 0001 đến 9999.'),
  posterUrl: webUrl,
  trailerUrl: z.string().trim().pipe(z.union([z.literal('').transform(() => null), webUrl])),
  genreIds: z.array(requiredId).min(1, 'Chọn ít nhất một thể loại.').max(10, 'Chọn tối đa 10 thể loại.'),
  isActive: z.boolean(),
});

function MovieList() {
  const genres = useAdminOptions(genresPath);
  const options = optionsFrom(genres.data);
  const editor = {
    schema: movieSchema,
    fields: [
      { name: 'title', label: 'Tên phim' },
      { name: 'synopsis', label: 'Nội dung', type: 'textarea' },
      { name: 'durationMinutes', label: 'Thời lượng (phút)', type: 'number' },
      { name: 'releaseDate', label: 'Ngày khởi chiếu', type: 'date' },
      { name: 'posterUrl', label: 'Liên kết ảnh bìa', type: 'url' },
      { name: 'trailerUrl', label: 'Liên kết trailer', type: 'url', optional: true },
      { name: 'genreIds', label: 'Thể loại', type: 'checks', options },
      activeField,
    ],
    defaults: (movie) => ({
      title: movie.title ?? '',
      synopsis: movie.synopsis ?? '',
      durationMinutes: String(movie.durationMinutes ?? ''),
      releaseDate: movie.releaseDate ?? '',
      posterUrl: movie.posterUrl ?? '',
      trailerUrl: movie.trailerUrl ?? '',
      genreIds: movie.genres?.map(({ id }) => id) ?? [],
      isActive: movie.isActive ?? true,
    }),
    unavailable: genres.isPending ? 'Đang tải thể loại…' : genres.isError ? 'Không tải được thể loại.' : undefined,
  };
  return (
    <>
      <AdminError query={genres} />
      <ResourceTable
        path="/admin/movies" title="Danh sách phim" singular="phim"
        editor={editor} defaultSort={{ key: 'releaseDate', dir: 'desc' }}
        filters={[{ name: 'q', label: 'Tìm theo tên phim', type: 'search' }, { name: 'genreId', label: 'Thể loại', options }, activeFilter]}
        columns={[
          { key: 'title', header: 'Tên phim', sortable: true, className: 'min-w-40 whitespace-normal' },
          { key: 'genres', header: 'Thể loại', className: 'min-w-28 whitespace-normal', render: (movie) => movie.genres.map(({ name }) => name).join(', ') },
          { key: 'durationMinutes', header: 'Thời lượng', render: (movie) => `${movie.durationMinutes} phút` },
          { key: 'releaseDate', header: 'Khởi chiếu', sortable: true, render: (movie) => formatDate(movie.releaseDate) },
          activeColumn,
        ]}
        publicKeys={['movies', 'showtimes']}
      />
    </>
  );
}

export default function MoviesPage() {
  const [params] = useSearchParams();
  const section = params.get('section') === 'genres' ? 'genres' : 'movies';
  return (
    <section className="min-w-0 space-y-4">
      <h1 className="text-2xl font-semibold">Quản lý phim</h1>
      <AdminSections label="Quản lý phim" sections={sections} selected={section} />
      {section === 'genres' ? (
        <ResourceTable
          path={genresPath} title="Danh sách thể loại" singular="thể loại" editor={genreEditor}
          columns={[{ key: 'name', header: 'Tên thể loại', sortable: true }]}
          defaultSort={{ key: 'name', dir: 'asc' }} publicKeys={['genres', 'movies']}
        />
      ) : <MovieList />}
    </section>
  );
}
