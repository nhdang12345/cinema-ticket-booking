import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Minus, Plus } from 'lucide-react';
import { z } from 'zod';
import { FormField } from '@/components/FormField.jsx';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatVND } from '@/lib/format.js';
import { MAX_COMBO_QUANTITY } from './reducer.js';

const contactSchema = z.object({
  fullName: z.string().trim().min(1, 'Vui lòng nhập họ tên').max(150, 'Họ tên tối đa 150 ký tự'),
  email: z.string().trim().toLowerCase().pipe(z.email('Email không hợp lệ').max(254, 'Email tối đa 254 ký tự')),
  phone: z.string().transform((value) => value.replace(/[\s.-]/g, ''))
    .pipe(z.string().regex(/^(\+?\d{9,15})?$/, 'Số điện thoại gồm 9 đến 15 chữ số')),
});

function ComboList({ query, quantities, onChange }) {
  if (query.isPending) return <Skeleton className="h-24" />;
  if (!query.data) {
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <p>Không tải được danh sách combo. Bạn vẫn có thể tiếp tục mà không chọn combo.</p>
        <Button type="button" variant="outline" onClick={() => query.refetch()}>Tải lại combo</Button>
      </div>
    );
  }
  if (!query.data.length) return <p className="text-sm text-muted-foreground">Hiện chưa có combo.</p>;
  return (
    <ul className="divide-y rounded-lg border">
      {query.data.map((combo) => {
        const quantity = quantities[combo.id] ?? 0;
        return (
          <li key={combo.id} className="flex items-center gap-3 p-3">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{combo.name}</p>
              <p className="text-sm text-muted-foreground">{combo.description}</p>
              <p className="text-sm">{formatVND(combo.price)}</p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button" variant="outline" className="size-10" disabled={quantity === 0}
                aria-label={`Bớt ${combo.name}`} onClick={() => onChange(combo.id, quantity - 1)}
              >
                <Minus aria-hidden="true" />
              </Button>
              <span className="w-6 text-center tabular-nums" aria-live="polite">
                <span className="sr-only">Số lượng {combo.name}: </span>{quantity}
              </span>
              <Button
                type="button" variant="outline" className="size-10" disabled={quantity >= MAX_COMBO_QUANTITY}
                aria-label={`Thêm ${combo.name}`} onClick={() => onChange(combo.id, quantity + 1)}
              >
                <Plus aria-hidden="true" />
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function DetailsStep({ combosQuery, combos, contact, busy, onComboChange, onSubmit }) {
  const { register, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(contactSchema),
    defaultValues: contact,
  });

  return (
    <form noValidate className="space-y-6" onSubmit={handleSubmit(onSubmit)}>
      <section className="space-y-3">
        <h3 className="font-medium">Combo bắp nước (không bắt buộc)</h3>
        <ComboList query={combosQuery} quantities={combos} onChange={onComboChange} />
      </section>
      <section className="max-w-md space-y-4">
        <h3 className="font-medium">Thông tin nhận vé</h3>
        <FormField
          label="Họ và tên" autoComplete="name" required
          error={errors.fullName?.message} {...register('fullName')}
        />
        <FormField
          label="Email" type="email" autoComplete="email" required description="Vé điện tử được gửi tới email này."
          error={errors.email?.message} {...register('email')}
        />
        <FormField
          label="Số điện thoại" type="tel" autoComplete="tel" placeholder="0901234567"
          error={errors.phone?.message} {...register('phone')}
        />
      </section>
      <Button type="submit" className="h-11 px-5" disabled={busy}>Xem lại đơn</Button>
    </form>
  );
}
