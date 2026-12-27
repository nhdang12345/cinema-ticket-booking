import { Link, useParams } from 'react-router';
import { z } from 'zod';
import { useMovie } from '@/features/catalog/hooks.js';
import ShowtimePicker from '@/features/catalog/ShowtimePicker.jsx';
import { Button } from '@/components/ui/button';

export default function MovieBookingPage() {
  const { id } = useParams();
  const valid = z.uuid().safeParse(id).success;
  const movie = useMovie(valid ? id : undefined);

  if (!valid || (movie.isError && movie.error.status === 404)) {
    return (
      <section className="space-y-4 py-8">
        <h1 className="text-2xl font-semibold">Không tìm thấy phim</h1>
        <Button asChild variant="outline"><Link to="/movies">Về danh sách phim</Link></Button>
      </section>
    );
  }
  if (!movie.data && movie.isError) {
    return (
      <div role="alert" className="space-y-3 py-8">
        <p>Không tải được thông tin phim.</p>
        <Button type="button" variant="outline" onClick={() => movie.refetch()}>Thử lại</Button>
      </div>
    );
  }
  if (!movie.data) {
    return <p role="status" className="py-8 text-muted-foreground">Đang tải thông tin phim…</p>;
  }

  return <ShowtimePicker key={id} movie={movie.data} />;
}
