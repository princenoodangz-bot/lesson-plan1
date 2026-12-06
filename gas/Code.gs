// ระบบสร้างแผนการสอน - Apps Script backend (ข้อมูลเก็บในชีตนี้, ไฟล์/ภาพใหญ่เก็บในแท็บ "ภาพ")
var CH = 45000, NJ = 5;
var OWNER = 'me';
var TS_TABLES = {app_settings:1,core_contents:1,course_structures:1,curriculum_books:1,curriculum_structures:1,lesson_plans:1,openai_wallet:1,school_structures:1};
var DEF = {
  api_keys:{provider:'gemini',enabled:true,priority:100,daily_limit:250,used_today:0},
  app_settings:{ai_model:'gemini-3.7-flash',deputy_name:'',director_name:'',show_deputy:true},
  core_contents:{content:''},
  course_structure_rows:{hours:0,indicator_codes:[],kind:'unit',score_weight:0},
  course_structures:{semester_count:2},
  curriculum_books:{data:{},title:'เล่มหลักสูตรสถานศึกษา'},
  curriculum_structures:{content:{}},
  lesson_plans:{hours:1,indicator_codes:[],sections:{},status:'draft'},
  openai_wallet:{currency:'THB',images:0,per_image_usd:0.063,thb_rate:35,topup_usd:0},
  reference_docs:{data:{},kind:'competency'},
  school_structures:{data:{}},
  units:{content:{},hours:1,indicator_codes:[],score_weight:0},
  user_standards:{description:''}
};

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index').setTitle('ระบบสร้างแผนการสอน')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}
function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }
function sheet_(t) {
  if (!/^[a-z_]+$/.test(t)) throw new Error('ชื่อตารางไม่ถูกต้อง');
  var s = ss_().getSheetByName(t);
  if (!s) {
    s = ss_().insertSheet(t);
    s.getRange(1, 1, 1, 2 + NJ).setValues([['id', 'updated'].concat(['j1', 'j2', 'j3', 'j4', 'j5'])]).setFontWeight('bold');
    s.setFrozenRows(1);
    var d = ss_().getSheetByName('Sheet1') || ss_().getSheetByName('ชีต1');
    if (d && ss_().getSheets().length > 1) ss_().deleteSheet(d);
  }
  return s;
}
function blobs_() {
  var s = ss_().getSheetByName('ภาพ');
  if (!s) { s = ss_().insertSheet('ภาพ'); s.getRange(1, 1, 1, 3).setValues([['รหัสภาพ', 'ลำดับ', 'ข้อมูล']]).setFontWeight('bold'); }
  return s;
}
function digest_(str) { return Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, str, Utilities.Charset.UTF_8).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join(''); }
// ---- big strings (data: images) live in the "ภาพ" sheet
function packBlobs_(obj) {
  var found = {};
  var j = JSON.stringify(obj, function (k, v) {
    if (typeof v === 'string' && v.length > 20000 && (v.indexOf('data:') === 0 || k === 'text')) { var id = digest_(v); found[id] = v; return 'blob:' + id; }
    return v;
  });
  var ids = Object.keys(found);
  if (ids.length) {
    var bs = blobs_(), n = bs.getLastRow(), have = {};
    if (n >= 2) bs.getRange(2, 1, n - 1, 1).getValues().forEach(function (r) { have[r[0]] = 1; });
    var add = [];
    ids.forEach(function (id) { if (have[id]) return; var v = found[id]; for (var i = 0, p = 0; p < v.length; i++, p += CH) add.push([id, i, v.substr(p, CH)]); });
    if (add.length) bs.getRange(bs.getLastRow() + 1, 1, add.length, 3).setValues(add);
  }
  return j;
}
function unpackBlobs_(rows) {
  var need = {}, any = false;
  var re = /"blob:([0-9a-f]{32})"/g;
  rows.forEach(function (r) { var m; re.lastIndex = 0; while ((m = re.exec(r.j))) { need[m[1]] = []; any = true; } });
  if (!any) return;
  var bs = blobs_(), n = bs.getLastRow();
  if (n >= 2) bs.getRange(2, 1, n - 1, 3).getValues().forEach(function (r) { if (need[r[0]]) need[r[0]][r[1]] = r[2]; });
  rows.forEach(function (r) { r.j = r.j.replace(re, function (m, id) { return JSON.stringify((need[id] || []).join('')); }); });
}
function all_(t) {
  var s = sheet_(t), n = s.getLastRow();
  if (n < 2) return [];
  var v = s.getRange(2, 1, n - 1, 2 + NJ).getValues(), raw = [];
  for (var i = 0; i < v.length; i++) if (v[i][0]) raw.push({ id: v[i][0], j: v[i].slice(2).join('') });
  unpackBlobs_(raw);
  var out = [];
  raw.forEach(function (r) { try { var o = JSON.parse(r.j); o.id = r.id; out.push(o); } catch (e) {} });
  return out;
}
function put_(t, rows) { // rows: array of full objects (with id)
  var s = sheet_(t), n = s.getLastRow(), pos = {};
  if (n >= 2) s.getRange(2, 1, n - 1, 1).getValues().forEach(function (r, i) { pos[r[0]] = i + 2; });
  rows.forEach(function (o) {
    var j = packBlobs_(o);
    if (j.length > CH * NJ) throw new Error('ข้อมูลแถวนี้ใหญ่เกินไป (' + j.length + ' ตัวอักษร)');
    var cells = []; for (var i = 0; i < NJ; i++) cells.push(j.substr(i * CH, CH));
    var row = [[o.id, new Date()].concat(cells)];
    if (pos[o.id]) s.getRange(pos[o.id], 1, 1, 2 + NJ).setValues(row);
    else { var r = Math.max(s.getLastRow(), 1) + 1; s.getRange(r, 1, 1, 2 + NJ).setValues(row); pos[o.id] = r; }
  });
}
function del_(t, ids) {
  var s = sheet_(t), n = s.getLastRow(); if (n < 2) return;
  var v = s.getRange(2, 1, n - 1, 1).getValues();
  for (var i = v.length - 1; i >= 0; i--) if (ids.indexOf(v[i][0]) >= 0) s.deleteRow(i + 2);
}
function same_(a, b) { return a === b || (a != null && b != null && String(a) === String(b)); }
function clone_(o) { return JSON.parse(JSON.stringify(o)); }
function withDefaults_(t, p) {
  var o = clone_(DEF[t] || {}), now = new Date().toISOString();
  for (var k in p) o[k] = p[k];
  if (!o.id) o.id = Utilities.getUuid();
  if (!o.created_at) o.created_at = now;
  if (TS_TABLES[t]) o.updated_at = now;
  o.owner_id = OWNER;
  return o;
}
function project_(o, cols) {
  if (!cols || cols === '*') return o;
  var out = {}; cols.split(',').forEach(function (c) { c = c.trim(); if (c) out[c] = o[c]; });
  return out;
}
function db(st) {
  var t = st.table, lock = LockService.getScriptLock();
  var write = st.op !== 'select';
  if (write) lock.waitLock(30000);
  try {
    var rows = all_(t), res;
    var match = function (r) {
      return st.filters.every(function (f) { return same_(r[f[0]], f[1]); }) &&
        st.ins.every(function (f) { return f[1].some(function (v) { return same_(r[f[0]], v); }); }) &&
        st.nots.every(function (f) { return !f[1].some(function (v) { return same_(r[f[0]], v); }); });
    };
    if (st.op === 'select') {
      var r = rows.filter(match);
      (st.orders || []).slice().reverse().forEach(function (o) { r.sort(function (a, b) { var x = a[o[0]], y = b[o[0]]; return (x > y ? 1 : x < y ? -1 : 0) * (o[1] ? 1 : -1); }); });
      if (st.limit) r = r.slice(0, st.limit);
      r = r.map(function (x) { return project_(x, st.cols); });
      if (st.single) { if (r.length !== 1) return { data: null, error: { message: 'ไม่พบข้อมูล 1 แถว', code: 'PGRST116' } }; return { data: r[0], error: null }; }
      if (st.maybe) return { data: r[0] || null, error: null };
      return { data: r, error: null };
    }
    if (st.op === 'insert' || st.op === 'upsert') {
      var arr = Array.isArray(st.payload) ? st.payload : [st.payload], outs = [], conf = (st.onConflict || 'id').split(',').map(function (x) { return x.trim(); }).filter(function (x) { return x !== 'owner_id'; });
      arr.forEach(function (p) {
        var ex = null;
        if (st.op === 'upsert') ex = rows.filter(function (r) { return conf.every(function (c) { return same_(r[c], p[c]); }) && conf.every(function (c) { return p[c] !== undefined; }); })[0] || null;
        if (ex) { var m = clone_(ex); for (var k in p) m[k] = p[k]; if (TS_TABLES[t]) m.updated_at = new Date().toISOString(); outs.push(m); rows = rows.map(function (r) { return r.id === m.id ? m : r; }); }
        else { var o = withDefaults_(t, p); outs.push(o); rows.push(o); }
      });
      put_(t, outs);
      var data = outs.map(function (x) { return project_(x, '*'); });
      return { data: (st.single || st.maybe) ? data[0] : data, error: null };
    }
    if (st.op === 'update') {
      var up = [];
      rows.filter(match).forEach(function (r) { for (var k in st.payload) r[k] = st.payload[k]; if (TS_TABLES[t]) r.updated_at = new Date().toISOString(); up.push(r); });
      put_(t, up);
      return { data: (st.single || st.maybe) ? (up[0] || null) : up, error: null };
    }
    if (st.op === 'delete') {
      del_(t, rows.filter(match).map(function (r) { return r.id; }));
      return { data: null, error: null };
    }
    return { data: null, error: { message: 'ไม่รู้จักคำสั่ง ' + st.op } };
  } finally { if (write) lock.releaseLock(); }
}
function setup() { ['api_keys', 'app_settings', 'course_structures', 'course_structure_rows', 'units', 'lesson_plans', 'reference_docs'].forEach(sheet_); return ss_().getName(); }

// ---------------- AI (port of the Supabase edge functions) ----------------
function ptDate_() { return Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd'); }
function nextPtMidnight_() { var n = new Date(), h = +Utilities.formatDate(n, 'America/Los_Angeles', 'H'), m = +Utilities.formatDate(n, 'America/Los_Angeles', 'm'), s = +Utilities.formatDate(n, 'America/Los_Angeles', 's'); return new Date(n.getTime() + ((24 - h) * 3600 - m * 60 - s) * 1000 + 60000); }
function keyRows_() {
  return all_('api_keys').filter(function (k) { return (k.provider || 'gemini') === 'gemini' && k.enabled !== false; })
    .sort(function (a, b) { return (a.priority - b.priority) || String(a.created_at).localeCompare(String(b.created_at)); });
}
function keyUpd_(id, upd) { var rows = all_('api_keys'); var r = rows.filter(function (x) { return x.id === id; })[0]; if (!r) return; for (var k in upd) r[k] = upd[k]; put_('api_keys', [r]); }
// Google ปิดรุ่น 2.5 ไม่ให้ผู้ใช้ใหม่แล้ว (404) จึงสลับเป็นรุ่น 3.x อัตโนมัติ
var MODEL_DEFAULT = 'gemini-3.7-flash', MODEL_LITE = 'gemini-3.5-flash-lite';
function fixModel_(m) { return (!m || /^gemini-2\.5/.test(m)) ? MODEL_DEFAULT : m; }
function aiModel_() { var s = all_('app_settings')[0]; return fixModel_(s && s.ai_model); }
function gem_(model, key, payload) {
  var res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', { method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': key }, payload: JSON.stringify(payload), muteHttpExceptions: true });
  return { status: res.getResponseCode(), text: res.getContentText() };
}
function jobPut_(id, o) {
  var lock = LockService.getScriptLock(); try { lock.waitLock(20000); } catch (e) {}
  try {
    o.id = id; o.at = new Date().toISOString();
    if (o.status === 'running') { var cut = new Date(Date.now() - 3600000).toISOString(), old = all_('jobs').filter(function (x) { return x.at < cut; }).map(function (x) { return x.id; }); if (old.length) del_('jobs', old); }
    try { put_('jobs', [o]); } catch (e) { o.result = { status: 500, body: { error: 'ผลลัพธ์ใหญ่เกินจะเก็บ ' + String(e.message).substr(0, 80) } }; put_('jobs', [o]); }
  } finally { try { lock.releaseLock(); } catch (e) {} }
}
function jobstatus(id) { var r = all_('jobs').filter(function (x) { return x.id === id; })[0]; return r || null; }
function edge(name, body) { // งานยาว: ทำเสร็จแล้วเก็บผลลงชีต "jobs" เผื่อหน้าเว็บหลุดการเชื่อมต่อ (iPad) แล้วหน้าเว็บมาอ่านผลทีหลัง
  body = body || {};
  var jid = body.job_id;
  if (!jid || !/^[\w-]{8,64}$/.test(String(jid))) return edgeRun_(name, body);
  jobPut_(jid, { status: 'running', name: name });
  var r; try { r = edgeRun_(name, body); } catch (e) { r = { status: 500, body: { error: String(e && e.message || e) } }; }
  jobPut_(jid, { status: 'done', result: r });
  return r;
}
function edgeRun_(name, body) {
  body = body || {};
  var lock = null;
  try {
    if (name === 'extract-curriculum') return extractCurriculum_(body);
    if (name === 'ai-generate') return aiGenerate_(body);
    if (name === 'curriculum-fetch') return curFetch_(body);
    if (name === 'key-check') return keyCheck_(body);
    if (name === 'openai-image') return openaiImage_(body);
    if (name === 'drive-check') return driveCheck_(body);
    return { status: 404, body: { error: 'ไม่รู้จักฟังก์ชัน ' + name } };
  } catch (e) { return { status: 500, body: { error: String(e && e.message || e) } }; }
}
function aiGenerate_(b) {
  var started = Date.now(), BUDGET = 280000;
  var isImg = b.image === true, keys = keyRows_();
  if (!keys.length) return { status: 400, body: { error: 'ยังไม่มี API key ในหน้าตั้งค่า', code: 'NO_KEYS' } };
  var model = b.model; if (!model && isImg) model = 'gemini-3.1-flash-image'; if (!model) model = aiModel_();
  if (!/^[a-zA-Z0-9._-]+$/.test(model)) return { status: 400, body: { error: 'ชื่อโมเดลไม่ถูกต้อง' } };
  var nowIso = new Date().toISOString();
  var ready = isImg ? keys : keys.filter(function (k) { return !k.exhausted_until || k.exhausted_until < nowIso; });
  var cooling = isImg ? [] : keys.filter(function (k) { return k.exhausted_until && k.exhausted_until >= nowIso; });
  var ko = Number(b.key_offset) || 0; if (ko > 0 && ready.length > 1) ready = ready.slice(ko % ready.length).concat(ready.slice(0, ko % ready.length)); // งานร่างแผนพร้อมกัน เริ่มคนละคีย์
  var order = ready.concat(cooling), attempts = [], today = ptDate_();
  if (b.action === 'list_models') {
    for (var i = 0; i < order.length; i++) {
      var r = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': order[i].api_key }, muteHttpExceptions: true });
      if (r.getResponseCode() === 200) { var j = JSON.parse(r.getContentText()); return { status: 200, body: { models: (j.models || []).filter(function (m) { return (m.supportedGenerationMethods || []).indexOf('generateContent') >= 0; }).map(function (m) { return String(m.name).replace(/^models\//, ''); }).filter(function (n) { return /^gemini/.test(n) && !/^gemini-2\.5|tts|image|transcribe|robotics|computer-use|omni|banana|lyria/.test(n); }), key_label: order[i].label } }; }
    }
    return { status: 502, body: { error: 'ดึงรายชื่อโมเดลไม่ได้ (ตรวจคีย์)' } };
  }
  if (!b.prompt || typeof b.prompt !== 'string') return { status: 400, body: { error: 'ไม่มี prompt' } };
  var parts = [{ text: b.prompt }];
  if (Array.isArray(b.files)) {
    if (b.files.length > 10) return { status: 400, body: { error: 'แนบได้ไม่เกิน 10 ไฟล์ต่อครั้ง' } };
    for (var f = 0; f < b.files.length; f++) {
      var fl = b.files[f];
      if (!fl || typeof fl.data !== 'string' || !/^(image\/(png|jpeg|webp|heic|heif)|application\/pdf)$/.test(String(fl.mime))) return { status: 400, body: { error: 'รองรับเฉพาะรูปภาพ (jpg/png/webp/heic) และ PDF' } };
      parts.push({ inline_data: { mime_type: fl.mime, data: fl.data } });
    }
  }
  if (Array.isArray(b.drive_ids) && b.drive_ids.length && !isImg) {
    var dErr = driveParts_(b.drive_ids, parts);
    if (dErr) return { status: 400, body: { error: dErr } };
  }
  var payload = { contents: [{ role: 'user', parts: parts }], generationConfig: { temperature: b.grounding === true ? 0 : 0.4, maxOutputTokens: 16384 } };
  if (isImg) {
    payload.generationConfig = { responseModalities: ['TEXT', 'IMAGE'] };
    if (b.aspect && /^\d{1,2}:\d{1,2}$/.test(String(b.aspect))) payload.generationConfig.imageConfig = { aspectRatio: String(b.aspect) };
  } else if (b.grounding === true) payload.tools = [{ url_context: {} }, { google_search: {} }];
  else if (b.json) { payload.generationConfig.responseMimeType = 'application/json'; if (b.schema) payload.generationConfig.responseSchema = b.schema; }
  if (b.system) payload.systemInstruction = { parts: [{ text: String(b.system) }] };
  var models = [model];
  if (!isImg && !b.model && model !== MODEL_LITE) models.push(MODEL_LITE);
  for (var mi = 0; mi < models.length; mi++) {
    var mdl = models[mi];
    if (!isImg && /^gemini-2\.5-flash/.test(mdl)) payload.generationConfig.thinkingConfig = { thinkingBudget: 0 };
    for (var ki = 0; ki < order.length; ki++) {
      var k = order[ki];
      if (BUDGET - (Date.now() - started) < 20000) break;
      var g;
      try { g = gem_(mdl, k.api_key, payload); } catch (e) { attempts.push({ label: k.label, status: 0, note: 'เชื่อมต่อไม่ได้', model: mdl }); continue; }
      if (g.status === 200) {
        var jj = JSON.parse(g.text), rp = ((jj.candidates || [])[0] || {}).content; rp = (rp && rp.parts) || [];
        if (isImg) {
          var im = null; rp.forEach(function (p) { var d = p.inlineData || p.inline_data; if (!im && d && d.data) im = d; });
          if (!im) return { status: 502, body: { error: 'โมเดลไม่ส่งรูปกลับมา (อาจถูกกรองเนื้อหา) ลองปรับคำสั่งแล้วสร้างใหม่', attempts: attempts } };
          return { status: 200, body: { image: { mime: im.mimeType || im.mime_type || 'image/png', data: im.data }, key_label: k.label, model: mdl, attempts: attempts } };
        }
        var text = rp.filter(function (p) { return !p.thought; }).map(function (p) { return p.text || ''; }).join('');
        keyUpd_(k.id, { last_used_at: new Date().toISOString(), last_error: null, exhausted_until: null, used_today: (k.used_day === today ? (k.used_today || 0) : 0) + 1, used_day: today });
        if (!text) return { status: 502, body: { error: 'โมเดลไม่ตอบเนื้อหา', attempts: attempts } };
        return { status: 200, body: { text: text, key_label: k.label, model: mdl, attempts: attempts, finishReason: ((jj.candidates || [])[0] || {}).finishReason || null } };
      }
      var err = g.text.substr(0, 600); attempts.push({ label: k.label, status: g.status, note: err.substr(0, 160), model: mdl });
      if (isImg) { if (g.status === 429 || g.status === 403 || g.status >= 500) continue; if (g.status === 404) return { status: 404, body: { error: 'ไม่พบโมเดลรูป ' + mdl, attempts: attempts } }; return { status: g.status, body: { error: err, attempts: attempts } }; }
      if (g.status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(err)) {
        var perDay = /PerDay|per day|daily/i.test(err), upd = { exhausted_until: (perDay ? nextPtMidnight_() : new Date(Date.now() + 60000)).toISOString(), last_error: 'โควตาหมด (' + g.status + ')' };
        if (perDay) { upd.used_today = Math.max(k.daily_limit || 250, k.used_day === today ? (k.used_today || 0) : 0); upd.used_day = today; }
        keyUpd_(k.id, upd); continue;
      }
      if (g.status === 400 && /API_KEY_INVALID|API key not valid/i.test(err)) { keyUpd_(k.id, { enabled: false, last_error: 'คีย์ไม่ถูกต้อง' }); continue; }
      if (g.status === 403) { keyUpd_(k.id, { last_error: 'ถูกปฏิเสธ (403)', exhausted_until: new Date(Date.now() + 3600000).toISOString() }); continue; }
      if (g.status === 404) return { status: 404, body: { error: 'ไม่พบโมเดล ' + mdl + ' ลองเปลี่ยนชื่อโมเดลในหน้าตั้งค่า', attempts: attempts } };
      if (g.status >= 500) { keyUpd_(k.id, { last_error: 'Google ขัดข้อง/ไม่ว่าง (' + g.status + ') ไม่ใช่โควตาหมด' }); continue; }
      return { status: g.status, body: { error: err, attempts: attempts } };
    }
  }
  if (isImg) return { status: 503, body: { error: 'สร้างรูปไม่ได้ทุกคีย์ คีย์ฟรีส่วนใหญ่ไม่มีโควตาสร้างรูป ต้องใช้คีย์จากโปรเจกต์ที่เปิดบิล', code: 'IMAGE_QUOTA', attempts: attempts } };
  var all5 = attempts.length > 0 && attempts.every(function (a) { return a.status >= 500 || a.status === 0; });
  var tag = ' [' + attempts.map(function (a) { return (a.model || a.label) + ' ' + a.status; }).join(', ') + ']';
  if (all5) return { status: 503, body: { error: 'Google AI ไม่ว่างชั่วคราว (ไม่ใช่โควตาหมด) ลองกดใหม่อีกครั้งใน 1-2 นาที' + tag, code: 'GOOGLE_BUSY', attempts: attempts } };
  return { status: 503, body: { error: 'ทุกคีย์หมดโควตาหรือใช้ไม่ได้ในขณะนี้ (ถ้าเพิ่งใช้ไป ลองรอ 1 นาที)' + tag, code: 'ALL_KEYS_FAILED', attempts: attempts } };
}
function curFetch_(b) {
  var t0 = Date.now(), keys = keyRows_(), attempts = [];
  if (!b.prompt) return { status: 400, body: { error: 'ไม่มี prompt' } };
  if (!keys.length) return { status: 400, body: { error: 'ยังไม่มี API key', code: 'NO_KEYS' } };
  var m1 = aiModel_(), models = [m1, MODEL_DEFAULT, MODEL_LITE].filter(function (x, i, a) { return a.indexOf(x) === i; });
  if (Array.isArray(b.drive_ids) && b.drive_ids.length) { // อ่านจากไฟล์หลักสูตรสถานศึกษาใน Drive ก่อน
    var dp = [{ text: 'ใช้เอกสารแนบ (หลักสูตรสถานศึกษา) เป็นหลัก ห้ามแต่งขึ้นเอง ถ้าเอกสารแนบไม่มีข้อมูลที่ขอ ให้ตอบว่า NOTFOUND\n\n' + b.prompt }];
    var derr = driveParts_(b.drive_ids, dp);
    if (dp.length > 1) {
      var dpl = { contents: [{ role: 'user', parts: dp }], generationConfig: { temperature: 0, maxOutputTokens: 16384 } };
      if (b.system) dpl.systemInstruction = { parts: [{ text: String(b.system) }] };
      var dat = [];
      for (var di = 0; di < keys.length; di++) for (var dm = 0; dm < models.length; dm++) {
        if (280000 - (Date.now() - t0) < 90000) break;
        try {
          var dg = gem_(models[dm], keys[di].api_key, dpl);
          if (dg.status === 200) { var dj = JSON.parse(dg.text), dpp = (((dj.candidates || [])[0] || {}).content || {}).parts || [], dtx = dpp.filter(function (x) { return !x.thought; }).map(function (x) { return x.text || ''; }).join(''); if (dtx && !/^\s*NOTFOUND\s*$/.test(dtx)) return { status: 200, body: { text: dtx, model: models[dm], tools: 'drive-file', key_label: keys[di].label, attempts: dat } }; dat.push({ model: models[dm], tools: 'drive-file', status: 200, note: 'ไม่พบในไฟล์' }); break; }
          dat.push({ model: models[dm], tools: 'drive-file', status: dg.status, note: dg.text.replace(/\s+/g, ' ').substr(0, 160) });
        } catch (e) { dat.push({ model: models[dm], tools: 'drive-file', status: 0, note: String(e.message).substr(0, 120) }); }
      }
      attempts = dat;
    } else if (derr) attempts.push({ model: '-', tools: 'drive-file', status: 400, note: derr });
  }
  var sets = [['url+search', [{ url_context: {} }, { google_search: {} }]], ['url', [{ url_context: {} }]], ['search', [{ google_search: {} }]]];
  for (var i = 0; i < keys.length; i++) for (var m = 0; m < models.length; m++) for (var s = 0; s < sets.length; s++) {
    if (280000 - (Date.now() - t0) < 20000) return { status: 504, body: { error: 'หมดเวลารอโมเดล', attempts: attempts } };
    var payload = { contents: [{ role: 'user', parts: [{ text: b.prompt }] }], tools: sets[s][1], generationConfig: { temperature: 0 } };
    if (/^gemini-2\.5-flash/.test(models[m])) payload.generationConfig.thinkingConfig = { thinkingBudget: 0 };
    if (b.system) payload.systemInstruction = { parts: [{ text: String(b.system) }] };
    try {
      var g = gem_(models[m], keys[i].api_key, payload);
      if (g.status === 200) { var j = JSON.parse(g.text), p = (((j.candidates || [])[0] || {}).content || {}).parts || [], text = p.filter(function (x) { return !x.thought; }).map(function (x) { return x.text || ''; }).join(''); if (text) return { status: 200, body: { text: text, model: models[m], tools: sets[s][0], key_label: keys[i].label, attempts: attempts } }; attempts.push({ key: keys[i].label, model: models[m], tools: sets[s][0], status: 200, note: 'ไม่มีเนื้อหาตอบกลับ' }); continue; }
      attempts.push({ key: keys[i].label, model: models[m], tools: sets[s][0], status: g.status, note: g.text.replace(/\s+/g, ' ').substr(0, 220) });
    } catch (e) { attempts.push({ key: keys[i].label, model: models[m], tools: sets[s][0], status: 0, note: 'เชื่อมต่อไม่ได้' }); }
  }
  return { status: 502, body: { error: 'ทุกวิธีไม่สำเร็จ', attempts: attempts } };
}
function keyCheck_(b) {
  var k = all_('api_keys').filter(function (x) { return x.id === b.id; })[0];
  if (!k) return { status: 404, body: { error: 'ไม่พบคีย์' } };
  var model = MODEL_LITE, t0 = Date.now(), today = ptDate_();
  var pl = { contents: [{ role: 'user', parts: [{ text: 'ตอบคำว่า ok' }] }], generationConfig: { maxOutputTokens: 8 } };
  if (/^gemini-2\.5-flash/.test(model)) pl.generationConfig.thinkingConfig = { thinkingBudget: 0 };
  var g; try { g = gem_(model, k.api_key, pl); } catch (e) { return { status: 200, body: { state: 'net', message: 'เชื่อมต่อ Google ไม่ได้หรือตอบช้า ลองใหม่' } }; }
  if (g.status === 200) { keyUpd_(k.id, { exhausted_until: null, last_error: null }); return { status: 200, body: { state: 'ok', message: 'ใช้ได้ (' + model + ', ' + (Date.now() - t0) + ' ms)' } }; }
  var err = g.text.substr(0, 400);
  if (g.status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(err)) {
    var perDay = /PerDay|per day|daily/i.test(err), upd = { exhausted_until: (perDay ? nextPtMidnight_() : new Date(Date.now() + 60000)).toISOString(), last_error: perDay ? 'โควตารายวันหมด (ตรวจจริง)' : 'ติดลิมิตต่อนาที (ตรวจจริง)' };
    if (perDay) { upd.used_today = Math.max(k.daily_limit || 250, k.used_day === today ? (k.used_today || 0) : 0); upd.used_day = today; }
    keyUpd_(k.id, upd);
    return { status: 200, body: { state: perDay ? 'daily' : 'minute', message: perDay ? 'โควตารายวันหมดจริง (รีเซ็ตเที่ยงคืนเวลาแปซิฟิก)' : 'ติดลิมิตต่อนาที รอ 1 นาทีแล้วลองใหม่', detail: err.substr(0, 200) } };
  }
  if (g.status === 400 && /API_KEY_INVALID|API key not valid/i.test(err)) { keyUpd_(k.id, { enabled: false, last_error: 'คีย์ไม่ถูกต้อง (ตรวจจริง)' }); return { status: 200, body: { state: 'invalid', message: 'คีย์ไม่ถูกต้อง ปิดคีย์นี้ให้แล้ว' } }; }
  if (g.status === 403) return { status: 200, body: { state: 'denied', message: 'Google ปฏิเสธคีย์ (403) อาจยังไม่เปิดใช้ Generative Language API หรือจำกัดสิทธิ์', detail: err.substr(0, 200) } };
  if (g.status === 404) return { status: 200, body: { state: 'model', message: 'ไม่พบโมเดล ' + model + ' เปลี่ยนโมเดลในช่องตั้งค่า' } };
  if (g.status === 503) return { status: 200, body: { state: 'net', message: 'คีย์ใช้ได้ แต่ Google กำลังคนใช้เยอะ (503) ลองใหม่ภายหลัง' } };
  return { status: 200, body: { state: 'error', message: 'Google ตอบ ' + g.status, detail: err.substr(0, 200) } };
}
// OpenAI key: เก็บใน Script properties (ครูใส่ที่หน้าตั้งค่า ไม่ส่งกลับไปที่หน้าเว็บ)
function oaStatus() { var k = PropertiesService.getScriptProperties().getProperty('OPENAI_API_KEY'); return { has: !!k, tail: k ? k.slice(-4) : '' }; }
function oaSave(key) {
  key = String(key || '').trim(); if (!/^sk-[\w-]{20,}$/.test(key)) throw new Error('รูปแบบคีย์ไม่ถูกต้อง (ขึ้นต้นด้วย sk-)');
  var m = oaModels_(key); if (!m.ok) throw new Error('OpenAI ไม่รับคีย์นี้ (' + m.status + ') ' + (m.error || ''));
  if (!m.models.length) throw new Error('คีย์นี้ยังใช้โมเดลสร้างรูปไม่ได้ (ต้องเติมเงินหรือยืนยันองค์กรที่ OpenAI ก่อน)');
  PropertiesService.getScriptProperties().setProperty('OPENAI_API_KEY', key); return oaStatus();
}
function oaClear() { PropertiesService.getScriptProperties().deleteProperty('OPENAI_API_KEY'); return oaStatus(); }
function oaModels_(key) {
  var r = UrlFetchApp.fetch('https://api.openai.com/v1/models', { headers: { Authorization: 'Bearer ' + key }, muteHttpExceptions: true });
  var t = {}; try { t = JSON.parse(r.getContentText()); } catch (e) {}
  if (r.getResponseCode() !== 200) return { ok: false, status: r.getResponseCode(), error: t.error && t.error.message, models: [] };
  return { ok: true, status: 200, models: (t.data || []).map(function (m) { return m.id; }).filter(function (id) { return /^gpt-image/.test(id); }) };
}
function oaPick_(ids) { var P = ['gpt-image-2.6-sunburst', 'gpt-image-2.5-sunburst', 'gpt-image-2', 'gpt-image-1.5', 'gpt-image-1', 'gpt-image-2.6-flare', 'gpt-image-2.5-flare', 'gpt-image-1-mini']; for (var i = 0; i < P.length; i++) if (ids.indexOf(P[i]) >= 0) return P[i]; return ids.slice().sort().reverse()[0]; }
function openaiImage_(b) {
  var key = PropertiesService.getScriptProperties().getProperty('OPENAI_API_KEY');
  if (!key) return { status: 400, body: { error: 'NO_KEY: ยังไม่ได้ใส่คีย์ OpenAI ที่หน้าตั้งค่า (การ์ด "คีย์ OpenAI")' } };
  var m = oaModels_(key);
  if (b.ping) return { status: 200, body: { ok: m.ok && m.models.length > 0, status: m.status, models: m.models, model: m.models.length ? oaPick_(m.models) : null, error: m.ok ? (m.models.length ? undefined : 'คีย์นี้ไม่มีสิทธิ์ใช้โมเดลสร้างรูป (gpt-image) ต้องยืนยันองค์กร (Organization Verification) ที่ OpenAI') : m.error } };
  var quality = ['low', 'medium', 'high'].indexOf(b.quality) >= 0 ? b.quality : 'medium', prompt = String(b.prompt || '').substr(0, 12000);
  if (!prompt) return { status: 400, body: { error: 'ไม่มีคำสั่ง' } };
  if (!m.ok) return { status: 502, body: { error: m.error || ('OpenAI error ' + m.status) } };
  if (!m.models.length) return { status: 502, body: { error: 'คีย์นี้ไม่มีสิทธิ์ใช้โมเดลสร้างรูป (gpt-image) ต้องยืนยันองค์กร (Organization Verification) ที่ OpenAI' } };
  var model = oaPick_(m.models), res;
  if (b.image_b64) {
    var blob = Utilities.newBlob(Utilities.base64Decode(b.image_b64), 'image/png', 'ref.png');
    res = UrlFetchApp.fetch('https://api.openai.com/v1/images/edits', { method: 'post', headers: { Authorization: 'Bearer ' + key }, payload: { model: model, prompt: prompt, size: '1024x1536', quality: quality, image: blob }, muteHttpExceptions: true });
  } else {
    res = UrlFetchApp.fetch('https://api.openai.com/v1/images/generations', { method: 'post', contentType: 'application/json', headers: { Authorization: 'Bearer ' + key }, payload: JSON.stringify({ model: model, prompt: prompt, size: '1024x1536', quality: quality, n: 1 }), muteHttpExceptions: true });
  }
  var out = {}; try { out = JSON.parse(res.getContentText()); } catch (e) {}
  if (res.getResponseCode() !== 200) return { status: 502, body: { error: ((out.error && out.error.message) || ('OpenAI error ' + res.getResponseCode())) + ' [' + model + ']', status: res.getResponseCode() } };
  var b64 = out.data && out.data[0] && out.data[0].b64_json;
  if (!b64) return { status: 502, body: { error: 'OpenAI returned no image' } };
  return { status: 200, body: { image: { data: b64, mime: 'image/png' }, model: model } };
}

// ---- Google Drive links
var OKMIME_ = /^(image\/(png|jpeg|webp|heic|heif)|application\/pdf)$/;
function exportText_(id, tok) {
  var r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + id + '/export?mimeType=text/plain', { headers: { Authorization: 'Bearer ' + tok }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('อ่านข้อความจากไฟล์ไม่ได้ (' + r.getResponseCode() + ')');
  return r.getContentText();
}
function docText_(fid) { // อ่านข้อความได้เฉพาะ Google Docs / ไฟล์ข้อความ (PDF จะส่งทั้งไฟล์ให้ AI แทน)
  var f = DriveApp.getFileById(fid), mt = f.getMimeType();
  if (mt === MimeType.GOOGLE_DOCS) return exportText_(fid, ScriptApp.getOAuthToken());
  if (mt === MimeType.PLAIN_TEXT) return f.getBlob().getDataAsString();
  throw new Error('ไฟล์นี้ไม่ใช่ Google Docs จึงดึงข้อความล่วงหน้าไม่ได้ (ถ้าเปลี่ยนเป็น Google Docs จะเร็วขึ้นมาก)');
}
function driveText_(fid, force) { // cache ข้อความไว้ในชีต drive_text เพื่อไม่ต้องส่งไฟล์ใหญ่ทุกครั้ง
  var rows = all_('drive_text'), hit = rows.filter(function (x) { return x.id === fid; })[0];
  if (hit && hit.text && !force) return hit.text;
  var t = String(docText_(fid) || '').replace(/\u0000/g, '').replace(/\n{3,}/g, '\n\n').trim();
  if (t.length > 400000) t = t.substr(0, 400000);
  if (t) put_('drive_text', [{ id: fid, text: t, chars: t.length, at: new Date().toISOString() }]);
  return t;
}
function driveParts_(ids, parts) { // คืน {err} ถ้าดึงไม่ได้; ใส่ข้อความ (หรือไฟล์ถ้าแปลงข้อความไม่ได้) ลง parts
  var refs = all_('drive_refs'), total = 0, err = null;
  (ids || []).slice(0, 3).forEach(function (rid) {
    var r = refs.filter(function (x) { return x.id === rid; })[0]; if (!r) return;
    try {
      var txt = '';
      try { txt = driveText_(r.file_id); } catch (e) { txt = ''; }
      if (txt && txt.length > 500) { parts.push({ text: '\n\n===== เอกสารอ้างอิง: ' + (r.title || '') + ' =====\n' + txt + '\n===== จบเอกสาร =====\n' }); return; }
      driveBlobs_(r.file_id).forEach(function (bl) { total += bl.getBytes().length; if (total > 18 * 1024 * 1024) throw new Error('ไฟล์อ้างอิงรวมใหญ่เกิน 18 MB'); parts.push({ inline_data: { mime_type: bl.getContentType(), data: Utilities.base64Encode(bl.getBytes()) } }); });
    } catch (e) { err = 'ดึงไฟล์จาก Drive ไม่ได้ (' + (r.title || '') + ') ' + e.message; }
  });
  return err;
}

// ---- ให้ AI อ่านหลักสูตรสถานศึกษาใน Drive แล้วเก็บลงชีต (ตัวชี้วัด/มาตรฐาน + แท็บอ่านง่าย)
function thDigits_(s) { return String(s == null ? '' : s).replace(/[๐-๙]/g, function (d) { return '๐๑๒๓๔๕๖๗๘๙'.indexOf(d); }); }
function plainSheet_(name, headers) {
  var s = ss_().getSheetByName(name);
  if (!s) { s = ss_().insertSheet(name); s.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#f3e9d2'); s.setFrozenRows(1); }
  return s;
}
function replaceRows_(name, headers, subj, grade, rows) {
  var s = plainSheet_(name, headers), n = s.getLastRow();
  if (n >= 2) { var v = s.getRange(2, 1, n - 1, 2).getValues(); for (var i = v.length - 1; i >= 0; i--) if (String(v[i][0]) === String(subj) && String(v[i][1]) === String(grade)) s.deleteRow(i + 2); }
  if (rows.length) { var r0 = s.getLastRow() + 1; s.getRange(r0, 1, rows.length, headers.length).setValues(rows).setWrap(true).setVerticalAlignment('top'); }
}
function upsertMany_(table, keys, list) { // เหมือน upsert ของแอป (อ่านชีตครั้งเดียว เขียนครั้งเดียว)
  var rows = all_(table), out = [];
  list.forEach(function (p) {
    var ex = rows.filter(function (r) { return keys.every(function (k) { return same_(r[k], p[k]); }); })[0];
    var o = ex || withDefaults_(table, {}); for (var k in p) o[k] = p[k];
    if (!o.id) o.id = Utilities.getUuid(); o.owner_id = OWNER; if (!o.created_at) o.created_at = new Date().toISOString();
    if (!ex) rows.push(o); out.push(o);
  });
  if (out.length) put_(table, out);
}
function parseJson_(t) {
  t = String(t || '').replace(/^\s*```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  try { return JSON.parse(t); } catch (e) { var i = t.indexOf('{'), j = t.lastIndexOf('}'); if (i >= 0 && j > i) return JSON.parse(t.substring(i, j + 1)); throw e; }
}
function extractCurriculum_(b) {
  var t0 = Date.now(), keys = keyRows_();
  if (!keys.length) return { status: 400, body: { error: 'ยังไม่มี API key ในหน้าตั้งค่า', code: 'NO_KEYS' } };
  var grade = Number(b.grade), sname = String(b.subject_name || ''), sid = b.subject_id, cid = String(b.curriculum_id || '');
  if (!(grade >= 1 && grade <= 6) || !sname || sid == null) return { status: 400, body: { error: 'ต้องระบุวิชาและชั้น' } };
  if (!Array.isArray(b.drive_ids) || !b.drive_ids.length) return { status: 400, body: { error: 'ยังไม่ได้ติ๊ก "ให้ AI ใช้" ที่ไฟล์หลักสูตรสถานศึกษา' } };
  var prompt = 'อ่านเอกสารหลักสูตรสถานศึกษาที่แนบ แล้วดึงข้อมูลของกลุ่มสาระ/วิชา "' + sname + '" ชั้นประถมศึกษาปีที่ ' + grade + ' เท่านั้น คัดลอกตามเอกสาร ห้ามแต่งเอง ถ้าไม่มีในเอกสารให้ใส่ "" หรือ [] หรือ null\n' +
    'ตอบเป็น JSON อย่างเดียว รูปแบบ:\n{"course":{"code":"รหัสวิชา","name":"ชื่อรายวิชา","hours_per_year":0,"hours_per_week":0,"description":"คำอธิบายรายวิชาตามเอกสาร"},' +
    '"standards":[{"standard_code":"ต 1.1","strand_no":"1","strand_name":"ชื่อสาระ","description":"ข้อความมาตรฐาน"}],' +
    '"indicators":[{"code":"ต 1.1 ป.' + grade + '/1","standard_code":"ต 1.1","description":"ข้อความตัวชี้วัด","kind":"ระหว่างทาง หรือ ปลายทาง หรือ null"}],' +
    '"units":[{"no":1,"name":"ชื่อหน่วยการเรียนรู้","semester":1,"hours":0,"plans":null,"indicator_codes":["ต 1.1 ป.' + grade + '/1"],"topics":["เรื่อง/เนื้อหาที่ต้องสอนในหน่วยนี้"]}],"assessment":"เกณฑ์การวัดและประเมินผลสั้น ๆ"}\n' +
    'กติกา: รหัสมาตรฐาน = "อักษรกลุ่มสาระ เลขสาระ.เลขมาตรฐาน" (เช่น ต 1.1) รหัสตัวชี้วัด = "รหัสมาตรฐาน ป.' + grade + '/ลำดับ" ใช้เลขอารบิก; ตัวชี้วัดให้เอาเฉพาะ ป.' + grade + '; plans = จำนวนแผนการจัดการเรียนรู้ของหน่วยนั้นถ้าเอกสารระบุ ถ้าไม่ระบุให้ null อย่าเดา; hours เป็นตัวเลขชั่วโมง; topics ให้ครบทุกเรื่องของหน่วย';
  var parts = [{ text: prompt }], dErr = driveParts_(b.drive_ids, parts);
  if (parts.length < 2) return { status: 400, body: { error: dErr || 'อ่านไฟล์จาก Drive ไม่ได้' } };
  var payload = { contents: [{ role: 'user', parts: parts }], generationConfig: { temperature: 0, maxOutputTokens: 30000, responseMimeType: 'application/json' } };
  var models = [aiModel_(), MODEL_LITE].filter(function (x, i, a) { return a.indexOf(x) === i; }), attempts = [], data = null, used = '';
  outer: for (var mi = 0; mi < models.length; mi++) for (var ki = 0; ki < keys.length; ki++) {
    if (280000 - (Date.now() - t0) < 30000) break outer;
    var pl = JSON.parse(JSON.stringify(payload)); if (/flash$/.test(models[mi]) && /^gemini-3/.test(models[mi])) pl.generationConfig.thinkingConfig = { thinkingLevel: 'low' };
    var g; try { g = gem_(models[mi], keys[ki].api_key, pl); } catch (e) { attempts.push(models[mi] + ' เชื่อมต่อไม่ได้'); continue; }
    if (g.status !== 200) { attempts.push(models[mi] + ' ' + g.status); continue; }
    try {
      var j = JSON.parse(g.text), pp = (((j.candidates || [])[0] || {}).content || {}).parts || [];
      data = parseJson_(pp.filter(function (x) { return !x.thought; }).map(function (x) { return x.text || ''; }).join('')); used = models[mi]; break outer;
    } catch (e) { attempts.push(models[mi] + ' อ่านคำตอบไม่ได้'); }
  }
  if (!data) return { status: 502, body: { error: 'AI อ่านหลักสูตรไม่สำเร็จ [' + attempts.join(', ') + '] ลองใหม่อีกครั้ง', attempts: attempts } };
  // normalise
  var stdMap = {}, stds = [], inds = [];
  (data.standards || []).forEach(function (s) { var code = thDigits_(s.standard_code).replace(/\s+/g, ' ').trim(); if (!code || stdMap[code]) return; stdMap[code] = 1; stds.push({ standard_code: code, strand_no: s.strand_no == null ? null : thDigits_(s.strand_no), strand_name: s.strand_name || null, description: String(s.description || '').trim() }); });
  var seen = {};
  (data.indicators || []).forEach(function (i) {
    var code = thDigits_(i.code).replace(/\s+/g, ' ').replace(/ป\.?\s*(\d)\s*\/\s*(\d+)/, 'ป.$1/$2').trim(), m = /ป\.(\d)\/(\d+)/.exec(code);
    if (!code || !m || Number(m[1]) !== grade || seen[code]) return; seen[code] = 1;
    var sc = thDigits_(i.standard_code || code.replace(/\s*ป\.\d\/\d+.*/, '')).replace(/\s+/g, ' ').trim(), kind = /ระหว่างทาง|ปลายทาง/.test(i.kind || '') ? (/ระหว่างทาง/.test(i.kind) ? 'ระหว่างทาง' : 'ปลายทาง') : null;
    inds.push({ code: code, grade: grade, standard_code: sc, description: String(i.description || '').trim(), kind: kind });
  });
  inds.forEach(function (i) { if (!stdMap[i.standard_code]) { stdMap[i.standard_code] = 1; stds.push({ standard_code: i.standard_code, strand_no: null, strand_name: null, description: '' }); } });
  // เก็บลงตารางที่แอปใช้อยู่ (แอปจะเจอเองโดยไม่ต้องดึงซ้ำ)
  upsertMany_('user_standards', ['curriculum_id', 'subject_id', 'standard_code'], stds.map(function (s) { return { curriculum_id: cid, subject_id: sid, standard_code: s.standard_code, description: s.description, strand_no: s.strand_no, strand_name: s.strand_name }; }));
  upsertMany_('user_indicators', ['curriculum_id', 'subject_id', 'grade', 'code'], inds.map(function (i) { return { curriculum_id: cid, subject_id: sid, grade: grade, standard_code: i.standard_code, code: i.code, description: i.description, kind: i.kind }; }));
  var co = data.course || {}, units = Array.isArray(data.units) ? data.units : [];
  upsertMany_('curriculum_extract', ['key'], [{ key: cid + '|' + sid + '|' + grade, curriculum_id: cid, subject_id: sid, subject_name: sname, grade: grade, course: co, units: units, assessment: data.assessment || '', model: used, extracted_at: new Date().toISOString() }]);
  // แท็บอ่านง่ายสำหรับครู
  var gl = 'ป.' + grade, now = new Date();
  replaceRows_('หน่วยการเรียนรู้', ['วิชา', 'ชั้น', 'หน่วยที่', 'ชื่อหน่วย', 'ภาคเรียน', 'ชั่วโมง', 'จำนวนแผน', 'ตัวชี้วัด', 'เรื่องที่ต้องสอน', 'อัปเดต'], sname, gl,
    units.map(function (u, n) { return [sname, gl, u.no || n + 1, u.name || '', u.semester || '', u.hours == null ? '' : u.hours, u.plans == null ? 'เอกสารไม่ระบุ' : u.plans, (u.indicator_codes || []).join(', '), (u.topics || []).join('\n'), now]; }));
  replaceRows_('ตัวชี้วัด', ['วิชา', 'ชั้น', 'รหัสตัวชี้วัด', 'มาตรฐาน', 'ข้อความตัวชี้วัด', 'ประเภท', 'อัปเดต'], sname, gl,
    inds.map(function (i) { return [sname, gl, i.code, i.standard_code, i.description, i.kind || '', now]; }));
  replaceRows_('คำอธิบายรายวิชา', ['วิชา', 'ชั้น', 'รหัสวิชา', 'ชื่อรายวิชา', 'ชั่วโมง/ปี', 'ชั่วโมง/สัปดาห์', 'คำอธิบายรายวิชา', 'การวัดและประเมินผล', 'อัปเดต'], sname, gl,
    [[sname, gl, co.code || '', co.name || '', co.hours_per_year || '', co.hours_per_week || '', co.description || '', data.assessment || '', now]]);
  return { status: 200, body: { standards: stds, indicators: inds, course: co, units: units, model: used, seconds: Math.round((Date.now() - t0) / 1000) } };
}
function driveBlobs_(id) { // file or folder -> blobs Gemini can read (pdf/image; Google Docs/Slides/Sheets exported as PDF)
  var out = [];
  function one(f) {
    var m = f.getMimeType();
    if (m.indexOf('application/vnd.google-apps.') === 0) { if (/document|presentation|spreadsheet/.test(m)) out.push(f.getAs('application/pdf')); return; }
    if (OKMIME_.test(m)) out.push(f.getBlob());
  }
  var f = null; try { f = DriveApp.getFileById(id); } catch (e) {}
  if (f) { one(f); if (!out.length) throw new Error('ชนิดไฟล์ไม่รองรับ (' + f.getMimeType() + ') ให้ใช้ PDF รูป หรือ Google Docs'); return out; }
  var fo = DriveApp.getFolderById(id), it = fo.getFiles(), n = 0;
  while (it.hasNext() && n < 3) { var x = it.next(); var before = out.length; one(x); if (out.length > before) n++; }
  if (!out.length) throw new Error('โฟลเดอร์นี้ไม่มี PDF รูป หรือ Google Docs');
  return out;
}
function driveCheck_(b) {
  var id = String(b.file_id || '').trim();
  if (!/^[\w-]{15,}$/.test(id)) return { status: 400, body: { error: 'ลิงก์ไม่ถูกต้อง' } };
  try {
    var f = null; try { f = DriveApp.getFileById(id); } catch (e) {}
    if (f) {
      var bl = driveBlobs_(id), chars = 0, terr = '';
      try { chars = String(driveText_(id, b.refresh === true) || '').length; } catch (e) { terr = String(e.message).substr(0, 140); }
      return { status: 200, body: { name: f.getName(), mime: f.getMimeType(), size: f.getSize(), folder: false, chars: chars, text_error: terr } };
    }
    var fo = DriveApp.getFolderById(id), bs = driveBlobs_(id); return { status: 200, body: { name: fo.getName(), mime: 'folder', folder: true, count: bs.length } };
  } catch (e) { return { status: 400, body: { error: 'เปิดไม่ได้ ตรวจว่าลิงก์ถูกต้อง และไฟล์เป็นของบัญชีนี้หรือแชร์ให้บัญชีนี้แล้ว (' + String(e.message).substr(0, 120) + ')' } }; }
}

// ---- เตรียมชีตต้นแบบสำหรับแจก (รันครั้งเดียวโดยเจ้าของ): ล้างข้อมูลทดสอบ เหลือแท็บ "อ่านก่อน"
function prepareTemplate() {
  var ss = ss_(), g = ss.getSheetByName('อ่านก่อน') || ss.insertSheet('อ่านก่อน', 0);
  g.clear();
  var L = [
    ['วิธีเริ่มใช้ระบบสร้างแผนการสอน (ทำครั้งเดียว)'],
    ['1  ทำสำเนาชีตนี้เป็นของคุณครูเอง (ถ้ามาจากลิงก์ "ทำสำเนา" แล้ว ข้ามข้อนี้ได้)'],
    ['2  เมนู ส่วนขยาย > Apps Script'],
    ['3  กดปุ่ม Deploy (ทำให้ใช้งานได้) > New deployment (การทำให้ใช้งานได้รายการใหม่) > เลือกประเภท Web app (เว็บแอป)'],
    ['4  ตั้งค่า Execute as (เรียกใช้ในฐานะ) = Me (ฉัน) และ Who has access (ผู้มีสิทธิ์เข้าถึง) = Only myself (เฉพาะตัวฉัน) แล้วกด Deploy'],
    ['5  กดอนุญาตสิทธิ์ ตรวจสอบสิทธิ์ > เลือกบัญชีของคุณครู > Advanced (ขั้นสูง) > Go to ... (unsafe) > Allow (อนุญาต)  ขึ้นเตือนเพราะเป็นสคริปต์ของคุณครูเอง ปลอดภัย'],
    ['6  คัดลอก Web app URL ที่ได้ เก็บเป็นบุ๊กมาร์ก แล้วเปิดใช้งานได้เลย'],
    ['7  ในระบบ ไปที่แถบ ตั้งค่า กรอกชื่อโรงเรียน ชื่อครู ผู้อำนวยการ ใส่ Gemini API Key (รับฟรีที่ aistudio.google.com/apikey) และวางลิงก์ Google Drive ของเอกสารอ้างอิง'],
    [''],
    ['ข้อมูลทั้งหมดเก็บในชีตนี้ของคุณครูคนเดียว ไม่ปนกับครูท่านอื่น และ API Key เก็บในสคริปต์ของคุณครู ไม่ถูกคัดลอกไปกับชีต'],
    ['ห้ามลบหรือแก้แท็บข้อมูลที่ระบบสร้างขึ้นเอง ถ้าต้องการสำรองข้อมูล ใช้ปุ่ม สำรองข้อมูล ในหน้าตั้งค่าของระบบ']
  ];
  g.getRange(1, 1, L.length, 1).setValues(L); g.setColumnWidth(1, 900); g.getRange(1, 1).setFontWeight('bold').setFontSize(14);
  ss.getSheets().forEach(function (s) { if (s.getName() !== 'อ่านก่อน') ss.deleteSheet(s); });
  PropertiesService.getScriptProperties().deleteAllProperties();
  return ss.getId();
}
