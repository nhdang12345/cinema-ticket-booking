import { Link } from 'react-router';

export default function NotFoundPage() {
  return (
    <section>
      <h1 className="text-2xl font-bold">Không tìm thấy trang</h1>
      <Link to="/" className="mt-2 inline-block text-blue-700 underline">
        Về trang chủ
      </Link>
    </section>
  );
}
