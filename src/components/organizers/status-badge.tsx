import { CircleCheck, CircleDashed, CircleX, Clock } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { StatusCopy, Tone } from '@/lib/organizers/copy';
import { cn } from '@/lib/utils';

/* The text and the icon carry the status; the color only helps to scan. */
const LOOK: Record<Tone, { icon: typeof Clock; className: string }> = {
  neutral: { icon: CircleDashed, className: 'bg-secondary text-muted-foreground' },
  waiting: { icon: Clock, className: 'bg-primary/10 text-primary' },
  good: { icon: CircleCheck, className: 'bg-success/20 text-foreground' },
  bad: { icon: CircleX, className: 'bg-destructive/10 text-destructive' },
};

export function StatusBadge({ status, testId }: { status: StatusCopy; testId?: string }) {
  const { icon: Icon, className } = LOOK[status.tone];
  return (
    <Badge data-testid={testId} className={cn('h-7 gap-1.5 px-2.5 text-sm transition-none [&>svg]:size-4!', className)}>
      <Icon aria-hidden="true" />
      {status.text}
    </Badge>
  );
}
