import { STATUS_LABELS, TYPE_LABELS, type FeedbackStatus, type FeedbackType } from '../lib/types';
import { Badge } from './ui';

const STATUS_TONE = {
  UNDER_REVIEW: 'slate',
  PLANNED: 'indigo',
  IN_PROGRESS: 'amber',
  COMPLETED: 'green',
  DECLINED: 'slate',
} as const satisfies Record<FeedbackStatus, 'slate' | 'indigo' | 'amber' | 'green'>;

export function StatusBadge({ status }: { status: FeedbackStatus }) {
  return <Badge tone={STATUS_TONE[status]}>{STATUS_LABELS[status]}</Badge>;
}

export function TypeBadge({ type }: { type: FeedbackType }) {
  return <Badge>{TYPE_LABELS[type]}</Badge>;
}
