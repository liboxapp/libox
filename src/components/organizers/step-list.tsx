import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import type { PathStep } from '@/lib/organizers/copy';
import { cn } from '@/lib/utils';

const STATE_TEXT: Record<PathStep<string>['state'], string> = {
  done: 'Hecho',
  current: 'En curso',
  todo: 'Por hacer',
};

/** A path of steps in order, each with whatever has to be done in it. */
export function StepList<Id extends string>({
  label,
  path,
  content,
}: {
  label: string;
  path: PathStep<Id>[];
  content: Partial<Record<Id, ReactNode>>;
}) {
  return (
    <ol aria-label={label}>
      {path.map((step, index) => (
        <li
          key={step.id}
          aria-current={step.state === 'current' ? 'step' : undefined}
          className="group grid grid-cols-[--spacing(8)_minmax(0,1fr)] gap-x-4"
        >
          <div className="flex flex-col items-center">
            <span
              aria-hidden="true"
              className={cn(
                'grid size-8 shrink-0 place-items-center rounded-full border-2 text-caption font-semibold tabular-nums transition-colors duration-(--motion-state)',
                step.state === 'done' && 'border-primary bg-primary text-primary-foreground',
                step.state === 'current' && 'border-primary bg-card text-primary',
                step.state === 'todo' && 'border-border bg-card text-muted-foreground',
              )}
            >
              {step.state === 'done' ? <Check className="size-4" strokeWidth={3} /> : index + 1}
            </span>
            {/* When a step is done, the line goes down to the next one. */}
            <span aria-hidden="true" className="relative w-0.5 flex-1 bg-border group-last:hidden">
              <span
                className={cn(
                  'absolute inset-0 origin-top bg-primary transition-transform duration-(--motion-state) ease-enter',
                  step.state !== 'done' && 'scale-y-0',
                )}
              />
            </span>
          </div>
          <div className="grid content-start gap-3 pb-8 group-last:pb-0">
            <h2
              className={cn('pt-1 text-h3', step.state === 'todo' && 'text-muted-foreground')}
            >
              {step.label}
              <span className="sr-only">. {STATE_TEXT[step.state]}</span>
            </h2>
            {content[step.id]}
          </div>
        </li>
      ))}
    </ol>
  );
}
