// رحلتي — دخول العملاء برقم الهاتف: يرسل رمزاً من 6 أرقام عبر واتساب ويتحقق منه،
// ثم يعيد token_hash يستبدله التطبيق بجلسة Supabase (verifyOtp).
// الأسرار: WA_TOKEN و WA_PHONE_ID (نفس وكيل واتساب) + WA_OTP_TEMPLATE (اسم قالب «مصادقة» معتمد في Meta)
// اختياري: WA_OTP_LANG (افتراضي ar) و WA_OTP_BUTTON=0 إن لم يكن في القالب زر «نسخ الرمز».
const SB = Deno.env.get("SUPABASE_URL")!;
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const WA_TOKEN = Deno.env.get("WA_TOKEN") || "";
const WA_PHONE_ID = Deno.env.get("WA_PHONE_ID") || "";
const TEMPLATE = Deno.env.get("WA_OTP_TEMPLATE") || "";
const LANG = Deno.env.get("WA_OTP_LANG") || "ar";
const BUTTON = Deno.env.get("WA_OTP_BUTTON") !== "0";

const TTL_MIN = 10, MAX_ATTEMPTS = 5, MAX_PER_DAY = 6, RESEND_SEC = 60;
// نطاق محجوز لا يمكن لأحد امتلاكه (RFC 2606)، فلا يستطيع أحد استلام رسائل بريد هذه الحسابات
const EMAIL_DOMAIN = "phone.rihlaty.invalid";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" };
const rest = (path: string, init: RequestInit = {}) =>
  fetch(`${SB}/rest/v1/${path}`, { ...init, headers: { ...H, Prefer: "return=representation", ...(init.headers || {}) } });

function normPhone(raw: unknown): string | null {
  let d = String(raw ?? "").replace(/\D/g, "").replace(/^00/, "");
  if (d.length === 8 && /^[234]/.test(d)) d = "222" + d; // رقم موريتاني محلي
  return d.length >= 10 && d.length <= 15 ? d : null;
}
async function sha(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
const hashCode = (phone: string, code: string) => sha(`${phone}:${code}:${KEY.slice(-24)}`);

async function getOtp(phone: string) {
  const r = await rest(`ag_otp?phone=eq.${phone}&select=*`);
  const a = await r.json();
  return Array.isArray(a) && a[0] ? a[0] : null;
}

async function sendWa(phone: string, code: string) {
  const components: unknown[] = [{ type: "body", parameters: [{ type: "text", text: code }] }];
  if (BUTTON) components.push({ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] });
  const r = await fetch(`https://graph.facebook.com/v21.0/${WA_PHONE_ID}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${WA_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to: phone, type: "template",
      template: { name: TEMPLATE, language: { code: LANG }, components } }),
  });
  if (!r.ok) { console.error("wa send failed", r.status, await r.text()); return false; }
  return true;
}

async function handleSend(phone: string) {
  if (!WA_TOKEN || !WA_PHONE_ID || !TEMPLATE) return json({ error: "wa_not_configured" }, 503);
  const now = Date.now();
  const today = new Date().toISOString().slice(0, 10);
  const prev = await getOtp(phone);
  if (prev && now - Date.parse(prev.sent_at) < RESEND_SEC * 1000) return json({ error: "wait", retry: RESEND_SEC }, 429);
  const sentToday = prev && prev.day === today ? prev.sent_today : 0;
  if (sentToday >= MAX_PER_DAY) return json({ error: "too_many" }, 429);

  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, "0");
  const row = { phone, code_hash: await hashCode(phone, code), expires_at: new Date(now + TTL_MIN * 60000).toISOString(),
    attempts: 0, sent_at: new Date(now).toISOString(), day: today, sent_today: sentToday + 1 };
  const up = await rest("ag_otp", { method: "POST", headers: { Prefer: "resolution=merge-duplicates" }, body: JSON.stringify(row) });
  if (!up.ok) { console.error("otp store failed", await up.text()); return json({ error: "server" }, 500); }
  if (!(await sendWa(phone, code))) return json({ error: "wa_failed" }, 502);
  return json({ ok: true, ttl: TTL_MIN * 60 });
}

async function handleVerify(phone: string, code: string, name: string) {
  const row = await getOtp(phone);
  if (!row || Date.parse(row.expires_at) < Date.now()) return json({ error: "expired" }, 400);
  if (row.attempts >= MAX_ATTEMPTS) return json({ error: "too_many" }, 429);
  if ((await hashCode(phone, code)) !== row.code_hash) {
    await rest(`ag_otp?phone=eq.${phone}`, { method: "PATCH", body: JSON.stringify({ attempts: row.attempts + 1 }) });
    return json({ error: "bad_code", left: MAX_ATTEMPTS - row.attempts - 1 }, 400);
  }
  await rest(`ag_otp?phone=eq.${phone}`, { method: "DELETE" });

  const email = `${phone}@${EMAIL_DOMAIN}`;
  // إنشاء الحساب أول مرة (يتجاهل الخطأ إن كان موجوداً)
  const cu = await fetch(`${SB}/auth/v1/admin/users`, { method: "POST", headers: H,
    body: JSON.stringify({ email, email_confirm: true, user_metadata: { phone, full_name: name || "" } }) });
  if (!cu.ok && cu.status !== 422) console.error("create user", cu.status, await cu.text());

  const gl = await fetch(`${SB}/auth/v1/admin/generate_link`, { method: "POST", headers: H,
    body: JSON.stringify({ type: "magiclink", email }) });
  const link = await gl.json().catch(() => ({}));
  const token_hash = link.hashed_token || link.properties?.hashed_token;
  if (!gl.ok || !token_hash) { console.error("generate_link", gl.status, JSON.stringify(link)); return json({ error: "server" }, 500); }
  return json({ ok: true, token_hash });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { return json({ error: "bad_json" }, 400); }
  const phone = normPhone(b.phone);
  if (!phone) return json({ error: "bad_phone" }, 400);
  if (b.action === "send") return handleSend(phone);
  if (b.action === "verify") {
    const code = String(b.code ?? "").replace(/\D/g, "");
    if (code.length !== 6) return json({ error: "bad_code" }, 400);
    return handleVerify(phone, code, String(b.name ?? "").slice(0, 80));
  }
  return json({ error: "bad_action" }, 400);
});
