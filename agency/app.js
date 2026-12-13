/* رحلتي — تطبيق العملاء والموظفين (Supabase) */
'use strict';
const CFG = {
  url: 'https://aoflodcxgswazbbryyqt.supabase.co',
  key: 'sb_publishable_sMWwxTFswhtcU3qHCmyikg_-SPz-jsM',
  wa: '22234303144',
  phones: '34 30 31 44 · 42 30 31 44',
  phoneDomain: 'phone.rihlaty.invalid',
  bucket: 'ag-files'
};
const sb = supabase.createClient(CFG.url, CFG.key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'rihlaty-agency-auth' } });

/* ---------- حالة التطبيق ---------- */
let L = localStorage.getItem('rihlaty_lang') || 'ar';
let MODE = 'client', TAB = 'home', sel = null, filter = 'all', editProg = null, kindView = 'umrah';
let session = null, me = null, isStaff = false, staffLogin = false;
let programs = [], mine = [], minePays = [];
let S = { reqs: [], notes: {}, pays: [] };
let otpStep = 0, otpPhone = '', otpName = '', busy = false, focusId = null;

/* ---------- أدوات ---------- */
const A = (ar, fr) => (L === 'ar' ? ar : fr);
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Number(n || 0).toLocaleString('fr-FR');
const dt = (d, time) => `<span class="ltr">${new Date(d).toLocaleString('fr-FR', time ? { dateStyle: 'short', timeStyle: 'short' } : { dateStyle: 'short' })}</span>`;
const toast = (m) => { const e = $('#toast'); e.textContent = m; e.classList.add('on'); clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove('on'), 3000); };
const waLink = (msg, to) => 'https://wa.me/' + (to || CFG.wa) + '?text=' + encodeURIComponent(msg || '');
const fr24 = (f) => 'https://www.flightradar24.com/data/flights/' + encodeURIComponent(String(f).replace(/\s+/g, '').toLowerCase());
const phoneOf = (u) => { const e = (u && u.email) || ''; return e.endsWith('@' + CFG.phoneDomain) ? e.split('@')[0] : ''; };
const val = (id) => { const e = $('#' + id); return e ? e.value.trim() : ''; };
function errMsg(e) {
  const m = String((e && (e.message || e.error)) || e || '');
  const map = {
    no_seats: A('لا توجد مقاعد كافية في هذا البرنامج', 'Places insuffisantes'),
    has_payment: A('لا يمكن الإلغاء بعد تأكيد دفعة؛ تواصل مع الوكالة', 'Annulation impossible après paiement ; contactez l’agence'),
    cannot_cancel: A('لا يمكن إلغاء هذا الطلب الآن', 'Annulation impossible'),
    login_required: A('سجّل الدخول أولاً', 'Connectez-vous d’abord')
  };
  for (const k in map) if (m.includes(k)) return map[k];
  if (/fetch|network/i.test(m)) return A('تعذّر الاتصال، تحقق من الإنترنت', 'Connexion impossible');
  return A('حدث خطأ، حاول مرة أخرى', 'Erreur, réessayez');
}

const TYPES = {
  ticket: ['✈', 'تذكرة طيران', 'Billet d’avion'], umrah: ['🕋', 'عمرة', 'Omra'], hajj: ['🕋', 'حج', 'Hajj'],
  visa: ['🛂', 'تأشيرة', 'Visa'], hotel: ['🏨', 'فندق', 'Hôtel'], esim: ['📶', 'eSIM', 'eSIM'], bus: ['🚌', 'حافلة', 'Bus']
};
const typeName = (t) => (TYPES[t] ? A(TYPES[t][1], TYPES[t][2]) : t);
const STATUS = {
  new: ['جديد', 'Nouveau'], proc: ['قيد المعالجة', 'En cours'], doc: ['بانتظار مستند', 'Document manquant'],
  pay: ['بانتظار الدفع', 'Paiement attendu'], ok: ['مؤكد', 'Confirmé'], done: ['مكتمل', 'Terminé'], cancel: ['ملغى', 'Annulé']
};
const stName = (s) => (STATUS[s] ? A(STATUS[s][0], STATUS[s][1]) : s);
const stTag = (s) => `<span class="tag st-${esc(s)}">${esc(stName(s))}</span>`;
const FIELD = { from: ['من', 'De'], to: ['إلى', 'À'], d1: ['الذهاب', 'Départ'], d2: ['العودة', 'Retour'], flex: ['مرونة التاريخ', 'Flexibilité'], adults: ['بالغون', 'Adultes'], kids: ['أطفال', 'Enfants'], bags: ['الأمتعة', 'Bagages'], budget: ['الميزانية', 'Budget'], city: ['المدينة', 'Ville'], in: ['الوصول', 'Arrivée'], out: ['المغادرة', 'Départ'], guests: ['الأشخاص', 'Personnes'], rooms: ['الغرف', 'Chambres'], level: ['المستوى', 'Catégorie'], country: ['البلد', 'Pays'], days: ['المدة', 'Durée'], data: ['الإنترنت', 'Données'], phone: ['الهاتف', 'Téléphone'], date: ['التاريخ', 'Date'], pax: ['عدد الأشخاص', 'Personnes'], time: ['الوقت', 'Horaire'], room: ['الغرفة', 'Chambre'], programTitle: ['البرنامج', 'Programme'], dates: ['التواريخ', 'Dates'] };
const ROOMS = { quad: ['رباعية', 'Quadruple'], triple: ['ثلاثية', 'Triple'], double: ['ثنائية', 'Double'] };
const room = (r) => (ROOMS[r] ? A(ROOMS[r][0], ROOMS[r][1]) : r);
const priceTxt = (v) => (v ? fmt(v) + ' MRU' : A('السعر عند الطلب', 'Prix sur demande'));
const VISAS = {
  'السعودية (زيارة/عمرة)': ['جواز ساري 6 أشهر', 'صورة شخصية بخلفية بيضاء', 'بطاقة التعريف', 'شهادة التطعيم المطلوبة'],
  'فرنسا (شنغن)': ['جواز ساري', 'صورتان', 'كشف حساب بنكي 3 أشهر', 'حجز فندق وتذكرة', 'تأمين سفر', 'شهادة عمل أو دراسة'],
  'المغرب': ['جواز ساري', 'صورة شخصية'],
  'تركيا': ['جواز ساري', 'صورة شخصية', 'حجز فندق وتذكرة', 'كشف حساب بنكي'],
  'الإمارات': ['جواز ساري', 'صورة شخصية بخلفية بيضاء'],
  'بلد آخر': ['جواز ساري', 'صورة شخصية']
};
const CITIES = [['نواكشوط', 'Nouakchott'], ['نواذيبو', 'Nouadhibou'], ['روصو', 'Rosso'], ['كيفة', 'Kiffa'], ['أطار', 'Atar'], ['الزويرات', 'Zouérate'], ['كيهيدي', 'Kaédi'], ['النعمة', 'Néma'], ['العيون', 'Aïoun'], ['سيلبابي', 'Sélibaby'], ['ألاك', 'Aleg'], ['بوتلميت', 'Boutilimit'], ['تجكجة', 'Tidjikja'], ['أكجوجت', 'Akjoujt'], ['داكار (السنغال)', 'Dakar (Sénégal)']];

/* ---------- البيانات ---------- */
async function loadPrograms() {
  const q = sb.from('ag_programs').select('*').order('created_at', { ascending: false });
  const { data, error } = isStaff && MODE === 'staff' ? await q : await q.eq('published', true);
  if (!error) programs = data || [];
}
async function loadMine() {
  if (!session || isStaff) { mine = []; minePays = []; return; }
  const uid = session.user.id;
  const [r, p] = await Promise.all([
    sb.from('ag_requests').select('*').eq('user_id', uid).order('created_at', { ascending: false }),
    sb.from('ag_payments').select('*').eq('user_id', uid).order('created_at', { ascending: false })
  ]);
  if (!r.error) mine = r.data || [];
  if (!p.error) minePays = p.data || [];
}
async function loadStaff() {
  const [r, n, p] = await Promise.all([
    sb.from('ag_requests').select('*').order('created_at', { ascending: false }).limit(500),
    sb.from('ag_notes').select('*'),
    sb.from('ag_payments').select('*').order('created_at', { ascending: false }).limit(500)
  ]);
  if (!r.error) S.reqs = r.data || [];
  if (!n.error) { S.notes = {}; (n.data || []).forEach((x) => (S.notes[x.request_id] = x)); }
  if (!p.error) S.pays = p.data || [];
}
async function refresh() {
  await loadPrograms();
  if (MODE === 'staff') await loadStaff(); else await loadMine();
}
async function upload(file, reqId, kind) {
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg';
  const path = `${session.user.id}/${reqId}/${kind}-${Date.now()}.${ext}`;
  const { error } = await sb.storage.from(CFG.bucket).upload(path, file, { contentType: file.type || undefined, upsert: false });
  if (error) throw error;
  return path;
}
async function openFile(path) {
  const { data, error } = await sb.storage.from(CFG.bucket).createSignedUrl(path, 300);
  if (error) return toast(errMsg(error));
  window.open(data.signedUrl, '_blank', 'noopener');
}
async function listFiles(userId, reqId) {
  const { data } = await sb.storage.from(CFG.bucket).list(`${userId}/${reqId}`, { limit: 50 });
  return (data || []).map((f) => `${userId}/${reqId}/${f.name}`);
}

/* ---------- الدخول ---------- */
async function callOtp(body) {
  const r = await fetch(CFG.url + '/functions/v1/ag-otp', { method: 'POST', headers: { apikey: CFG.key, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  let j = {}; try { j = await r.json(); } catch (_) {}
  return j;
}
async function afterAuth() {
  const { data } = await sb.auth.getSession();
  session = data.session;
  isStaff = false; me = null;
  if (session) {
    const u = session.user;
    if (!phoneOf(u)) { const { data: s } = await sb.rpc('ag_is_staff'); isStaff = !!s; }
    me = { name: (u.user_metadata && u.user_metadata.full_name) || '', phone: phoneOf(u), email: u.email };
    if (isStaff) { MODE = 'staff'; if (!['dash', 'pays', 'progs'].includes(TAB)) TAB = 'dash'; }
    else if (!phoneOf(u)) { await sb.auth.signOut(); session = null; me = null; toast(A('هذا الحساب ليس حساب موظف في الوكالة', 'Ce compte n’est pas un compte de l’agence')); }
  }
  if (!isStaff) MODE = 'client';
  await refresh();
  render();
}
async function logout() { await sb.auth.signOut(); session = null; me = null; isStaff = false; MODE = 'client'; TAB = 'home'; otpStep = 0; await refresh(); render(); }

/* ---------- العرض العام ---------- */
function render() {
  document.documentElement.lang = L; document.documentElement.dir = L === 'ar' ? 'rtl' : 'ltr';
  $('#lang').textContent = L === 'ar' ? 'FR' : 'عربي';
  $('#app').classList.toggle('wide', MODE === 'staff');
  const mb = $('#mode'); mb.hidden = !isStaff; mb.textContent = MODE === 'client' ? A('الموظفون', 'Équipe') : A('واجهة العميل', 'Vue client');
  const tabs = MODE === 'client'
    ? [['home', '⌂', A('الرئيسية', 'Accueil')], ['programs', '🕋', A('العمرة والحج', 'Omra & Hajj')], ['mine', '🧳', A('طلباتي', 'Mes demandes')], ['acct', '👤', A('حسابي', 'Compte')]]
    : [['dash', '📋', A('الطلبات', 'Demandes')], ['pays', '💳', A('الدفعات', 'Paiements')], ['progs', '🕋', A('البرامج', 'Programmes')]];
  const sub = ['ticket', 'visa', 'hotel', 'esim', 'bus', 'track', 'login'];
  if (!tabs.some((x) => x[0] === TAB) && !(MODE === 'client' && sub.includes(TAB))) TAB = tabs[0][0];
  $('#tabs').innerHTML = tabs.map(([k, i, n]) => `<button data-tab="${k}" class="${k === TAB || (k === 'home' && sub.includes(TAB)) ? 'on' : ''}"><b>${i}</b>${esc(n)}</button>`).join('');
  $('#tabs').querySelectorAll('button').forEach((b) => (b.onclick = () => go(b.dataset.tab)));
  const m = $('#main');
  const needLogin = ['mine', 'acct', 'visa', 'hotel', 'esim', 'bus', 'ticket'];
  if (MODE === 'client' && !session && (needLogin.includes(TAB) || TAB === 'login')) return loginView(m);
  const V = { home: homeView, programs: programsView, ticket: ticketView, visa: visaView, hotel: hotelView, esim: esimView, bus: busView, track: trackView, mine: mineView, acct: acctView, dash: dashView, pays: paysView, progs: progsView };
  (V[TAB] || homeView)(m);
}
function go(tab, s) { TAB = tab; sel = s || null; editProg = null; render(); scrollTo(0, 0); }

/* ---------- العميل ---------- */
function homeView(m) {
  const feat = programs[0];
  m.innerHTML = `<div class="hero"><h2>${A('أهلاً بك في رحلتي', 'Bienvenue chez Rihlaty')}${me && me.name ? '، ' + esc(me.name) : ''}</h2><p>${A('تذاكر، عمرة، حج، تأشيرات، فنادق وشرائح eSIM — كلها من هاتفك مع متابعة فريق رحلتي.', 'Billets, Omra, Hajj, visas, hôtels et eSIM — depuis votre téléphone, avec le suivi de l’équipe Rihlaty.')}</p></div>
  <div class="svc">${[['ticket', '✈', A('طيران', 'Vols')], ['umrah', '🕋', A('عمرة', 'Omra')], ['hajj', '🕋', A('حج', 'Hajj')], ['visa', '🛂', A('تأشيرة', 'Visa')], ['hotel', '🏨', A('فنادق', 'Hôtels')], ['esim', '📶', 'eSIM'], ['bus', '🚌', A('حافلات', 'Bus')], ['track', '📡', A('تتبع رحلة', 'Suivi vol')]].map(([k, i, n]) => `<button data-go="${k}"><b>${i}</b>${esc(n)}</button>`).join('')}</div>
  ${feat ? `<button class="banner" data-prog="${esc(feat.id)}"><small>${A('عرض مميز', 'Offre à la une')}</small><h3 style="margin:4px 0">🕋 ${esc(feat.title)}</h3><small>${esc(feat.dates)} · ${A('المقاعد المتبقية', 'Places restantes')}: ${fmt(feat.seats_left)}${feat.hotel_m ? ' · ' + esc(feat.hotel_m) : ''}</small></button>` : ''}
  ${programs.length ? `<h2>${A('العروض الحالية', 'Offres du moment')}</h2>` + programs.slice(0, 4).map(progCard).join('') : ''}
  <div class="why"><div>✅ ${A('تأكيد كل حجز من موظف حقيقي', 'Chaque réservation confirmée par un agent')}</div><div>💳 ${A('دفع بنكيلي والسداد ومصرفي', 'Paiement Bankily, Sedad, Masrvi')}</div><div>👨‍👩‍👧 ${A('ادفع لأهلك من الخارج وتابع ملفهم', 'Payez pour vos proches depuis l’étranger')}</div><div>💬 ${A('دعم مباشر على واتساب', 'Support direct WhatsApp')}</div></div>
  <a class="btn wa full" href="${waLink(A('السلام عليكم، أريد الاستفسار عن خدمات وكالة رحلتي', 'Bonjour, je souhaite des informations sur l’agence Rihlaty'))}" target="_blank" rel="noopener">${A('تواصل عبر واتساب', 'Contacter sur WhatsApp')}</a>`;
  m.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => {
    const k = b.dataset.go;
    if (k === 'umrah' || k === 'hajj') { kindView = k; return go('programs'); }
    go(k);
  }));
  bindProgCards(m);
}
const progCard = (p) => `<div class="card"><div class="hrow"><h3>${esc(p.title)}</h3><div class="sp"></div><span class="tag">${esc(typeName(p.kind))}</span></div>
  <div class="mut">${esc(p.dates)} · ${A('المقاعد المتبقية', 'Places restantes')}: ${fmt(p.seats_left)}</div>
  ${p.hotel_m ? `<div class="mut">🏨 ${esc(p.hotel_m)}${p.dist_m ? ' – ' + fmt(p.dist_m) + ' ' + A('دقيقة مشياً من الحرم', 'min à pied du Haram') : ''}</div>` : ''}
  <div class="price">${['quad', 'triple', 'double'].map((r) => `<span>${esc(room(r))}: ${esc(priceTxt((p.prices || {})[r]))}</span>`).join('')}</div>
  <div style="margin-top:10px"><button class="btn blue sm" data-prog="${esc(p.id)}">${A('التفاصيل والحجز', 'Détails et réservation')}</button></div></div>`;
function bindProgCards(m) { m.querySelectorAll('[data-prog]').forEach((b) => (b.onclick = () => { const p = programs.find((x) => x.id === b.dataset.prog); if (p) kindView = p.kind; go('programs', b.dataset.prog); })); }

function programsView(m) {
  const p = sel && programs.find((x) => x.id === sel);
  if (!p) {
    const list = programs.filter((x) => x.kind === kindView);
    m.innerHTML = `<div class="filters">${['umrah', 'hajj'].map((k) => `<button data-k="${k}" class="${kindView === k ? 'on' : ''}">🕋 ${esc(typeName(k))}</button>`).join('')}</div>
    <h2>${kindView === 'hajj' ? A('برامج الحج', 'Programmes Hajj') : A('برامج العمرة', 'Programmes Omra')}</h2>
    ${list.map(progCard).join('') || `<div class="card empty">${A('لا توجد برامج منشورة حالياً. اسألنا عبر واتساب عن البرنامج القادم.', 'Aucun programme publié pour l’instant. Demandez-nous sur WhatsApp.')}<p style="margin-top:10px"><a class="btn wa sm" target="_blank" rel="noopener" href="${waLink(A('السلام عليكم، أريد معرفة برامج ' + typeName(kindView) + ' القادمة', 'Bonjour, quels sont vos prochains programmes ' + typeName(kindView) + ' ?'))}">WhatsApp</a></p></div>`}`;
    m.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => { kindView = b.dataset.k; render(); }));
    return bindProgCards(m);
  }
  const pr = p.prices || {};
  m.innerHTML = `<p><button class="btn ghost sm" id="bk">${A('→ رجوع', '← Retour')}</button></p><div class="card"><div class="hrow"><h2 style="margin:0">${esc(p.title)}</h2><div class="sp"></div><span class="tag">${esc(typeName(p.kind))}</span></div><div class="mut">${esc(p.dates)}</div>
  ${(p.days || []).length ? `<div class="hr"></div><h3>${A('البرنامج يوماً بيوم', 'Programme jour par jour')}</h3><ol class="days" style="padding-inline-start:20px">${p.days.map((d) => `<li>${esc(d)}</li>`).join('')}</ol>` : ''}
  <div class="hr"></div>${p.hotel_m ? `<div>🏨 ${esc(p.hotel_m)}${p.dist_m ? ` – <b>${fmt(p.dist_m)}</b> ${A('دقيقة مشياً من الحرم', 'min à pied du Haram')}` : ''}</div>` : ''}
  ${p.hotel_md ? `<div>🏨 ${esc(p.hotel_md)}${p.dist_md ? ` – <b>${fmt(p.dist_md)}</b> ${A('دقيقة من المسجد النبوي', 'min de la mosquée du Prophète')}` : ''}</div>` : ''}
  <div class="price">${['quad', 'triple', 'double'].map((r) => `<span>${esc(room(r))}: ${esc(priceTxt(pr[r]))} ${pr[r] ? A('للشخص', '/pers.') : ''}</span>`).join('')}</div>
  ${p.incl ? `<p class="mut" style="margin-top:8px">✅ ${A('يشمل', 'Inclus')}: ${esc(p.incl)}</p>` : ''}${p.excl ? `<p class="mut">✖ ${A('لا يشمل', 'Non inclus')}: ${esc(p.excl)}</p>` : ''}
  <div class="mut" style="margin-top:6px">${A('المقاعد المتبقية', 'Places restantes')}: <b>${fmt(p.seats_left)}</b> / ${fmt(p.seats_total)}</div></div>
  ${session && !isStaff ? `<div class="card"><h3>${A('احجز مقعدك', 'Réserver ma place')}</h3>
   <label for="rm">${A('نوع الغرفة', 'Type de chambre')}</label><select id="rm">${['quad', 'triple', 'double'].map((r) => `<option value="${r}">${esc(room(r))} — ${esc(priceTxt(pr[r]))}</option>`).join('')}</select>
   <label for="px">${A('عدد الأشخاص', 'Nombre de personnes')}</label><input id="px" type="number" min="1" max="20" value="1">
   <label style="font-weight:400" class="mut"><input type="checkbox" id="oth"> ${A('أحجز لشخص آخر (مثلاً من الخارج لوالديّ)', 'Je réserve pour quelqu’un d’autre (ex. mes parents)')}</label>
   <div id="othf" hidden><label for="tn">${A('اسم المسافر', 'Nom du voyageur')}</label><input id="tn"><label for="tp">${A('هاتف المسافر', 'Téléphone du voyageur')}</label><input id="tp" inputmode="tel" class="ltr"></div>
   <label for="nt">${A('ملاحظات', 'Remarques')}</label><textarea id="nt"></textarea>
   <p class="mut" style="margin-top:8px">${A('يُحجز المقعد فوراً، ويتواصل معك الموظف لتأكيد السعر النهائي والعربون.', 'La place est bloquée ; l’agent vous contacte pour le prix final et l’acompte.')}</p>
   <p style="margin-top:12px"><button class="btn full" id="sb" ${p.seats_left < 1 ? 'disabled' : ''}>${p.seats_left < 1 ? A('اكتمل العدد', 'Complet') : A('أرسل الحجز', 'Envoyer la réservation')}</button></p></div>`
    : session ? '' : `<p><button class="btn full" id="lg">${A('سجّل الدخول للحجز', 'Connectez-vous pour réserver')}</button></p>`}`;
  $('#bk').onclick = () => { sel = null; render(); };
  if (!session) { $('#lg').onclick = () => { TAB = 'login'; render(); }; return; }
  if (isStaff) return;
  $('#oth').onchange = (e) => ($('#othf').hidden = !e.target.checked);
  $('#sb').onclick = async () => {
    const n = Math.max(1, Math.min(20, +$('#px').value || 1));
    if (n > p.seats_left) return toast(errMsg('no_seats'));
    const other = $('#oth').checked;
    if (other && !val('tn')) return toast(A('أدخل اسم المسافر', 'Nom du voyageur requis'));
    lock(true);
    const { data, error } = await sb.rpc('ag_book_program', { p_program: p.id, p_room: $('#rm').value, p_pax: n, p_name: me.name, p_traveler: other ? { name: val('tn'), phone: val('tp') } : null, p_notes: val('nt') });
    lock(false);
    if (error) return toast(errMsg(error));
    toast(A('تم إرسال حجزك، وسيتواصل معك فريق الوكالة.', 'Réservation envoyée, l’agence vous contactera.'));
    await refresh(); focusId = data; go('mine');
  };
}
function lock(on) { busy = on; document.querySelectorAll('#main button').forEach((b) => (b.disabled = on)); }

async function submitRequest(type, data, extra) {
  lock(true);
  const row = Object.assign({ type, customer_name: me.name, customer_phone: me.phone, data }, extra || {});
  const { data: r, error } = await sb.from('ag_requests').insert(row).select().single();
  lock(false);
  if (error) { toast(errMsg(error)); return null; }
  toast(A('تم إرسال طلبك، وسيتواصل معك فريق الوكالة.', 'Demande envoyée, l’agence vous contactera.'));
  return r;
}
function simpleReq(m, type, title, fields) {
  m.innerHTML = `<p><button class="btn ghost sm" id="bk">${A('→ رجوع', '← Retour')}</button></p><div class="card"><h2>${title}</h2>${fields.map((f) => `<label for="q_${f[0]}">${esc(f[1])}</label>${f[2] === 'select' ? `<select id="q_${f[0]}">${f[3].map((o) => `<option>${esc(o)}</option>`).join('')}</select>` : f[2] === 'area' ? `<textarea id="q_${f[0]}"></textarea>` : `<input id="q_${f[0]}" type="${f[2] || 'text'}" ${f[3] != null ? `value="${esc(f[3])}"` : ''} ${f[2] === 'number' ? 'min="0"' : ''}>`}`).join('')}
  <p class="mut" style="margin-top:8px">${A('يرسل لك الموظف السعر والخيارات المتاحة، ولا يُحجز شيء قبل موافقتك.', 'L’agent vous envoie le prix et les options ; rien n’est réservé sans votre accord.')}</p>
  <p style="margin-top:12px"><button class="btn full" id="sb">${A('أرسل الطلب', 'Envoyer la demande')}</button></p></div>`;
  $('#bk').onclick = () => go('home');
  $('#sb').onclick = async () => {
    const data = {}; fields.forEach((f) => (data[f[0]] = val('q_' + f[0])));
    const req = fields.filter((f) => f[4]);
    if (req.some((f) => !data[f[0]])) return toast(A('أكمل البيانات المطلوبة', 'Complétez le formulaire'));
    const r = await submitRequest(type, data); if (r) { await refresh(); focusId = r.id; go('mine'); }
  };
}
function ticketView(m) {
  const ds = A('باريس، الدار البيضاء، جدة…', 'Paris, Casablanca, Djeddah…');
  simpleReq(m, 'ticket', '✈ ' + A('طلب تذكرة طيران', 'Demande de billet'), [
    ['from', A('من', 'De'), 'text', A('نواكشوط (NKC)', 'Nouakchott (NKC)'), true], ['to', A('إلى', 'À'), 'text', null, true],
    ['d1', A('تاريخ الذهاب', 'Date de départ'), 'date', null, true], ['d2', A('تاريخ العودة (اختياري)', 'Date de retour (optionnel)'), 'date'],
    ['flex', A('مرونة في التاريخ', 'Dates flexibles'), 'select', [A('نعم، حسب السعر', 'Oui, selon le prix'), A('لا، التاريخ ثابت', 'Non, date fixe')]],
    ['adults', A('بالغون', 'Adultes'), 'number', 1], ['kids', A('أطفال', 'Enfants'), 'number', 0],
    ['bags', A('الأمتعة', 'Bagages'), 'select', ['23kg', '2×23kg', A('حقيبة يد فقط', 'Bagage cabine seulement')]],
    ['budget', A('الميزانية التقريبية (أوقية)', 'Budget approximatif (MRU)'), 'number'], ['notes', A('ملاحظات', 'Remarques'), 'area']
  ]);
  $('#q_to').placeholder = ds;
}
function hotelView(m) {
  simpleReq(m, 'hotel', '🏨 ' + A('حجز فندق', 'Réserver un hôtel'), [['city', A('المدينة', 'Ville'), 'text', null, true], ['in', A('تاريخ الوصول', 'Arrivée'), 'date', null, true], ['out', A('تاريخ المغادرة', 'Départ'), 'date', null, true], ['guests', A('عدد الأشخاص', 'Personnes'), 'number', 2], ['rooms', A('عدد الغرف', 'Chambres'), 'number', 1], ['level', A('المستوى', 'Catégorie'), 'select', ['3★', '4★', '5★', A('الأرخص', 'Le moins cher')]], ['budget', A('الميزانية التقريبية (أوقية)', 'Budget approximatif (MRU)'), 'number'], ['notes', A('ملاحظات', 'Remarques'), 'area']]);
}
function esimView(m) {
  simpleReq(m, 'esim', '📶 ' + A('شريحة eSIM للسفر', 'eSIM de voyage'), [['country', A('البلد أو المنطقة', 'Pays ou région'), 'select', [A('السعودية', 'Arabie saoudite'), A('فرنسا / أوروبا', 'France / Europe'), A('المغرب', 'Maroc'), A('تركيا', 'Turquie'), A('الإمارات', 'Émirats'), A('السنغال', 'Sénégal'), A('أخرى', 'Autre')], true], ['days', A('مدة الاستعمال', 'Durée'), 'select', ['7 ' + A('أيام', 'jours'), '15 ' + A('يوماً', 'jours'), '30 ' + A('يوماً', 'jours')]], ['data', A('حجم الإنترنت', 'Données'), 'select', ['1GB', '3GB', '5GB', '10GB']], ['phone', A('نوع الهاتف', 'Modèle de téléphone')], ['notes', A('ملاحظات', 'Remarques'), 'area']]);
}
function busView(m) {
  const cs = CITIES.map((c) => A(c[0], c[1]));
  simpleReq(m, 'bus', '🚌 ' + A('حجز حافلة', 'Réserver un bus'), [['from', A('من', 'De'), 'select', cs, true], ['to', A('إلى', 'À'), 'select', cs.slice(1).concat(cs[0]), true], ['date', A('تاريخ السفر', 'Date'), 'date', null, true], ['pax', A('عدد المسافرين', 'Voyageurs'), 'number', 1], ['time', A('الوقت المفضل', 'Horaire préféré'), 'select', [A('صباحاً', 'Matin'), A('ظهراً', 'Midi'), A('مساءً', 'Soir'), A('لا يهم', 'Indifférent')]], ['notes', A('ملاحظات', 'Remarques'), 'area']]);
}
function visaView(m) {
  const ks = Object.keys(VISAS);
  m.innerHTML = `<p><button class="btn ghost sm" id="bk">${A('→ رجوع', '← Retour')}</button></p><div class="card"><h2>🛂 ${A('طلب تأشيرة', 'Demande de visa')}</h2><label for="ct">${A('البلد', 'Pays')}</label><select id="ct">${ks.map((k) => `<option>${esc(k)}</option>`).join('')}</select>
  <label>${A('المستندات المطلوبة — علّم ما عندك', 'Documents requis — cochez ce que vous avez')}</label><ul class="chk" id="dl"></ul>
  <label for="fl">${A('ارفع صور المستندات (اختياري، يمكنك إرسالها لاحقاً)', 'Photos des documents (optionnel)')}</label><input id="fl" type="file" accept="image/*,application/pdf" multiple>
  <label for="nt">${A('ملاحظات', 'Remarques')}</label><textarea id="nt"></textarea>
  <label class="mut" style="font-weight:400"><input type="checkbox" id="cs"> ${A('أوافق على أن تحفظ الوكالة بياناتي ومستنداتي لهذا الطلب فقط وتحذفها بعد انتهائه.', 'J’accepte que l’agence conserve mes données et documents uniquement pour cette demande.')}</label>
  <p style="margin-top:12px"><button class="btn full" id="sb">${A('أرسل الطلب', 'Envoyer la demande')}</button></p></div>`;
  const fill = () => ($('#dl').innerHTML = VISAS[$('#ct').value].map((d, i) => `<li><label style="font-weight:500"><input type="checkbox" data-d="${i}"> ${esc(d)}</label></li>`).join(''));
  fill(); $('#ct').onchange = fill; $('#bk').onclick = () => go('home');
  $('#sb').onclick = async () => {
    if (!$('#cs').checked) return toast(A('يجب الموافقة على حفظ البيانات', 'Veuillez accepter les conditions'));
    const list = VISAS[$('#ct').value]; const have = [...document.querySelectorAll('[data-d]')].map((c) => c.checked);
    const files = [...$('#fl').files];
    const r = await submitRequest('visa', { country: $('#ct').value, docs: list.map((d, i) => ({ d, ok: have[i] })), notes: val('nt'), consent: true }, { status: have.every(Boolean) ? 'new' : 'doc' });
    if (!r) return;
    if (files.length) { lock(true); try { for (const f of files) await upload(f, r.id, 'doc'); } catch (e) { toast(errMsg(e)); } lock(false); }
    await refresh(); focusId = r.id; go('mine');
  };
}
function trackView(m) {
  const flights = mine.filter((r) => r.quote && r.quote.flight);
  m.innerHTML = `<p><button class="btn ghost sm" id="bk">${A('→ رجوع', '← Retour')}</button></p><div class="card"><h2>📡 ${A('تتبع رحلة', 'Suivre un vol')}</h2>
  <label for="fn">${A('رقم الرحلة', 'Numéro de vol')}</label><input id="fn" placeholder="AT 510 / L6 104 / TU 564" class="ltr">
  <p style="margin-top:12px"><button class="btn full blue" id="tr">${A('تتبع الآن', 'Suivre')}</button></p>
  <p class="mut" style="margin-top:8px">${A('يفتح موقع Flightradar24 بحالة الرحلة وموقع الطائرة مباشرة.', 'Ouvre Flightradar24 avec le statut et la position de l’avion.')}</p></div>
  ${flights.map((r) => `<div class="card"><div class="hrow"><b>✈ ${esc(r.quote.flight)}</b><div class="sp"></div><span class="mut">${esc((r.data || {}).d1 || '')}</span></div><p style="margin-top:6px"><a class="btn ghost sm" target="_blank" rel="noopener" href="${fr24(r.quote.flight)}">${A('تتبع هذه الرحلة', 'Suivre ce vol')}</a></p></div>`).join('')}`;
  $('#bk').onclick = () => go('home');
  $('#tr').onclick = () => { const v = val('fn'); if (!/^[A-Za-z0-9]{2}\s*\d{1,4}$/.test(v)) return toast(A('اكتب رقم الرحلة مثل AT 510', 'Ex. AT 510')); window.open(fr24(v), '_blank', 'noopener'); };
}

function reqSummary(r) {
  const d = r.data || {};
  if (r.type === 'umrah' || r.type === 'hajj') return `${esc(d.programTitle || '')} · ${esc(room(d.room))} × ${fmt(d.pax)}${r.traveler && r.traveler.name ? ` · ${A('المسافر', 'Voyageur')}: ${esc(r.traveler.name)}` : ''}`;
  if (r.type === 'ticket') return `${esc(d.from)} ← ${esc(d.to)} · ${esc(d.d1)}${d.d2 ? ' / ' + esc(d.d2) : ''} · ${fmt((+d.adults || 0) + (+d.kids || 0))} 👤`;
  if (r.type === 'visa') return `${esc(d.country)} · ${(d.docs || []).filter((x) => x.ok).length}/${(d.docs || []).length} ${A('مستندات', 'documents')}`;
  if (r.type === 'hotel') return `${esc(d.city)} · ${esc(d.in)} → ${esc(d.out)} · ${esc(d.guests)} 👤 · ${esc(d.level)}`;
  if (r.type === 'esim') return `${esc(d.country)} · ${esc(d.days)} · ${esc(d.data)}`;
  if (r.type === 'bus') return `${esc(d.from)} ← ${esc(d.to)} · ${esc(d.date)} · ${esc(d.pax)} 👤 · ${esc(d.time)}`;
  return '';
}
const steps = (s) => { if (s === 'cancel') return ''; const o = ['new', 'proc', 'pay', 'ok', 'done']; const i = Math.max(0, o.indexOf(s === 'doc' ? 'proc' : s)); return `<div class="steps" aria-hidden="true">${o.map((_, k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('')}</div>`; };
const recNo = (p) => 'RH-' + new Date(p.confirmed_at || p.created_at).getFullYear() + '-' + String(p.id).replace(/[^a-z0-9]/gi, '').slice(-6).toUpperCase();
function quoteHTML(q) {
  if (!q || !q.price) return '';
  return `<div class="note" style="background:#e3f5ec;color:#16714a;border-color:#bfe6d2;margin:8px 0 0">✅ ${A('السعر المؤكد', 'Prix confirmé')}: <b>${fmt(q.price)} MRU</b>${q.deposit ? ` · ${A('العربون', 'Acompte')}: ${fmt(q.deposit)} MRU` : ''}${q.deadline ? ` · ${A('ادفع قبل', 'Avant le')}: ${esc(q.deadline)}` : ''}${q.pnr ? `<br>PNR: <b class="ltr">${esc(q.pnr)}</b>` : ''}${q.flight ? ` · ✈ <span class="ltr">${esc(q.flight)}</span>` : ''}${q.info ? `<br>${esc(q.info)}` : ''}</div>`;
}
function mineView(m) {
  if (!mine.length) { m.innerHTML = `<h2>${A('طلباتي', 'Mes demandes')}</h2><div class="card empty">${A('لا توجد طلبات بعد. اختر خدمة من الرئيسية.', 'Aucune demande pour l’instant.')}<p style="margin-top:10px"><button class="btn sm" id="h">${A('الخدمات', 'Services')}</button></p></div>`; $('#h').onclick = () => go('home'); return; }
  m.innerHTML = `<div class="hrow"><h2>${A('طلباتي', 'Mes demandes')}</h2><div class="sp"></div><button class="btn ghost sm" id="rf">↻</button></div>` + mine.map((r) => {
    const pays = minePays.filter((p) => p.request_id === r.id);
    const paid = pays.filter((p) => p.status === 'confirmed').reduce((a, p) => a + +p.amount, 0);
    const open = !['cancel', 'done'].includes(r.status);
    return `<div class="card" id="r-${esc(r.id)}"><div class="hrow"><h3>${TYPES[r.type] ? TYPES[r.type][0] : ''} ${esc(typeName(r.type))}</h3><div class="sp"></div>${stTag(r.status)}</div>
    <div class="mut">${reqSummary(r)}</div><div class="mut" style="font-size:12px"><span class="ltr">${esc(r.ref)}</span> · ${dt(r.created_at)}</div>${steps(r.status)}
    ${quoteHTML(r.quote)}
    ${r.doc_request ? `<p style="color:var(--bad);font-size:13.5px;margin-top:6px">⚠ ${esc(r.doc_request)}</p>` : ''}
    ${r.type === 'visa' && (r.data.docs || []).some((d) => !d.ok) ? `<p class="mut">${A('مستندات ناقصة: ', 'Documents manquants : ')}${r.data.docs.filter((d) => !d.ok).map((d) => esc(d.d)).join('، ')}</p>` : ''}
    ${pays.map((p) => `<div class="mut">💳 ${fmt(p.amount)} MRU · ${esc(p.method)} · ${p.status === 'confirmed' ? `✅ <a href="#" data-rc="${esc(p.id)}">🧾 ${A('الإيصال', 'Reçu')} ${esc(recNo(p))}</a>` : p.status === 'rejected' ? '✖ ' + A('مرفوضة، تواصل مع الوكالة', 'Refusé, contactez l’agence') : '⏳ ' + A('بانتظار تأكيد المحاسب', 'En attente de vérification')}</div>`).join('')}
    ${paid && r.quote && r.quote.price ? `<div class="mut">${A('المدفوع', 'Payé')}: <b>${fmt(paid)}</b> / ${fmt(r.quote.price)} MRU · ${A('الباقي', 'Reste')}: <b>${fmt(Math.max(0, r.quote.price - paid))}</b></div>` : ''}
    ${sel === r.id && open ? payForm(r) : `<p style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">${open ? `<button class="btn ghost sm" data-pay="${esc(r.id)}">💳 ${A('دفع / إرسال إيصال', 'Payer / envoyer un reçu')}</button>` : ''}
      ${open ? `<label class="btn ghost sm" style="margin:0;font-weight:600">📎 ${A('إرسال مستند', 'Envoyer un document')}<input type="file" hidden data-doc="${esc(r.id)}" accept="image/*,application/pdf"></label>` : ''}
      <a class="btn wa sm" target="_blank" rel="noopener" href="${waLink(A('بخصوص طلبي رقم ', 'Concernant ma demande ') + r.ref)}">WhatsApp</a>
      ${['new', 'proc', 'doc', 'pay'].includes(r.status) && !pays.some((p) => p.status === 'confirmed') ? `<button class="btn red sm" data-cancel="${esc(r.id)}">${A('إلغاء', 'Annuler')}</button>` : ''}</p>`}
    ${timeline(r)}</div>`;
  }).join('');
  $('#rf').onclick = async () => { await refresh(); render(); };
  m.querySelectorAll('[data-pay]').forEach((b) => (b.onclick = () => { sel = b.dataset.pay; render(); }));
  m.querySelectorAll('[data-rc]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); const p = minePays.find((x) => x.id === a.dataset.rc); receipt(mine.find((r) => r.id === p.request_id), p); }));
  m.querySelectorAll('[data-doc]').forEach((i) => (i.onchange = async () => { const f = i.files[0]; if (!f) return; lock(true); try { await upload(f, i.dataset.doc, 'doc'); toast(A('أُرسل المستند إلى الوكالة', 'Document envoyé')); } catch (e) { toast(errMsg(e)); } lock(false); }));
  m.querySelectorAll('[data-cancel]').forEach((b) => (b.onclick = async () => {
    if (!confirm(A('إلغاء هذا الطلب؟', 'Annuler cette demande ?'))) return;
    const { error } = await sb.rpc('ag_cancel_request', { p_id: b.dataset.cancel });
    if (error) return toast(errMsg(error));
    await refresh(); render();
  }));
  const ps = $('#ps');
  if (ps) {
    $('#pc').onclick = () => { sel = null; render(); };
    ps.onclick = async () => {
      const amount = +$('#pa').value; if (!(amount > 0)) return toast(A('أدخل المبلغ', 'Montant requis'));
      const f = $('#pp').files[0]; if (!f && $('#pm').value.indexOf(A('نقداً', 'Espèces')) < 0) return toast(A('أرفق صورة الإيصال', 'Joignez le reçu'));
      lock(true);
      try {
        const proof = f ? await upload(f, sel, 'pay') : null;
        const { error } = await sb.from('ag_payments').insert({ request_id: sel, amount, method: $('#pm').value, proof_path: proof });
        if (error) throw error;
        toast(A('أُرسل إثبات الدفع، وسيؤكده المحاسب', 'Preuve envoyée, la comptabilité va vérifier'));
        sel = null; await refresh();
      } catch (e) { toast(errMsg(e)); }
      lock(false); render();
    };
  }
  const f = sel || focusId; focusId = null;
  if (f) { const c = document.getElementById('r-' + f); if (c) { c.scrollIntoView({ block: 'center' }); if (!sel) { c.style.boxShadow = '0 0 0 3px var(--blue)'; setTimeout(() => (c.style.boxShadow = ''), 2500); } } }
}
const payForm = (r) => `<div style="margin-top:10px"><div class="hr"></div><h3>${A('الدفع', 'Paiement')}</h3><p class="mut">${A('حوّل المبلغ عبر بنكيلي أو السداد أو مصرفي إلى رقم الوكالة', 'Envoyez le montant via Bankily, Sedad ou Masrvi au numéro de l’agence')} <b class="ltr">${esc(CFG.wa.replace(/^222/, ''))}</b>${A('، ثم أرسل صورة الإيصال هنا.', ', puis la photo du reçu ici.')}</p>
 <label for="pa">${A('المبلغ (أوقية)', 'Montant (MRU)')}</label><input id="pa" type="number" min="0" value="${esc(r.quote && (r.quote.deposit || r.quote.price) || '')}">
 <label for="pm">${A('طريقة الدفع', 'Moyen de paiement')}</label><select id="pm"><option>Bankily</option><option>Sedad</option><option>Masrvi</option><option>${A('نقداً في الوكالة', 'Espèces à l’agence')}</option></select>
 <label for="pp">${A('صورة الإيصال', 'Photo du reçu')}</label><input id="pp" type="file" accept="image/*,application/pdf">
 <p style="margin-top:10px;display:flex;gap:6px"><button class="btn" id="ps" style="flex:1">${A('أرسل إثبات الدفع', 'Envoyer la preuve')}</button><button class="btn ghost" id="pc">${A('إلغاء', 'Annuler')}</button></p></div>`;
function timeline(r) {
  const h = (r.history || []); if (h.length < 2) return '';
  return `<details style="margin-top:6px"><summary class="mut" style="cursor:pointer">${A('سجل الطلب', 'Historique')}</summary>${h.map((x) => `<div class="mut" style="font-size:12.5px">• ${esc(stName(x.s))} — ${dt(x.at, true)}</div>`).join('')}</details>`;
}
function receipt(r, p) {
  const w = window.open('', '_blank'); if (!w) return toast(A('اسمح بالنوافذ المنبثقة', 'Autorisez les pop-ups'));
  const html = `<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${recNo(p)}</title><style>body{font-family:"IBM Plex Sans Arabic",Tahoma,Arial,sans-serif;max-width:560px;margin:30px auto;color:#14286e;padding:0 12px}.b{border:2px solid #14286e;border-radius:12px;padding:20px}.h{display:flex;align-items:center;gap:12px}.h img{height:56px}h1{font-size:19px;margin:0}.r{display:flex;justify-content:space-between;gap:10px;border-bottom:1px dashed #ccc;padding:7px 0}.m{color:#666;font-size:13px}button{margin-top:14px;padding:8px 18px}@media print{button{display:none}}</style></head><body><div class="b"><div class="h"><img src="${location.href.replace(/[^/]*$/, '')}../logo.png" alt=""><div><h1>وكالة رحلتي — Rihlaty Agency</h1><div class="m">نواكشوط · ${esc(CFG.phones)}</div></div></div><h2 style="font-size:17px">إيصال دفع · Reçu de paiement</h2>
  <div class="r"><span>رقم الإيصال · N°</span><b>${recNo(p)}</b></div><div class="r"><span>التاريخ · Date</span><span>${new Date(p.confirmed_at || p.created_at).toLocaleString('fr-FR')}</span></div><div class="r"><span>العميل · Client</span><span>${esc(r.customer_name)} — ${esc(r.customer_phone)}</span></div><div class="r"><span>الخدمة · Service</span><span>${esc(typeName(r.type))} (${esc(r.ref)})</span></div><div class="r"><span>طريقة الدفع · Moyen</span><span>${esc(p.method)}</span></div><div class="r"><span>المبلغ · Montant</span><b>${fmt(p.amount)} MRU</b></div></div><button onclick="print()">طباعة / Imprimer</button></body></html>`;
  w.document.write(html); w.document.close();
}
function acctView(m) {
  const conf = minePays.filter((p) => p.status === 'confirmed').reduce((a, p) => a + +p.amount, 0);
  m.innerHTML = `<div class="card"><label for="nm" style="margin-top:0">${A('الاسم الكامل', 'Nom complet')}</label><div class="row"><input id="nm" value="${esc(me.name)}" autocomplete="name"><button class="btn ghost" id="sv" style="flex:0 0 auto">${A('حفظ', 'Enregistrer')}</button></div><div class="mut ltr" style="margin-top:8px;text-align:end">📞 +${esc(me.phone)}</div></div>
  <div class="pts"><small>${A('نقاط رحلتي', 'Points Rihlaty')}</small><b>${fmt(Math.floor(conf / 1000))}</b><small>${A('نقطة لكل 1000 أوقية مدفوعة، تُستبدل بخصم على رحلتك القادمة.', '1 point par 1000 MRU payés, échangeable contre une remise.')}</small></div>
  <div class="card"><h3>${A('المساعدة والدعم', 'Aide et support')}</h3><p class="mut">${A('وكالة رحلتي للسفر والسياحة — نواكشوط', 'Agence Rihlaty — Nouakchott')}<br>📞 <span class="ltr">${esc(CFG.phones)}</span></p>
  <p style="margin-top:8px;display:flex;gap:6px"><a class="btn wa sm" href="${waLink('')}" target="_blank" rel="noopener">WhatsApp</a> <a class="btn ghost sm" href="tel:+${CFG.wa}">${A('اتصال', 'Appeler')}</a></p></div>
  <p class="center"><button class="btn ghost sm" id="out">${A('خروج', 'Déconnexion')}</button></p>`;
  $('#out').onclick = logout;
  $('#sv').onclick = async () => { const n = val('nm'); if (!n) return; const { error } = await sb.auth.updateUser({ data: { full_name: n } }); if (error) return toast(errMsg(error)); me.name = n; toast(A('تم الحفظ', 'Enregistré')); };
}

function loginView(m) {
  if (staffLogin) {
    m.innerHTML = `<div class="card"><h2>${A('دخول موظفي الوكالة', 'Connexion de l’équipe')}</h2><p class="mut">${A('بنفس البريد والرقم السري لتطبيق الحسابات.', 'Mêmes identifiants que l’application de comptabilité.')}</p>
    <label for="em">${A('البريد الإلكتروني', 'E-mail')}</label><input id="em" type="email" class="ltr" autocomplete="username">
    <label for="pw">${A('الرقم السري', 'Mot de passe')}</label><input id="pw" type="password" class="ltr" autocomplete="current-password">
    <p style="margin-top:12px"><button class="btn full" id="go">${A('دخول', 'Se connecter')}</button></p>
    <p class="center" style="margin-top:8px"><button class="btn ghost sm" id="cl">${A('دخول العملاء برقم الهاتف', 'Connexion client par téléphone')}</button></p></div>`;
    $('#cl').onclick = () => { staffLogin = false; render(); };
    $('#go').onclick = async () => {
      lock(true);
      const { error } = await sb.auth.signInWithPassword({ email: val('em').toLowerCase(), password: $('#pw').value });
      lock(false);
      if (error) return toast(A('البريد أو الرقم السري غير صحيح', 'Identifiants incorrects'));
      staffLogin = false; await afterAuth();
    };
    return;
  }
  m.innerHTML = `<div class="card"><h2>${A('تسجيل الدخول', 'Connexion')}</h2><p class="mut">${A('نرسل لك رمزاً من 6 أرقام على واتساب.', 'Nous vous envoyons un code à 6 chiffres sur WhatsApp.')}</p>
  <label for="nm">${A('الاسم الكامل', 'Nom complet')}</label><input id="nm" autocomplete="name" value="${esc(otpName)}" ${otpStep ? 'disabled' : ''}>
  <label for="ph">${A('رقم الهاتف (واتساب)', 'Numéro WhatsApp')}</label><input id="ph" inputmode="tel" class="ltr" placeholder="+222 ..." autocomplete="tel" value="${esc(otpPhone)}" ${otpStep ? 'disabled' : ''}>
  ${otpStep ? '' : `<label class="mut" style="display:flex;gap:8px;align-items:flex-start;font-weight:400"><input type="checkbox" id="cons" style="margin-top:4px"><span>${A('أوافق على أن تستخدم وكالة رحلتي اسمي ورقم هاتفي ومستنداتي لمعالجة طلباتي فقط، ولا تُشارك إلا مع الجهات اللازمة (شركات الطيران، القنصليات، الفنادق). يمكنني طلب حذف بياناتي في أي وقت.', 'J’accepte que l’agence Rihlaty utilise mon nom, mon téléphone et mes documents uniquement pour traiter mes demandes, partagés seulement avec les organismes nécessaires. Je peux demander leur suppression à tout moment.')}</span></label>`}
  ${otpStep ? `<label for="cd">${A('رمز التحقق', 'Code de vérification')}</label><input id="cd" inputmode="numeric" autocomplete="one-time-code" maxlength="6" class="ltr" style="letter-spacing:6px;text-align:center;font-size:20px">` : ''}
  <p style="margin-top:12px"><button class="btn full" id="go">${otpStep ? A('دخول', 'Se connecter') : A('أرسل الرمز على واتساب', 'Recevoir le code WhatsApp')}</button></p>
  ${otpStep ? `<p class="center" style="margin-top:8px"><button class="btn ghost sm" id="chg">${A('تغيير الرقم', 'Changer de numéro')}</button></p>` : ''}
  <div id="fb"></div></div>
  <p class="center"><button class="btn ghost sm" id="st">${A('دخول موظفي الوكالة', 'Espace équipe')}</button></p>`;
  $('#st').onclick = () => { staffLogin = true; render(); };
  if (otpStep) { $('#chg').onclick = () => { otpStep = 0; render(); }; $('#cd').focus(); }
  $('#go').onclick = async () => {
    if (!otpStep) {
      otpName = val('nm'); otpPhone = val('ph');
      if (!otpName || otpPhone.replace(/\D/g, '').length < 8) return toast(A('أدخل الاسم ورقم هاتف صحيح', 'Entrez le nom et un numéro valide'));
      if (!$('#cons').checked) return toast(A('يجب الموافقة على استخدام البيانات', 'Veuillez accepter les conditions'));
      lock(true); const j = await callOtp({ action: 'send', phone: otpPhone }).catch(() => ({ error: 'network' })); lock(false);
      if (j.ok) { otpStep = 1; render(); return toast(A('أرسلنا الرمز إلى واتساب', 'Code envoyé sur WhatsApp')); }
      if (j.error === 'wa_not_configured' || j.error === 'wa_failed') {
        $('#fb').innerHTML = `<div class="note" style="margin-top:12px">${A('الدخول برقم الهاتف غير متاح مؤقتاً. أرسل طلبك مباشرة عبر واتساب وسيتولاه فريق الوكالة.', 'La connexion par téléphone est momentanément indisponible. Envoyez votre demande sur WhatsApp.')}<p style="margin-top:8px"><a class="btn wa sm" target="_blank" rel="noopener" href="${waLink(A('السلام عليكم، أنا ', 'Bonjour, je suis ') + otpName + A('، أريد ', ', je souhaite '))}">WhatsApp</a></p></div>`;
        return;
      }
      return toast(j.error === 'wait' ? A('انتظر دقيقة قبل طلب رمز جديد', 'Attendez une minute') : j.error === 'too_many' ? A('محاولات كثيرة، حاول غداً أو تواصل معنا', 'Trop de tentatives') : j.error === 'bad_phone' ? A('رقم الهاتف غير صحيح', 'Numéro invalide') : errMsg(j.error));
    }
    const code = val('cd').replace(/\D/g, ''); if (code.length !== 6) return toast(A('الرمز 6 أرقام', 'Le code a 6 chiffres'));
    lock(true);
    const j = await callOtp({ action: 'verify', phone: otpPhone, code, name: otpName }).catch(() => ({ error: 'network' }));
    if (!j.ok) { lock(false); return toast(j.error === 'bad_code' ? A('الرمز غير صحيح', 'Code incorrect') : j.error === 'expired' ? A('انتهت صلاحية الرمز، اطلب رمزاً جديداً', 'Code expiré') : j.error === 'too_many' ? A('محاولات كثيرة، اطلب رمزاً جديداً', 'Trop de tentatives') : errMsg(j.error)); }
    const { error } = await sb.auth.verifyOtp({ token_hash: j.token_hash, type: 'email' });
    lock(false);
    if (error) return toast(errMsg(error));
    const u = (await sb.auth.getUser()).data.user;
    if (u && otpName && (u.user_metadata || {}).full_name !== otpName) await sb.auth.updateUser({ data: { full_name: otpName } });
    otpStep = 0; if (TAB === 'login') TAB = 'home';
    await afterAuth();
    toast(A('أهلاً بك', 'Bienvenue'));
  };
}

/* ---------- الموظفون ---------- */
function dashView(m) {
  const paid = S.pays.filter((p) => p.status === 'confirmed').reduce((s, p) => s + +p.amount, 0);
  const pendPay = S.pays.filter((p) => p.status === 'pending').length;
  const F = [['all', A('الكل', 'Tout')], ['open', A('مفتوحة', 'Ouvertes')], ['ticket', typeName('ticket')], ['umrah', typeName('umrah')], ['hajj', typeName('hajj')], ['visa', typeName('visa')], ['hotel', typeName('hotel')], ['esim', 'eSIM'], ['bus', typeName('bus')], ['new', stName('new')], ['doc', stName('doc')], ['pay', stName('pay')], ['cancel', stName('cancel')]];
  const q = (val('sq') || '').toLowerCase();
  const list = S.reqs.filter((r) => (filter === 'all' || r.type === filter || r.status === filter || (filter === 'open' && !['done', 'cancel'].includes(r.status))) && (!q || [r.ref, r.customer_name, r.customer_phone].join(' ').toLowerCase().includes(q)));
  m.innerHTML = `<div class="hrow"><h2>${A('لوحة الطلبات', 'Tableau des demandes')}</h2><div class="sp"></div><button class="btn ghost sm" id="rf">↻</button></div>
  <div class="kpis"><div class="kpi"><b>${fmt(S.reqs.filter((r) => r.status === 'new').length)}</b>${A('طلبات جديدة', 'Nouvelles')}</div><div class="kpi"><b>${fmt(S.reqs.filter((r) => !['done', 'cancel'].includes(r.status)).length)}</b>${A('مفتوحة', 'Ouvertes')}</div><div class="kpi"><b>${fmt(pendPay)}</b>${A('دفعات بانتظار التأكيد', 'Paiements à vérifier')}</div><div class="kpi"><b>${fmt(paid)}</b>${A('دفعات مؤكدة (أوقية)', 'Encaissé (MRU)')}</div></div>
  <input id="sq" placeholder="${A('بحث بالاسم أو الهاتف أو رقم الطلب', 'Rechercher nom, téléphone, n°')}" value="${esc(q)}" style="margin-bottom:8px">
  <div class="filters">${F.map(([k, v]) => `<button data-f="${k}" class="${filter === k ? 'on' : ''}">${esc(v)}</button>`).join('')}</div>
  <div class="grid2">${list.map((r) => staffCard(r)).join('') || `<div class="card empty">${A('لا توجد طلبات.', 'Aucune demande.')}</div>`}</div>`;
  $('#rf').onclick = async () => { await loadStaff(); render(); };
  $('#sq').oninput = () => { clearTimeout($('#sq')._t); $('#sq')._t = setTimeout(() => { const pos = $('#sq').selectionStart; render(); $('#sq').focus(); $('#sq').setSelectionRange(pos, pos); }, 250); };
  m.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => { filter = b.dataset.f; render(); }));
  m.querySelectorAll('[data-ed]').forEach((b) => (b.onclick = () => { sel = b.dataset.ed; render(); }));
  if (sel) bindStaffEdit();
}
function staffCard(r) {
  const n = S.notes[r.id] || {};
  const phone = String(r.customer_phone || '').replace(/\D/g, '');
  return `<div class="card" id="r-${esc(r.id)}" style="${sel === r.id ? 'grid-column:1/-1' : ''}"><div class="hrow"><h3>${TYPES[r.type] ? TYPES[r.type][0] : ''} ${esc(typeName(r.type))} · ${esc(r.customer_name)}</h3><div class="sp"></div>${stTag(r.status)}</div>
  <div class="mut">${reqSummary(r)}</div>
  <div class="mut"><span class="ltr">📞 +${esc(phone)}</span> · <span class="ltr">${esc(r.ref)}</span> · ${dt(r.created_at)}${n.assigned ? ' · 👤 ' + esc(n.assigned) : ''}</div>
  ${(r.data || {}).notes ? `<div class="mut">📝 ${esc(r.data.notes)}</div>` : ''}
  ${r.traveler && r.traveler.name ? `<div class="mut">🧳 ${A('المسافر', 'Voyageur')}: ${esc(r.traveler.name)} <span class="ltr">${esc(r.traveler.phone || '')}</span></div>` : ''}
  ${quoteHTML(r.quote)}
  ${sel === r.id ? staffEdit(r) : `<p style="margin-top:8px;display:flex;gap:6px"><button class="btn ghost sm" data-ed="${esc(r.id)}">${A('فتح ومعالجة', 'Ouvrir')}</button> <a class="btn wa sm" target="_blank" rel="noopener" href="${waLink(A('السلام عليكم ', 'Bonjour ') + r.customer_name + A('، بخصوص طلبكم ', ', concernant votre demande ') + r.ref, phone)}">WhatsApp</a></p>`}</div>`;
}
function staffEdit(r) {
  const n = S.notes[r.id] || {}; const q = r.quote || {}; const d = r.data || {};
  const raw = Object.entries(d).filter(([k, v]) => !['notes', 'docs', 'consent'].includes(k) && v !== '' && v != null).map(([k, v]) => `<div class="mut" style="font-size:12.5px"><b>${esc(FIELD[k] ? A(FIELD[k][0], FIELD[k][1]) : k)}</b>: ${esc(k === 'room' ? room(v) : typeof v === 'object' ? JSON.stringify(v) : v)}</div>`).join('');
  return `<div class="hr"></div>${raw}
  ${r.type === 'visa' ? `<div class="mut" style="margin-top:6px">${(d.docs || []).map((x) => (x.ok ? '✅ ' : '✖ ') + esc(x.d)).join('<br>')}</div>` : ''}
  <div class="files" id="files"><span class="mut">${A('ملفات العميل…', 'Fichiers…')}</span></div>
  <div class="card" style="background:var(--sky);border:0;margin-top:10px"><h3>${A('عرض السعر والتأكيد للعميل', 'Devis / confirmation au client')}</h3>
   <div class="row"><div><label for="cfp">${A('السعر النهائي (أوقية)', 'Prix final (MRU)')}</label><input id="cfp" type="number" min="0" value="${esc(q.price || '')}"></div><div><label for="cfd">${A('العربون', 'Acompte')}</label><input id="cfd" type="number" min="0" value="${esc(q.deposit || '')}"></div></div>
   <div class="row"><div><label for="cfl">${A('مهلة الدفع', 'Délai de paiement')}</label><input id="cfl" value="${esc(q.deadline || '')}" placeholder="${A('مثلاً: 48 ساعة', 'ex. 48 h')}"></div><div><label for="cfn">PNR</label><input id="cfn" class="ltr" value="${esc(q.pnr || '')}"></div></div>
   ${r.type === 'ticket' ? `<label for="cff">${A('رقم الرحلة (للتتبع)', 'N° de vol (suivi)')}</label><input id="cff" class="ltr" placeholder="AT 510" value="${esc(q.flight || '')}">` : ''}
   <label for="cfi">${A('تفاصيل يراها العميل', 'Détails visibles par le client')}</label><textarea id="cfi">${esc(q.info || '')}</textarea></div>
  <div class="row"><div><label for="est">${A('الحالة', 'Statut')}</label><select id="est">${Object.keys(STATUS).map((s) => `<option value="${s}" ${s === r.status ? 'selected' : ''}>${esc(stName(s))}</option>`).join('')}</select></div>
  <div><label for="eas">${A('المسؤول', 'Responsable')}</label><input id="eas" value="${esc(n.assigned || '')}" placeholder="${A('اسم الموظف', 'Nom')}"></div></div>
  <label for="erq">${A('اطلب مستنداً أو رسالة للعميل', 'Demander un document / message au client')}</label><input id="erq" value="${esc(r.doc_request || '')}" placeholder="${A('مثلاً: صورة شخصية بخلفية بيضاء', 'ex. photo fond blanc')}">
  <label for="eno">${A('ملاحظة داخلية (لا يراها العميل)', 'Note interne (invisible au client)')}</label><textarea id="eno">${esc(n.note || '')}</textarea>
  <div class="tl">${(r.history || []).map((h) => `<div>${dt(h.at, true)} – ${esc(stName(h.s))}</div>`).join('')}</div>
  <p style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap"><button class="btn sm" id="es">${A('حفظ', 'Enregistrer')}</button> <button class="btn ghost sm" id="ec">${A('إغلاق', 'Fermer')}</button>
  <a class="btn wa sm" target="_blank" rel="noopener" href="${waLink(A('السلام عليكم ', 'Bonjour ') + r.customer_name + A('، بخصوص طلبكم ', ', concernant votre demande ') + r.ref, String(r.customer_phone).replace(/\D/g, ''))}">WhatsApp</a></p>`;
}
async function bindStaffEdit() {
  const r = S.reqs.find((x) => x.id === sel); if (!r) return;
  $('#ec').onclick = () => { sel = null; render(); };
  $('#es').onclick = async () => {
    const price = +$('#cfp').value || 0;
    const quote = price ? { price, deposit: +$('#cfd').value || 0, deadline: val('cfl'), pnr: val('cfn'), flight: $('#cff') ? val('cff') : (r.quote || {}).flight || '', info: val('cfi') } : (val('cfi') ? { info: val('cfi') } : null);
    let status = $('#est').value;
    if (price && !(r.quote && r.quote.price) && ['new', 'proc', 'doc'].includes(status)) status = 'pay';
    lock(true);
    const [a, b] = await Promise.all([
      sb.from('ag_requests').update({ status, quote, doc_request: val('erq') || null }).eq('id', r.id),
      sb.from('ag_notes').upsert({ request_id: r.id, assigned: val('eas'), note: $('#eno').value, updated_at: new Date().toISOString() })
    ]);
    lock(false);
    if (a.error || b.error) return toast(errMsg(a.error || b.error));
    toast(A('تم الحفظ، ويرى العميل التحديث في «طلباتي»', 'Enregistré'));
    sel = null; await loadStaff(); render();
  };
  const files = await listFiles(r.user_id, r.id);
  const box = $('#files'); if (!box) return;
  box.innerHTML = files.length ? `<b class="mut">${A('ملفات العميل', 'Fichiers du client')}:</b> ` + files.map((p, i) => `<a href="#" data-f="${esc(p)}">📎 ${p.includes('/pay-') ? A('إيصال', 'Reçu') : A('مستند', 'Document')} ${i + 1}</a>`).join('') : `<span class="mut">${A('لا توجد ملفات مرفوعة', 'Aucun fichier')}</span>`;
  box.querySelectorAll('[data-f]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); openFile(a.dataset.f); }));
}
function paysView(m) {
  const rows = S.pays.slice().sort((a, b) => (a.status === 'pending' ? -1 : 0) - (b.status === 'pending' ? -1 : 0));
  m.innerHTML = `<div class="hrow"><h2>${A('الدفعات', 'Paiements')}</h2><div class="sp"></div><button class="btn ghost sm" id="rf">↻</button></div><p class="mut" style="margin-bottom:10px">${A('تحقق من وصول المبلغ في بنكيلي أو السداد قبل التأكيد. عند التأكيد يظهر للعميل إيصال رسمي.', 'Vérifiez la réception avant de confirmer ; le client reçoit alors un reçu.')}</p>
  <div class="grid2">${rows.map((p) => { const r = S.reqs.find((x) => x.id === p.request_id) || {}; return `<div class="card"><div class="hrow"><b>${fmt(p.amount)} MRU</b><div class="sp"></div><span class="tag ${p.status === 'confirmed' ? 'st-ok' : p.status === 'rejected' ? 'st-cancel' : 'st-pay'}">${p.status === 'confirmed' ? '✅ ' + A('مؤكدة', 'Confirmé') : p.status === 'rejected' ? '✖ ' + A('مرفوضة', 'Refusé') : '⏳ ' + A('بانتظار التحقق', 'À vérifier')}</span></div>
   <div class="mut">${esc(r.customer_name || '')} · ${esc(typeName(r.type))} · <span class="ltr">${esc(r.ref || '')}</span></div><div class="mut">${esc(p.method)} · ${dt(p.created_at, true)}${p.confirmed_by ? ' · ' + esc(p.confirmed_by) : ''}</div>
   <p style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">${p.proof_path ? `<button class="btn ghost sm" data-proof="${esc(p.proof_path)}">🧾 ${A('صورة الإيصال', 'Voir le reçu')}</button>` : ''}
   ${p.status === 'pending' ? `<button class="btn sm" data-cp="${esc(p.id)}">${A('تأكيد الدفعة', 'Confirmer')}</button><button class="btn red sm" data-rj="${esc(p.id)}">${A('رفض', 'Refuser')}</button>` : ''}</p></div>`; }).join('') || `<div class="card empty">${A('لا توجد دفعات.', 'Aucun paiement.')}</div>`}</div>`;
  $('#rf').onclick = async () => { await loadStaff(); render(); };
  m.querySelectorAll('[data-proof]').forEach((b) => (b.onclick = () => openFile(b.dataset.proof)));
  const setStatus = async (id, status) => {
    const p = S.pays.find((x) => x.id === id); const r = S.reqs.find((x) => x.id === p.request_id);
    lock(true);
    const { error } = await sb.from('ag_payments').update({ status, confirmed_at: status === 'confirmed' ? new Date().toISOString() : null, confirmed_by: me.name || me.email }).eq('id', id);
    if (!error && status === 'confirmed' && r && ['new', 'proc', 'pay', 'doc'].includes(r.status)) await sb.from('ag_requests').update({ status: 'ok' }).eq('id', r.id);
    lock(false);
    if (error) return toast(errMsg(error));
    await loadStaff(); render();
  };
  m.querySelectorAll('[data-cp]').forEach((b) => (b.onclick = () => setStatus(b.dataset.cp, 'confirmed')));
  m.querySelectorAll('[data-rj]').forEach((b) => (b.onclick = () => { if (confirm(A('رفض هذه الدفعة؟', 'Refuser ce paiement ?'))) setStatus(b.dataset.rj, 'rejected'); }));
}
function progsView(m) {
  if (editProg) return progForm(m, editProg);
  m.innerHTML = `<div class="hrow"><h2>${A('برامج العمرة والحج', 'Programmes Omra et Hajj')}</h2><div class="sp"></div><button class="btn sm" id="np">+ ${A('برنامج جديد', 'Nouveau')}</button></div>
  <p class="mut" style="margin-bottom:10px">${A('لا يرى العملاء إلا البرامج المنشورة.', 'Seuls les programmes publiés sont visibles.')}</p>
  <div class="grid2">${programs.map((p) => `<div class="card"><div class="hrow"><h3>${esc(p.title)}</h3><div class="sp"></div><span class="tag">${esc(typeName(p.kind))}</span> ${p.published ? `<span class="tag st-ok">${A('منشور', 'Publié')}</span>` : `<span class="tag st-done">${A('مسودة', 'Brouillon')}</span>`}</div>
   <div class="mut">${esc(p.dates)} · ${A('المقاعد', 'Places')}: ${fmt(p.seats_left)}/${fmt(p.seats_total)}</div><p style="margin-top:8px"><button class="btn ghost sm" data-ep="${esc(p.id)}">${A('تعديل', 'Modifier')}</button></p></div>`).join('') || `<div class="card empty">${A('لا توجد برامج بعد.', 'Aucun programme.')}</div>`}</div>`;
  $('#np').onclick = () => { editProg = { _new: true, kind: 'umrah', title: '', dates: '', hotel_m: '', dist_m: 0, hotel_md: '', dist_md: 0, prices: {}, seats_total: 30, seats_left: 30, days: [], incl: '', excl: '', published: false }; render(); };
  m.querySelectorAll('[data-ep]').forEach((b) => (b.onclick = () => { editProg = programs.find((x) => x.id === b.dataset.ep); render(); }));
}
function progForm(m, p) {
  const pr = p.prices || {};
  m.innerHTML = `<div class="card" style="max-width:640px;margin:auto"><h2>${p._new ? A('برنامج جديد', 'Nouveau programme') : A('تعديل البرنامج', 'Modifier le programme')}</h2>
  <div class="row"><div><label for="fk">${A('النوع', 'Type')}</label><select id="fk"><option value="umrah" ${p.kind === 'umrah' ? 'selected' : ''}>${esc(typeName('umrah'))}</option><option value="hajj" ${p.kind === 'hajj' ? 'selected' : ''}>${esc(typeName('hajj'))}</option></select></div><div><label for="f1">${A('العنوان', 'Titre')}</label><input id="f1" value="${esc(p.title)}"></div></div>
  <label for="f2">${A('التواريخ', 'Dates')}</label><input id="f2" value="${esc(p.dates)}" placeholder="${A('مثلاً: 10 – 19 يناير 2027', 'ex. 10 – 19 janvier 2027')}">
  <div class="row"><div><label for="f3">${A('فندق مكة', 'Hôtel La Mecque')}</label><input id="f3" value="${esc(p.hotel_m)}"></div><div><label for="f4">${A('دقائق من الحرم', 'Minutes du Haram')}</label><input id="f4" type="number" min="0" value="${esc(p.dist_m)}"></div></div>
  <div class="row"><div><label for="f5">${A('فندق المدينة', 'Hôtel Médine')}</label><input id="f5" value="${esc(p.hotel_md)}"></div><div><label for="f6">${A('دقائق من المسجد النبوي', 'Minutes de la mosquée')}</label><input id="f6" type="number" min="0" value="${esc(p.dist_md)}"></div></div>
  <div class="row"><div><label for="q1">${esc(room('quad'))} MRU</label><input id="q1" type="number" min="0" value="${esc(pr.quad || '')}"></div><div><label for="q2">${esc(room('triple'))}</label><input id="q2" type="number" min="0" value="${esc(pr.triple || '')}"></div><div><label for="q3">${esc(room('double'))}</label><input id="q3" type="number" min="0" value="${esc(pr.double || '')}"></div></div>
  <div class="row"><div><label for="f7">${A('المقاعد المتبقية', 'Places restantes')}</label><input id="f7" type="number" min="0" value="${esc(p.seats_left)}"></div><div><label for="f8">${A('إجمالي المقاعد', 'Total places')}</label><input id="f8" type="number" min="0" value="${esc(p.seats_total)}"></div></div>
  <label for="f9">${A('البرنامج يوماً بيوم (سطر لكل يوم)', 'Programme (une ligne par jour)')}</label><textarea id="f9" style="min-height:140px">${esc((p.days || []).join('\n'))}</textarea>
  <label for="fa">${A('يشمل', 'Inclus')}</label><input id="fa" value="${esc(p.incl)}"><label for="fb">${A('لا يشمل', 'Non inclus')}</label><input id="fb" value="${esc(p.excl)}">
  <label class="mut" style="font-weight:400"><input type="checkbox" id="fc" ${p.published ? 'checked' : ''}> ${A('منشور للعملاء', 'Publié pour les clients')}</label>
  <p style="margin-top:12px;display:flex;gap:6px;flex-wrap:wrap"><button class="btn" id="fs">${A('حفظ', 'Enregistrer')}</button> <button class="btn ghost" id="fx">${A('إلغاء', 'Annuler')}</button> ${p._new ? '' : `<button class="btn red" id="fd">${A('حذف', 'Supprimer')}</button>`}</p></div>`;
  $('#fx').onclick = () => { editProg = null; render(); };
  const del = $('#fd'); if (del) del.onclick = async () => { if (!confirm(A('حذف هذا البرنامج؟ تبقى الحجوزات المرتبطة به.', 'Supprimer ce programme ?'))) return; const { error } = await sb.from('ag_programs').delete().eq('id', p.id); if (error) return toast(errMsg(error)); editProg = null; await loadPrograms(); render(); };
  $('#fs').onclick = async () => {
    const row = { kind: $('#fk').value, title: val('f1'), dates: val('f2'), hotel_m: val('f3'), dist_m: +val('f4') || 0, hotel_md: val('f5'), dist_md: +val('f6') || 0,
      prices: { quad: +val('q1') || 0, triple: +val('q2') || 0, double: +val('q3') || 0 }, seats_left: +val('f7') || 0, seats_total: +val('f8') || 0,
      days: $('#f9').value.split('\n').map((s) => s.trim()).filter(Boolean), incl: val('fa'), excl: val('fb'), published: $('#fc').checked, updated_at: new Date().toISOString() };
    if (!row.title) return toast(A('أدخل العنوان', 'Titre requis'));
    if (row.seats_left > row.seats_total) return toast(A('المقاعد المتبقية أكبر من الإجمالي', 'Places restantes > total'));
    lock(true);
    const { error } = p._new ? await sb.from('ag_programs').insert(row) : await sb.from('ag_programs').update(row).eq('id', p.id);
    lock(false);
    if (error) return toast(errMsg(error));
    editProg = null; toast(A('تم الحفظ', 'Enregistré')); await loadPrograms(); render();
  };
}

/* ---------- تشغيل ---------- */
$('#lang').onclick = () => { L = L === 'ar' ? 'fr' : 'ar'; localStorage.setItem('rihlaty_lang', L); render(); };
$('#mode').onclick = async () => { MODE = MODE === 'client' ? 'staff' : 'client'; TAB = MODE === 'client' ? 'home' : 'dash'; sel = null; editProg = null; await refresh(); render(); scrollTo(0, 0); };
$('#brand').onclick = () => go(MODE === 'client' ? 'home' : 'dash');
setInterval(async () => { if (document.hidden || busy || sel || editProg || !session) return; await refresh(); if (!sel && !editProg) render(); }, 45000);
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
afterAuth().catch(() => render());
