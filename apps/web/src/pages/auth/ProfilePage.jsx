import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/features/auth/AuthContext.jsx';
import ProfileBookingHistory from '@/features/auth/ProfileBookingHistory.jsx';

function ProfileDetails({ getProfile }) {
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    getProfile({ signal: controller.signal })
      .then((user) => {
        if (!controller.signal.aborted) setProfile(user);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message || 'Không thể tải hồ sơ');
      });

    return () => controller.abort();
  }, [getProfile]);

  if (error) return <p role="alert" className="text-destructive">{error}</p>;
  if (!profile) return <p role="status">Đang tải hồ sơ…</p>;

  const fields = [
    ['Họ và tên', profile.fullName],
    ['Email', profile.email],
    ['Số điện thoại', profile.phone || 'Chưa cập nhật'],
    ['Xác thực email', profile.emailVerifiedAt ? 'Đã xác thực' : 'Chưa xác thực'],
  ];

  return (
    <>
      <dl className="space-y-3">
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt className="font-medium">{label}</dt>
            <dd className="break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <Link to="/change-password" className="inline-block font-medium text-primary hover:underline">
        Đổi mật khẩu
      </Link>
    </>
  );
}

export default function ProfilePage() {
  const { user, isInitializing, getProfile } = useAuth();

  return (
    <div className="mx-auto max-w-md space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">Hồ sơ cá nhân</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {isInitializing ? (
            <p role="status">Đang kiểm tra phiên đăng nhập…</p>
          ) : user ? (
            <ProfileDetails key={user.id} getProfile={getProfile} />
          ) : (
            <Link to="/login" className="text-primary hover:underline">Đăng nhập để xem hồ sơ</Link>
          )}
        </CardContent>
      </Card>

      {!isInitializing && user?.role === 'customer' && (
        <ProfileBookingHistory key={user.id} userId={user.id} />
      )}
    </div>
  );
}
