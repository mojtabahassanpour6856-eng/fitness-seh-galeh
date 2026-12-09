import React, {useState} from 'react';
import {Activity, ArrowLeft, Award, ChevronLeft, Dumbbell, ShieldCheck, UserPlus} from 'lucide-react';
import {THEME_TOKENS} from '../../theme/tokens';
import {BrandLogo} from '../ui/BrandLogo';

interface AuthLandingScreenProps {
  onSelectTrainee: () => void;
  onSelectCoach: () => void;
  onSelectRegister: () => void;
}

const PILLARS = [
  {
    index: '۰۱',
    shortLabel: 'تمرین اختصاصی',
    title: 'برنامه تمرینی اختصاصی',
    desc: 'طراحی دقیق حرکات، ست‌ها و استراحت متناسب با هدف و سطح بدنی شما',
    icon: Dumbbell,
  },
  {
    index: '۰۲',
    shortLabel: 'تغذیه و پایش',
    title: 'تغذیه و پایش مستمر',
    desc: 'ثبت رکوردها، وزن و تغییرات دوره‌ای برای پیگیری واقعی پیشرفت',
    icon: Activity,
  },
  {
    index: '۰۳',
    shortLabel: 'نظارت مربی',
    title: 'نظارت مستقیم مربی',
    desc: 'هدایت پیوسته زیر نظر مربی رسمی باشگاه فیتنس سه‌قلعه',
    icon: Award,
  },
] as const;

export const AuthLandingScreen: React.FC<AuthLandingScreenProps> = ({
  onSelectTrainee,
  onSelectCoach,
  onSelectRegister,
}) => {
  const [traineeImgErr, setTraineeImgErr] = useState(false);
  const [coachImgErr, setCoachImgErr] = useState(false);

  return (
    <section className="w-full fsg-screen-enter">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-10 lg:items-center">
        {/* Brand Identity & Editorial Showcase */}
        <div className="lg:col-span-5 flex flex-col gap-3.5 lg:gap-6 text-center lg:text-right">
          {/* Top Architectural Crest Stage */}
          <div className="relative rounded-2xl bg-gradient-to-b from-[#15130E] via-[#101014] to-[#0C0C0F] border border-[#D4AF37]/25 px-4 py-4 sm:py-5 lg:bg-none lg:border-0 lg:p-0 overflow-hidden">
            {/* Brushed gold top accent line on mobile showcase */}
            <span
              aria-hidden="true"
              className="lg:hidden pointer-events-none absolute inset-x-8 top-0 h-[1px] bg-gradient-to-r from-transparent via-[#D4AF37]/75 to-transparent"
            />

            <div className="flex flex-col items-center lg:items-start gap-2.5 lg:gap-3.5">
              <BrandLogo size="lg" showWordmark={false} />

              <div className="flex flex-col gap-1 lg:gap-2">
                <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-[#F4F4F5] text-balance">
                  {THEME_TOKENS.brand.nameFa}
                </h1>
                <p className="text-xs sm:text-sm text-[#A1A1AA] leading-relaxed">
                  مربی من <span aria-hidden="true" className="text-[#D4AF37]/70 mx-1">·</span> همراه شما در مسیر تناسب اندام
                </p>
              </div>
            </div>

            {/* Mobile/Tablet 3-Column Unboxed Athletic Value Strip */}
            <div className="lg:hidden mt-3.5 pt-3 border-t border-white/[0.07] grid grid-cols-3 divide-x divide-x-reverse divide-white/[0.08]">
              {PILLARS.map((pillar) => {
                const Icon = pillar.icon;
                return (
                  <div
                    key={pillar.index}
                    className="flex flex-col items-center justify-center gap-1 px-1.5"
                  >
                    <Icon className="w-4 h-4 text-[#D4AF37]" aria-hidden="true" />
                    <span className="text-[11px] font-medium text-[#E4E4E7] whitespace-nowrap">
                      {pillar.shortLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Desktop Editorial Coaching Pillars */}
          <div className="hidden lg:flex flex-col border-t border-white/[0.08] pt-4">
            {PILLARS.map((pillar, idx) => (
              <div
                key={pillar.index}
                className={`py-3 flex items-start gap-3.5 ${
                  idx < PILLARS.length - 1 ? 'border-b border-white/[0.06]' : ''
                }`}
              >
                <span className="text-xs font-bold text-[#D4AF37] tabular-nums pt-0.5 shrink-0">
                  {pillar.index}.
                </span>
                <div className="flex flex-col gap-0.5 text-right">
                  <span className="text-sm font-semibold text-[#F4F4F5]">{pillar.title}</span>
                  <span className="text-xs text-[#A1A1AA] leading-relaxed">{pillar.desc}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Guided Role Selection Portals */}
        <div className="lg:col-span-7 flex flex-col gap-3">
          {/* Guided Onboarding Prompt */}
          <div className="flex flex-col gap-0.5 text-right px-0.5">
            <span className="text-xs font-semibold text-[#D4AF37]">
              به جمع فیتنس سه‌قلعه خوش آمدید
            </span>
            <h2 className="text-base sm:text-xl font-bold text-[#F4F4F5]">
              برای ادامه، مسیر خود را انتخاب کنید
            </h2>
            <p className="text-[11px] sm:text-xs text-[#A1A1AA] leading-relaxed">
              ورود اعضای فعلی و ثبت‌نام شاگرد جدید در مسیرهای جداگانه انجام می‌شود.
            </p>
          </div>

          {/* Card A & Card B: Horizontal Split on Mobile, Side-by-Side Portraits on Tablet/Desktop */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4 items-stretch">
            {/* Card A: Trainee Portal (Warm Gold-Obsidian Surface) */}
            <button
              type="button"
              onClick={onSelectTrainee}
              className="group relative w-full text-right rounded-2xl bg-gradient-to-br from-[#1C170C] via-[#131317] to-[#101014] border border-[#D4AF37]/35 hover:border-[#D4AF37]/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090B] overflow-hidden shadow-[0_14px_34px_rgba(0,0,0,0.48)] transition-[border-color,transform] duration-150 ease-out active:scale-[0.985] flex flex-row md:flex-col items-center md:items-stretch p-3 md:p-0 gap-3.5 md:gap-0"
            >
              {/* Subtle top gold hairline highlight */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 z-20 h-[1px] bg-gradient-to-r from-transparent via-[#D4AF37]/70 to-transparent"
              />

              {/* Framed Portrait (Square Thumbnail on Mobile, 16:10 Header on Desktop) */}
              <div className="relative w-20 h-20 sm:w-22 sm:h-22 md:w-full md:h-auto md:aspect-[16/10] shrink-0 rounded-xl md:rounded-none overflow-hidden ring-1 ring-[#D4AF37]/40 md:ring-0 bg-[#16161B]">
                {!traineeImgErr ? (
                  <img
                    src={THEME_TOKENS.assets.traineeEntryImage}
                    alt="ورزشکار در حال تمرین در باشگاه فیتنس سه‌قلعه"
                    referrerPolicy="no-referrer"
                    onError={(event) => { const image = event.currentTarget; if (image.dataset.fallbackApplied !== 'true') { image.dataset.fallbackApplied = 'true'; image.src = THEME_TOKENS.assets.traineeEntryImageFallback; } else { setTraineeImgErr(true); } }}
                    className="w-full h-full object-cover object-[center_20%] transition-transform duration-300 ease-out group-hover:scale-[1.04]"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-[#18181D] text-[#D4AF37]/75">
                    <Dumbbell className="w-7 h-7" />
                  </div>
                )}

                <div
                  aria-hidden="true"
                  className="hidden md:block absolute inset-0 bg-gradient-to-t from-[#131317] via-[#131317]/35 to-transparent"
                />
              </div>

              {/* Card Body */}
              <div className="flex-1 flex items-center justify-between gap-2 md:flex-col md:items-stretch md:justify-between md:p-4 lg:p-5">
                <div className="flex flex-col gap-1 text-right">
                  <span className="hidden md:inline-block text-[11px] font-medium text-[#D4AF37]/90">
                    ورود با شماره موبایل
                  </span>
                  <h3 className="text-base sm:text-lg font-bold text-[#F4F4F5] group-hover:text-[#E2C15A] transition-colors duration-150">
                    ورود شاگردان
                  </h3>
                  <p className="text-xs text-[#A1A1AA] leading-snug">
                    برای اعضایی که قبلاً ثبت‌نام کرده‌اند
                  </p>
                </div>

                {/* Mobile Chevron / Desktop CTA Row */}
                <div className="md:hidden w-9 h-9 rounded-xl bg-[#D4AF37]/12 border border-[#D4AF37]/30 flex items-center justify-center shrink-0 text-[#D4AF37] transition-transform duration-150 group-hover:-translate-x-0.5">
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                </div>

                <div className="hidden md:flex items-center justify-between mt-3 pt-3 border-t border-white/[0.08] text-xs font-bold text-[#D4AF37]">
                  <span>ورود به پنل شاگرد</span>
                  <span className="w-8 h-8 rounded-lg bg-[#D4AF37] text-[#09090B] flex items-center justify-center transition-transform duration-150 group-hover:-translate-x-1">
                    <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                  </span>
                </div>
              </div>
            </button>

            {/* Card B: Coach Portal (Cool Slate-Obsidian Surface for Instant Role Separation) */}
            <button
              type="button"
              onClick={onSelectCoach}
              className="group relative w-full text-right rounded-2xl bg-gradient-to-br from-[#131922] via-[#121318] to-[#101014] border border-white/12 hover:border-[#D4AF37]/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090B] overflow-hidden shadow-[0_14px_34px_rgba(0,0,0,0.48)] transition-[border-color,transform] duration-150 ease-out active:scale-[0.985] flex flex-row md:flex-col items-center md:items-stretch p-3 md:p-0 gap-3.5 md:gap-0"
            >
              {/* Framed Portrait */}
              <div className="relative w-20 h-20 sm:w-22 sm:h-22 md:w-full md:h-auto md:aspect-[16/10] shrink-0 rounded-xl md:rounded-none overflow-hidden ring-1 ring-white/15 group-hover:ring-[#D4AF37]/40 md:ring-0 bg-[#16161B]">
                {!coachImgErr ? (
                  <img
                    src={THEME_TOKENS.assets.coachEntryImage}
                    alt="مربی حرفه‌ای بدنسازی باشگاه فیتنس سه‌قلعه"
                    referrerPolicy="no-referrer"
                    onError={(event) => { const image = event.currentTarget; if (image.dataset.fallbackApplied !== 'true') { image.dataset.fallbackApplied = 'true'; image.src = THEME_TOKENS.assets.coachEntryImageFallback; } else { setCoachImgErr(true); } }}
                    className="w-full h-full object-cover object-[center_18%] transition-transform duration-300 ease-out group-hover:scale-[1.04]"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-[#18181D] text-[#D4AF37]/75">
                    <ShieldCheck className="w-7 h-7" />
                  </div>
                )}

                <div
                  aria-hidden="true"
                  className="hidden md:block absolute inset-0 bg-gradient-to-t from-[#121318] via-[#121318]/35 to-transparent"
                />
              </div>

              {/* Card Body */}
              <div className="flex-1 flex items-center justify-between gap-2 md:flex-col md:items-stretch md:justify-between md:p-4 lg:p-5">
                <div className="flex flex-col gap-1 text-right">
                  <span className="hidden md:inline-block text-[11px] font-medium text-[#A1A1AA]">
                    ورود با ایمیل مربی
                  </span>
                  <h3 className="text-base sm:text-lg font-bold text-[#F4F4F5] group-hover:text-[#E2C15A] transition-colors duration-150">
                    ورود مربیان
                  </h3>
                  <p className="text-xs text-[#A1A1AA] leading-snug">
                    ورود به پنل مدیریت و برنامه‌ریزی
                  </p>
                </div>

                {/* Mobile Chevron / Desktop CTA Row */}
                <div className="md:hidden w-9 h-9 rounded-xl bg-white/[0.05] border border-white/10 group-hover:border-[#D4AF37]/40 flex items-center justify-center shrink-0 text-[#D4AF37] transition-transform duration-150 group-hover:-translate-x-0.5">
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                </div>

                <div className="hidden md:flex items-center justify-between mt-3 pt-3 border-t border-white/[0.08] text-xs font-bold text-[#D4AF37]">
                  <span>ورود به پنل مربی</span>
                  <span className="w-8 h-8 rounded-lg bg-[#18181D] border border-white/15 group-hover:border-[#D4AF37]/50 text-[#D4AF37] flex items-center justify-center transition-transform duration-150 group-hover:-translate-x-1">
                    <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                  </span>
                </div>
              </div>
            </button>
          </div>

          {/* Card C: Dedicated New Trainee Membership Path */}
          <button
            type="button"
            onClick={onSelectRegister}
            className="group w-full rounded-2xl bg-[#101014] hover:bg-[#14141A] border border-white/10 hover:border-[#D4AF37]/50 px-4 py-3.5 flex flex-col items-center justify-center gap-1 text-center transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
          >
            <span className="text-xs text-[#A1A1AA]">هنوز عضو باشگاه نیستید؟</span>
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#D4AF37] group-hover:text-[#E2C15A] transition-colors duration-150">
              <UserPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>درخواست عضویت و ثبت‌نام شاگرد جدید</span>
              <ArrowLeft className="w-3.5 h-3.5 transition-transform duration-150 group-hover:-translate-x-1" aria-hidden="true" />
            </span>
          </button>
        </div>
      </div>
    </section>
  );
};
