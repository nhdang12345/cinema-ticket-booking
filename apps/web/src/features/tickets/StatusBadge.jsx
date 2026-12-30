import { Badge } from '@/components/ui/badge';

const TONES = {
  success: 'bg-green-100 text-green-900',
  warning: 'bg-amber-100 text-amber-900',
  danger: 'bg-red-100 text-red-900',
  neutral: 'bg-neutral-200 text-neutral-900',
};

/** <StatusBadge statuses={BOOKING_STATUS} value={booking.status} /> */
export function StatusBadge({ statuses, value }) {
  const { label, tone } = statuses[value] ?? { label: value, tone: 'neutral' };
  return <Badge className={TONES[tone]}>{label}</Badge>;
}
