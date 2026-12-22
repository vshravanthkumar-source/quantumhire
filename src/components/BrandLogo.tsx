import { cn } from '../lib/utils.ts';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}

export function BrandLogo({ size = 'md', showWordmark = true, className }: BrandLogoProps) {
  const iconDim = size === 'sm' ? 28 : size === 'lg' ? 44 : 34;

  return (
    <div className={cn('inline-flex items-center gap-2.5 select-none shrink-0', className)}>
      <svg
        width={iconDim}
        height={iconDim}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="qh-orbit-grad" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#7C3AED" />
            <stop offset="55%" stopColor="#22D3EE" />
            <stop offset="100%" stopColor="#F5C451" />
          </linearGradient>
        </defs>
        <ellipse
          cx="24"
          cy="24"
          rx="18"
          ry="8.5"
          transform="rotate(-32 24 24)"
          stroke="url(#qh-orbit-grad)"
          strokeWidth="2"
          opacity="0.72"
        />
        <ellipse
          cx="24"
          cy="24"
          rx="18"
          ry="8.5"
          transform="rotate(32 24 24)"
          stroke="url(#qh-orbit-grad)"
          strokeWidth="2"
          opacity="0.52"
        />
        <circle cx="24" cy="24" r="10.5" stroke="url(#qh-orbit-grad)" strokeWidth="2.8" />
        <path d="M29.5 29.5L35.5 35.5" stroke="#F5C451" strokeWidth="3" strokeLinecap="round" />
        <circle cx="24" cy="7.5" r="2.75" fill="#F5C451" />
      </svg>
      {showWordmark && (
        <span
          className={cn(
            'qh-font-display font-bold tracking-tight whitespace-nowrap text-[var(--qh-text)]',
            size === 'sm' ? 'text-lg' : size === 'lg' ? 'text-3xl' : 'text-xl'
          )}
        >
          Quantum Hire
        </span>
      )}
    </div>
  );
}
