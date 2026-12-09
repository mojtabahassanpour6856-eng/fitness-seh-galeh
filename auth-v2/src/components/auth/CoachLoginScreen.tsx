import React, {useState} from 'react';
import {AlertCircle, Lock, Mail, ShieldCheck} from 'lucide-react';
import type {AuthServiceAdapter, PrototypeAuthResult} from '../../types/auth';
import {validateEmail, validatePassword} from '../../utils/validation';
import {ActionButton} from '../ui/ActionButton';
import {FormField} from '../ui/FormField';
import {PrototypeNotice} from '../ui/PrototypeNotice';

interface CoachLoginScreenProps {
  authService: AuthServiceAdapter;
  onBackToLanding: () => void;
}

export const CoachLoginScreen: React.FC<CoachLoginScreenProps> = ({
  authService,
  onBackToLanding,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string | null;
    password?: string | null;
  }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [prototypeResult, setPrototypeResult] = useState<PrototypeAuthResult | null>(null);

  const handleEmailChange = (val: string) => {
    setEmail(val);
    if (fieldErrors.email) {
      setFieldErrors((prev) => ({...prev, email: validateEmail(val)}));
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

    const emailError = validateEmail(email);
    const passwordError = validatePassword(password);

    if (emailError || passwordError) {
      setFieldErrors({email: emailError, password: passwordError});
      return;
    }

    setFieldErrors({});
    setIsLoading(true);

    try {
      const result = await authService.loginCoach({email, password});
      if (result) setPrototypeResult(result);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'خطایی در ورود مربی رخ داد. لطفاً دوباره تلاش کنید.'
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
      <div className="rounded-2xl bg-[#121216] border border-[#D4AF37]/25 p-5 sm:p-6 shadow-[0_16px_40px_rgba(0,0,0,0.5)]">
        {/* Coach Header */}
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex flex-col gap-1 text-right">
            <span className="text-xs font-medium text-[#D4AF37]">درگاه کادر مربیگری</span>
            <h1 className="text-xl sm:text-2xl font-bold text-[#F4F4F5]">ورود مربیان</h1>
            <p className="text-xs sm:text-sm text-[#A1A1AA] leading-relaxed">
              برای ورود به میز کار مربیگری، ایمیل رسمی و رمز عبور خود را وارد کنید.
            </p>
          </div>
          <div
            aria-hidden="true"
            className="w-10 h-10 rounded-xl bg-[#D4AF37]/10 border border-[#D4AF37]/30 flex items-center justify-center shrink-0 text-[#D4AF37]"
          >
            <ShieldCheck className="w-5 h-5" />
          </div>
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
            label="ایمیل"
            name="coach-email"
            type="email"
            dir="ltr"
            inputMode="email"
            autoComplete="email"
            placeholder="coach@sehgaleh.ir"
            value={email}
            onChange={handleEmailChange}
            error={fieldErrors.email}
            disabled={isLoading}
            icon={<Mail className="w-4 h-4" />}
          />

          <FormField
            label="رمز عبور"
            name="coach-password"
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

          <div className="pt-1 flex flex-col gap-2">
            <ActionButton type="submit" variant="primary" loading={isLoading}>
              ورود مربی
            </ActionButton>

            <ActionButton
              variant="ghost"
              onClick={onBackToLanding}
              disabled={isLoading}
            >
              بازگشت به صفحه اصلی
            </ActionButton>
          </div>
        </form>
      </div>
    </div>
  );
};
