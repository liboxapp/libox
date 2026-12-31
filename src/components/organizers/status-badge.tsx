import { CircleCheck, CircleDashed, CircleX, Clock } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { StatusCopy, Tone } from '@/lib/organizers/copy';
import { cn } from '@/lib/utils';

/* The text and the icon carry the status; the color only helps to scan. */
const LOOK: Record<Tone, { icon: typeof Clock; className: string }> = {
  neutral: { icon: CircleDashed, className: 'bg-held-bg text-held' },
  waiting: { icon: Clock, className: 'bg-warning-bg text-warning' },
  good: { icon: CircleCheck, className: 'bg-success-bg text-success' },
  bad: { icon: CircleX, className: 'bg-danger-bg text-danger' },
};

export function StatusBadge({ status, testId }: { status: StatusCopy; testId?: string }) {
  const { icon: Icon, className } = LOOK[status.tone];
  return (
    <Badge data-testid={testId} className={cn('max-w-full whitespace-normal transition-none [&>svg]:size-3.5! [&>svg]:shrink-0', className)}>
      <Icon aria-hidden="true" />
      {status.text}
    </Badge>
  );
}
