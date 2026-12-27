import { useId } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { FormField } from '@/components/FormField.jsx';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet.jsx';
import { api } from '@/lib/api.js';
import { useAdminMutation } from './queries.js';

const controlClass = 'w-full rounded-md border bg-background px-3 py-2 text-sm';

export function EditorSheet({ title, description, pending, wide = false, onClose, children }) {
  return (
    <Sheet open onOpenChange={(open) => { if (!open && !pending) { onClose(); } }}>
      <SheetContent
        showCloseButton={false}
        className={`w-full gap-0 overflow-hidden sm:data-[side=right]:max-w-lg ${wide ? 'md:data-[side=right]:max-w-3xl' : ''}`}
      >
        <SheetHeader className="border-b px-5 py-4">
          <SheetTitle className="text-lg font-semibold">{title}</SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>
        {children}
      </SheetContent>
    </Sheet>
  );
}

export function EditorFooter({ pending, disabled = false, onClose }) {
  return (
    <div className="flex justify-end gap-2 border-t bg-popover px-5 py-3">
      <Button type="button" variant="outline" onClick={onClose} disabled={pending}>Đóng</Button>
      <Button type="submit" disabled={pending || disabled}>{pending ? 'Đang lưu…' : 'Lưu thay đổi'}</Button>
    </div>
  );
}

export function EditorField({ field, register, control, error }) {
  const id = useId();
  const { name, label, type = 'text', options, optional, disabled, onChange } = field;
  const registration = type === 'checks' ? {} : register(name, { onChange });
  const inputProps = {
    id, 'aria-invalid': error ? true : undefined,
    'aria-describedby': error ? `${id}-error` : undefined,
    'aria-required': !optional || undefined,
    ...registration,
  };
  if (type === 'checkbox') {
    return (
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" className="size-4 accent-primary" {...registration} /> {label}
      </label>
    );
  }
  if (type === 'checks') {
    return (
      <fieldset className="space-y-2" aria-describedby={error ? `${id}-error` : undefined}>
        <legend className="text-sm font-medium">{label} <span aria-hidden="true" className="text-destructive">*</span></legend>
        <Controller
          name={name}
          control={control}
          render={({ field: checked }) => (
            <div className="grid grid-cols-2 gap-2 rounded-md border p-3">
              {options.map(({ value, label }, index) => (
                <label key={value} className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox" name={name} checked={checked.value.includes(value)}
                    ref={index === 0 ? checked.ref : undefined} onBlur={checked.onBlur}
                    className="mt-0.5 size-4 shrink-0 accent-primary"
                    onChange={(event) => checked.onChange(event.target.checked
                      ? [...checked.value, value]
                      : checked.value.filter((item) => item !== value))}
                  />
                  {label}
                </label>
              ))}
              {options.length === 0 && <p className="col-span-2 text-sm text-muted-foreground">Chưa có lựa chọn</p>}
            </div>
          )}
        />
        {error && <p id={`${id}-error`} role="alert" className="text-sm text-destructive">{error}</p>}
      </fieldset>
    );
  }
  if (type === 'select' || type === 'textarea') {
    return (
      <FormField label={label} id={id} required={!optional} error={error}>
        {type === 'textarea' ? (
          <textarea className={controlClass} rows={4} {...inputProps} />
        ) : (
          <select className={controlClass} disabled={disabled} {...inputProps}>
            <option value="" disabled>Chọn {label.toLowerCase()}</option>
            {options.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
        )}
      </FormField>
    );
  }
  return <FormField label={label} id={id} error={error} required={!optional} type={type} {...registration} />;
}

export function ResourceEditor({
  path, singular, record, publicKeys, onClose, schema, fields, defaults, toBody, unavailable,
}) {
  const { register, control, handleSubmit, formState: { errors } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: defaults(record),
  });
  const save = useAdminMutation(
    (values) => {
      const body = toBody ? toBody(values, record) : values;
      return record.id ? api.patch(`${path}/${record.id}`, body) : api.post(path, body);
    },
    { publicKeys, success: `Đã lưu ${singular}.`, onSuccess: onClose },
  );
  return (
    <EditorSheet
      title={`${record.id ? 'Sửa' : 'Thêm'} ${singular}`}
      description="Các trường có dấu * là bắt buộc."
      pending={save.isPending}
      onClose={onClose}
    >
      <form noValidate className="flex min-h-0 flex-1 flex-col" onSubmit={handleSubmit((values) => {
        if (!unavailable && !save.isPending) {
          save.mutate(values);
        }
      })}>
        <fieldset disabled={save.isPending} className="min-w-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {unavailable && <p role="status" className="text-sm text-muted-foreground">{unavailable}</p>}
          {fields.filter((field) => !(record.id && field.createOnly)).map((field) => (
            <EditorField key={field.name} field={field} register={register} control={control} error={errors[field.name]?.message} />
          ))}
          {save.isError && <p role="alert" className="text-sm text-destructive">{save.error.message}</p>}
        </fieldset>
        <EditorFooter pending={save.isPending} disabled={Boolean(unavailable)} onClose={onClose} />
      </form>
    </EditorSheet>
  );
}
