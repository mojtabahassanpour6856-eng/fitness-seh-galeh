import React from 'react';
import {AlertCircle} from 'lucide-react';
import {ActionButton} from '../ui/ActionButton';

interface Props { onBackToLogin: () => void; }

export const TraineeRecoveryScreen: React.FC<Props> = ({onBackToLogin}) => (
  <div className="max-w-md mx-auto w-full fsg-screen-enter">
    <div className="rounded-2xl bg-[#121216] border border-white/10 p-5 sm:p-6 shadow-[0_16px_40px_rgba(0,0,0,0.5)]">
      <header className="text-right mb-4">
        <span className="text-xs font-medium text-[#D4AF37]">بازیابی دسترسی شاگردان</span>
        <h1 className="text-xl sm:text-2xl font-bold text-[#F4F4F5]">فراموشی رمز عبور</h1>
      </header>
      <div role="alert" className="flex gap-2 rounded-xl bg-[#F87171]/10 border border-[#F87171]/35 p-3 text-xs text-[#FCA5A5] text-right leading-relaxed">
        <AlertCircle className="w-4 h-4 shrink-0" />
        <span>بازیابی رمز عبور فعلاً غیرفعال است؛ سرویس امن تأیید مربی، اعتبارسنجی کد و تغییر رمز هنوز آماده نشده است. لطفاً برای بازیابی رمز با مربی باشگاه هماهنگ کنید.</span>
      </div>
      <div className="mt-4 pt-3 border-t border-white/[0.08]">
        <ActionButton variant="ghost" onClick={onBackToLogin}>بازگشت به ورود شاگردان</ActionButton>
      </div>
    </div>
  </div>
);
};
