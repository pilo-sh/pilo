import { Badge } from '@shadcnstack/react/components/badge';
import type { ReactNode } from 'react';
import { STATUS_BADGE_VARIANTS } from './patterns.constants';
import type { StatusTone } from './patterns.types';

export function StatusBadge({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  return <Badge variant={STATUS_BADGE_VARIANTS[tone]}>{children}</Badge>;
}
