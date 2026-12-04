import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { buttonVariants } from '@/components/ui/button';

/**
 * Hộp thoại xác nhận trước các thao tác không hoàn tác được (xóa, hủy vé...).
 *
 * <ConfirmDialog
 *   trigger={<Button variant="destructive">Xóa</Button>}
 *   title="Xóa phim này?"
 *   description="Thao tác không thể hoàn tác."
 *   confirmText="Xóa"
 *   destructive
 *   onConfirm={() => deleteMovie.mutate(movie.id)}
 * />
 */
export function ConfirmDialog({
  trigger,
  title,
  description,
  confirmText = 'Xác nhận',
  cancelText = 'Hủy',
  destructive = false,
  onConfirm,
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description && <AlertDialogDescription>{description}</AlertDialogDescription>}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{cancelText}</AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            className={destructive ? buttonVariants({ variant: 'destructive' }) : undefined}
          >
            {confirmText}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}