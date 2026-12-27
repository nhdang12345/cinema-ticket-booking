export function SelectField({ label, value, onChange, options, placeholder, disabled }) {
  return (
    <label className="flex w-full flex-col gap-1 text-sm font-medium sm:w-fit sm:max-w-full">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        className="h-9 w-full rounded-md border bg-background px-3 text-sm font-normal sm:min-w-48"
      >
        <option value="">{placeholder}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
