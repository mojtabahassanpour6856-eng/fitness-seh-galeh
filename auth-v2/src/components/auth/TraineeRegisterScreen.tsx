import React, {useState} from 'react';
import {
  AlertCircle,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Dumbbell,
  FileText,
  Info,
  Lock,
  Ruler,
  Scale,
  Smartphone,
  Target,
  User,
} from 'lucide-react';
import type {
  AuthServiceAdapter,
  PreferredTimeSlot,
  PrototypeAuthResult,
  TraineeMembershipRequestRecord,
  TrainingExperience,
  TrainingGoal,
  WeekDay,
} from '../../types/auth';
import {
  validateAge,
  validateConfirmPassword,
  validateFullName,
  validateHeightCm,
  validateIranianMobile,
  validatePassword,
  validateWeightKg,
} from '../../utils/validation';
import {normalizeDigits} from '../../utils/validation';
import {ActionButton} from '../ui/ActionButton';
import {FormField} from '../ui/FormField';

interface TraineeRegisterScreenProps {
  authService: AuthServiceAdapter;
  onBackToLogin: () => void;
  onBackToLanding: () => void;
}

const TRAINING_GOALS: TrainingGoal[] = [
  'افزایش حجم عضلانی',
  'کاهش وزن و چربی‌سوزی',
  'عضله‌سازی و تناسب اندام',
  'افزایش قدرت',
  'آمادگی جسمانی و سلامت عمومی',
];

const TRAINING_EXPERIENCES: TrainingExperience[] = [
  'تازه‌کار',
  'کمتر از ۶ ماه سابقه',
  '۶ ماه تا ۲ سال سابقه',
  'بیشتر از ۲ سال سابقه',
];

const WEEK_DAYS: WeekDay[] = [
  'شنبه',
  'یکشنبه',
  'دوشنبه',
  'سه‌شنبه',
  'چهارشنبه',
  'پنجشنبه',
  'جمعه',
];

const TIME_SLOTS: PreferredTimeSlot[] = ['صبح', 'ظهر', 'عصر', 'شب'];

function normalizeExactTrainingTime(value: string): string | null {
  const normalized = normalizeDigits(String(value ?? '')).trim();
  const match = /^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?$/.exec(normalized);
  if (!match) return null;
  const hour = Number(match[1]);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return null;
  return `${String(hour).padStart(2, '0')}:${match[2]}`;
}

interface FieldErrors {
  fullName?: string | null;
  mobile?: string | null;
  age?: string | null;
  heightCm?: string | null;
  weightKg?: string | null;
  trainingGoal?: string | null;
  trainingExperience?: string | null;
  preferredDays?: string | null;
  preferredTimeSlot?: string | null;
  trainingTime?: string | null;
  password?: string | null;
  confirmPassword?: string | null;
}

export const TraineeRegisterScreen: React.FC<TraineeRegisterScreenProps> = ({
  authService,
  onBackToLogin,
  onBackToLanding,
}) => {
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [age, setAge] = useState('');
  const [heightCm, setHeightCm] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [trainingGoal, setTrainingGoal] = useState<TrainingGoal | ''>('');
  const [trainingExperience, setTrainingExperience] = useState<TrainingExperience | ''>('');
  const [preferredDays, setPreferredDays] = useState<WeekDay[]>([]);
  const [preferredTimeSlot, setPreferredTimeSlot] = useState<PreferredTimeSlot | ''>('');
  const [trainingTime, setTrainingTime] = useState('17:00');
  const [injuries, setInjuries] = useState('');
  const [homeEquipment, setHomeEquipment] = useState('');
  const [notes, setNotes] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [submittedResult, setSubmittedResult] = useState<PrototypeAuthResult | null>(null);

  const toggleWeekDay = (day: WeekDay) => {
    setPreferredDays((prev) => {
      const next = prev.includes(day)
        ? prev.filter((item) => item !== day)
        : WEEK_DAYS.filter((item) => item === day || prev.includes(item));
      if (fieldErrors.preferredDays && next.length > 0) {
        setFieldErrors((errs) => ({...errs, preferredDays: null}));
      }
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    // Read the native time input at submit time as the source of truth.
    // Some mobile browsers update the DOM time value before React state settles.
    const timeInputValue = (
      e.currentTarget.querySelector<HTMLInputElement>('#register-training-time')?.value ||
      trainingTime
    );
    const normalizedTrainingTime = normalizeExactTrainingTime(timeInputValue);

    const errors: FieldErrors = {
      fullName: validateFullName(fullName),
      mobile: validateIranianMobile(mobile),
      age: validateAge(age),
      heightCm: validateHeightCm(heightCm),
      weightKg: validateWeightKg(weightKg),
      trainingGoal: trainingGoal ? null : 'لطفاً هدف تمرینی اصلی خود را انتخاب کنید.',
      trainingExperience: trainingExperience ? null : 'لطفاً سابقه تمرینی خود را مشخص کنید.',
      preferredDays:
        preferredDays.length > 0
          ? null
          : 'لطفاً حداقل یک روز برای حضور در باشگاه انتخاب کنید.',
      preferredTimeSlot: preferredTimeSlot ? null : 'لطفاً بازه زمانی تمرین را انتخاب کنید.',
      trainingTime: normalizedTrainingTime ? null : `ساعت دقیق قابل تشخیص نیست؛ مقدار فیلد: ${JSON.stringify(timeInputValue)} | مقدار React: ${JSON.stringify(trainingTime)}` ,
      password: validatePassword(password, 8),
      confirmPassword: validateConfirmPassword(password, confirmPassword),
    };

    const hasError = Object.values(errors).some(Boolean);
    if (hasError) {
      setFieldErrors(errors);
      setSubmitError('لطفاً بخش‌های مشخص‌شده را تکمیل یا اصلاح کنید.');
      return;
    }

    setFieldErrors({});
    setIsLoading(true);

    try {
      const result = await authService.registerTrainee({
        fullName,
        mobile,
        age,
        heightCm,
        weightKg,
        trainingGoal,
        trainingExperience,
        preferredDays,
        preferredTimeSlot,
        trainingTime: normalizedTrainingTime!,
        injuries,
        homeEquipment,
        notes,
        password,
        confirmPassword,
      });
      setSubmittedResult(result);
      window.scrollTo({top: 0, behavior: 'smooth'});
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'خطایی در ثبت درخواست عضویت رخ داد.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const renderSectionError = (err?: string | null) =>
    err ? (
      <p role="alert" className="flex items-center gap-1.5 text-xs font-medium text-[#FCA5A5] mt-1">
        <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#F87171]" aria-hidden="true" />
        <span>{err}</span>
      </p>
    ) : null;

  // Confirmation & Coach-Readable Summary Screen
  if (submittedResult?.membershipRequest) {
    const req = submittedResult.membershipRequest;

    return (
      <div className="max-w-xl mx-auto w-full fsg-screen-enter">
        <div className="rounded-2xl bg-[#121216] border border-[#D4AF37]/35 p-5 sm:p-6 shadow-[0_16px_40px_rgba(0,0,0,0.5)] flex flex-col gap-4">
          {/* Success Header */}
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#D4AF37]/12 border border-[#D4AF37]/35 flex items-center justify-center shrink-0 text-[#D4AF37]">
              <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-1 text-right">
              <h1 className="text-lg sm:text-xl font-bold text-[#F4F4F5]">
                {submittedResult.title}
              </h1>
              <p className="text-xs sm:text-sm text-[#A1A1AA] leading-relaxed">
                {submittedResult.message}
              </p>
            </div>
          </div>

          {/* Coach-Readable Structured Intake Summary */}
          <div className="rounded-xl bg-[#0D0D10] border border-white/10 p-4 flex flex-col gap-3 text-xs sm:text-sm">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.07]">
              <span className="font-bold text-[#D4AF37]">خلاصه پرونده ارسالی برای مربی</span>
              <span dir="ltr" className="text-[11px] text-[#A1A1AA] tabular-nums">
                {req.requestId}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="flex items-center justify-between sm:justify-start sm:gap-2">
                <span className="text-[#71717A]">نام شاگرد:</span>
                <span className="text-[#F4F4F5] font-medium">{req.fullName}</span>
              </div>
              <div className="flex items-center justify-between sm:justify-start sm:gap-2">
                <span className="text-[#71717A]">شماره موبایل:</span>
                <span dir="ltr" className="text-[#F4F4F5] font-medium tabular-nums">
                  {req.mobile}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-lg bg-[#141419] border border-white/[0.06] px-3 py-2 text-center">
              <div className="flex flex-col">
                <span className="text-[11px] text-[#71717A]">سن</span>
                <span className="font-bold text-[#F4F4F5] tabular-nums">{req.age} سال</span>
              </div>
              <div className="flex flex-col border-x border-white/[0.06]">
                <span className="text-[11px] text-[#71717A]">قد</span>
                <span className="font-bold text-[#F4F4F5] tabular-nums">{req.heightCm} سانتی‌متر</span>
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] text-[#71717A]">وزن فعلی</span>
                <span className="font-bold text-[#F4F4F5] tabular-nums">{req.weightKg} کیلوگرم</span>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-1">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[#71717A] shrink-0">هدف تمرینی:</span>
                <span className="text-[#E2C15A] font-medium text-left">{req.trainingGoal}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[#71717A] shrink-0">سابقه تمرینی:</span>
                <span className="text-[#F4F4F5] font-medium text-left">
                  {req.trainingExperience}
                </span>
              </div>
              <div className="flex items-start justify-between gap-3">
                <span className="text-[#71717A] shrink-0">روزهای حضور:</span>
                <span className="text-[#F4F4F5] font-medium text-left">
                  {req.preferredDays.join(' · ')}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[#71717A] shrink-0">ساعت ترجیحی:</span>
                <span className="text-[#F4F4F5] font-medium text-left">
                  {req.preferredTimeSlot} · ساعت {trainingTime}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[#71717A] shrink-0">وضعیت درخواست:</span>
                <span className="text-[#D4AF37] font-semibold">در انتظار بررسی مربی</span>
              </div>
            </div>

            {req.notes && (
              <div className="pt-2 border-t border-white/[0.07] flex flex-col gap-1">
                <span className="text-[#71717A]">توضیحات تکمیلی شاگرد:</span>
                <p className="text-[#E4E4E7] leading-relaxed bg-[#141419] rounded-lg px-3 py-2 border border-white/[0.05]">
                  {req.notes}
                </p>
              </div>
            )}
          </div>

          <div className="flex items-start gap-2 rounded-xl bg-white/[0.03] border border-white/8 px-3 py-2.5 text-xs text-[#A1A1AA] leading-relaxed">
            <Info className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" aria-hidden="true" />
            <span>درخواست شما در سرور ثبت شده و پس از بررسی مربی، نتیجه آن مشخص می‌شود.</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <ActionButton variant="primary" onClick={onBackToLanding}>
              بازگشت به صفحه اصلی ورود
            </ActionButton>
            <ActionButton
              variant="secondary"
              onClick={() => {
                setSubmittedResult(null);
              }}
            >
              بازبینی یا ویرایش اطلاعات فرم
            </ActionButton>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto w-full fsg-screen-enter">
      <div className="rounded-2xl bg-[#121216] border border-white/10 p-5 sm:p-6 shadow-[0_16px_40px_rgba(0,0,0,0.5)]">
        {/* Form Header */}
        <div className="flex flex-col gap-1 text-right mb-5">
          <span className="text-xs font-medium text-[#D4AF37]">درخواست عضویت در باشگاه فیتنس سه‌قلعه</span>
          <h1 className="text-xl sm:text-2xl font-bold text-[#F4F4F5]">
            ثبت‌نام و تکمیل مشخصات شاگرد
          </h1>
          <p className="text-xs sm:text-sm text-[#A1A1AA] leading-relaxed">
            اطلاعات زیر برای شناخت بهتر شما و برنامه‌ریزی دقیق تمرین در اختیار مربی قرار می‌گیرد.
          </p>
        </div>

        {submitError && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2.5 rounded-xl bg-[#F87171]/10 border border-[#F87171]/35 px-3.5 py-2.5 text-xs sm:text-sm text-[#FCA5A5]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#F87171]" aria-hidden="true" />
            <span>{submitError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
          {/* Section 1: Personal Info */}
          <fieldset className="flex flex-col gap-3">
            <legend className="text-sm font-bold text-[#F4F4F5] flex items-center gap-2 mb-1">
              <span className="text-xs font-bold text-[#D4AF37]">۰۱.</span>
              <span>اطلاعات فردی</span>
            </legend>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField
                label="نام و نام خانوادگی"
                name="register-fullname"
                type="text"
                dir="rtl"
                autoComplete="name"
                placeholder="مثال: علی محمدی"
                value={fullName}
                onChange={(val) => {
                  setFullName(val);
                  if (fieldErrors.fullName) {
                    setFieldErrors((prev) => ({...prev, fullName: validateFullName(val)}));
                  }
                }}
                error={fieldErrors.fullName}
                disabled={isLoading}
                icon={<User className="w-4 h-4" />}
              />

              <FormField
                label="شماره موبایل"
                name="register-mobile"
                type="tel"
                dir="ltr"
                inputMode="tel"
                autoComplete="tel"
                placeholder="09123456789"
                maxLength={14}
                value={mobile}
                onChange={(val) => {
                  setMobile(val);
                  if (fieldErrors.mobile) {
                    setFieldErrors((prev) => ({...prev, mobile: validateIranianMobile(val)}));
                  }
                }}
                error={fieldErrors.mobile}
                disabled={isLoading}
                icon={<Smartphone className="w-4 h-4" />}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <FormField
                label="سن"
                name="register-age"
                type="text"
                dir="ltr"
                inputMode="numeric"
                placeholder="۲۵"
                maxLength={3}
                value={age}
                onChange={(val) => {
                  setAge(val);
                  if (fieldErrors.age) {
                    setFieldErrors((prev) => ({...prev, age: validateAge(val)}));
                  }
                }}
                error={fieldErrors.age}
                disabled={isLoading}
                icon={<User className="w-4 h-4" />}
              />

              <FormField
                label="قد (سانتی‌متر)"
                name="register-height"
                type="text"
                dir="ltr"
                inputMode="decimal"
                placeholder="۱۷۸"
                maxLength={5}
                value={heightCm}
                onChange={(val) => {
                  setHeightCm(val);
                  if (fieldErrors.heightCm) {
                    setFieldErrors((prev) => ({...prev, heightCm: validateHeightCm(val)}));
                  }
                }}
                error={fieldErrors.heightCm}
                disabled={isLoading}
                icon={<Ruler className="w-4 h-4" />}
              />

              <FormField
                label="وزن فعلی (کیلوگرم)"
                name="register-weight"
                type="text"
                dir="ltr"
                inputMode="decimal"
                placeholder="۷۶"
                maxLength={5}
                value={weightKg}
                onChange={(val) => {
                  setWeightKg(val);
                  if (fieldErrors.weightKg) {
                    setFieldErrors((prev) => ({...prev, weightKg: validateWeightKg(val)}));
                  }
                }}
                error={fieldErrors.weightKg}
                disabled={isLoading}
                icon={<Scale className="w-4 h-4" />}
              />
            </div>
          </fieldset>

          {/* Section 2: Training Goal */}
          <fieldset className="pt-4 border-t border-white/[0.07] flex flex-col gap-2">
            <legend className="text-sm font-bold text-[#F4F4F5] flex items-center gap-2 mb-1">
              <span className="text-xs font-bold text-[#D4AF37]">۰۲.</span>
              <span>هدف تمرینی</span>
              <Target className="w-3.5 h-3.5 text-[#D4AF37]/80" aria-hidden="true" />
            </legend>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {TRAINING_GOALS.map((goal) => {
                const selected = trainingGoal === goal;
                return (
                  <button
                    key={goal}
                    type="button"
                    aria-pressed={selected}
                    disabled={isLoading}
                    onClick={() => {
                      setTrainingGoal(goal);
                      if (fieldErrors.trainingGoal) {
                        setFieldErrors((prev) => ({...prev, trainingGoal: null}));
                      }
                    }}
                    className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs sm:text-[13px] font-medium text-right border transition-colors duration-150 flex items-center justify-between gap-2 ${
                      selected
                        ? 'bg-[#D4AF37]/15 border-[#D4AF37] text-[#F3DC8D]'
                        : 'bg-[#0D0D10] border-white/10 text-[#A1A1AA] hover:border-white/25 hover:text-[#F4F4F5]'
                    }`}
                  >
                    <span>{goal}</span>
                    {selected && <Check className="w-4 h-4 text-[#D4AF37] shrink-0" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
            {renderSectionError(fieldErrors.trainingGoal)}
          </fieldset>

          {/* Section 3: Training Experience */}
          <fieldset className="pt-4 border-t border-white/[0.07] flex flex-col gap-2">
            <legend className="text-sm font-bold text-[#F4F4F5] flex items-center gap-2 mb-1">
              <span className="text-xs font-bold text-[#D4AF37]">۰۳.</span>
              <span>سابقه تمرینی</span>
              <Dumbbell className="w-3.5 h-3.5 text-[#D4AF37]/80" aria-hidden="true" />
            </legend>

            <div className="grid grid-cols-2 gap-2">
              {TRAINING_EXPERIENCES.map((exp) => {
                const selected = trainingExperience === exp;
                return (
                  <button
                    key={exp}
                    type="button"
                    aria-pressed={selected}
                    disabled={isLoading}
                    onClick={() => {
                      setTrainingExperience(exp);
                      if (fieldErrors.trainingExperience) {
                        setFieldErrors((prev) => ({...prev, trainingExperience: null}));
                      }
                    }}
                    className={`min-h-[44px] rounded-xl px-3 py-2 text-xs sm:text-[13px] font-medium text-right border transition-colors duration-150 flex items-center justify-between gap-2 ${
                      selected
                        ? 'bg-[#D4AF37]/15 border-[#D4AF37] text-[#F3DC8D]'
                        : 'bg-[#0D0D10] border-white/10 text-[#A1A1AA] hover:border-white/25 hover:text-[#F4F4F5]'
                    }`}
                  >
                    <span>{exp}</span>
                    {selected && <Check className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
            {renderSectionError(fieldErrors.trainingExperience)}
          </fieldset>

          {/* Section 4: Attendance Days (Multi-select) */}
          <fieldset className="pt-4 border-t border-white/[0.07] flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 mb-1">
              <legend className="text-sm font-bold text-[#F4F4F5] flex items-center gap-2">
                <span className="text-xs font-bold text-[#D4AF37]">۰۴.</span>
                <span>روزهای حضور در باشگاه</span>
                <CalendarDays className="w-3.5 h-3.5 text-[#D4AF37]/80" aria-hidden="true" />
              </legend>
              <span className="text-[11px] text-[#A1A1AA] tabular-nums">
                {preferredDays.length > 0
                  ? `${preferredDays.length.toLocaleString('fa-IR')} روز انتخاب شد`
                  : 'امکان انتخاب چند روز'}
              </span>
            </div>

            <div className="grid grid-cols-3 min-[400px]:grid-cols-4 sm:grid-cols-7 gap-1.5">
              {WEEK_DAYS.map((day) => {
                const selected = preferredDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={selected}
                    disabled={isLoading}
                    onClick={() => toggleWeekDay(day)}
                    className={`min-h-[44px] rounded-xl px-1.5 py-2 text-xs font-medium border transition-colors duration-150 flex items-center justify-center ${
                      selected
                        ? 'bg-[#D4AF37] border-[#E2C15A] text-[#09090B] font-bold'
                        : 'bg-[#0D0D10] border-white/10 text-[#A1A1AA] hover:border-white/25 hover:text-[#F4F4F5]'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
            {renderSectionError(fieldErrors.preferredDays)}
          </fieldset>

          {/* Section 5: Preferred Workout Time */}
          <fieldset className="pt-4 border-t border-white/[0.07] flex flex-col gap-3">
            <legend className="text-sm font-bold text-[#F4F4F5] flex items-center gap-2 mb-1">
              <span className="text-xs font-bold text-[#D4AF37]">۰۵.</span>
              <span>ساعت ترجیحی تمرین</span>
              <Clock className="w-3.5 h-3.5 text-[#D4AF37]/80" aria-hidden="true" />
            </legend>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {TIME_SLOTS.map((slot) => {
                const selected = preferredTimeSlot === slot;
                return (
                  <button
                    key={slot}
                    type="button"
                    aria-pressed={selected}
                    disabled={isLoading}
                    onClick={() => {
                      setPreferredTimeSlot(slot);
                      if (fieldErrors.preferredTimeSlot) {
                        setFieldErrors((prev) => ({...prev, preferredTimeSlot: null}));
                      }
                    }}
                    className={`min-h-[44px] rounded-xl px-3 py-2 text-xs sm:text-sm font-medium border transition-colors duration-150 flex items-center justify-center gap-1.5 ${
                      selected
                        ? 'bg-[#D4AF37]/15 border-[#D4AF37] text-[#F3DC8D] font-semibold'
                        : 'bg-[#0D0D10] border-white/10 text-[#A1A1AA] hover:border-white/25 hover:text-[#F4F4F5]'
                    }`}
                  >
                    <span>{slot}</span>
                  </button>
                );
              })}
            </div>
            {renderSectionError(fieldErrors.preferredTimeSlot)}

            <FormField
              label="ساعت دقیق شروع تمرین"
              name="register-training-time"
              type="time"
              dir="ltr"
              value={trainingTime}
              onChange={setTrainingTime}
              disabled={isLoading}
              icon={<Clock className="w-4 h-4" />}
            />
            {renderSectionError(fieldErrors.trainingTime)}
          </fieldset>

          {/* Health limitations and home equipment */}
          <fieldset className="pt-4 border-t border-white/[0.07] flex flex-col gap-3">
            <legend className="text-sm font-bold text-[#F4F4F5] mb-1">محدودیت‌ها و امکانات تمرین (اختیاری)</legend>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="register-injuries" className="text-xs text-[#A1A1AA]">آسیب‌دیدگی، درد یا محدودیت حرکتی</label>
              <textarea id="register-injuries" rows={2} dir="rtl" disabled={isLoading} maxLength={1000} value={injuries} onChange={e=>setInjuries(e.target.value)} placeholder="مثلاً درد زانو، سابقه دیسک یا محدودیت پزشکی..." className="w-full rounded-xl bg-[#0D0D10] text-base text-[#F4F4F5] placeholder:text-[#52525B] border border-white/10 focus:border-[#D4AF37] outline-none p-3.5 leading-relaxed resize-y disabled:opacity-50" />
            </div>
            <FormField label="تجهیزات در دسترس برای تمرین در منزل (اختیاری)" name="register-home-equipment" type="text" dir="rtl" maxLength={500} placeholder="مثلاً دمبل، کش، نیمکت..." value={homeEquipment} onChange={setHomeEquipment} disabled={isLoading} icon={<Dumbbell className="w-4 h-4" />} />
          </fieldset>

          {/* Section 6: Additional Notes */}
          <fieldset className="pt-4 border-t border-white/[0.07] flex flex-col gap-1.5">
            <legend className="text-sm font-bold text-[#F4F4F5] flex items-center gap-2 mb-1">
              <span className="text-xs font-bold text-[#D4AF37]">۰۶.</span>
              <span>توضیحات تکمیلی (اختیاری)</span>
              <FileText className="w-3.5 h-3.5 text-[#D4AF37]/80" aria-hidden="true" />
            </legend>

            <textarea
              id="register-notes"
              name="register-notes"
              rows={3}
              dir="rtl"
              disabled={isLoading}
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="درخواست خاص، سابقه آسیب‌دیدگی یا نکته مهمی که مربی باید بداند را بنویسید..."
              className="w-full rounded-xl bg-[#0D0D10] text-base text-[#F4F4F5] placeholder:text-[#52525B] border border-white/10 hover:border-white/20 focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/20 outline-none p-3.5 leading-relaxed resize-y transition-colors duration-150 disabled:opacity-50"
            />
          </fieldset>

          {/* Account Password Setup */}
          <fieldset className="pt-4 border-t border-white/[0.07] flex flex-col gap-3">
            <legend className="text-sm font-bold text-[#F4F4F5] flex items-center gap-2 mb-1">
              <span className="text-xs font-bold text-[#D4AF37]">۰۷.</span>
              <span>تعیین رمز عبور حساب</span>
            </legend>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField
                label="رمز عبور"
                name="register-password"
                type="password"
                dir="ltr"
                autoComplete="new-password"
                placeholder="حداقل ۸ کاراکتر"
                value={password}
                onChange={(val) => {
                  setPassword(val);
                  if (fieldErrors.password) {
                    setFieldErrors((prev) => ({...prev, password: validatePassword(val, 6)}));
                  }
                  if (fieldErrors.confirmPassword && confirmPassword) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      confirmPassword: validateConfirmPassword(val, confirmPassword),
                    }));
                  }
                }}
                error={fieldErrors.password}
                disabled={isLoading}
                icon={<Lock className="w-4 h-4" />}
              />

              <FormField
                label="تکرار رمز عبور"
                name="register-confirm-password"
                type="password"
                dir="ltr"
                autoComplete="new-password"
                placeholder="تکرار رمز عبور"
                value={confirmPassword}
                onChange={(val) => {
                  setConfirmPassword(val);
                  if (fieldErrors.confirmPassword) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      confirmPassword: validateConfirmPassword(password, val),
                    }));
                  }
                }}
                error={fieldErrors.confirmPassword}
                disabled={isLoading}
                icon={<Lock className="w-4 h-4" />}
              />
            </div>
          </fieldset>

          {/* Submit & Back Actions */}
          <div className="pt-2 flex flex-col gap-2">
            <ActionButton type="submit" variant="primary" loading={isLoading}>
              ارسال درخواست عضویت
            </ActionButton>

            <ActionButton
              variant="secondary"
              onClick={onBackToLogin}
              disabled={isLoading}
            >
              بازگشت به ورود شاگردان
            </ActionButton>
          </div>
        </form>
      </div>
    </div>
  );
};
