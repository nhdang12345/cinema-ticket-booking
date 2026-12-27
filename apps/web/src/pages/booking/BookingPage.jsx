import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/AuthContext.jsx';
import { bookingApi } from '@/features/booking/api.js';
import { BookedStep } from '@/features/booking/BookedStep.jsx';
import { DetailsStep } from '@/features/booking/DetailsStep.jsx';
import { HoldCountdown } from '@/features/booking/HoldCountdown.jsx';
import {
  useAvailability, useCombos, useSeatMap, useShowtime, useSingleAction,
} from '@/features/booking/hooks.js';
import { bookingErrorMessage, isUncertain } from '@/features/booking/messages.js';
import { redirectTo } from '@/features/booking/redirect.js';
import { bookingReducer, restoreBookingState } from '@/features/booking/reducer.js';
import { ReviewStep } from '@/features/booking/ReviewStep.jsx';
import { SeatStep } from '@/features/booking/SeatStep.jsx';
import {
  clearBookingSession, loadBookingSession, saveBookingSession,
} from '@/features/booking/session.js';
import { formatDate, formatTime } from '@/lib/format.js';

const STEP_TITLES = {
  seats: 'Chọn ghế', details: 'Combo và thông tin nhận vé', review: 'Xem lại đơn', booked: 'Đơn đã được tạo',
};
const STEPS = Object.keys(STEP_TITLES);
const HOLD_LOST_CODES = [
  'HOLD_EXPIRED', 'INVALID_HOLD_STATE', 'IDEMPOTENCY_CONFLICT', 'SHOWTIME_NOT_BOOKABLE', 'SEAT_UNAVAILABLE',
];

function Loading() {
  return (
    <div role="status" className="space-y-4">
      <span className="sr-only">Đang tải...</span>
      <Skeleton className="h-8 w-64" />
      <Skeleton className="h-72" />
    </div>
  );
}

function Message({ title, children }) {
  return (
    <section className="mx-auto max-w-lg space-y-4 py-8 text-center">
      <h1 className="text-2xl font-bold">{title}</h1>
      {children}
    </section>
  );
}

function BookingFlow({ showtimeId, user }) {
  const navigate = useNavigate();
  const userId = user?.id ?? null;
  const [state, dispatch] = useReducer(
    bookingReducer, null, () => restoreBookingState(loadBookingSession(showtimeId, userId)),
  );
  // Key của lần giữ ghế chưa rõ kết quả (mất mạng); gửi lại cùng ghế thì dùng lại.
  const [holdKey, setHoldKey] = useState(null);
  const { busy, run } = useSingleAction();
  const { phase, selectedIds, hold, booking } = state;

  const choosing = phase === 'seats' && !busy && !holdKey;
  const showtime = useShowtime(showtimeId);
  const seatMap = useSeatMap(showtimeId);
  const availability = useAvailability(showtimeId, { round: state.round, polling: choosing });
  const combos = useCombos();
  const serverOffset = availability.data?.serverOffset ?? state.serverOffset;
  const ready = Boolean(showtime.data && seatMap.data && (phase !== 'seats' || availability.data));

  const seats = useMemo(() => {
    const status = new Map(availability.data?.seats.map((seat) => [seat.seatId, seat.status]));
    // Ghế không có trong bảng tình trạng thì không cho chọn.
    return seatMap.data?.seats.map((seat) => ({ ...seat, status: status.get(seat.id) ?? 'held' })) ?? [];
  }, [seatMap.data, availability.data]);

  useEffect(() => {
    if (!choosing || !availability.data) return;
    const taken = seats.filter((seat) => selectedIds.includes(seat.id) && seat.status !== 'available');
    if (taken.length) dispatch({ type: 'seats_taken', seats: taken });
  }, [choosing, availability.data, seats, selectedIds]);

  useEffect(() => {
    if (state.hold) saveBookingSession(showtimeId, { ...state, notice: '', userId });
  }, [state, showtimeId, userId]);

  // Đổi bước thì đưa focus về tiêu đề để người dùng bàn phím và trình đọc màn hình biết.
  const heading = useRef(null);
  const focusedPhase = useRef(phase);
  useEffect(() => {
    if (!ready || focusedPhase.current === phase) return;
    focusedPhase.current = phase;
    heading.current?.focus();
  }, [phase, ready]);

  const endHold = (message) => {
    clearBookingSession(showtimeId);
    dispatch({ type: 'hold_ended', message });
  };
  const notify = (error) => dispatch({ type: 'notified', message: bookingErrorMessage(error) });

  const toggleSeat = (seatId) => {
    setHoldKey(null);
    dispatch({ type: 'seat_toggled', seatId });
  };

  const holdSeats = () => run('hold', async () => {
    const idempotencyKey = holdKey ?? crypto.randomUUID();
    setHoldKey(idempotencyKey);
    dispatch({ type: 'notified', message: '' });
    try {
      const created = await bookingApi.createHold({ showtimeId, seatIds: selectedIds, idempotencyKey });
      const action = { type: 'held', hold: created, serverOffset };
      // Lưu ngay, phòng khi trang đóng trước lần vẽ kế tiếp.
      saveBookingSession(showtimeId, { ...bookingReducer(state, action), userId });
      setHoldKey(null);
      dispatch(action);
    } catch (error) {
      notify(error);
      if (isUncertain(error)) return;
      setHoldKey(null);
      if (error.code === 'SHOWTIME_NOT_BOOKABLE') await showtime.refetch();
      else await availability.refetch();
    }
  });

  const releaseHold = () => run('release', async () => {
    try {
      await bookingApi.releaseHold(hold);
      endHold();
    } catch (error) {
      if (error.status === 404) endHold();
      else if (HOLD_LOST_CODES.includes(error.code)) endHold(bookingErrorMessage(error));
      else notify(error);
    }
  });

  // 404 khi tạo đơn: combo vừa ngừng bán, hoặc lượt giữ không còn.
  const handleMissing = async () => {
    const { data: current, isError } = await combos.refetch();
    const removed = isError ? [] : Object.keys(state.combos).filter((id) => !current.some((combo) => combo.id === id));
    if (!removed.length) {
      endHold('Không tìm thấy lượt giữ ghế. Vui lòng chọn lại ghế.');
      return;
    }
    removed.forEach((comboId) => dispatch({ type: 'combo_changed', comboId, quantity: 0 }));
    dispatch({ type: 'details_reopened', message: 'Một số combo vừa ngừng bán và đã được bỏ khỏi đơn.' });
  };

  const createBooking = () => run('book', async () => {
    const idempotencyKey = state.attemptKey ?? crypto.randomUUID();
    dispatch({ type: 'attempt_started', key: idempotencyKey });
    const { fullName, email, phone } = state.contact;
    try {
      const created = await bookingApi.createBooking({
        holdId: hold.holdId, holdToken: hold.holdToken, idempotencyKey,
        combos: Object.entries(state.combos).map(([comboId, quantity]) => ({ comboId, quantity })),
        contact: { fullName, email, ...(phone && { phone }) },
      });
      const action = {
        type: 'booked',
        booking: {
          id: created.id, bookingCode: created.bookingCode, totalAmount: created.totalAmount,
          paymentExpiresAt: created.paymentExpiresAt, seatLabels: created.seats.map((seat) => seat.label),
        },
      };
      saveBookingSession(showtimeId, { ...bookingReducer(state, action), userId });
      dispatch(action);
    } catch (error) {
      if (isUncertain(error)) {
        notify(error);
        return;
      }
      dispatch({ type: 'attempt_rejected' });
      if (HOLD_LOST_CODES.includes(error.code)) {
        endHold(bookingErrorMessage(error));
        if (error.code === 'SHOWTIME_NOT_BOOKABLE') await showtime.refetch();
      } else if (error.status === 404) await handleMissing();
      else notify(error);
    }
  });

  const showResult = () => navigate(`/booking/payment-result?bookingId=${booking.id}`);
  const pay = () => run('pay', async () => {
    dispatch({ type: 'notified', message: '' });
    try {
      const session = await bookingApi.createPaymentSession({ bookingId: booking.id, holdToken: hold.holdToken });
      redirectTo(session.checkoutUrl);
    } catch (error) {
      // Có thể đơn đã được thanh toán ở tab khác, nên xem trạng thái thật thay vì đoán.
      if (error.code === 'PAYMENT_WINDOW_CLOSED') showResult();
      else notify(error);
    }
  });

  const failed = [showtime, seatMap, availability].filter((query) => query.isError && !query.data);
  if (!ready && failed.length) {
    const missing = failed.some((query) => query.error.status === 404);
    return (
      <Message title={missing ? 'Không tìm thấy suất chiếu' : 'Không tải được sơ đồ ghế'}>
        <p role="alert">
          {missing ? 'Suất chiếu không tồn tại hoặc chưa mở bán.' : bookingErrorMessage(failed[0].error)}
        </p>
        {missing
          ? <Button asChild><Link to="/showtimes">Xem lịch chiếu</Link></Button>
          : <Button onClick={() => failed.forEach((query) => query.refetch())}>Thử lại</Button>}
      </Message>
    );
  }
  if (!ready) return <Loading />;
  if (phase === 'seats' && showtime.data.status !== 'on_sale') {
    return (
      <Message title="Suất chiếu không còn nhận đặt vé">
        <Button asChild><Link to="/showtimes">Chọn suất chiếu khác</Link></Button>
      </Message>
    );
  }

  const { movie, cinema, room, format, startsAt, seatPrices } = showtime.data;
  const heldSeats = seats.filter((seat) => hold?.seatIds.includes(seat.id));

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold">{movie.title}</h1>
        <p className="text-sm text-muted-foreground">
          {cinema.name} · {room.name} · {format} · {formatTime(startsAt)} {formatDate(startsAt)}
        </p>
      </header>
      <h2 ref={heading} tabIndex={-1} className="text-lg font-semibold outline-none">
        Bước {STEPS.indexOf(phase) + 1}/{STEPS.length}: {STEP_TITLES[phase]}
      </h2>

      {state.notice && (
        <div role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm">
          {state.notice}
        </div>
      )}

      {phase !== 'seats' && (
        <div className="flex flex-wrap items-center gap-3">
          <HoldCountdown
            label={booking ? 'Thời gian còn lại để thanh toán:' : 'Thời gian giữ ghế còn lại:'}
            expiresAt={booking?.paymentExpiresAt ?? hold.expiresAt}
            serverOffset={serverOffset}
            // Sau khi tải lại trang, chờ giờ máy chủ rồi mới kết luận hết hạn.
            paused={Boolean(busy) || availability.isPending}
            onExpire={booking ? showResult : () => endHold('Đã hết thời gian giữ ghế. Vui lòng chọn lại ghế.')}
          />
          {!booking && !state.attemptKey && (
            <Button variant="outline" className="h-10" disabled={Boolean(busy)} onClick={releaseHold}>
              {busy === 'release' ? 'Đang nhả ghế...' : 'Chọn lại ghế'}
            </Button>
          )}
        </div>
      )}

      {phase === 'seats' && (
        <>
          {availability.isError && (
            <p role="status" className="text-sm">Không cập nhật được tình trạng ghế, hệ thống đang thử lại.</p>
          )}
          <SeatStep
            seats={seats} seatPrices={seatPrices} selectedIds={selectedIds}
            busy={Boolean(busy)} retrying={Boolean(holdKey)} onToggle={toggleSeat} onSubmit={holdSeats}
          />
        </>
      )}
      {phase === 'details' && (
        <>
          <p className="text-sm">Ghế đã giữ: {heldSeats.map((seat) => seat.label).join(', ')}</p>
          <DetailsStep
            combosQuery={combos} combos={state.combos} busy={Boolean(busy)}
            contact={state.contact
              ?? { fullName: user?.fullName ?? '', email: user?.email ?? '', phone: user?.phone ?? '' }}
            onComboChange={(comboId, quantity) => dispatch({ type: 'combo_changed', comboId, quantity })}
            onSubmit={(contact) => dispatch({ type: 'details_submitted', contact })}
          />
        </>
      )}
      {phase === 'review' && (
        <ReviewStep
          seats={heldSeats} seatPrices={seatPrices} combosQuery={combos} combos={state.combos} contact={state.contact}
          busy={Boolean(busy)} retrying={Boolean(state.attemptKey)}
          onEdit={() => dispatch({ type: 'details_reopened' })} onSubmit={createBooking}
        />
      )}
      {phase === 'booked' && (
        <BookedStep booking={booking} email={state.contact.email} busy={Boolean(busy)} onPay={pay} />
      )}
    </div>
  );
}

export default function BookingPage() {
  const { showtimeId } = useParams();
  const { user, isInitializing } = useAuth();

  if (isInitializing) return <Loading />;
  if (user && user.role !== 'customer') {
    return (
      <Message title="Tài khoản nhân viên không đặt được vé">
        <p>Chỉ khách hàng hoặc khách vãng lai được đặt vé. Hãy đăng xuất hoặc dùng tài khoản khách hàng.</p>
        <Button asChild>
          {/* Staff không vào được trang tổng quan /admin */}
          {user.role === 'staff'
            ? <Link to="/admin/check-in">Đến trang soát vé</Link>
            : <Link to="/admin">Về trang quản trị</Link>}
        </Button>
      </Message>
    );
  }
  // Đổi suất hoặc đổi người dùng là một phiên đặt vé khác.
  return <BookingFlow key={`${showtimeId}:${user?.id ?? 'guest'}`} showtimeId={showtimeId} user={user} />;
}
