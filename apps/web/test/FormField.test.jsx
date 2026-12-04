import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { FormField } from '@/components/FormField.jsx';

describe('FormField', () => {
  it('gắn label với ô nhập', () => {
    render(<FormField label="Email" type="email" />);
    expect(screen.getByLabelText('Email')).toHaveAttribute('type', 'email');
  });

  it('hiển thị lỗi và liên kết lỗi với ô nhập cho trình đọc màn hình', () => {
    render(<FormField label="Email" error="Email không hợp lệ" />);
    const input = screen.getByLabelText('Email');
    const error = screen.getByRole('alert');

    expect(error).toHaveTextContent('Email không hợp lệ');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input.getAttribute('aria-describedby')).toContain(error.id);
  });
});