// CANDIDATE ONLY. Coach-only review endpoint for the pre-authentication recovery flow.
// Trainee request/code/reset operations are handled exclusively by trainee-password-recovery-preauth.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.119.2";

const allowedOrigin = Deno.env.get("RECOVERY_ALLOWED_ORIGIN") ?? "";
const cors = {
  "Access-Control-Allow-Origin": allowedOrigin,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store, max-age=0",
  "Pragma": "no-cache",
  "Vary": "Origin",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: cors });
const enc = new TextEncoder();
function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CODE_TTL_MS = 24 * 60 * 60 * 1000;

function b64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function unb64url(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("invalid base64url");
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const bytes = Uint8Array.from(atob(normalized + "=".repeat((4 - normalized.length % 4) % 4)), c => c.charCodeAt(0));
  if (b64url(bytes) !== value) throw new Error("noncanonical base64url");
  return bytes;
}
function requiredKey(name: string, length?: number): Uint8Array {
  const value = Deno.env.get(name);
  if (!value) throw new Error("missing server key");
  const bytes = unb64url(value);
  if (length !== undefined && bytes.length !== length) throw new Error("invalid server key length");
  if (length === undefined && bytes.length < 32) throw new Error("server key too short");
  return bytes;
}
function randomFourDigitCode(): string {
  const ceiling = Math.floor(0x100000000 / 10000) * 10000;
  while (true) {
    const word = crypto.getRandomValues(new Uint32Array(1))[0];
    if (word < ceiling) return String(word % 10000).padStart(4, "0");
  }
}
async function hmacVerifier(code: string, requestId: string, traineeId: string, expiresAt: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw", toArrayBuffer(requiredKey("RECOVERY_HMAC_PEPPER_B64URL")),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const payload = ["recovery-v1", requestId, traineeId, new Date(expiresAt).toISOString(), code].join("|");
  return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, toArrayBuffer(enc.encode(payload)))));
}
function aad(requestId: string, traineeId: string, expiresAt: string): Uint8Array {
  const iso = new Date(expiresAt);
  if (!Number.isFinite(iso.getTime())) throw new Error("invalid expiry");
  return enc.encode([requestId, traineeId, iso.toISOString()].join("|"));
}
async function encryptEnvelope(code: string, requestId: string, traineeId: string, expiresAt: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw", toArrayBuffer(requiredKey("RECOVERY_ENVELOPE_KEY_B64URL", 32)),
    "AES-GCM", false, ["encrypt"],
  );
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({
    name: "AES-GCM", iv: toArrayBuffer(nonce),
    additionalData: toArrayBuffer(aad(requestId, traineeId, expiresAt)), tagLength: 128,
  }, key, toArrayBuffer(enc.encode(code)));
  return JSON.stringify({ v: 1, n: b64url(nonce), c: b64url(new Uint8Array(cipher)) });
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin") ?? "";
  if (!allowedOrigin || (origin && origin !== allowedOrigin))
    return new Response("origin not allowed", { status: 403, headers: { "Vary": "Origin" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "فقط POST مجاز است." }, 405);
  if (Deno.env.get("RECOVERY_NO_SMS_ENABLED") !== "true")
    return json({ error: "این قابلیت هنوز فعال نشده است." }, 404);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anon || !service) return json({ error: "تنظیمات سرور کامل نیست." }, 503);

    const authorization = req.headers.get("Authorization") ?? "";
    if (!authorization.startsWith("Bearer ")) return json({ error: "نشست معتبر نیست." }, 401);
    const userClient = createClient(url, anon, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await userClient.auth.getUser();
    if (authError || !authData.user) return json({ error: "نشست معتبر نیست." }, 401);

    const userId = authData.user.id;
    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: profile, error: profileError } = await admin.from("profiles")
      .select("role").eq("id", userId).maybeSingle();
    if (profileError || profile?.role !== "coach") return json({ error: "فقط مربی مجاز است." }, 403);

    const body = await req.json();
    const action = String(body?.action ?? "");
    if (action === "list") {
      const { data, error } = await admin.from("trainee_password_recovery_requests")
        .select("id,trainee_id,phone_normalized,status,requested_at,trainees!inner(full_name,coach_user_id)")
        .eq("status", "pending").eq("trainees.coach_user_id", userId)
        .order("requested_at").limit(50);
      if (error) return json({ error: "دریافت درخواست‌ها ناموفق بود." }, 503);
      return json({ success: true, requests: data ?? [] });
    }

    if (action === "review") {
      const requestId = String(body?.request_id ?? "");
      const decision = String(body?.decision ?? "");
      if (!UUID.test(requestId) || !["approve", "reject"].includes(decision))
        return json({ error: "درخواست نامعتبر است." }, 400);

      const { data: row, error: rowError } = await admin.from("trainee_password_recovery_requests")
        .select("id,trainee_id,status,trainees!inner(id,auth_user_id,coach_user_id,approval_status)")
        .eq("id", requestId).maybeSingle();
      if (rowError || !row || row.status !== "pending")
        return json({ error: "درخواست پیدا نشد یا قبلاً بررسی شده است." }, 409);
      const linked = Array.isArray(row.trainees) ? row.trainees[0] : row.trainees;
      if (!linked || linked.coach_user_id !== userId || linked.approval_status !== "active" || !linked.auth_user_id)
        return json({ error: "این درخواست متعلق به شاگرد فعال شما نیست." }, 403);

      const reviewedAt = new Date().toISOString();
      if (decision === "reject") {
        const { data: changed, error } = await admin.from("trainee_password_recovery_requests")
          .update({
            status: "rejected", reviewed_at: reviewedAt, reviewed_by: userId,
            updated_at: reviewedAt, claim_token_hash: null, claim_expires_at: null,
            code_envelope: null, token_hash: null, token_expires_at: null,
          })
          .eq("id", requestId).eq("status", "pending").select("id").maybeSingle();
        return error || !changed
          ? json({ error: "رد درخواست انجام نشد." }, 503)
          : json({ success: true, status: "rejected" });
      }

      const code = randomFourDigitCode();
      const expiresAt = new Date(Date.now() + CODE_TTL_MS).toISOString();
      const [verifier, envelope] = await Promise.all([
        hmacVerifier(code, requestId, linked.id, expiresAt),
        encryptEnvelope(code, requestId, linked.id, expiresAt),
      ]);
      const { data: changed, error } = await admin.from("trainee_password_recovery_requests").update({
        status: "approved", reviewed_at: reviewedAt, reviewed_by: userId,
        token_hash: verifier, token_expires_at: expiresAt, token_attempts: 0,
        code_envelope: envelope, claim_expires_at: expiresAt, updated_at: reviewedAt,
      }).eq("id", requestId).eq("status", "pending").select("id").maybeSingle();
      if (error || !changed) return json({ error: "تأیید درخواست انجام نشد." }, 503);

      // Never return or log the recovery code or encrypted envelope to the coach.
      return json({ success: true, status: "approved", expires_at: expiresAt });
    }

    return json({ error: "عملیات نامعتبر است." }, 400);
  } catch (error) {
    console.error("trainee recovery coach review failed", error instanceof Error ? error.message : "unknown");
    return json({ error: "درخواست قابل پردازش نیست." }, 400);
  }
});
