// rh-agent: وكيل ذكي للمدير عبر واتساب (قراءة فقط) — يقرأ لقطة الأرصدة التي ينشئها التطبيق
const SB = Deno.env.get("SUPABASE_URL")!;
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const VERIFY = Deno.env.get("WA_VERIFY_TOKEN") || "";
const WA_TOKEN = Deno.env.get("WA_TOKEN") || "";
const WA_PHONE_ID = Deno.env.get("WA_PHONE_ID") || "";
const APP_SECRET = Deno.env.get("WA_APP_SECRET") || "";
const ADMINS = (Deno.env.get("ADMIN_PHONES") || "").split(",").map((x) => x.replace(/\D/g, "")).filter(Boolean);
const ANTHROPIC = Deno.env.get("ANTHROPIC_API_KEY") || "";
const MODEL = Deno.env.get("AGENT_MODEL") || "claude-sonnet-5-5";

const H = { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": "application/json" };
async function sb(path: string, init: RequestInit = {}) {
  const r = await fetch(SB + "/rest/v1/" + path, { ...init, headers: { ...H, ...(init.headers || {}) } });
  const t = await r.text();
  return { ok: r.ok, status: r.status, body: t ? JSON.parse(t) : null };
}
async function hmacOk(raw: string, sig: string | null) {
  if (!APP_SECRET) return false;
  if (!sig || !sig.startsWith("sha256=")) return false;
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(APP_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const m = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(raw)));
  const hex = Array.from(m).map((b) => b.toString(16).padStart(2, "0")).join("");
  return hex === sig.slice(7);
}
async function sendWA(to: string, text: string) {
  const r = await fetch(`https://graph.facebook.com/v21.0/${WA_PHONE_ID}/messages`, {
    method: "POST",
    headers: { Authorization: "Bearer " + WA_TOKEN, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body: text.slice(0, 3800) } }),
  });
  if (!r.ok) console.error("wa send", r.status, await r.text());
}
const SYSTEM = `أنت المساعد الذكي لوكالة السفر «وكالة رحلتي»، تتحدث مع مدير الوكالة عبر واتساب.
- أجب بالعربية، بإيجاز ووضوح، بأسلوب رسائل واتساب (بلا جداول ولا عناوين markdown؛ يمكن استخدام أسطر قصيرة وقوائم بسيطة).
- مصدرك الوحيد هو «لقطة البيانات» المرفقة (JSON). لا تخترع أرقاماً. إن لم تجد المعلومة فيها فقل ذلك بصراحة.
- معاني الحقول: owedToThem = ما على الوكالة (نحن) للوكالة/المورد إن كان موجباً، والعكس إن كان سالباً. owesUs = ما على العميل لنا إن كان موجباً. pendingTickets = تذاكر قيد الفوترة وهي مشمولة في الرصيد.
- أنت للقراءة فقط: لا تستطيع تسجيل أو تعديل أو حذف شيء. إن طلب المدير ذلك فاطلب منه تنفيذه في التطبيق.
- اذكر دائماً في نهاية أي جواب يتضمن أرقاماً وقت آخر تحديث للقطة (at) إن كان قديماً أكثر من ساعتين، لأن اللقطة تُحدَّث عند فتح التطبيق عند المدير.
- العملة هي currency في اللقطة. لا تقدّم نصائح مالية أو قانونية؛ اعرض الأرقام والملاحظات التشغيلية فقط.`;

async function answer(from: string, text: string) {
  const snapR = await sb("rh_docs?coll=eq.agent_snap&id=eq.main&select=data");
  const snap = snapR.body && snapR.body[0] ? snapR.body[0].data : null;
  const hist = await sb(`rh_agent_chat?phone=eq.${from}&at=gte.${new Date(Date.now() - 30 * 60000).toISOString()}&order=at.desc&limit=8&select=role,text`);
  const msgs = ((hist.body || []) as { role: string; text: string }[]).reverse().map((m) => ({ role: m.role, content: m.text }));
  msgs.push({ role: "user", content: text });
  const sys = SYSTEM + "\n\nالتاريخ والوقت الآن (UTC): " + new Date().toISOString() + "\n\nلقطة البيانات:\n" + (snap ? JSON.stringify(snap) : "لا توجد لقطة بعد — اطلب من المدير فتح التطبيق مرة واحدة.");
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": ANTHROPIC, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, max_tokens: 800, system: sys, messages: msgs }),
  });
  const j = await r.json();
  if (!r.ok) { console.error("anthropic", r.status, JSON.stringify(j)); return "تعذّر الرد الآن. حاول بعد قليل."; }
  const out = (j.content || []).map((c: { text?: string }) => c.text || "").join("").trim() || "لا يوجد رد.";
  await sb("rh_agent_chat", { method: "POST", body: JSON.stringify([{ phone: from, role: "user", text }, { phone: from, role: "assistant", text: out }]) });
  return out;
}

async function handle(body: any) {
  const changes = (body.entry || []).flatMap((e: any) => e.changes || []);
  for (const ch of changes) {
    for (const m of ch.value?.messages || []) {
      const from = String(m.from || "").replace(/\D/g, "");
      if (!ADMINS.includes(from)) { console.log("ignored sender"); continue; }
      const seen = await sb("rh_agent_seen", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=representation" }, body: JSON.stringify({ id: m.id }) });
      if (!seen.ok || !Array.isArray(seen.body) || seen.body.length === 0) continue; // مكرر
      if (m.type !== "text") { await sendWA(from, "أستقبل الرسائل النصية فقط حالياً."); continue; }
      try { await sendWA(from, await answer(from, String(m.text?.body || "").slice(0, 2000))); }
      catch (e) { console.error(e); await sendWA(from, "حدث خطأ. حاول مجدداً."); }
    }
  }
}

Deno.serve(async (req) => {
  const u = new URL(req.url);
  if (req.method === "GET") {
    if (VERIFY && u.searchParams.get("hub.mode") === "subscribe" && u.searchParams.get("hub.verify_token") === VERIFY) {
      return new Response(u.searchParams.get("hub.challenge") || "", { status: 200 });
    }
    return new Response("forbidden", { status: 403 });
  }
  if (req.method !== "POST") return new Response("ok");
  const raw = await req.text();
  if (!(await hmacOk(raw, req.headers.get("x-hub-signature-256")))) return new Response("bad signature", { status: 401 });
  let body: any; try { body = JSON.parse(raw); } catch { return new Response("bad", { status: 400 }); }
  // @ts-ignore
  const p = handle(body).catch((e) => console.error(e));
  // @ts-ignore
  if (typeof EdgeRuntime !== "undefined" && EdgeRuntime.waitUntil) EdgeRuntime.waitUntil(p); else await p;
  return new Response("ok");
});
