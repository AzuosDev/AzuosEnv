import { cn } from '@/lib/utils';
import type { InstallGuide } from '../install';

/** Passo a passo da instalação manual, numerado, no aparelho atual. */
export function InstallGuideSteps({
  guide,
  className,
}: {
  guide: InstallGuide;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <p className="text-[13px] font-medium text-ink">{guide.title}</p>
      <ol className="flex flex-col gap-2">
        {guide.steps.map((step, index) => (
          <li key={step} className="flex items-start gap-3 text-[13px] text-body">
            <span
              aria-hidden="true"
              className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-line bg-surface-2 text-[11px] font-semibold text-muted"
            >
              {index + 1}
            </span>
            <span className="min-w-0">{step}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
