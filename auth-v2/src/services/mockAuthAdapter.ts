import type {
  AuthServiceAdapter,
  CoachLoginPayload,
  PrototypeAuthResult,
  RecoveryRequestPayload,
  RecoveryResetPayload,
  TraineeLoginPayload,
  TraineeMembershipRequestRecord,
  TraineeRegisterPayload,
} from '../types/auth';
import {normalizeDigits, normalizeIranianMobile} from '../utils/validation';

const PROTOTYPE_DELAY_MS = 650;
export const MEMBERSHIP_REQUESTS_STORAGE_KEY = 'fsg_prototype_membership_requests_v1';

const inMemoryMembershipRequests: TraineeMembershipRequestRecord[] = [];

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function getSavedMembershipRequests(): TraineeMembershipRequestRecord[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return [...inMemoryMembershipRequests];
  }
  try {
    const raw = window.localStorage.getItem(MEMBERSHIP_REQUESTS_STORAGE_KEY);
    if (!raw) return [...inMemoryMembershipRequests];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [...inMemoryMembershipRequests];
  } catch {
    return [...inMemoryMembershipRequests];
  }
}

function saveMembershipRequest(record: TraineeMembershipRequestRecord): void {
  inMemoryMembershipRequests.unshift(record);
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    const existing = getSavedMembershipRequests().filter(
      (item) => item.requestId !== record.requestId
    );
    window.localStorage.setItem(
      MEMBERSHIP_REQUESTS_STORAGE_KEY,
      JSON.stringify([record, ...existing])
    );
  } catch {
    // Ignore storage quota errors in restricted preview browsers
  }
}

/**
 * Prototype authentication adapter.
 * No real user data, database, or external auth service is connected.
 * Replace this adapter implementation when integrating with the production backend.
 */
export const mockAuthAdapter: AuthServiceAdapter = {
  async loginTrainee(payload: TraineeLoginPayload): Promise<PrototypeAuthResult> {
    await delay(PROTOTYPE_DELAY_MS);
    const mobile = normalizeIranianMobile(payload.mobile);

    if (payload.password === 'error123') {
      throw new Error('شماره موبایل یا رمز عبور نادرست است (خطای آزمایشی پیش‌نمایش).');
    }

    return {
      success: true,
      isPrototype: true,
      title: 'ورود آزمایشی شاگرد با موفقیت انجام شد',
      message:
        'این نتیجه صرفاً در حالت پیش‌نمایش (Prototype) شبیه‌سازی شده است و هیچ اتصال واقعی به سرور یا پایگاه داده برقرار نشده است.',
      accountSummary: {
        role: 'trainee',
        identifier: mobile,
      },
    };
  },

  async loginCoach(payload: CoachLoginPayload): Promise<PrototypeAuthResult> {
    await delay(PROTOTYPE_DELAY_MS);
    const email = normalizeDigits(payload.email).trim().toLowerCase();

    if (payload.password === 'error123') {
      throw new Error('ایمیل یا رمز عبور مربی معتبر نیست (خطای آزمایشی پیش‌نمایش).');
    }

    return {
      success: true,
      isPrototype: true,
      title: 'ورود آزمایشی مربی با موفقیت انجام شد',
      message:
        'این نتیجه صرفاً در حالت پیش‌نمایش (Prototype) شبیه‌سازی شده است. در نسخه نهایی به پنل تخصصی مربیان متصل خواهد شد.',
      accountSummary: {
        role: 'coach',
        identifier: email,
      },
    };
  },

  async registerTrainee(payload: TraineeRegisterPayload): Promise<PrototypeAuthResult> {
    await delay(PROTOTYPE_DELAY_MS);
    const mobile = normalizeIranianMobile(payload.mobile);

    if (
      !payload.trainingGoal ||
      !payload.trainingExperience ||
      payload.preferredDays.length === 0 ||
      !payload.preferredTimeSlot
    ) {
      throw new Error('اطلاعات فرم درخواست عضویت کامل نیست.');
    }

    const record: TraineeMembershipRequestRecord = {
      requestId: `FSG-REQ-${Date.now().toString().slice(-6)}`,
      submittedAt: new Date().toISOString(),
      status: 'pending_coach_review',
      fullName: payload.fullName.trim(),
      mobile,
      age: Number(normalizeDigits(payload.age).trim()),
      heightCm: Number(normalizeDigits(payload.heightCm).trim()),
      weightKg: Number(normalizeDigits(payload.weightKg).trim()),
      trainingGoal: payload.trainingGoal,
      trainingExperience: payload.trainingExperience,
      preferredDays: [...payload.preferredDays],
      preferredTimeSlot: payload.preferredTimeSlot,
      customTimeRange: payload.customTimeRange?.trim() || undefined,
      notes: payload.notes?.trim() || undefined,
    };

    saveMembershipRequest(record);

    return {
      success: true,
      isPrototype: true,
      title: 'درخواست عضویت شما با موفقیت ثبت شد',
      message:
        'درخواست عضویت همراه با اطلاعات فردی، هدف و برنامه زمانی شما برای بررسی مربی ارسال شد. در حالت پیش‌نمایش، اطلاعات در حافظه محلی مرورگر نگهداری می‌شوند و به پایگاه داده واقعی متصل نیستند.',
      accountSummary: {
        role: 'trainee',
        identifier: mobile,
        fullName: record.fullName,
      },
      membershipRequest: record,
    };
  },

  async requestTraineeRecovery(payload: RecoveryRequestPayload) {
    await delay(PROTOTYPE_DELAY_MS);
    const mobile = normalizeIranianMobile(payload.mobile);

    if (mobile === '09000000000') {
      throw new Error('درخواست بازیابی برای این شماره ثبت نشد (خطای آزمایشی پیش‌نمایش).');
    }

    return {
      success: true,
      stage: 'pending' as const,
      message: `درخواست بازیابی برای شماره ${mobile} ثبت شد و در انتظار تأیید جریان بازیابی باشگاه است.`,
      referenceCode: 'FSG-REC-PREVIEW',
    };
  },

  async getTraineeRecoveryCode() {
    await delay(PROTOTYPE_DELAY_MS);
    return null;
  },

  async completeTraineeRecovery(payload: RecoveryResetPayload): Promise<PrototypeAuthResult> {
    await delay(PROTOTYPE_DELAY_MS);
    const mobile = normalizeIranianMobile(payload.mobile);

    return {
      success: true,
      isPrototype: true,
      title: 'تغییر رمز عبور آزمایشی ثبت شد',
      message:
        'تغییر رمز عبور صرفاً در رابط پیش‌نمایش شبیه‌سازی شد و آماده اتصال به سرویس بازیابی سیستم اصلی است.',
      accountSummary: {
        role: 'trainee',
        identifier: mobile,
      },
    };
  },
};
