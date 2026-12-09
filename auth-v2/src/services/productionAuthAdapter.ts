import type {
  AuthServiceAdapter, CoachLoginPayload, TraineeLoginPayload,
  TraineeRegisterPayload, PrototypeAuthResult, TraineeMembershipRequestRecord,
  RecoveryRequestPayload, RecoveryResetPayload,
} from '../types/auth';
import { normalizeDigits, normalizeIranianMobile } from '../utils/validation';

type AuthUser = { id: string; phone?: string | null; email?: string | null };
type InvokeResult = { data: any; error: any };
type ProductionWindow = Window & {
  AUTH_SUPABASE?: {
    auth?: {
      signInWithPassword(input: { phone?: string; email?: string; password: string }): Promise<InvokeResult>;
      setSession(input: { access_token: string; refresh_token: string }): Promise<InvokeResult>;
      getSession(): Promise<InvokeResult>;
      signOut?(): Promise<InvokeResult>;
    };
    from(table: string): any;
    functions?: { invoke(name: string, options: { body: Record<string, unknown> }): Promise<InvokeResult> };
  };
  finishLogin?: (user: AuthUser) => Promise<unknown> | unknown;
};

function host(): ProductionWindow {
  if (typeof window === 'undefined') throw new Error('محیط ورود برنامه اصلی در دسترس نیست.');
  return window as ProductionWindow;
}
function normalizedPhone(value: string): string {
  const local = normalizeIranianMobile(normalizeDigits(value));
  if (!/^09\d{9}$/.test(local)) throw new Error('شماره موبایل معتبر نیست؛ مانند 09121234567 وارد کنید.');
  return '+98' + local.slice(1);
}

// New trainee accounts are stored under a deterministic, non-routable email alias.
// Keep phone-based sign-in as a fallback for older accounts created directly with Phone Auth.
async function authAliasForPhone(phone: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(phone));
  const hash = Array.from(new Uint8Array(digest)).map(value => value.toString(16).padStart(2, '0')).join('');
  return `trainee.${hash}@login.fitness-seh-galeh.invalid`;
}
function authErrorText(): string {
  const node = document.getElementById('authError');
  return node && node.textContent?.trim() ? node.textContent.trim() : '';
}
async function waitForDashboard(role: 'coach' | 'trainee'): Promise<void> {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const screen = document.getElementById('authScreen');
    const bar = document.getElementById('authUserBar');
    const text = document.getElementById('authUserText')?.textContent || '';
    const visible = !!screen && getComputedStyle(screen).display === 'none' &&
      !document.body.classList.contains('locked') && !!bar &&
      getComputedStyle(bar).display !== 'none';
    if (visible && (role === 'trainee' ? text.includes('شاگرد') : text.includes('مربی'))) return;
    const message = authErrorText();
    if (message) throw new Error(message);
    await new Promise(resolve => window.setTimeout(resolve, 150));
  }
  const message = authErrorText();
  throw new Error(message || 'ورود تأیید شد اما انتقال به پنل کامل نشد؛ صفحه را تازه‌سازی کنید.');
}
async function waitForHost(): Promise<NonNullable<ProductionWindow['AUTH_SUPABASE']>> {
  const w = host();
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    if (w.AUTH_SUPABASE?.auth && typeof w.finishLogin === 'function') return w.AUTH_SUPABASE;
    await new Promise(resolve => window.setTimeout(resolve, 150));
  }
  throw new Error('اتصال ورود اصلی آماده نشد؛ صفحه را تازه‌سازی کنید.');
}
async function finishExistingLogin(user: AuthUser, role: 'coach' | 'trainee'): Promise<void> {
  const w = host();
  if (typeof w.finishLogin !== 'function') throw new Error('سامانه تکمیل ورود اصلی در دسترس نیست.');
  await w.finishLogin(user);
  await waitForDashboard(role);
}
const RECOVERY_FUNCTION = 'trainee-password-recovery-preauth';
const RECOVERY_STORAGE_KEY = 'fsg.authv2.recovery.v1';
type StoredRecovery = { requestId: string; claimToken: string; phone: string; createdAt: number };
function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
function readStoredRecovery(): StoredRecovery {
  let raw: string | null = null;
  try { raw = window.sessionStorage.getItem(RECOVERY_STORAGE_KEY); } catch {}
  if (!raw) throw new Error('درخواست بازیابی در این نشست پیدا نشد؛ دوباره درخواست بدهید.');
  try {
    const value = JSON.parse(raw) as StoredRecovery;
    if (!value.requestId || !value.claimToken || !value.phone ||
        Date.now() - value.createdAt > 24 * 60 * 60 * 1000) throw new Error('expired');
    return value;
  } catch {
    try { window.sessionStorage.removeItem(RECOVERY_STORAGE_KEY); } catch {}
    throw new Error('درخواست بازیابی منقضی یا نامعتبر است؛ دوباره درخواست بدهید.');
  }
}
async function invokeRecovery(body: Record<string, unknown>): Promise<any> {
  const client = await waitForHost();
  if (!client.functions?.invoke) throw new Error('سرویس بازیابی در دسترس نیست.');
  const response = await client.functions.invoke(RECOVERY_FUNCTION, { body });
  if (response.error) {
    let data = response.data;
    const context = response.error?.context;
    if (!data && context && typeof context.clone === 'function') {
      try { data = await context.clone().json(); } catch {}
    }
    const message = parseInvokeError(response.error, data);
    const status = Number(context?.status || response.error?.status || 0);
    if (body.action === 'code' && status === 404 && /کد هنوز صادر نشده/.test(message)) return null;
    throw new Error(message);
  }
  if (response.data?.error) throw new Error(String(response.data.error));
  return response.data;
}
async function requestTraineeRecovery(payload: RecoveryRequestPayload) {
  const phone = normalizedPhone(payload.mobile);
  // Reuse a still-valid claim after a lost response. The backend intentionally
  // never rotates a live claim, so generating a new one here would strand the
  // existing pending request and make approval unrecoverable in this browser.
  let stored: StoredRecovery | null = null;
  try {
    const existing = readStoredRecovery();
    if (existing.phone === phone) stored = existing;
  } catch {}
  if (!stored) {
    const requestId = crypto.randomUUID();
    const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
    stored = { requestId, claimToken: base64Url(tokenBytes), phone, createdAt: Date.now() };
    try { window.sessionStorage.setItem(RECOVERY_STORAGE_KEY, JSON.stringify(stored)); }
    catch { throw new Error('ذخیره امن موقت درخواست در این مرورگر ممکن نیست.'); }
  }
  const data = await invokeRecovery({ action: 'request', phone, request_id: stored.requestId, claim_token: stored.claimToken });
  if (!data?.success) throw new Error('پاسخ معتبر از سرویس بازیابی دریافت نشد.');
  return { success: true, stage: 'pending' as const, message: data.message || 'درخواست ثبت شد. پس از تأیید مربی، وضعیت را بررسی کنید.' };
}
async function getTraineeRecoveryCode() {
  const stored = readStoredRecovery();
  const data = await invokeRecovery({ action: 'code', request_id: stored.requestId, claim_token: stored.claimToken });
  if (!data) return null;
  if (!data.success || !/^\d{4}$/.test(String(data.code || '')) || !data.expires_at) {
    throw new Error('پاسخ معتبر برای کد بازیابی دریافت نشد.');
  }
  return { code: String(data.code), expiresAt: String(data.expires_at) };
}
async function completeTraineeRecovery(payload: RecoveryResetPayload): Promise<PrototypeAuthResult> {
  const stored = readStoredRecovery();
  if (normalizedPhone(payload.mobile) !== stored.phone) throw new Error('شماره موبایل با درخواست ثبت‌شده مطابقت ندارد.');
  if (!/^\d{4}$/.test(normalizeDigits(payload.code).trim())) throw new Error('کد بازیابی باید دقیقاً ۴ رقم باشد.');
  if (payload.newPassword.length < 8 || payload.newPassword.length > 128) throw new Error('رمز جدید باید بین ۸ تا ۱۲۸ کاراکتر باشد.');
  if (payload.newPassword !== payload.confirmPassword) throw new Error('رمز جدید و تکرار آن یکسان نیستند.');
  const data = await invokeRecovery({
    action: 'reset', request_id: stored.requestId, claim_token: stored.claimToken,
    code: normalizeDigits(payload.code).trim(), new_password: payload.newPassword,
  });
  if (!data?.success) throw new Error(data?.message || 'تغییر رمز تأیید نشد.');
  try { window.sessionStorage.removeItem(RECOVERY_STORAGE_KEY); } catch {}
  return { success: true, isPrototype: false, title: 'رمز عبور تغییر کرد', message: data.message || 'رمز جدید ثبت شد؛ اکنون می‌توانید وارد شوید.' };
}

function parseInvokeError(error: any, data: any): string {
  if (data?.error) return String(data.error);
  const context = error?.context;
  return error?.message || context?.message || 'ارتباط با سرویس ثبت‌نام ناموفق بود.';
}

async function loginTrainee({ mobile, password }: TraineeLoginPayload): Promise<void> {
  const client = await waitForHost();
  const phone = normalizedPhone(mobile);
  if (!password) throw new Error('رمز عبور را وارد کنید.');
  let result = await client.auth!.signInWithPassword({ email: await authAliasForPhone(phone), password });
  if (result.error && /invalid login credentials|invalid credentials/i.test(String(result.error.message || ''))) {
    // Compatibility path for legacy accounts that were created with Supabase Phone Auth.
    result = await client.auth!.signInWithPassword({ phone, password });
  }
  if (result.error) {
    const msg = String(result.error.message || '');
    if (/invalid login credentials|invalid credentials/i.test(msg)) {
      throw new Error('شماره موبایل یا رمز عبور اشتباه است؛ اگر درخواست عضویت هنوز تأیید نشده، ابتدا منتظر تأیید مربی بمانید.');
    }
    throw new Error(msg || 'ورود شاگرد ناموفق بود.');
  }
  const user = result.data?.user as AuthUser | undefined;
  const session = result.data?.session;
  // Alias-email trainee accounts intentionally have no Auth phone field.
  // finishLogin resolves their trainee record through the authenticated user id.
  if (!user?.id || !session?.access_token || !session?.refresh_token) {
    throw new Error('ورود انجام شد اما اطلاعات نشست امن شاگرد کامل دریافت نشد.');
  }
  const saved = await client.auth!.setSession({
    access_token: session.access_token, refresh_token: session.refresh_token,
  });
  if (saved.error) throw new Error(saved.error.message || 'ذخیره نشست شاگرد ناموفق بود.');
  const verified = await client.auth!.getSession();
  if (verified.error || verified.data?.session?.user?.id !== user.id) {
    throw new Error('نشست شاگرد تأیید نشد؛ دوباره تلاش کنید.');
  }
  // Phone-auth users are routed by the host app through setupTraineeAuth(),
  // which verifies their trainee record against trainees.auth_user_id/phone.
  // Do not require a profiles row for this legacy path: older phone-auth
  // accounts may legitimately have no profiles row.
  if (!user.phone) {
    // Alias-email accounts have no Auth phone field, so verify their role
    // before handing control to the legacy dashboard router.
    const profile = await client.from('profiles').select('role').eq('id', user.id).maybeSingle();
    if (profile.error) throw new Error(profile.error.message || 'بررسی نقش حساب شاگرد ناموفق بود.');
    if (profile.data?.role !== 'trainee') {
      await client.auth!.signOut?.();
      throw new Error('این حساب دسترسی شاگرد ندارد؛ از بخش ورود مربیان استفاده کنید.');
    }
  }
  await finishExistingLogin(user, 'trainee');
}

async function loginCoach({ email, password }: CoachLoginPayload): Promise<void> {
  const client = await waitForHost();
  const normalizedEmail = normalizeDigits(email).trim().toLowerCase();
  if (!normalizedEmail || !password) throw new Error('ایمیل و رمز عبور را وارد کنید.');
  const result = await client.auth!.signInWithPassword({ email: normalizedEmail, password });
  if (result.error) throw new Error(result.error.message || 'ورود مربی ناموفق بود.');
  const user = result.data?.user as AuthUser | undefined;
  if (!user?.id) throw new Error('اطلاعات حساب مربی دریافت نشد.');
  const profile = await client.from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (profile.error) throw new Error(profile.error.message || 'بررسی نقش حساب مربی ناموفق بود.');
  if (profile.data?.role !== 'coach') {
    await client.auth!.signOut?.();
    throw new Error('این حساب دسترسی مربی ندارد؛ از بخش ورود شاگرد استفاده کنید.');
  }
  await finishExistingLogin(user, 'coach');
}

async function registerTrainee(payload: TraineeRegisterPayload): Promise<PrototypeAuthResult> {
  const client = await waitForHost();
  if (!client.functions?.invoke) throw new Error('سرویس ثبت درخواست عضویت در دسترس نیست.');
  const phone = normalizedPhone(payload.mobile);
  const trainingTime = normalizeDigits(payload.trainingTime || '').trim();
  const normalizeSlot = (value: string) => value.normalize('NFKC').replace(/[ي]/g, 'ی').replace(/[ك]/g, 'ک').replace(/[\u200c\s]/g, '');
  const rawSlot = normalizeSlot(String(payload.preferredTimeSlot || ''));
  const slotAliases: Record<string, string> = {
    'صبح': 'صبح', 'ظهر': 'ظهر', 'عصر': 'عصر', 'شب': 'شب',
  };
  const hour = Number(trainingTime.slice(0, 2));
  const preferredTimeSlot = slotAliases[rawSlot] ||
    (hour >= 5 && hour < 11 ? 'صبح' : hour >= 11 && hour < 15 ? 'ظهر' : hour >= 15 && hour < 20 ? 'عصر' : 'شب');
  const response = await client.functions.invoke('trainee-registration-request', {
    body: {
      full_name: payload.fullName.trim(),
      phone,
      password: payload.password,
      weekly_sessions: payload.preferredDays.length,
      training_days: payload.preferredDays.join('، '),
      training_time: trainingTime,
      preferred_time_slot: preferredTimeSlot,
      age: Number(normalizeDigits(payload.age)),
      height: Number(normalizeDigits(payload.heightCm)),
      current_weight: Number(normalizeDigits(payload.weightKg)),
      goal: payload.trainingGoal,
      training_history: payload.trainingExperience,
      notes: payload.notes?.trim() || null,
      training_type: 'gym',
      injuries: payload.injuries?.trim() || null,
      home_equipment: payload.homeEquipment?.trim() || null,
    },
  });
  if (response.error) throw new Error(parseInvokeError(response.error, response.data));
  const data = response.data;
  if (!data?.success || !data?.request_id) throw new Error(data?.error || 'پاسخ معتبر از سرویس ثبت‌نام دریافت نشد.');
  const record: TraineeMembershipRequestRecord = {
    requestId: String(data.request_id),
    submittedAt: new Date().toISOString(),
    status: 'pending_coach_review',
    fullName: payload.fullName.trim(),
    mobile: phone,
    age: Number(normalizeDigits(payload.age)),
    heightCm: Number(normalizeDigits(payload.heightCm)),
    weightKg: Number(normalizeDigits(payload.weightKg)),
    trainingGoal: payload.trainingGoal as TraineeMembershipRequestRecord['trainingGoal'],
    trainingExperience: payload.trainingExperience as TraineeMembershipRequestRecord['trainingExperience'],
    preferredDays: payload.preferredDays,
    preferredTimeSlot: payload.preferredTimeSlot as TraineeMembershipRequestRecord['preferredTimeSlot'],
    customTimeRange: trainingTime,
    notes: payload.notes,
  };
  return {
    success: true,
    isPrototype: false,
    title: 'درخواست عضویت ثبت شد',
    message: data.message || 'درخواست شما برای بررسی مربی ارسال شد.',
    membershipRequest: record,
  };
}

export const productionAuthAdapter: AuthServiceAdapter = {
  loginTrainee,
  loginCoach,
  registerTrainee,
  requestTraineeRecovery,
  getTraineeRecoveryCode,
  completeTraineeRecovery,
};
