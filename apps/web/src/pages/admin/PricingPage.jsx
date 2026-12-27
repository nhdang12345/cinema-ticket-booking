import { useSearchParams } from 'react-router';
import { z } from 'zod';
import { formatVND } from '@/lib/format.js';
import { AdminError, AdminSections, ResourceTable } from '@/features/admin-catalog/ResourceTable.jsx';
import { useAdminOptions } from '@/features/admin-catalog/queries.js';
import {
  activeColumn, activeField, activeFilter, formatOptions, optionsFrom, positiveInteger,
  requiredId, requiredText, seatOptions, seatTypes, webUrl,
} from '@/features/admin-catalog/fields.js';

const sections = [
  { key: 'prices', name: 'Giá vé', to: '/admin/pricing' },
  { key: 'combos', name: 'Combo', to: '/admin/pricing?section=combos' },
];
const pricingSchema = z.object({
  cinemaId: requiredId, format: z.enum(['2D', '3D', 'IMAX'], 'Chọn định dạng.'),
  seatType: z.enum(['standard', 'vip', 'double'], 'Chọn loại ghế.'), amount: positiveInteger, isActive: z.boolean(),
});
const comboEditor = {
  schema: z.object({
    name: requiredText(100), description: requiredText(1000), imageUrl: webUrl,
    price: positiveInteger, isActive: z.boolean(),
  }),
  fields: [
    { name: 'name', label: 'Tên combo' },
    { name: 'description', label: 'Mô tả', type: 'textarea' },
    { name: 'imageUrl', label: 'Liên kết ảnh', type: 'url' },
    { name: 'price', label: 'Giá (VND)', type: 'number' },
    activeField,
  ],
  defaults: ({ name = '', description = '', imageUrl = '', price = '', isActive = true }) =>
    ({ name, description, imageUrl, price: String(price), isActive }),
};

function PriceList() {
  const cinemas = useAdminOptions('/admin/cinemas');
  const options = optionsFrom(cinemas.data);
  const names = new Map(options.map(({ value, label }) => [value, label]));
  const editor = {
    schema: pricingSchema,
    fields: [
      { name: 'cinemaId', label: 'Cụm rạp', type: 'select', options },
      { name: 'format', label: 'Định dạng', type: 'select', options: formatOptions },
      { name: 'seatType', label: 'Loại ghế', type: 'select', options: seatOptions },
      { name: 'amount', label: 'Giá vé (VND)', type: 'number' },
      activeField,
    ],
    defaults: ({ cinemaId = '', format = '', seatType = '', amount = '', isActive = true }) =>
      ({ cinemaId, format, seatType, amount: String(amount), isActive }),
    unavailable: cinemas.isPending ? 'Đang tải cụm rạp…' : cinemas.isError ? 'Không tải được cụm rạp.' : undefined,
  };
  return (
    <>
      <AdminError query={cinemas} />
      <ResourceTable
        path="/admin/price-rules" title="Bảng giá vé" singular="giá vé"
        defaultSort={{ key: 'amount', dir: 'asc' }} editor={editor}
        prepareNew={({ cinemaId, format, seatType }) => ({
          cinemaId: names.has(cinemaId) ? cinemaId : '',
          format: formatOptions.some(({ value }) => value === format) ? format : '',
          seatType: seatOptions.some(({ value }) => value === seatType) ? seatType : '',
        })}
        filters={[
          { name: 'cinemaId', label: 'Cụm rạp', options },
          { name: 'format', label: 'Định dạng', options: formatOptions },
          { name: 'seatType', label: 'Loại ghế', options: seatOptions },
          activeFilter,
        ]}
        columns={[
          { key: 'cinemaId', header: 'Cụm rạp', render: (rule) => names.get(rule.cinemaId) ?? '—' },
          { key: 'format', header: 'Định dạng' },
          { key: 'seatType', header: 'Loại ghế', render: (rule) => seatTypes[rule.seatType] },
          { key: 'amount', header: 'Giá vé', sortable: true, render: (rule) => formatVND(rule.amount) },
          activeColumn,
        ]}
      />
    </>
  );
}

export default function PricingPage() {
  const [params] = useSearchParams();
  const section = params.get('section') === 'combos' ? 'combos' : 'prices';
  return (
    <section className="min-w-0 space-y-4">
      <h1 className="text-2xl font-semibold">Bảng giá và combo</h1>
      <AdminSections label="Bảng giá và combo" sections={sections} selected={section} />
      {section === 'combos' ? (
        <ResourceTable
          path="/admin/combos" title="Danh sách combo" singular="combo" editor={comboEditor}
          filters={[activeFilter]} defaultSort={{ key: 'name', dir: 'asc' }}
          columns={[
            { key: 'name', header: 'Tên combo', sortable: true },
            { key: 'description', header: 'Mô tả', className: 'min-w-40 max-w-80 whitespace-normal' },
            { key: 'price', header: 'Giá', sortable: true, render: (combo) => formatVND(combo.price) },
            activeColumn,
          ]}
          publicKeys={['combos']}
        />
      ) : <PriceList />}
    </section>
  );
}
