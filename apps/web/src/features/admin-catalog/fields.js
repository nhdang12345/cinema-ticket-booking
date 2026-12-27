import { z } from 'zod';

export const formatOptions = ['2D', '3D', 'IMAX'].map((value) => ({ value, label: value }));
export const seatTypes = { standard: 'Thường', vip: 'VIP', double: 'Đôi' };
export const seatOptions = Object.entries(seatTypes).map(([value, label]) => ({ value, label }));
export const activeOptions = [
  { value: 'true', label: 'Hoạt động' },
  { value: 'false', label: 'Ngừng hoạt động' },
];

export const optionsFrom = (rows, field = 'name') =>
  (rows ?? []).map((row) => ({ value: row.id, label: row[field] }));

export const requiredText = (max) => z.string().trim()
  .min(1, 'Vui lòng nhập thông tin.').max(max, `Nhập tối đa ${max} ký tự.`);
export const positiveInteger = z.string().regex(/^[1-9]\d*$/, 'Nhập số nguyên dương.')
  .transform(Number).pipe(z.number().int().max(2147483647, 'Giá trị quá lớn.'));
export const requiredId = z.uuid('Vui lòng chọn một mục.');
export const webUrl = z.string().trim().max(2048, 'Liên kết quá dài.')
  .pipe(z.url({ protocol: /^https?$/, message: 'Nhập liên kết HTTP hoặc HTTPS hợp lệ.' }));
export const activeField = { name: 'isActive', label: 'Đang hoạt động', type: 'checkbox' };
export const activeColumn = {
  key: 'isActive', header: 'Trạng thái',
  render: (row) => row.isActive ? 'Hoạt động' : 'Ngừng hoạt động',
};
export const activeFilter = { name: 'isActive', label: 'Trạng thái', options: activeOptions };
