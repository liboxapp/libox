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
          className="group grid grid-cols-[2rem_minmax(0,1fr)] gap-x-4"
        >
          <div className="flex flex-col items-center">
            <span
              aria-hidden="true"
              className={cn(
                'grid size-8 shrink-0 place-items-center rounded-full border-2 text-sm font-semibold tabular-nums',
                step.state === 'done' && 'border-primary bg-primary text-primary-foreground',
                step.state === 'current' && 'border-primary bg-card text-primary',
                step.state === 'todo' && 'border-border bg-card text-muted-foreground',
              )}
            >
              {step.state === 'done' ? <Check className="size-4" strokeWidth={3} /> : index + 1}
            </span>
            <span
              aria-hidden="true"
              className={cn('w-0.5 flex-1 group-last:hidden', step.state === 'done' ? 'bg-primary' : 'bg-border')}
            />
          </div>
          <div className="grid content-start gap-3 pb-8 group-last:pb-0">
            <h2
              className={cn(
                'pt-0.5 text-lg leading-7',
                step.state === 'todo' ? 'font-semibold text-muted-foreground' : 'font-bold',
              )}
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
