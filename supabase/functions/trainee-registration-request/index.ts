import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8"
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: cors });

function normalizePhone(value: unknown) {
  let p = String(value || "").trim().replace(/[\s()-]/g, "")
    .replace(/[۰-۹]/g, d => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, d => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  if (/^09\d{9}$/.test(p)) p = "+98" + p.slice(1);
  else if (/^989\d{9}$/.test(p)) p = "+" + p;
  else if (/^00989\d{9}$/.test(p)) p = "+" + p.slice(2);
  return p;
}
async function hashSecret(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map(x => x.toString(16).padStart(2, "0")).join("");
}
async function authAliasForPhone(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalizePhone(value)));
  const hash = Array.from(new Uint8Array(digest)).map(x => x.toString(16).padStart(2, "0")).join("");
  return "trainee." + hash + "@login.fitness-seh-galeh.invalid";
}
function randomPassword() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return "Z9!" + Array.from(bytes).map(x => x.toString(16).padStart(2, "0")).join("") + "aQ";
}
function optionalText(value: unknown, max: number) {
  const s = String(value ?? "").trim();
  if (!s) return null;
  if (s.length > max) throw new Error("یکی از توضیحات بیش از حد طولانی است.");
  return s;
}
function optionalNumber(value: unknown, min: number, max: number, label: string) {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(label + " معتبر نیست.");
  return n;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "فقط POST مجاز است." }, 405);

  let admin: any = null;
  let uid: string | null = null;
  try {
    const b = await req.json();
    const name = String(b.full_name || "").trim();
    const p = normalizePhone(b.phone);
    const password = String(b.password || "");
    const requestSecret = String(b.request_secret || "");
    const passwordless = requestSecret.length > 0;
    const sessions = Number(b.weekly_sessions);
    const days = optionalText(b.training_days, 120);
    const time = String(b.training_time || "").slice(0, 5);
    const rawPreferredTimeSlot = String(b.preferred_time_slot || "").normalize("NFKC")
      .replace(/[ي]/g, "ی").replace(/[ك]/g, "ک").replace(/[\\u200c\\s]/g, "");
    const slotAliases: Record<string, string> = {
      "صبح": "صبح", "ظهر": "ظهر", "عصر": "عصر", "شب": "شب"
    };
    const preferredTimeSlot = slotAliases[rawPreferredTimeSlot] ||
      (Number(time.slice(0, 2)) >= 5 && Number(time.slice(0, 2)) < 11 ? "صبح" :
       Number(time.slice(0, 2)) >= 11 && Number(time.slice(0, 2)) < 15 ? "ظهر" :
       Number(time.slice(0, 2)) >= 15 && Number(time.slice(0, 2)) < 20 ? "عصر" : "شب");

    if (name.length < 2 || name.length > 120) return json({ error: "نام معتبر نیست." }, 400);
    if (!/^\+989\d{9}$/.test(p)) return json({ error: "شماره موبایل معتبر نیست." }, 400);
    if (passwordless && !/^[a-f0-9]{64}$/i.test(requestSecret))
      return json({ error: "شناسهٔ امن درخواست معتبر نیست؛ دوباره درخواست را ثبت کنید." }, 400);
    if (!passwordless && (password.length < 8 || password.length > 128))
      return json({ error: "رمز شخصی باید حداقل ۸ کاراکتر باشد." }, 400);
    if (!["صبح", "ظهر", "عصر", "شب"].includes(preferredTimeSlot))
      return json({ error: "بازهٔ زمانی تمرین معتبر نیست." }, 400);

    if (!Number.isInteger(sessions) || sessions < 1 || sessions > 7 || !days ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
      return json({ error: "تعداد جلسات، روزها و ساعت دقیق تمرین را کامل کنید." }, 400);

    let age: number | null, height: number | null, weight: number | null;
    let goal: string | null, history: string | null, injuries: string | null;
    let trainingType: string | null, equipment: string | null, notes: string | null;
    try {
      age = optionalNumber(b.age, 12, 100, "سن");
      if (age !== null && !Number.isInteger(age)) throw new Error("سن باید عدد صحیح باشد.");
      height = optionalNumber(b.height, 100, 250, "قد");
      weight = optionalNumber(b.current_weight, 30, 300, "وزن");
      goal = optionalText(b.goal, 300);
      history = optionalText(b.training_history, 1000);
      injuries = optionalText(b.injuries, 1000);
      trainingType = optionalText(b.training_type, 40);
      equipment = optionalText(b.home_equipment, 500);
      notes = optionalText(b.notes, 1000);
    } catch (validationError) {
      return json({ error: validationError instanceof Error ? validationError.message : "اطلاعات فرم معتبر نیست." }, 400);
    }

    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) return json({ error: "تنظیمات سرور کامل نیست." }, 500);

    admin = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
    const rateKey = await hashSecret("registration:" + p);
    const { data: rateAllowed, error: rateError } = await admin.rpc("consume_registration_rate_limit", {
      p_key_hash: rateKey, p_window_seconds: 3600, p_max_requests: 5
    });
    if (rateError) {
      console.error("registration rate limit check failed:", rateError.message);
      return json({ error: "بررسی امنیتی درخواست انجام نشد؛ کمی بعد دوباره تلاش کنید." }, 503);
    }
    if (rateAllowed !== true)
      return json({ error: "تعداد درخواست‌های ثبت‌نام برای این شماره بیش از حد مجاز است؛ یک ساعت دیگر دوباره تلاش کنید." }, 429);

    const { data: existing, error: existingError } = await admin.from("trainees")
      .select("id").eq("phone_normalized", p).limit(1).maybeSingle();
    if (existingError) return json({ error: "بررسی شماره انجام نشد." }, 500);
    if (existing) return json({ error: "این شماره قبلاً حساب شاگرد دارد." }, 409);

    const { data: pending, error: pendingError } = await admin.from("trainee_registration_requests")
      .select("id").eq("phone_normalized", p).eq("status", "pending").limit(1).maybeSingle();
    if (pendingError) return json({ error: "بررسی درخواست قبلی انجام نشد." }, 500);
    if (pending) return json({ error: "برای این شماره درخواست در انتظار بررسی وجود دارد." }, 409);

    const accountPassword = passwordless ? randomPassword() : password;
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email: await authAliasForPhone(p),
      password: accountPassword,
      email_confirm: true,
      user_metadata: { full_name: name, phone: p, role: "trainee", must_change_password: false }
    });
    if (createError || !created?.user) {
      console.error("registration create user:", createError?.message);
      return json({ error: "ساخت حساب انجام نشد؛ شماره ممکن است قبلاً استفاده شده باشد." }, 409);
    }
    uid = created.user.id;

    const { data: trainee, error: traineeError } = await admin.from("trainees")
      .select("id").eq("auth_user_id", uid).maybeSingle();
    if (traineeError || !trainee) {
      await admin.auth.admin.deleteUser(uid); uid = null;
      return json({ error: "ساخت پرونده شاگرد انجام نشد." }, 500);
    }

    const insert = {
      full_name: name, phone: p, phone_normalized: p, status: "pending",
      weekly_sessions: sessions, training_days: days, training_time: time,
      preferred_time_slot: preferredTimeSlot,
      age, height, current_weight: weight, goal, training_history: history,
      injuries, training_type: trainingType, home_equipment: equipment, notes,
      trainee_id: trainee.id,
      ...(passwordless ? { request_secret_hash: await hashSecret(requestSecret) } : {})
    };
    const { data: request, error: requestError } = await admin.from("trainee_registration_requests")
      .insert(insert).select("id").single();

    if (requestError || !request) {
      await admin.from("trainees").delete().eq("id", trainee.id);
      await admin.auth.admin.deleteUser(uid); uid = null;
      console.error("registration request insert:", requestError?.message);
      return json({ error: requestError?.code === "23505" ? "این شماره قبلاً درخواست داده است." : "ثبت درخواست انجام نشد." }, 409);
    }

    return json({
      success: true, status: "pending", request_id: request.id,
      message: passwordless
        ? "درخواست ارسال شد؛ پس از تأیید مربی، همین دستگاه به‌صورت خودکار وارد می‌شود."
        : "درخواست ارسال شد؛ پس از تأیید مربی می‌توانید با رمز شخصی وارد شوید."
    }, 201);
  } catch (e) {
    if (admin && uid) {
      try {
        const { data: trainee } = await admin.from("trainees").select("id").eq("auth_user_id", uid).maybeSingle();
        if (trainee) await admin.from("trainees").delete().eq("id", trainee.id);
        await admin.auth.admin.deleteUser(uid);
      } catch (_) {}
    }
    console.error("trainee-registration-request:", e);
    return json({ error: "درخواست قابل پردازش نیست." }, 400);
  }
});