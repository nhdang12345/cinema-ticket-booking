import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SeatMap } from '@/features/booking/SeatMap.jsx';

const seat = (label, rowIndex, columnIndex, seatType = 'standard', status = 'available') => ({
  id: label, label, rowIndex, columnIndex, seatType, status,
});
const seats = [
  seat('A1', 0, 0), seat('A2', 0, 1, 'standard', 'held'), seat('A3', 0, 2, 'standard', 'booked'),
  seat('B1', 1, 0, 'vip'), seat('B2', 1, 1, 'vip'), seat('C1', 2, 1, 'double'),
];

describe('SeatMap', () => {
  it('nêu loại và trạng thái ghế bằng chữ, đánh dấu ghế đang chọn', () => {
    render(<SeatMap seats={seats} selectedIds={['B1']} onToggle={() => {}} />);
    expect(screen.getByText('Màn hình')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Chú thích' })).toHaveTextContent('Đã bán (dấu X)');
    expect(screen.getByRole('button', { name: 'Ghế B1, VIP, còn trống' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Ghế B2, VIP, còn trống' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Ghế A2, Thường, đang được giữ' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: 'Ghế A3, Thường, đã bán' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: 'Ghế C1, Ghế đôi, còn trống' })).toHaveStyle({ gridColumn: '2 / span 2' });
  });

  it('mọi ghế đôi rộng bằng nhau khi chúng nằm sát nhau', () => {
    const doubles = [seat('H1', 0, 0, 'double'), seat('H2', 0, 1, 'double'), seat('H3', 0, 2, 'double')];
    render(<SeatMap seats={doubles} selectedIds={[]} onToggle={() => {}} />);
    expect(screen.getByRole('button', { name: /Ghế H3/ })).toHaveStyle({ gridColumn: '3 / span 1' });
  });

  it('chỉ báo chọn với ghế còn trống', async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn();
    const { rerender } = render(<SeatMap seats={seats} selectedIds={[]} onToggle={onToggle} />);
    await user.click(screen.getByRole('button', { name: /Ghế A2/ }));
    await user.click(screen.getByRole('button', { name: /Ghế A3/ }));
    expect(onToggle).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /Ghế C1/ }));
    expect(onToggle).toHaveBeenCalledExactlyOnceWith('C1');
    rerender(<SeatMap seats={seats} selectedIds={[]} onToggle={onToggle} disabled />);
    await user.click(screen.getByRole('button', { name: /Ghế A1/ }));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('di chuyển bằng phím mũi tên, cả sơ đồ chỉ chiếm một điểm Tab', async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn();
    render(<SeatMap seats={seats} selectedIds={[]} onToggle={onToggle} />);
    const at = (label) => screen.getByRole('button', { name: new RegExp(`Ghế ${label},`) });
    await user.tab();
    expect(at('A1')).toHaveFocus();
    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(at('A3')).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(at('B2')).toHaveFocus();
    await user.keyboard('{Home}{ArrowLeft}');
    expect(at('B1')).toHaveFocus();
    await user.keyboard(' ');
    expect(onToggle).toHaveBeenCalledExactlyOnceWith('B1');
    expect(screen.getAllByRole('button').filter((button) => button.tabIndex === 0)).toEqual([at('B1')]);
    await user.tab();
    expect(document.body).toHaveFocus();
  });
});
