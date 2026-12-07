import React from 'react';

interface ClinicLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showWordmark?: boolean;
  showTagline?: boolean;
  layout?: 'horizontal' | 'vertical';
  className?: string;
}

export const ClinicLogo: React.FC<ClinicLogoProps> = ({
  size = 'md',
  showWordmark = true,
  showTagline = false,
  layout = 'horizontal',
  className = ''
}) => {
  // Balanced size scales for icon and typography across mobile & desktop
  const sizeStyles = {
    sm: {
      icon: 'w-8 h-8',
      title: 'text-[12px] sm:text-[13px] tracking-[0.14em] sm:tracking-[0.18em]',
      sub: 'text-[8px] sm:text-[8.5px] tracking-[0.22em] sm:tracking-[0.3em]',
      tag: 'text-[9px] sm:text-[9.5px]',
      gap: 'gap-2 sm:gap-2.5'
    },
    md: {
      icon: 'w-10 h-10 sm:w-12 sm:h-12',
      title: 'text-[14px] sm:text-[17px] tracking-[0.15em] sm:tracking-[0.2em]',
      sub: 'text-[9px] sm:text-[10px] tracking-[0.24em] sm:tracking-[0.32em]',
      tag: 'text-[10px] sm:text-[11px]',
      gap: 'gap-2.5 sm:gap-3.5'
    },
    lg: {
      icon: 'w-12 h-12 sm:w-16 sm:h-16',
      title: 'text-xl sm:text-3xl tracking-[0.14em] sm:tracking-[0.22em]',
      sub: 'text-[10px] sm:text-xs tracking-[0.26em] sm:tracking-[0.38em]',
      tag: 'text-[11px] sm:text-xs',
      gap: 'gap-3 sm:gap-4'
    },
    xl: {
      icon: 'w-20 h-20 sm:w-28 sm:h-28',
      title: 'text-2xl sm:text-4xl tracking-[0.16em] sm:tracking-[0.24em]',
      sub: 'text-[11px] sm:text-sm tracking-[0.28em] sm:tracking-[0.42em]',
      tag: 'text-xs sm:text-sm',
      gap: 'gap-3 sm:gap-5'
    }
  };

  const current = sizeStyles[size];
  const isVertical = layout === 'vertical';

  return (
    <div
      className={`inline-flex max-w-full ${isVertical ? 'flex-col items-center text-center' : `items-center ${current.gap}`
        } text-current ${className}`}
    >
      {/* 
        User's Exact Brain Spiral Insignia:
        - Background precisely matched and blended to project theme (pure transparent / white)
        - Preserving exact cortex vortex curves, cerebellar folia, and brainstem contours
      */}
      <div className={`${current.icon} shrink-0 transition-transform duration-200 hover:scale-105 flex items-center justify-center`}>
        <img
          src="/brain-logo-theme.png"
          alt="Reality Mind Clinic Emblem"
          className="w-full h-full object-contain select-none pointer-events-none [footer_&]:brightness-0 [footer_&]:invert"
          loading="eager"
        />
      </div>

      {/* Typography with exact proportions and letter spacing */}
      {showWordmark && (
        <div className={`flex flex-col items-center text-center ${isVertical ? 'mt-3' : ''}`}>
          {/* Main Wordmark: REALITY MIND */}
          <div className={`font-garamond font-bold uppercase text-current ${current.title} leading-none text-center`}>
            REALITY MIND
          </div>

          {/* Submark: — CLINIC — precisely centered with balanced horizontal rules */}
          <div className="flex items-center justify-center gap-2.5 w-full mt-1.5 text-center">
            <span className="h-[1px] bg-current w-4 sm:w-6 inline-block shrink-0 opacity-80"></span>
            <span className={`font-jakarta font-semibold uppercase text-current ${current.sub}`}>
              CLINIC
            </span>
            <span className="h-[1px] bg-current w-4 sm:w-6 inline-block shrink-0 opacity-80"></span>
          </div>

          {/* Tagline enclosed in fine parallel hairlines */}
          {showTagline && (
            <div className="w-full mt-2 pt-1 border-t border-b border-current/40 py-0.5 text-center">
              <span className={`font-garamond italic text-current ${current.tag} tracking-wide sm:whitespace-nowrap block opacity-90`}>
                Beyond Symptoms. Real Recovery.
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
