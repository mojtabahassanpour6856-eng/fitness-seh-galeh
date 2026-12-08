import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.0";
const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json; charset=utf-8"};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
function normalizePhone(value: unknown) { let p = String(value || "").trim().replace(/[\s()-]/g, "").replace(/[۰-۹]/g, d => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))); if (/^09\d{9}$/.test(p)) p = "+98" + p.slice(1); else if (/^989\d{9}$/.test(p)) p = "+" + p; else if (/^00989\d{9}$/.test(p)) p = "+" + p.slice(2); return p; }

async function hashSecret(value: string) { const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)); return Array.from(new Uint8Array(digest)).map(x => x.toString(16).padStart(2, "0")).join(""); }
function randomPassword() { const bytes = crypto.getRandomValues(new Uint8Array(32)); return "Z9!" + Array.from(bytes).map(x => x.toString(16).padStart(2, "0")).join("") + "aQ"; }
Deno.serve(async (req: Request) => {
 if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
 if (req.method !== "POST") return json({ error: "فقط POST مجاز است." }, 405);
 let admin: any = null; let uid: string | null = null;
 try {
  const b = await req.json(), name = String(b.full_name || "").trim(), p = normalizePhone(b.phone), password = String(b.password || ""), requestSecret = String(b.request_secret || ""), passwordless = requestSecret.length > 0, sessions = Number(b.weekly_sessions), days = String(b.training_days || "").trim(), time = String(b.training_time || "").slice(0, 5);
  const age = Number(b.age), height = Number(b.height), weight = Number(b.current_weight);
  const goal = String(b.goal || "").trim(), trainingHistory = String(b.training_history || "").trim();
  const injuries = String(b.injuries || "").trim(), homeEquipment = String(b.home_equipment || "").trim();
  const trainingType = String(b.training_type || "gym").trim();
  const preferredTimeSlot = String(b.preferred_time_slot || "").trim();
  const traineeNote = String(b.notes || "").trim();
  if (name.length < 2 || name.length > 120) return json({ error: "نام معتبر نیست." }, 400);
  if (!/^\+989\d{9}$/.test(p)) return json({ error: "شماره موبایل معتبر نیست." }, 400);
  if (passwordless && !/^[a-f0-9]{64}$/i.test(requestSecret)) return json({ error: "شناسهٔ امن درخواست معتبر نیست؛ دوباره درخواست را ثبت کنید." }, 400);
  if (!passwordless && (password.length < 8 || password.length > 128)) return json({ error: "رمز شخصی باید حداقل ۸ کاراکتر باشد." }, 400);
  if (!Number.isInteger(sessions) || sessions < 1 || sessions > 7 || !days || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return json({ error: "اطلاعات تمرین را کامل کنید." }, 400);
  if (!Number.isInteger(age) || age < 12 || age > 100 || !Number.isFinite(height) || height < 100 || height > 250 || !Number.isFinite(weight) || weight < 30 || weight > 300) return json({ error: "سن، قد یا وزن معتبر نیست." }, 400);
  if (!goal || goal.length > 120 || !trainingHistory || trainingHistory.length > 120 || injuries.length > 1000 || homeEquipment.length > 500 || traineeNote.length > 500 || !["صبح","ظهر","عصر","شب"].includes(preferredTimeSlot) || trainingType !== "gym") return json({ error: "اطلاعات تکمیلی ثبت‌نام معتبر نیست." }, 400);
  const url = Deno.env.get("SUPABASE_URL"), key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return json({ error: "تنظیمات سرور کامل نیست." }, 500);
  admin = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  const rateKey = await hashSecret("registration:" + p);
  const { data: rateAllowed, error: rateError } = await admin.rpc("consume_registration_rate_limit", { p_key_hash: rateKey, p_window_seconds: 3600, p_max_requests: 5 });
  if (rateError) { console.error("registration rate limit check failed:", rateError.message); return json({ error: "بررسی امنیتی درخواست انجام نشد؛ کمی بعد دوباره تلاش کنید." }, 503); }
  if (rateAllowed !== true) return json({ error: "تعداد درخواست‌های ثبت‌نام برای این شماره بیش از حد مجاز است؛ یک ساعت دیگر دوباره تلاش کنید." }, 429);
  const { data: existing, error: existingError } = await admin.from("trainees").select("id").eq("phone_normalized", p).limit(1).maybeSingle();
  if (existingError) return json({ error: "بررسی شماره انجام نشد." }, 500);
  if (existing) return json({ error: "این شماره قبلاً حساب شاگرد دارد." }, 409);
  const { data: pending, error: pendingError } = await admin.from("trainee_registration_requests").select("id").eq("phone_normalized", p).eq("status", "pending").limit(1).maybeSingle();
  if (pendingError) return json({ error: "بررسی درخواست قبلی انجام نشد." }, 500);
  if (pending) return json({ error: "برای این شماره درخواست در انتظار بررسی وجود دارد." }, 409);
  const accountPassword = passwordless ? randomPassword() : password;
  const { data: created, error: createError } = await admin.auth.admin.createUser({ phone: p, password: accountPassword, phone_confirm: true, user_metadata: { full_name: name, phone: p, role: "trainee", must_change_password: false } });
  if (createError || !created?.user) { console.error("registration create user:", createError?.message); return json({ error: "ساخت حساب انجام نشد؛ شماره ممکن است قبلاً استفاده شده باشد." }, 409); }
  uid = created.user.id;
  const { data: trainee, error: traineeError } = await admin.from("trainees").select("id").eq("auth_user_id", uid).maybeSingle();
  if (traineeError || !trainee) { await admin.auth.admin.deleteUser(uid); uid = null; return json({ error: "ساخت پرونده شاگرد انجام نشد." }, 500); }
  const insert = { full_name: name, phone: p, phone_normalized: p, status: "pending", weekly_sessions: sessions, training_days: days, training_time: time, height, current_weight: weight, goal, training_history: trainingHistory, injuries, home_equipment: homeEquipment, training_type: trainingType, trainee_id: trainee.id, ...(passwordless ? { request_secret_hash: await hashSecret(requestSecret) } : {}) };
  const { data: request, error: requestError } = await admin.from("trainee_registration_requests").insert(insert).select("id").single();
  if (requestError || !request) {
   await admin.from("trainees").delete().eq("id", trainee.id);
   await admin.auth.admin.deleteUser(uid); uid = null;
   console.error("registration request insert:", requestError?.message);
   return json({ error: requestError?.code === "23505" ? "این شماره قبلاً درخواست داده است." : "ثبت درخواست انجام نشد." }, 409);
  }
  const { error: profileUpdateError } = await admin.from("trainees").update({
   age, height, current_weight: weight, goal, training_history: trainingHistory,
   injuries, home_equipment: homeEquipment, training_type: trainingType,
   weekly_sessions: sessions, training_days: days, training_time: time
  }).eq("id", trainee.id);
  if (profileUpdateError) {
   await admin.from("trainee_registration_requests").delete().eq("id", request.id);
   await admin.from("trainees").delete().eq("id", trainee.id);
   await admin.auth.admin.deleteUser(uid); uid = null;
   console.error("registration profile update:", profileUpdateError.message);
   return json({ error: "ذخیره مشخصات اولیه شاگرد انجام نشد." }, 500);
  }
  if (traineeNote || preferredTimeSlot) {
   const noteText = [preferredTimeSlot ? "بازه زمانی ترجیحی: " + preferredTimeSlot : "", traineeNote].filter(Boolean).join("\n");
   const { error: noteError } = await admin.from("trainee_notes").insert({ trainee_id: trainee.id, note: noteText });
   if (noteError) {
    await admin.from("trainee_registration_requests").delete().eq("id", request.id);
    await admin.from("trainees").delete().eq("id", trainee.id);
    await admin.auth.admin.deleteUser(uid); uid = null;
    console.error("registration note insert:", noteError.message);
    return json({ error: "ذخیره توضیحات ثبت‌نام انجام نشد." }, 500);
   }
  }
  return json({ success: true, status: "pending", request_id: request.id, message: passwordless ? "درخواست ارسال شد؛ پس از تأیید مربی، همین دستگاه به‌صورت خودکار وارد می‌شود." : "درخواست ارسال شد؛ پس از تأیید مربی می‌توانید با رمز شخصی وارد شوید." }, 201);
 } catch (e) {
  if (admin && uid) { try { const { data: trainee } = await admin.from("trainees").select("id").eq("auth_user_id", uid).maybeSingle(); if (trainee) await admin.from("trainees").delete().eq("id", trainee.id); await admin.auth.admin.deleteUser(uid); } catch (_) {} }
  console.error("trainee-registration-request:", e); return json({ error: "درخواست قابل پردازش نیست." }, 400);
 }
});