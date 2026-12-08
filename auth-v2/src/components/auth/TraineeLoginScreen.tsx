import React, {useState} from 'react';
import {AlertCircle, KeyRound, Lock, Smartphone, UserPlus} from 'lucide-react';
import type {AuthServiceAdapter, PrototypeAuthResult} from '../../types/auth';
import {validateIranianMobile, validatePassword} from '../../utils/validation';
import {ActionButton} from '../ui/ActionButton';
import {FormField} from '../ui/FormField';
import {PrototypeNotice} from '../ui/PrototypeNotice';

interface TraineeLoginScreenProps {
  authService: AuthServiceAdapter;
  onNavigateRegister: () => void;
  onNavigateRecovery: () => void;
  onBackToLanding: () => void;
}

export const TraineeLoginScreen: React.FC<TraineeLoginScreenProps> = ({
  authService,
  onNavigateRegister,
  onNavigateRecovery,
  onBackToLanding,
}) => {
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    mobile?: string | null;
    password?: string | null;
  }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [prototypeResult, setPrototypeResult] = useState<PrototypeAuthResult | null>(null);

  const handleMobileChange = (val: string) => {
    setMobile(val);
    if (fieldErrors.mobile) {
      setFieldErrors((prev) => ({...prev, mobile: validateIranianMobile(val)}));
    }
    if (submitError) setSubmitError(null);
  };

  const handlePasswordChange = (val: string) => {
    setPassword(val);
    if (fieldErrors.password) {
      setFieldErrors((prev) => ({...prev, password: validatePassword(val)}));
    }
    if (submitError) setSubmitError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const mobileError = validateIranianMobile(mobile);
    const passwordError = validatePassword(password);

    if (mobileError || passwordError) {
      setFieldErrors({mobile: mobileError, password: passwordError});
      return;
    }

    setFieldErrors({});
    setIsLoading(true);

    try {
      const result = await authService.loginTrainee({mobile, password});
      if (result) setPrototypeResult(result);
    } catch (err) {
      // Keep Supabase credential errors localized even if an upstream legacy
      // auth helper or an older embedded adapter forwards the raw message.
      const rawMessage = err instanceof Error ? err.message : String(err ?? '');
      const normalizedMessage = rawMessage.toLowerCase().replace(/[_-]+/g, ' ');
      const isCredentialError =
        normalizedMessage.includes('invalid login credentials') ||
        normalizedMessage.includes('invalid credentials');
      setSubmitError(
        isCredentialError
          ? 'شماره موبایل یا رمز عبور اشتباه است. لطفاً اطلاعات را بررسی کنید؛ اگر رمزتان را تازه بازیابی کرده‌اید، با رمز جدید وارد شوید.'
          : rawMessage || 'خطایی در ورود رخ داد. لطفاً دوباره تلاش کنید.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  if (prototypeResult) {
    return (
      <div className="max-w-md mx-auto w-full">
        <PrototypeNotice
          result={prototypeResult}
          onReset={() => {
            setPrototypeResult(null);
            setPassword('');
          }}
          onBackToLanding={onBackToLanding}
        />
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto w-full fsg-screen-enter">
      <div className="rounded-2xl bg-[#121216] border border-white/10 p-5 sm:p-6 shadow-[0_16px_40px_rgba(0,0,0,0.5)]">
        {/* Screen Header */}
        <div className="flex flex-col gap-1 text-right mb-4">
          <span className="text-xs font-medium text-[#D4AF37]">پنل اختصاصی ورزشکاران</span>
          <h1 className="text-xl sm:text-2xl font-bold text-[#F4F4F5]">ورود شاگردان</h1>
          <p className="text-xs sm:text-sm text-[#A1A1AA] leading-relaxed">
            برای مشاهده برنامه تمرینی خود، شماره موبایل و رمز عبور را وارد کنید.
          </p>
        </div>

        {/* Form Error Banner */}
        {submitError && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2.5 rounded-xl bg-[#F87171]/10 border border-[#F87171]/35 px-3.5 py-2.5 text-xs sm:text-sm text-[#FCA5A5]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#F87171]" aria-hidden="true" />
            <span>{submitError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3.5">
          <FormField
            label="شماره موبایل"
            name="trainee-mobile"
            type="tel"
            dir="ltr"
            inputMode="tel"
            autoComplete="tel"
            placeholder="09123456789"
            maxLength={14}
            value={mobile}
            onChange={handleMobileChange}
            error={fieldErrors.mobile}
            disabled={isLoading}
            icon={<Smartphone className="w-4 h-4" />}
          />

          <FormField
            label="رمز عبور"
            name="trainee-password"
            type="password"
            dir="ltr"
            autoComplete="current-password"
            placeholder="••••••••"
            value={password}
            onChange={handlePasswordChange}
            error={fieldErrors.password}
            disabled={isLoading}
            icon={<Lock className="w-4 h-4" />}
          />

          <div className="flex items-center justify-end -my-1">
            <button
              type="button"
              onClick={onNavigateRecovery}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-2 text-xs sm:text-sm font-medium text-[#D4AF37] hover:text-[#E2C15A] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] rounded-lg"
            >
              <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
              <span>فراموشی رمز عبور</span>
            </button>
          </div>

          <ActionButton type="submit" variant="primary" loading={isLoading}>
            ورود
          </ActionButton>
        </form>

        {/* Secondary Actions */}
        <div className="mt-4 pt-3.5 border-t border-white/[0.08] flex flex-col gap-2">
          <ActionButton
            variant="secondary"
            onClick={onNavigateRegister}
            disabled={isLoading}
            icon={<UserPlus className="w-4 h-4 text-[#D4AF37]" />}
          >
            ثبت‌نام شاگرد جدید
          </ActionButton>

          <ActionButton
            variant="ghost"
            onClick={onBackToLanding}
            disabled={isLoading}
          >
            بازگشت به صفحه اصلی ورود
          </ActionButton>
        </div>
      </div>
    </div>
  );
};
