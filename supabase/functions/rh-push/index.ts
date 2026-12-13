import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const LBL: Record<string,string> = { bookings:'حجوزات', txns:'سندات', tickets:'تذاكر', customers:'عملاء', suppliers:'وكالات', programs:'برامج', pilgrims:'مسافرون', quotes:'عروض', ledger:'قيود', closings:'إقفالات' };
// عناصر النظام التي تُرسل كإشعار مستقل (لا تدخل في ملخص حركة الموظفين)
const SYS: Record<string,{ title: string, tag: string }> = {
  trips: { title: 'وكالة رحلتي — تذكير بالرحلات', tag: 'rh-trips' },
  weekly: { title: 'وكالة رحلتي — ملخص الأسبوع', tag: 'rh-weekly' },
};

Deno.serve(async (req) => {
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: sec } = await sb.from('rh_secrets').select('k,v');
  const S: Record<string,string> = {};
  (sec || []).forEach((r: any) => S[r.k] = r.v);
  if (!S.push_secret || req.headers.get('x-push-secret') !== S.push_secret) return new Response('forbidden', { status: 403 });
  let body: any = {};
  try { body = await req.json(); } catch (_) {}
  const items: any[] = body.items || [];
  if (!items.length) return new Response(JSON.stringify({ sent: 0 }), { headers: { 'content-type': 'application/json' } });
  webpush.setVapidDetails('mailto:rihlatyagency@gmail.com', S.vapid_pub, S.vapid_priv);
  const { data: subs } = await sb.from('rh_push_subs').select('endpoint,email,sub');
  let sent = 0, dead = 0, fail = 0;
  const push = async (s: any, payload: any, ttl = 3600) => {
    try {
      await webpush.sendNotification(s.sub, JSON.stringify(payload), { TTL: ttl });
      sent++;
    } catch (e: any) {
      if (e.statusCode === 404 || e.statusCode === 410) { dead++; await sb.from('rh_push_subs').delete().eq('endpoint', s.endpoint); }
      else fail++;
    }
  };
  for (const s of subs || []) {
    const trips = items.filter((i) => i.coll === 'trips');
    const weekly = items.filter((i) => i.coll === 'weekly');
    const mine = items.filter((i) => !SYS[i.coll] && i.actor !== s.email);
    if (trips.length) {
      const lines = trips.slice(0, 8).map((i) => i.op + ': ' + i.label);
      if (trips.length > 8) lines.push('… +' + (trips.length - 8));
      await push(s, { title: SYS.trips.title, body: lines.join('\n'), tag: SYS.trips.tag });
    }
    if (weekly.length) {
      const w = weekly[weekly.length - 1];
      await push(s, { title: SYS.weekly.title, body: String(w.label || ''), tag: SYS.weekly.tag }, 3600 * 12);
    }
    if (!mine.length) continue;
    const actors = [...new Set(mine.map((i) => String(i.actor || '').split('@')[0]))].join('، ');
    let text: string;
    if (mine.length <= 3) text = mine.map((i) => i.op + ': ' + i.label).join('\n');
    else {
      const c: Record<string,number> = {};
      mine.forEach((i) => c[i.coll] = (c[i.coll] || 0) + 1);
      text = mine.length + ' حركة — ' + Object.entries(c).map(([k, n]) => (LBL[k] || k) + ' ' + n).join('، ');
    }
    await push(s, { title: 'وكالة رحلتي — ' + actors, body: text, tag: 'rh-activity' });
  }
  return new Response(JSON.stringify({ sent, dead, fail }), { headers: { 'content-type': 'application/json' } });
});
