import React from 'react';
import { ChevronRight } from 'lucide-react';

interface KpiCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  accent?: 'blue' | 'softWhite' | 'white' | 'crimson' | 'danger';
  variant?: 'blue' | 'crimson' | 'slate';
  featured?: boolean;
  icon?: React.ReactNode;
  sparkline?: boolean;
}

export function KpiCard({
  title,
  value,
  subtitle,
  accent = 'softWhite',
  variant,
  featured = false,
  icon,
  sparkline = false,
}: KpiCardProps) {
  const isCrimson =
    variant === 'crimson' || accent === 'crimson' || accent === 'danger';
  const isBlueHero = variant === 'blue' || (featured && !isCrimson && accent === 'blue');

  const cardClass = isCrimson
    ? 'bg-gradient-to-br from-[#2a0711]/90 via-[#12070c]/85 to-[#080D14]/90 backdrop-blur-[22px] border border-rids-crimson/60 rounded-[20px] shadow-[0_14px_38px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(225,29,58,0.4),0_0_30px_rgba(225,29,58,0.22)] hover:border-rids-crimson transition-all'
    : isBlueHero
      ? 'bg-gradient-to-br from-[#062238]/85 via-[#08121f]/85 to-[#080D14]/90 backdrop-blur-[22px] border border-rids-blue/55 rounded-[20px] shadow-[0_14px_38px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(0,194,255,0.38),0_0_30px_rgba(0,194,255,0.18)] hover:border-rids-blue transition-all'
      : 'rids-card';

  const iconWrapClass = isCrimson
    ? 'bg-rids-crimson/20 border-rids-crimson/45 text-rids-crimson shadow-[0_0_18px_rgba(225,29,58,0.28)]'
    : isBlueHero
      ? 'bg-rids-blue/20 border-rids-blue/45 text-rids-blue shadow-[0_0_18px_rgba(0,194,255,0.28)]'
      : 'bg-white/[0.07] border-rids-glassBorder text-rids-softWhite';

  const sparkStroke = isCrimson ? '#E11D3A' : '#00C2FF';
  const sparkGradId = isCrimson ? 'sparkCrimson' : 'sparkBlue';

  return (
    <div className={`${cardClass} p-4 sm:p-5 relative overflow-hidden group`}>
      <div className="flex items-start justify-between gap-3 relative z-10">
        <div className="flex items-center gap-3.5 min-w-0">
          {icon && (
            <div
              className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 ${iconWrapClass}`}
            >
              {icon}
            </div>
          )}
          <div className="min-w-0">
            <div className="text-xs font-medium text-rids-softWhite/70 truncate">
              {title}
            </div>
            <div className="text-2xl font-extrabold tracking-tight text-white mt-0.5 truncate">
              {value}
            </div>
          </div>
        </div>
        <ChevronRight className="w-4 h-4 text-rids-softWhite/50 group-hover:text-white shrink-0 mt-1 transition-colors" />
      </div>

      <div className="flex items-end justify-between gap-2 mt-3 relative z-10">
        {subtitle ? (
          <div
            className={`text-[11px] font-semibold truncate ${
              isCrimson ? 'text-rids-crimson' : 'text-rids-blue'
            }`}
          >
            {subtitle}
          </div>
        ) : (
          <span />
        )}

        {(sparkline || featured) && (
          <svg
            width="84"
            height="28"
            viewBox="0 0 84 28"
            fill="none"
            className="shrink-0 opacity-90"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={sparkGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={sparkStroke} stopOpacity="0.45" />
                <stop offset="100%" stopColor={sparkStroke} stopOpacity="0" />
              </linearGradient>
            </defs>
            <path
              d="M2 24 C 12 22, 16 14, 26 17 C 35 20, 42 8, 52 12 C 62 16, 68 5, 82 3 L 82 28 L 2 28 Z"
              fill={`url(#${sparkGradId})`}
            />
            <path
              d="M2 24 C 12 22, 16 14, 26 17 C 35 20, 42 8, 52 12 C 62 16, 68 5, 82 3"
              stroke={sparkStroke}
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        )}
      </div>
    </div>
  );
}
