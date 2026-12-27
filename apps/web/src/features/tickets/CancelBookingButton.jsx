import { ConfirmDialog } from '@/components/ConfirmDialog.jsx';
import { Button } from '@/components/ui/button';

export function CancelBookingButton({ booking, isPending, disabled = isPending, onConfirm }) {
  const paid = booking.status === 'confirmed';
  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline" disabled={disabled}>
          {isPending ? 'Đang hủy...' : 'Hủy đặt vé'}
        </Button>
      }
      title="Hủy đơn đặt vé này?"
      description={`Toàn bộ ghế trong đơn sẽ được nhả và không thể khôi phục.${
        paid ? ' Tiền vé sẽ được yêu cầu hoàn lại.' : ''
      }`}
      confirmText="Xác nhận hủy"
      cancelText="Quay lại"
      destructive
      onConfirm={onConfirm}
    />
  );
}
