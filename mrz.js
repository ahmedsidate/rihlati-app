/* رحلتي — قراءة صفحة بيانات جواز السفر (السطران المرمّزان MRZ بصيغة TD3) داخل المتصفح.
   التعرّف على النص بمكتبة Tesseract.js ونموذج مدرَّب على خط OCR-B (كلاهما Apache-2.0) المحفوظين في vendor/ocr، ويُحمَّلان عند أول استعمال فقط.
   يُحدَّد مكان السطرين في الصورة بأي ميل أو اتجاه، ثم يُعدَّل الميل وتُكبَّر المنطقة قبل القراءة،
   ثم تُصحَّح الحروف المتشابهة بالاعتماد على أرقام التحقق المطبوعة في الجواز. لا تخرج الصورة من الجهاز. */
(function () {
  'use strict';
  var OCR_DIR = 'vendor/ocr/', OCR_LANG = 'ocrb_int';
  var worker = null, workerP = null, libP = null;

  /* ---------- أرقام التحقق والتصحيح ---------- */
  function cv(c) { if (c === '<') return 0; var n = c.charCodeAt(0); if (n >= 48 && n <= 57) return n - 48; if (n >= 65 && n <= 90) return n - 55; return -1; }
  function check(s) { var w = [7, 3, 1], t = 0; for (var i = 0; i < s.length; i++) { var v = cv(s[i]); if (v < 0) return -1; t += v * w[i % 3]; } return t % 10; }
  var TO_D = { O: '0', Q: '0', D: '0', U: '0', I: '1', L: '1', T: '1', Z: '2', S: '5', B: '8', G: '6', A: '4' };
  var TO_A = { '0': 'O', '1': 'I', '2': 'Z', '5': 'S', '8': 'B', '6': 'G', '4': 'A' };
  function digits(s) { return s.split('').map(function (c) { return TO_D[c] || c; }).join(''); }
  function alpha(s) { return s.split('').map(function (c) { return TO_A[c] || c; }).join(''); }
  function ok(field, cd) { var d = digits(cd); return /^\d$/.test(d) && check(field) === +d; }
  // كل البدائل الممكنة لرقم الجواز التي تطابق رقم التحقق. التبديل بين الصفر وما يشبهه (O وD وQ وU) شائع جداً في القراءة،
  // أما غيره (مثل 8↔B و5↔S) فلا نسمح بأكثر من تغييرين منه، حتى لا نختلق رقماً يطابق المجموع بالصدفة
  var AMB = { O: '0', '0': 'O', I: '1', '1': 'I', S: '5', '5': 'S', B: '8', '8': 'B', Z: '2', '2': 'Z', G: '6', '6': 'G', D: '0', Q: '0', U: '0', L: '1', T: '1', A: '4', '4': 'A' };
  function isZero(a, b) { return (a === '0' && /[ODQU]/.test(b)) || (b === '0' && /[ODQU]/.test(a)); }
  function docCands(raw, cd, zeroOnly) {
    var pos = []; for (var i = 0; i < raw.length; i++) if (AMB[raw[i]] && (!zeroOnly || isZero(raw[i], AMB[raw[i]]))) pos.push(i);
    pos = pos.slice(0, 11);
    var out = [];
    for (var m = 0; m < (1 << pos.length); m++) {
      var a = raw.split(''), ch = 0, z = 0;
      for (var j = 0; j < pos.length; j++) if (m & (1 << j)) { var to = AMB[a[pos[j]]]; if (isZero(a[pos[j]], to)) z++; else ch++; a[pos[j]] = to; }
      if (ch > 2) continue;
      var s = a.join(''); if (ok(s, cd)) out.push({ v: s, ch: ch, z: z });
    }
    // عند تساوي رقم التحقق نفضّل الصفر على الحروف الشبيهة به لأنها نادرة في أرقام الجوازات
    out.forEach(function (c) { c.r = c.ch * 3 + 2 * (c.v.match(/[ODQU]/g) || []).length; });
    return out.sort(function (x, y) { return x.r - y.r; });
  }
  // تصحيح التاريخ: إن لم يطابق رقم التحقق جرّب تغيير خانة واحدة بالأرقام المتشابهة شكلاً
  var DCONF = { '0': '869', '1': '74', '2': '73', '3': '8592', '4': '19', '5': '6389', '6': '5803', '7': '12', '8': '369052', '9': '80534' };
  function validDate(s) { var mm = +s.slice(2, 4), dd = +s.slice(4, 6); return /^\d{6}$/.test(s) && mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31; }
  function dateCands(raw, cd) {
    var out = [];
    if (validDate(raw) && ok(raw, cd)) out.push({ v: raw, ch: 0 });
    if (!/^\d{6}$/.test(raw)) return out;
    for (var i = 0; i < 6; i++) {
      var alt = DCONF[raw[i]] || '';
      for (var j = 0; j < alt.length; j++) { var s = raw.slice(0, i) + alt[j] + raw.slice(i + 1); if (validDate(s) && ok(s, cd)) out.push({ v: s, ch: 1 }); }
    }
    return out;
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
    var cd = l2[9], dCd = l2[19], eCd = l2[27], cmp = digits(l2[43]);
    var docRaw = l2.slice(0, 9), dobRaw = digits(l2.slice(13, 19)), expRaw = digits(l2.slice(21, 27));
    var nat = alpha(l2.slice(10, 13));
    var sex = l2[20] === 'M' || l2[20] === 'F' ? l2[20] : (l2[20] === 'H' || l2[20] === 'N' ? 'M' : (l2[20] === 'E' || l2[20] === 'P' ? 'F' : ''));
    var opt = l2.slice(28, 43), optB = /^[<KCL]+$/.test(opt.slice(0, 14)) ? '<<<<<<<<<<<<<<' + (l2[42] === '<' ? '<' : digits(l2[42])) : null;
    var dc = ok(docRaw, cd) ? docCands(docRaw, cd, true) : docCands(docRaw, cd), bc = dateCands(dobRaw, dCd), ec = dateCands(expRaw, eCd);
    // حقل طابق رقم تحققه كما قُرئ لا نغيّره من أجل الرقم المركّب
    if (bc.length && bc[0].ch === 0) bc = [bc[0]];
    if (ec.length && ec[0].ch === 0) ec = [ec[0]];
    // رقم التحقق المركّب (آخر خانة) يغطي رقم الجواز والتاريخين معاً: نستعمله لتأكيد أي تصحيح
    var best = null;
    if (/^\d$/.test(cmp)) {
      var dl = dc.length ? dc : [{ v: docRaw, ch: 9 }], bl = bc.length ? bc : [{ v: dobRaw, ch: 9 }], el = ec.length ? ec : [{ v: expRaw, ch: 9 }];
      var opts = [opt].concat(optB ? [optB] : []);
      for (var a = 0; a < dl.length && a < 60; a++) for (var b = 0; b < bl.length; b++) for (var c = 0; c < el.length; c++) for (var o = 0; o < opts.length; o++) {
        var s = dl[a].v + digits(cd) + bl[b].v + digits(dCd) + el[c].v + digits(eCd) + opts[o];
        if (check(s) === +cmp) { var ch = (dl[a].r != null ? dl[a].r : dl[a].ch) + bl[b].ch + el[c].ch; if (!best || ch < best.ch) best = { d: dl[a], b: bl[b], e: el[c], ch: ch }; }
      }
    }
    var comp = !!best && best.d.ch < 9 && best.b.ch < 9 && best.e.ch < 9;
    var doc, dob, exp;
    if (comp) { doc = best.d; dob = best.b; exp = best.e; }
    else {
      // بلا تأكيد من الرقم المركّب: لا نقبل إلا ما طابق رقم تحققه دون تغيير، أو بأقل تغيير مع تحذير
      var d0 = dc.filter(function (c) { return c.ch === 0; })[0];
      doc = d0 || { v: dc.length ? dc[0].v : docRaw, ch: 9 };
      dob = bc.length && bc[0].ch === 0 ? bc[0] : { v: dobRaw, ch: 9 };
      exp = ec.length && ec[0].ch === 0 ? ec[0] : { v: expRaw, ch: 9 };
    }
    var pOk = doc.ch < 9, bOk = dob.ch < 9, eOk = exp.ch < 9;
    // كل تصحيح يقلّل الثقة قليلاً، فتُفضَّل قراءة سليمة على قراءة احتاجت تصحيحات لتطابق
    var fixes = (pOk ? doc.ch : 0) + (bOk ? dob.ch : 0) + (eOk ? exp.ch : 0);
    var score = (pOk ? 1 : 0) + (bOk ? 1 : 0) + (eOk ? 1 : 0) + (comp ? 1 : 0) - 0.3 * fixes;
    return { passport: doc.v.replace(/<+$/, ''), passportOk: pOk, nationality: nat.replace(/</g, ''), birthDate: ymd(dob.v, 'birth'), birthOk: bOk, expiry: ymd(exp.v, 'exp'), expiryOk: eOk, sex: sex, compositeOk: comp, score: score };
  }
  function parseL1(l1) {
    var issuer = alpha(l1.slice(2, 5)).replace(/</g, '');
    var names = alpha(l1.slice(5));
    // الحشو « < » في آخر السطر قد يُقرأ K أو C أو L: احذف الذيل إن كان أغلبه « < » وحروفه منفردة
    var mt = names.match(/<[<KCLE]*$/);
    if (mt) { var t = mt[0], lt = (t.match(/</g) || []).length; if (t.length >= 3 && lt >= t.length * 0.6 && !/[KCLE]{2}/.test(t)) names = names.slice(0, names.length - t.length); }
    names = names.replace(/<+$/, '');
    var parts = names.split('<<');
    var surname = (parts[0] || '').replace(/</g, ' ').trim();
    var gv = parts.slice(1).join('<').split('<').filter(Boolean);
    while (gv.length > 1 && /^[SKCLE]{1,2}$/.test(gv[gv.length - 1])) gv.pop();
    var given = gv.join(' ');
    return { issuer: issuer, surname: surname, given: given };
  }
  function parseText(text) {
    var lines = String(text || '').split(/\n+/).map(cleanLine).filter(function (l) { return l.length >= 30; });
    var best = null;
    for (var i = 0; i < lines.length; i++) {
      // قد يضيف التعرّف حرفاً أو حرفين زائدين في أول السطر: جرّب الإزاحات
      for (var sh = 0; sh <= 2 && lines[i].length - sh >= 30; sh++) {
        var l2 = fit(lines[i].slice(sh));
        if (!/^[A-Z0-9<]{9}/.test(l2)) continue;
        var r = parseL2(l2);
        if (/^P[A-Z<][A-Z<]{3}/.test(l2) && l2.indexOf('<<') > 0 && r.score <= 1) r.score = -1; // يشبه السطر الأول
        if (sh) r.score -= 0.5 * sh;
        if (!best || r.score > best.score) { best = r; best._i = i; }
      }
    }
    if (!best) return null;
    var l1 = null;
    for (var k = best._i - 1; k >= 0; k--) { if (/^P/.test(lines[k]) || lines[k].indexOf('<<') > 0) { l1 = lines[k]; break; } }
    if (!l1) for (var k2 = 0; k2 < lines.length; k2++) if (k2 !== best._i && /^P[A-Z<]/.test(lines[k2])) { l1 = lines[k2]; break; }
    if (l1) { var pi = l1.search(/P[A-Z<][A-Z<]{3}/); if (pi > 0 && pi <= 3) l1 = l1.slice(pi); l1 = fit(l1); }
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
      return Tesseract.createWorker(OCR_LANG, 1, {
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
  function gray(cv) {
    var o = cv.getContext('2d'), d = o.getImageData(0, 0, cv.width, cv.height), p = d.data, i, g, h = new Array(256).fill(0), n = p.length / 4;
    for (i = 0; i < p.length; i += 4) { g = (p[i] * 299 + p[i + 1] * 587 + p[i + 2] * 114) / 1000 | 0; p[i] = g; h[g]++; }
    // مدّ التباين مع تجاهل 1% من الأطراف (الانعكاسات والظلال)
    var lo = 0, hi = 255, acc = 0; while (lo < 254 && (acc += h[lo]) < n * 0.01) lo++; acc = 0; while (hi > lo + 1 && (acc += h[hi]) < n * 0.01) hi--;
    var span = Math.max(1, hi - lo);
    for (i = 0; i < p.length; i += 4) { g = (p[i] - lo) * 255 / span; g = g < 0 ? 0 : g > 255 ? 255 : g; p[i] = p[i + 1] = p[i + 2] = g; }
    o.putImageData(d, 0, 0); return cv;
  }
  // الصورة كاملة مدوّرة بزاوية من مضاعفات 90 (بدقة تصل إلى 2600 بكسل)
  function rotated(img, rot) {
    var W = img.naturalWidth, H = img.naturalHeight, sc = Math.min(1, 2600 / Math.max(W, H));
    var w = Math.round(W * sc), h = Math.round(H * sc), side = rot % 180 !== 0;
    var c = document.createElement('canvas'); c.width = side ? h : w; c.height = side ? w : h;
    var x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
    x.translate(c.width / 2, c.height / 2); x.rotate(rot * Math.PI / 180); x.drawImage(img, -w / 2, -h / 2, w, h);
    return c;
  }
  // الجزء السفلي من الصورة المدوّرة، مكبّراً
  function band(rc, part) {
    var top = Math.round(rc.height * (1 - part)), oh = rc.height - top;
    var out = document.createElement('canvas'), k = Math.max(0.6, Math.min(2.5, 1800 / rc.width));
    out.width = Math.round(rc.width * k); out.height = Math.round(oh * k);
    var o = out.getContext('2d'); o.imageSmoothingQuality = 'high';
    o.drawImage(rc, 0, top, rc.width, oh, 0, 0, out.width, out.height);
    return gray(out);
  }
  // تحديد مكان السطرين: مناطق كثيفة الحواف، طويلة ورفيعة (بأي ميل، حتى لو كان الجواز مقلوباً أو جانبياً)
  function locate(src) {
    var sc = Math.min(1, 1000 / Math.max(src.width, src.height)), W = Math.round(src.width * sc), H = Math.round(src.height * sc);
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var o = c.getContext('2d'); o.drawImage(src, 0, 0, W, H);
    var p = o.getImageData(0, 0, W, H).data, g = new Float32Array(W * H), i, x, y;
    for (i = 0; i < W * H; i++) g[i] = (p[i * 4] * 299 + p[i * 4 + 1] * 587 + p[i * 4 + 2] * 114) / 1000;
    var e = new Float32Array(W * H), GX = new Float32Array(W * H), GY = new Float32Array(W * H);
    for (y = 1; y < H - 1; y++) for (x = 1; x < W - 1; x++) { i = y * W + x; GX[i] = Math.abs(g[i + 1] - g[i - 1]); GY[i] = Math.abs(g[i + W] - g[i - W]); e[i] = Math.min(90, GX[i] + GY[i]); }
    var I = new Float64Array((W + 1) * (H + 1));
    for (y = 0; y < H; y++) { var rs = 0; for (x = 0; x < W; x++) { rs += e[y * W + x]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + rs; } }
    function box(kx, ky) {
      var m = new Float32Array(W * H), hx = kx >> 1, hy = ky >> 1;
      for (y = 0; y < H; y++) { var y0 = Math.max(0, y - hy), y1 = Math.min(H, y + hy + 1);
        for (x = 0; x < W; x++) { var x0 = Math.max(0, x - hx), x1 = Math.min(W, x + hx + 1);
          m[y * W + x] = (I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0]) / ((x1 - x0) * (y1 - y0)); } }
      return m;
    }
    function otsu(m) {
      var mx = 0; for (i = 0; i < m.length; i++) if (m[i] > mx) mx = m[i];
      var h = new Float64Array(256), n = m.length; for (i = 0; i < n; i++) h[Math.min(255, m[i] * 255 / (mx || 1) | 0)]++;
      var sum = 0; for (i = 0; i < 256; i++) sum += i * h[i];
      var sb = 0, wb = 0, best = 0, th = 128; for (i = 0; i < 256; i++) { wb += h[i]; if (!wb) continue; var wf = n - wb; if (!wf) break; sb += i * h[i]; var mb = sb / wb, mf = (sum - sb) / wf, v = wb * wf * (mb - mf) * (mb - mf); if (v > best) { best = v; th = i; } }
      return th * (mx || 1) / 255;
    }
    var out = [], L = Math.max(W, H), k = Math.max(9, Math.round(L * 0.022));
    [[k, 3], [3, k]].forEach(function (kk) {
      var m = box(kk[0], kk[1]), t = otsu(m), lab = new Int32Array(W * H), q = new Int32Array(W * H), id = 0;
      for (var s0 = 0; s0 < W * H; s0++) {
        if (lab[s0] || m[s0] <= t) continue;
        id++; var qh = 0, qt = 0; q[qt++] = s0; lab[s0] = id;
        var n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, gx = 0, gy = 0;
        while (qh < qt) {
          var v = q[qh++], vx = v % W, vy = (v - vx) / W; n++; gx += GX[v]; gy += GY[v]; sx += vx; sy += vy; sxx += vx * vx; syy += vy * vy; sxy += vx * vy;
          if (vx > 0 && !lab[v - 1] && m[v - 1] > t) { lab[v - 1] = id; q[qt++] = v - 1; }
          if (vx < W - 1 && !lab[v + 1] && m[v + 1] > t) { lab[v + 1] = id; q[qt++] = v + 1; }
          if (vy > 0 && !lab[v - W] && m[v - W] > t) { lab[v - W] = id; q[qt++] = v - W; }
          if (vy < H - 1 && !lab[v + W] && m[v + W] > t) { lab[v + W] = id; q[qt++] = v + W; }
        }
        if (n < 150) continue;
        var mx_ = sx / n, my = sy / n, cxx = sxx / n - mx_ * mx_, cyy = syy / n - my * my, cxy = sxy / n - mx_ * my;
        var tr = cxx + cyy, dt = Math.sqrt(Math.max(0, (cxx - cyy) * (cxx - cyy) / 4 + cxy * cxy)), l1 = tr / 2 + dt, l2 = Math.max(0.01, tr / 2 - dt);
        var len = Math.sqrt(12 * l1), th = Math.sqrt(12 * l2), ang = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
        if (len < L * 0.22 || len / th < 5 || len / th > 90 || th < L * 0.008) continue;
        // سطر الكتابة فيه تدرّجات على امتداده (حواف الحروف) لا عبره فقط كحافة الصفحة أو الإطار
        var cs = Math.abs(Math.cos(ang)), sn = Math.abs(Math.sin(ang)), along = gx * cs + gy * sn, cross = gx * sn + gy * cs;
        if (along < cross * 0.55) continue;
        out.push({ cx: mx_ / sc, cy: my / sc, len: len / sc, th: th / sc, ang: ang, ratio: len / th, sc: len * Math.min(1, len / th / 10) });
      }
    });
    out.sort(function (a, b) { return b.sc - a.sc; });
    var res = [];
    out.forEach(function (c) { if (res.length < 3 && !res.some(function (r) { return Math.hypot(r.cx - c.cx, r.cy - c.cy) < r.th * 2 && Math.abs(Math.sin(r.ang - c.ang)) < 0.2; })) res.push(c); });
    return res;
  }
  // اقتطاع منطقة السطرين بعد تعديل الميل، وتكبيرها لارتفاع حروف مناسب للقراءة
  function cropMrz(src, cand, flip) {
    var two = cand.ratio < 16, lineH = two ? cand.th / 2.6 : cand.th * 0.8;
    var bw = cand.len * 1.1 + lineH * 2, bh = two ? cand.th + lineH * 1.6 : lineH * 7;
    var k = Math.max(0.5, Math.min(4, 44 / Math.max(6, lineH)));
    if (bw * k > 2600) k = 2600 / bw;
    var out = document.createElement('canvas'); out.width = Math.round(bw * k); out.height = Math.round(bh * k);
    var o = out.getContext('2d'); o.imageSmoothingQuality = 'high'; o.fillStyle = '#fff'; o.fillRect(0, 0, out.width, out.height);
    o.translate(out.width / 2, out.height / 2); o.scale(k, k); o.rotate(-cand.ang + (flip ? Math.PI : 0)); o.translate(-cand.cx, -cand.cy);
    o.drawImage(src, 0, 0);
    return gray(out);
  }
  function readFile(file, onStatus) {
    return Promise.all([getWorker(onStatus), loadImage(file)]).then(function (a) {
      var w = a[0], img = a[1];
      var portrait = img.naturalHeight > img.naturalWidth * 1.1;
      var best = null, n = 0, RC = {};
      function rc(r) { return RC[r] || (RC[r] = rotated(img, r)); }
      function done() { return best && best.score >= 3.95; }
      function take(p) { if (p && (!best || p.score > best.score || (p.score === best.score && !best.surname && p.surname))) best = p; }
      function rec(cv) { return w.recognize(cv).then(function (r) { take(parseText(r.data && r.data.text)); }); }
      // 1) سريع: الجزء السفلي من الصورة بالاتجاه الأرجح
      // 2) تحديد مكان السطرين في الصورة (بأي ميل) ثم تعديله وتكبيره، بالاتجاهين
      // 3) احتياط: الجزء السفلي بالاتجاهات الأخرى
      var steps = [function () { return rec(band(rc(portrait ? 270 : 0), portrait ? 0.45 : 0.38)); }];
      steps.push(function () {
        locate(rc(0)).slice(0, 2).forEach(function (c, j) {
          steps.splice(n + j * 2, 0, function () { return rec(cropMrz(rc(0), c, false)); }, function () { return rec(cropMrz(rc(0), c, true)); });
        });
        return Promise.resolve();
      });
      (portrait ? [[90, 0.45], [0, 0.35], [180, 0.35]] : [[180, 0.38], [0, 0.65], [90, 0.45], [270, 0.45]]).forEach(function (t) {
        steps.push(function () { return rec(band(rc(t[0]), t[1])); });
      });
      function next() {
        if (done() || n >= steps.length) return best;
        var f = steps[n++];
        onStatus && onStatus('جارٍ قراءة الجواز…');
        return f().then(next);
      }
      return Promise.resolve().then(next);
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

  window.RHPassport = { open: open, parseText: parseText, check: check, read: readFile };
})();
