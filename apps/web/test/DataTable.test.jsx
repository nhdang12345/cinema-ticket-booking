import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DataTable } from '@/components/DataTable.jsx';

const columns = [
  { key: 'title', header: 'Tên phim', sortable: true },
  { key: 'duration', header: 'Thời lượng', render: (row) => `${row.duration} phút` },
];

const rows = [
  { id: 1, title: 'Phim A', duration: 120 },
  { id: 2, title: 'Phim B', duration: 95 },
];

describe('DataTable', () => {
  it('hiển thị dữ liệu và dùng hàm render của cột', () => {
    render(<DataTable columns={columns} rows={rows} total={2} />);
    expect(screen.getByText('Phim A')).toBeInTheDocument();
    expect(screen.getByText('95 phút')).toBeInTheDocument();
    expect(screen.getByText('Trang 1/1 · 2 kết quả')).toBeInTheDocument();
  });

  it('hiển thị thông báo khi không có dữ liệu', () => {
    render(<DataTable columns={columns} rows={[]} emptyText="Chưa có phim nào" />);
    expect(screen.getByText('Chưa có phim nào')).toBeInTheDocument();
  });

  it('bấm tiêu đề cột: sắp xếp tăng dần, bấm lần nữa: giảm dần', async () => {
    const user = userEvent.setup();
    const onSortChange = vi.fn();
    const { rerender } = render(
      <DataTable columns={columns} rows={rows} total={2} onSortChange={onSortChange} />,
    );

    await user.click(screen.getByRole('button', { name: /Tên phim/ }));
    expect(onSortChange).toHaveBeenLastCalledWith({ key: 'title', dir: 'asc' });

    rerender(
      <DataTable
        columns={columns}
        rows={rows}
        total={2}
        sort={{ key: 'title', dir: 'asc' }}
        onSortChange={onSortChange}
      />,
    );
    expect(screen.getByRole('columnheader', { name: /Tên phim/ })).toHaveAttribute(
      'aria-sort',
      'ascending',
    );

    await user.click(screen.getByRole('button', { name: /Tên phim/ }));
    expect(onSortChange).toHaveBeenLastCalledWith({ key: 'title', dir: 'desc' });
  });

  it('phân trang: khóa nút ở trang đầu/cuối và báo trang mới', async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();
    render(
      <DataTable
        columns={columns}
        rows={rows}
        total={45}
        page={1}
        pageSize={20}
        onPageChange={onPageChange}
      />,
    );

    expect(screen.getByRole('button', { name: 'Trang trước' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Trang sau' }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });
});