import React from 'react';
import {CheckCircle2, Info} from 'lucide-react';
import type {PrototypeAuthResult} from '../../types/auth';
import {ActionButton} from './ActionButton';

interface PrototypeNoticeProps {
  result: PrototypeAuthResult;
  onReset: () => void;
  onBackToLanding: () => void;
}

export const PrototypeNotice: React.FC<PrototypeNoticeProps> = ({
  result,
  onReset,
  onBackToLanding,
}) => {
  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-2xl bg-[#121216] border border-[#D4AF37]/35 p-5 sm:p-6 flex flex-col gap-3.5 fsg-screen-enter"
    >
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-[#D4AF37]/12 border border-[#D4AF37]/30 flex items-center justify-center shrink-0 text-[#D4AF37]">
          <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="flex flex-col gap-1 text-right">
          <h2 className="text-base sm:text-lg font-bold text-[#F4F4F5]">{result.title}</h2>
          <p className="text-xs sm:text-sm text-[#A1A1AA] leading-relaxed">{result.message}</p>
        </div>
      </div>

      {result.accountSummary && (
        <div className="rounded-xl bg-[#0D0D10] border border-white/8 px-3.5 py-3 flex flex-col gap-1.5 text-xs sm:text-sm">
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#71717A]">نوع دسترسی</span>
            <span className="text-[#E2C15A] font-medium">
              {result.accountSummary.role === 'coach' ? 'مربی باشگاه' : 'شاگرد باشگاه'}
            </span>
          </div>
          {result.accountSummary.fullName && (
            <div className="flex items-center justify-between gap-4">
              <span className="text-[#71717A]">نام و نام خانوادگی</span>
              <span className="text-[#F4F4F5] font-medium">{result.accountSummary.fullName}</span>
            </div>
          )}
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#71717A]">شناسه وارد شده</span>
            <span dir="ltr" className="text-[#F4F4F5] font-medium tabular-nums">
              {result.accountSummary.identifier}
            </span>
          </div>
        </div>
      )}

      <div className="flex items-start gap-2 rounded-xl bg-white/[0.03] border border-white/8 px-3 py-2.5 text-xs text-[#A1A1AA] leading-relaxed">
        <Info className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          حالت پیش‌نمایش رابط کاربری: هیچ اطلاعات واقعی ذخیره نشده و احراز هویت واقعی پس از اتصال به سرور باشگاه فعال خواهد شد.
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
        <ActionButton variant="primary" onClick={onBackToLanding}>
          بازگشت به صفحه اصلی ورود
        </ActionButton>
        <ActionButton variant="secondary" onClick={onReset}>
          آزمایش مجدد فرم
        </ActionButton>
      </div>
    </div>
  );
};
