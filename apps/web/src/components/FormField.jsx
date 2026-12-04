import { useId } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/**
 * Ô nhập có label + thông báo lỗi ngay cạnh trường (yêu cầu mục 3.4, WCAG).
 *
 * Dùng với react-hook-form + zod:
 *   const { register, handleSubmit, formState: { errors } } =
 *     useForm({ resolver: zodResolver(schema) });
 *   <FormField label="Email" type="email" required
 *     error={errors.email?.message} {...register('email')} />
 *
 * Với control khác Input (Select, Textarea...), truyền children và tự gắn id:
 *   <FormField label="Thể loại" id="genre" error={...}><select id="genre" ... /></FormField>
 */
export function FormField({ label, error, description, required, children, id: idProp, ...inputProps }) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const errorId = `${id}-error`;
  const descriptionId = `${id}-description`;
  const describedBy =
    [description && descriptionId, error && errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        {label}
        {required && (
          <span aria-hidden="true" className="text-destructive">
            {' '}*
          </span>
        )}
      </Label>

      {children ?? (
        <Input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          aria-required={required || undefined}
          {...inputProps}
        />
      )}

      {description && (
        <p id={descriptionId} className="text-sm text-muted-foreground">
          {description}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}