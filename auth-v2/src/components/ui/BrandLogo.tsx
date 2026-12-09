import React from 'react';
import {THEME_TOKENS} from '../../theme/tokens';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'md',
  showWordmark = true,
  className = '',
}) => {
  const iconDims =
    size === 'sm'
      ? 'w-9 h-9 rounded-xl border border-[#D4AF37]/40'
      : size === 'lg'
        ? 'w-24 h-24 rounded-2xl border-2 border-[#D4AF37]/70 ring-1 ring-inset ring-[#D4AF37]/25'
        : 'w-13 h-13 rounded-2xl border border-[#D4AF37]/60';

  return (
    <div className={`inline-flex items-center gap-3 select-none ${className}`}>
      <div
        className={`${iconDims} relative shrink-0 bg-[#121216] flex items-center justify-center shadow-[0_10px_28px_rgba(0,0,0,0.55)] overflow-hidden`}
        aria-hidden="true"
      >
        <img
          src={THEME_TOKENS.assets.brandIcon}
          alt=""
          className={`w-full h-full object-contain ${size === 'lg' ? 'p-0.5' : 'p-1.5'}`}
          draggable={false}
        />
      </div>

      {showWordmark && (
        <div className="flex flex-col text-right">
          <span
            className={`font-bold tracking-tight text-[#F4F4F5] whitespace-nowrap ${
              size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-xl sm:text-2xl' : 'text-base sm:text-lg'
            }`}
          >
            {THEME_TOKENS.brand.nameFa}
          </span>
          {size !== 'sm' && (
            <span className="text-[11px] sm:text-xs font-medium text-[#D4AF37]/85 tracking-wide whitespace-nowrap">
              {THEME_TOKENS.brand.nameEn}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
