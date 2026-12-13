const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 });
const number = new Intl.NumberFormat('vi-VN');
const percent = new Intl.NumberFormat('vi-VN', { style: 'percent', maximumFractionDigits: 1 });
const compact = new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 1 });

export const formatVnd = (value) => vnd.format(value);
export const formatNumber = (value) => number.format(value);
export const formatPercent = (value) => percent.format(value);
export const formatCompact = (value) => compact.format(value);
/** '2026-12-10' -> '10/12' */
export const formatDay = (isoDate) => `${isoDate.slice(8, 10)}/${isoDate.slice(5, 7)}`;