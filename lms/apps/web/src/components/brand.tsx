import { cn } from '@/lib/utils';

/**
 * Champion's Journey wordmark — green mark + name (aligned with the CJ PWA).
 * `size="sm"` for headers, `size="lg"` for auth/landing hero.
 */
export function Brand({
  className,
  size = 'sm',
}: {
  className?: string;
  size?: 'sm' | 'lg';
}) {
  const lg = size === 'lg';
  return (
    <span className={cn('inline-flex items-center gap-2 font-extrabold', className)}>
      <span
        aria-hidden
        className={cn(
          'grid place-items-center rounded-xl bg-primary text-primary-foreground shadow-sm',
          lg ? 'h-9 w-9 text-lg' : 'h-7 w-7 text-sm',
        )}
      >
        CJ
      </span>
      <span className={cn('tracking-tight', lg ? 'text-2xl' : 'text-lg')}>
        Champion&apos;s Journey
      </span>
    </span>
  );
}
