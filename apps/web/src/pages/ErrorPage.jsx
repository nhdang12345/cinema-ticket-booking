import { isRouteErrorResponse, Link, useRouteError } from 'react-router';

export default function ErrorPage() {
  const error = useRouteError();
  const status = isRouteErrorResponse(error) ? error.status : error?.status;

  const title =
    status === 404
      ? 'Không tìm thấy trang'
      : status === 403
        ? 'Bạn không có quyền truy cập trang này'
        : 'Đã có lỗi xảy ra';

  return (
    <main className="mx-auto max-w-xl p-8 text-center" role="alert">
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="mt-2 text-slate-600">Vui lòng thử lại sau hoặc quay về trang chủ.</p>
      <Link to="/" className="mt-4 inline-block text-blue-700 underline">
        Về trang chủ
      </Link>
    </main>
  );
}