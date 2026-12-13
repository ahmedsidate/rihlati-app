/* رحلتي — قراءة صفحة بيانات جواز السفر (السطران المرمّزان MRZ بصيغة TD3) داخل المتصفح.
   التعرّف على النص بمكتبة Tesseract.js (Apache-2.0) المحفوظة في vendor/ocr وتُحمَّل عند أول استعمال فقط،
   ثم تُصحَّح الحروف المتشابهة بالاعتماد على أرقام التحقق المطبوعة في الجواز. لا تخرج الصورة من الجهاز. */
(function () {
  'use strict';
  var OCR_DIR = 'vendor/ocr/';
  var worker = null, workerP = null, libP = null;

  /* ---------- أرقام التحقق والتصحيح ---------- */
  function cv(c) { if (c === '<') return 0; var n = c.charCodeAt(0); if (n >= 48 && n <= 57) return n - 48; if (n >= 65 && n <= 90) return n - 55; return -1; }
  function check(s) { var w = [7, 3, 1], t = 0; for (var i = 0; i < s.length; i++) { var v = cv(s[i]); if (v < 0) return -1; t += v * w[i % 3]; } return t % 10; }
  var TO_D = { O: '0', Q: '0', D: '0', U: '0', I: '1', L: '1', T: '1', Z: '2', S: '5', B: '8', G: '6', A: '4' };
  var TO_A = { '0': 'O', '1': 'I', '2': 'Z', '5': 'S', '8': 'B', '6': 'G', '4': 'A' };
  function digits(s) { return s.split('').map(function (c) { return TO_D[c] || c; }).join(''); }
  function alpha(s) { return s.split('').map(function (c) { return TO_A[c] || c; }).join(''); }
  function ok(field, cd) { var d = digits(cd); return /^\d$/.test(d) && check(field) === +d; }
  // رقم الجواز حروف وأرقام: جرّب بدائل الحروف الملتبسة حتى يطابق رقم التحقق
  function fixDocNo(raw, cd) {
    if (ok(raw, cd)) return { v: raw, ok: true };
    var amb = { O: '0', '0': 'O', I: '1', '1': 'I', S: '5', '5': 'S', B: '8', '8': 'B', Z: '2', '2': 'Z', G: '6', '6': 'G', D: '0', Q: '0' };
    var pos = []; for (var i = 0; i < raw.length; i++) if (amb[raw[i]]) pos.push(i);
    pos = pos.slice(0, 10);
    for (var m = 1; m < (1 << pos.length); m++) {
      var a = raw.split('');
      for (var j = 0; j < pos.length; j++) if (m & (1 << j)) a[pos[j]] = amb[a[pos[j]]];
      var s = a.join(''); if (ok(s, cd)) return { v: s, ok: true };
    }
    return { v: raw, ok: false };
  }
  function ymd(s, kind) {
    if (!/^\d{6}$/.test(s)) return '';
    var yy = +s.slice(0, 2), mm = +s.slice(2, 4), dd = +s.slice(4, 6);
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return '';
    var now = new Date().getFullYear() % 100;
    var y = kind === 'birth' ? (yy > now ? 1900 + yy : 2000 + yy) : (yy >= 70 ? 1900 + yy : 2000 + yy);
    return y + '-' + s.slice(2, 4) + '-' + s.slice(4, 6);
  }

  /* ---------- تحليل السطرين ---------- */
  function cleanLine(l) {
    return l.toUpperCase().replace(/[«‹＜]/g, '<').replace(/\s+/g, '').replace(/[^A-Z0-9<]/g, '');
  }
  function fit(l) { return l.length >= 44 ? l.slice(0, 44) : l + '<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<'.slice(0, 44 - l.length); }
  function parseL2(l2) {
    var no = fixDocNo(l2.slice(0, 9), l2[9]);
    var nat = alpha(l2.slice(10, 13));
    var dobRaw = digits(l2.slice(13, 19)), dobOk = ok(dobRaw, l2[19]);
    var sex = l2[20] === 'M' || l2[20] === 'F' ? l2[20] : (l2[20] === 'H' || l2[20] === 'N' ? 'M' : (l2[20] === 'E' || l2[20] === 'P' ? 'F' : ''));
    var expRaw = digits(l2.slice(21, 27)), expOk = ok(expRaw, l2[27]);
    var score = (no.ok ? 1 : 0) + (dobOk ? 1 : 0) + (expOk ? 1 : 0);
    return { passport: no.v.replace(/<+$/, ''), passportOk: no.ok, nationality: nat.replace(/</g, ''), birthDate: ymd(dobRaw, 'birth'), birthOk: dobOk, expiry: ymd(expRaw, 'exp'), expiryOk: expOk, sex: sex, score: score };
  }
  function parseL1(l1) {
    var issuer = alpha(l1.slice(2, 5)).replace(/</g, '');
    var names = alpha(l1.slice(5));
    // الحشو « < » في آخر السطر قد يُقرأ K أو C: احذف التسلسل الأخير الذي يبدأ بـ < ولا يحوي غيرها
    names = names.replace(/<[<KC]{2,}$/, '').replace(/<+$/, '');
    var parts = names.split('<<');
    var surname = (parts[0] || '').replace(/</g, ' ').trim();
    var gv = parts.slice(1).join('<').split('<').filter(Boolean);
    // حشو مقروء خطأً في آخر الأسماء (مثل S أو SS أو KC): احذف المقاطع القصيرة المكوّنة من حروف الحشو الشائعة
    while (gv.length > 1 && /^[SKCE]{1,3}$/.test(gv[gv.length - 1])) gv.pop();
    var given = gv.join(' ');
    return { issuer: issuer, surname: surname, given: given };
  }
  function parseText(text) {
    var lines = String(text || '').split(/\n+/).map(cleanLine).filter(function (l) { return l.length >= 30; });
    var best = null;
    for (var i = 0; i < lines.length; i++) {
      var l2 = fit(lines[i]);
      if (!/^[A-Z0-9<]{9}/.test(l2)) continue;
      var r = parseL2(l2);
      if (/^P[A-Z<][A-Z<]{3}/.test(l2) && l2.indexOf('<<') > 0 && r.score === 0) r.score = -1; // يشبه السطر الأول
      if (!best || r.score > best.score) { best = r; best._i = i; }
    }
    if (!best) return null;
    var l1 = null;
    for (var k = best._i - 1; k >= 0; k--) { if (/^P/.test(lines[k]) || lines[k].indexOf('<<') > 0) { l1 = fit(lines[k]); break; } }
    if (!l1) for (var k2 = 0; k2 < lines.length; k2++) if (k2 !== best._i && /^P[A-Z<]/.test(lines[k2])) { l1 = fit(lines[k2]); break; }
    var n = l1 ? parseL1(l1) : { issuer: '', surname: '', given: '' };
    delete best._i;
    best.issuer = n.issuer; best.surname = n.surname; best.given = n.given;
    best.fullName = (n.given + ' ' + n.surname).trim();
    return best;
  }

  /* ---------- التعرّف على النص ---------- */
  function abs(p) { return new URL(p, location.href).href; }
  function loadLib() {
    if (window.Tesseract) return Promise.resolve();
    if (libP) return libP;
    libP = new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = OCR_DIR + 'tesseract.min.js';
      s.onload = res; s.onerror = function () { libP = null; rej(new Error('ocr_load')); };
      document.head.appendChild(s);
    });
    return libP;
  }
  function getWorker(onStatus) {
    if (worker) return Promise.resolve(worker);
    if (workerP) return workerP;
    workerP = loadLib().then(function () {
      onStatus && onStatus('تحميل أداة القراءة (أول مرة فقط)…');
      return Tesseract.createWorker('eng', 1, {
        workerPath: abs(OCR_DIR + 'worker.min.js'), corePath: abs(OCR_DIR + 'core'), langPath: abs(OCR_DIR + 'lang'), gzip: true
      }, { load_system_dawg: '0', load_freq_dawg: '0' });
    }).then(function (w) {
      return w.setParameters({ tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<', tessedit_pageseg_mode: '6', preserve_interword_spaces: '0' }).then(function () { worker = w; return w; });
    }).catch(function (e) { workerP = null; throw e; });
    return workerP;
  }
  function loadImage(file) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () { res(img); setTimeout(function () { URL.revokeObjectURL(url); }, 1000); };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error('bad_image')); };
      img.src = url;
    });
  }
  // يرسم الصورة مدوّرة بزاوية ثم يقتطع الجزء السفلي (منطقة MRZ) ويحسّن التباين
  function region(img, rot, part) {
    var W = img.naturalWidth, H = img.naturalHeight, sc = Math.min(1, 2000 / Math.max(W, H));
    var w = Math.round(W * sc), h = Math.round(H * sc), side = rot % 180 !== 0;
    var c = document.createElement('canvas'); c.width = side ? h : w; c.height = side ? w : h;
    var x = c.getContext('2d');
    x.translate(c.width / 2, c.height / 2); x.rotate(rot * Math.PI / 180); x.drawImage(img, -w / 2, -h / 2, w, h);
    var top = Math.round(c.height * (1 - part)), oh = c.height - top;
    var out = document.createElement('canvas'), k = Math.max(1, Math.min(2.2, 1600 / c.width));
    out.width = Math.round(c.width * k); out.height = Math.round(oh * k);
    var o = out.getContext('2d'); o.imageSmoothingQuality = 'high';
    o.drawImage(c, 0, top, c.width, oh, 0, 0, out.width, out.height);
    var d = o.getImageData(0, 0, out.width, out.height), p = d.data, mn = 255, mx = 0, i, g;
    for (i = 0; i < p.length; i += 4) { g = (p[i] * 299 + p[i + 1] * 587 + p[i + 2] * 114) / 1000; p[i] = g; if (g < mn) mn = g; if (g > mx) mx = g; }
    var span = Math.max(1, mx - mn);
    for (i = 0; i < p.length; i += 4) { g = (p[i] - mn) * 255 / span; p[i] = p[i + 1] = p[i + 2] = g; }
    o.putImageData(d, 0, 0);
    return out;
  }
  function readFile(file, onStatus) {
    return Promise.all([getWorker(onStatus), loadImage(file)]).then(function (a) {
      var w = a[0], img = a[1];
      var portrait = img.naturalHeight > img.naturalWidth * 1.1;
      var tries = portrait ? [[270, 0.45], [90, 0.45], [0, 0.35], [180, 0.35]] : [[0, 0.35], [180, 0.35], [0, 0.6]];
      var best = null, n = 0;
      function next() {
        if (n >= tries.length || (best && best.score === 3)) return best;
        var t = tries[n++];
        onStatus && onStatus('جارٍ قراءة الجواز… (' + n + '/' + tries.length + ')');
        return w.recognize(region(img, t[0], t[1])).then(function (r) {
          var p = parseText(r.data && r.data.text);
          if (p && (!best || p.score > best.score || (p.score === best.score && !best.surname && p.surname))) best = p;
          return next();
        });
      }
      return next();
    });
  }

  /* ---------- الواجهة ---------- */
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var CSS = '.ppx{position:fixed;inset:0;z-index:90;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center}'
    + '.ppx>div{background:var(--surface,#fff);color:var(--ink,#111);width:100%;max-width:560px;max-height:92vh;overflow:auto;border-radius:18px 18px 0 0;padding:18px 18px calc(18px + env(safe-area-inset-bottom,0px))}'
    + '@media(min-width:700px){.ppx{align-items:center}.ppx>div{border-radius:18px}}'
    + '.ppx h2{font-size:19px;margin:0 0 4px}.ppx p{color:var(--muted,#666);font-size:14px;margin:4px 0}'
    + '.ppx .acts{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}.ppx .acts>*{flex:1;min-width:140px;text-align:center}'
    + '.ppx table{width:100%;border-collapse:collapse;margin-top:10px;font-size:14px}.ppx td{padding:7px 4px;border-bottom:1px solid var(--line,#ddd)}.ppx td:first-child{color:var(--muted,#666);width:38%}'
    + '.ppx .ok{color:#1b7f4c}.ppx .bad{color:#b3261e}.ppx .st{margin-top:12px;font-weight:600}.ppx textarea{width:100%;font-family:monospace;direction:ltr;min-height:64px;margin-top:6px}'
    + '.ppx .spin{display:inline-block;width:16px;height:16px;border:2px solid var(--line,#ccc);border-top-color:var(--brand,#0B5A61);border-radius:50%;animation:ppsp .8s linear infinite;vertical-align:middle;margin-inline-end:6px}@keyframes ppsp{to{transform:rotate(360deg)}}';

  function open(onFill) {
    if (!document.getElementById('ppx-css')) { var st = document.createElement('style'); st.id = 'ppx-css'; st.textContent = CSS; document.head.appendChild(st); }
    var ov = document.createElement('div'); ov.className = 'ppx'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = '<div><h2>📷 قراءة جواز السفر</h2>'
      + '<p>صوّر <b>صفحة البيانات</b> كاملة بإضاءة جيدة ودون انعكاس، بحيث يظهر السطران أسفلها (‎P&lt;MRT…‎) واضحين.</p>'
      + '<div class="acts"><label class="btn pri">📷 تصوير الجواز<input type="file" accept="image/*" capture="environment" hidden data-pp="cam"></label>'
      + '<label class="btn">🖼 اختيار صورة<input type="file" accept="image/*" hidden data-pp="file"></label></div>'
      + '<details style="margin-top:10px"><summary style="cursor:pointer;color:var(--muted,#666);font-size:14px">أو اكتب السطرين يدوياً</summary><textarea data-pp="txt" placeholder="P<MRT...\n0123456789MRT..." spellcheck="false" autocapitalize="characters"></textarea><button type="button" class="btn" data-pp="parse" style="margin-top:6px">قراءة السطرين</button></details>'
      + '<div class="st" data-pp="st" aria-live="polite"></div><div data-pp="res"></div>'
      + '<div class="acts"><button type="button" class="btn" data-pp="close">إغلاق</button></div></div>';
    document.body.appendChild(ov);
    var q = function (k) { return ov.querySelector('[data-pp="' + k + '"]'); };
    function close() { document.removeEventListener('keydown', onKey, true); ov.remove(); }
    function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); close(); } }
    document.addEventListener('keydown', onKey, true);
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    q('close').onclick = close;
    function status(t, spin) { q('st').innerHTML = (spin ? '<span class="spin"></span>' : '') + esc(t); }
    function show(r) {
      if (!r || !r.passport) { status('لم أستطع قراءة السطرين. أعد التصوير أقرب وبإضاءة أفضل، أو اكتبهما يدوياً.'); q('res').innerHTML = ''; return; }
      var mark = function (b) { return b ? ' <span class="ok">✓</span>' : ' <span class="bad">⚠ تحقق منه</span>'; };
      var all = r.passportOk && r.birthOk && r.expiryOk;
      status(all ? 'تمت القراءة وطابقت أرقام التحقق في الجواز ✓' : 'تمت القراءة، لكن بعض الحقول لم تطابق رقم التحقق — راجعها بعد التعبئة.');
      q('res').innerHTML = '<table>'
        + '<tr><td>الاسم (لاتيني)</td><td dir="ltr">' + esc(r.fullName || '—') + '</td></tr>'
        + '<tr><td>رقم الجواز</td><td dir="ltr">' + esc(r.passport) + mark(r.passportOk) + '</td></tr>'
        + '<tr><td>تاريخ الميلاد</td><td dir="ltr">' + esc(r.birthDate || '—') + mark(r.birthOk) + '</td></tr>'
        + '<tr><td>انتهاء الجواز</td><td dir="ltr">' + esc(r.expiry || '—') + mark(r.expiryOk) + '</td></tr>'
        + '<tr><td>الجنس</td><td>' + (r.sex === 'M' ? 'ذكر' : r.sex === 'F' ? 'أنثى' : '—') + '</td></tr>'
        + '<tr><td>الجنسية / بلد الإصدار</td><td dir="ltr">' + esc(r.nationality || '—') + (r.issuer && r.issuer !== r.nationality ? ' / ' + esc(r.issuer) : '') + '</td></tr></table>'
        + '<div class="acts"><button type="button" class="btn pri" data-pp="fill">تعبئة الحقول</button></div>';
      q('fill').onclick = function () { close(); onFill(r); };
    }
    function run(file) {
      if (!file) return;
      q('res').innerHTML = ''; status('جارٍ التحضير…', true);
      readFile(file, function (t) { status(t, true); }).then(show, function (e) {
        status(e && e.message === 'ocr_load' ? 'تعذّر تحميل أداة القراءة. افتح التطبيق مرة مع الإنترنت لتُحفظ على الجهاز.' : 'تعذّرت قراءة الصورة، جرّب صورة أخرى.');
      });
    }
    q('cam').onchange = function () { run(this.files[0]); this.value = ''; };
    q('file').onchange = function () { run(this.files[0]); this.value = ''; };
    q('parse').onclick = function () { show(parseText(q('txt').value)); };
  }

  window.RHPassport = { open: open, parseText: parseText, check: check };
})();
