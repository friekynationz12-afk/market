import { useState } from 'react';
import { BookOpen, X } from 'lucide-react';

interface PageGuideBannerProps {
  /** Unique localStorage suffix so each page guide can be dismissed independently */
  id: string;
  title: string;
  description: string;
  steps?: string[];
  tone?: 'blue' | 'orange' | 'emerald';
  ctaLabel?: string;
  onCta?: () => void;
  onOpenFullGuide?: () => void;
  className?: string;
}

const TONE_STYLES: Record<
  NonNullable<PageGuideBannerProps['tone']>,
  { wrap: string; iconWrap: string; title: string; num: string; cta: string }
> = {
  blue: {
    wrap: 'border-[#cfe0f8] bg-[#f3f8ff]',
    iconWrap: 'bg-brand-royal text-white',
    title: 'text-brand',
    num: 'bg-brand-royal/10 text-brand-royal',
    cta: 'bg-brand-royal text-white hover:bg-brand',
  },
  orange: {
    wrap: 'border-orange-200 bg-orange-50/80',
    iconWrap: 'bg-brand-orange text-white',
    title: 'text-orange-950',
    num: 'bg-orange-200/70 text-orange-900',
    cta: 'bg-brand-orange text-white hover:bg-brand-orange-dark',
  },
  emerald: {
    wrap: 'border-emerald-200 bg-emerald-50/80',
    iconWrap: 'bg-emerald-600 text-white',
    title: 'text-emerald-950',
    num: 'bg-emerald-200/70 text-emerald-900',
    cta: 'bg-emerald-600 text-white hover:bg-emerald-700',
  },
};

export function PageGuideBanner({
  id,
  title,
  description,
  steps,
  tone = 'blue',
  ctaLabel,
  onCta,
  onOpenFullGuide,
  className = '',
}: PageGuideBannerProps) {
  const storageKey = `kisakye_guide_${id}_dismissed_v1`;
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(storageKey) === '1';
    } catch {
      return false;
    }
  });

  if (dismissed) return null;

  const s = TONE_STYLES[tone];

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(storageKey, '1');
    } catch {
      // Ignore storage errors
    }
  };

  return (
    <aside
      aria-label={title}
      className={`rounded-2xl border p-4 sm:p-5 ${s.wrap} ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div
            className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl ${s.iconWrap}`}
            aria-hidden="true"
          >
            <BookOpen className="size-4" />
          </div>
          <div className="min-w-0">
            <h2 className={`font-display text-sm font-extrabold sm:text-[15px] ${s.title}`}>
              {title}
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-600 sm:text-[13px]">
              {description}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label={`Dismiss ${title}`}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-white/80 hover:text-slate-700"
        >
          <X className="size-4" />
        </button>
      </div>

      {steps && steps.length > 0 && (
        <ol
          className={`mt-3.5 grid gap-2 sm:grid-cols-2 ${
            steps.length >= 3 ? 'lg:grid-cols-3' : ''
          }`}
        >
          {steps.map((step, i) => (
            <li key={step} className="flex items-start gap-2 text-xs leading-snug text-slate-700">
              <span
                className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md text-[11px] font-bold tabular-nums ${s.num}`}
              >
                {i + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      )}

      {(onCta && ctaLabel) || onOpenFullGuide ? (
        <div className="mt-3.5 flex flex-wrap items-center gap-2.5 pl-11">
          {onCta && ctaLabel && (
            <button
              type="button"
              onClick={onCta}
              className={`inline-flex h-9 items-center rounded-lg px-3.5 text-xs font-bold transition ${s.cta}`}
            >
              {ctaLabel}
            </button>
          )}
          {onOpenFullGuide && (
            <button
              type="button"
              onClick={onOpenFullGuide}
              className="inline-flex h-9 items-center rounded-lg px-2 text-xs font-bold text-slate-700 underline-offset-2 transition hover:text-brand-royal hover:underline"
            >
              How the app works
            </button>
          )}
        </div>
      ) : null}
    </aside>
  );
}
