import { formatVND } from '../lib/format.js';

export default function HomePage() {
  return (
    <section>
      <h1 className="text-2xl font-bold">Phim đang chiếu</h1>
      <p className="mt-2 text-slate-600">Giá vé từ {formatVND(75000)}</p>
    </section>
  );
}
