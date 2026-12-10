const DEMO = new URLSearchParams(location.search).has("demo");
const { createClient } = await import(DEMO ? "./demo.js" : "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
import { traitFormBody, rubricFormBody, traitBehaviors } from "./traits.js";
import { knowledgeFor } from "./knowledge.js";
import { fixRubricNumbers, parseAttachment as parseAtt, ROSTER_PREFIX, promptCentralRubric, promptUnitTest, promptUnitTestTags } from "./template.js";
import { diagramSvg, cleanSpec, promptDiagrams, diagCaption, FORMATIONS, TEACHERS, EQUIP, EPOS_LABEL } from "./diagram.js";
import { qrSvg } from "./qr.js";
import { cleanFigs, figSvg, promptMathFigs } from "./mathfig.js";
import {
  withMaterial, stripQA, deepFixMath, fixMath, SEC_DEFAULT, setSecTitles, setPlanHeader, planHeader, HEADER_DEFAULT, HEADER_TOKENS, promptBookMap, secOrder, secLayout, customBlocks, CUS_KINDS, newBlock, SECTIONS, PROCESS_STEPS, SUFFICIENCY, R3, C8, TRAITS, SYSTEM_PROMPT,
  emptySections, promptCards, CARD_STYLE, WS_KINDS, promptWorksheetKinds, promptWorksheetKind, PN_DEFAULT, PN_CRITERIA, promptPostNote, BOOK_TEXTS, promptBookText, promptCore, promptGradeDesc, promptExtraDesc, promptReadStructure, promptFillMissing, promptPlanFill, promptWorksheet, promptWorksheetImage, promptWorksheetFromText, promptMediaKit, promptRubric, promptActivity, promptCurriculumDoc, promptStructure, promptKeyIdea, promptPlan, promptPlanTitles, promptPlanRequest, promptField, promptAttachments,
} from "./template.js";

const { SUPABASE_URL, SUPABASE_KEY } = window.APP_CONFIG;
const sbRaw = createClient(SUPABASE_URL, SUPABASE_KEY);
// ---- ชุด (workspace): หลักสูตรแกนกลาง/มาตรฐาน/ตัวชี้วัด ใช้ร่วมกันทุกชุด; แยกเฉพาะข้อมูลโรงเรียน เอกสาร โครงสร้าง แผน ตารางเหล่านี้ถูกกรอง/เติม workspace_id อัตโนมัติ ----
const WSP = { id: null, list: [] };
const WSP_TABLES = new Set(["curriculum_structures", "course_structures", "curriculum_books", "reference_docs", "school_structures", "app_settings"]);
const wsAdd = (v) => (Array.isArray(v) ? v.map(wsAdd) : v && typeof v === "object" && !("workspace_id" in v) ? { ...v, workspace_id: WSP.id } : v);
function wsFrom(tbl) {
  const q = sbRaw.from(tbl);
  if (!WSP.id || !WSP_TABLES.has(tbl)) return q;
  return {
    select: (...a) => q.select(...a).eq("workspace_id", WSP.id),
    insert: (v, o) => q.insert(wsAdd(v), o),
    upsert: (v, o = {}) => q.upsert(wsAdd(v), o.onConflict ? { ...o, onConflict: o.onConflict.replace("owner_id", "owner_id,workspace_id") } : o),
    update: (v, o) => q.update(v, o).eq("workspace_id", WSP.id),
    delete: (o) => q.delete(o).eq("workspace_id", WSP.id),
  };
}
const sb = DEMO || window.__noWS ? sbRaw : new Proxy(sbRaw, { get: (t, k) => (k === "from" ? wsFrom : typeof t[k] === "function" ? t[k].bind(t) : t[k]) });
const wsk = (k) => (WSP.id ? `${k}_${WSP.id}` : k);

const KEYCOLS = "id,label,priority,enabled,exhausted_until,last_error,last_used_at,created_at,used_today,used_day,daily_limit";
// ---------- helpers ----------
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => crypto.randomUUID();
const num = (v) => (v === "" || v == null || isNaN(Number(v)) ? 0 : Number(v));
const sum = (a) => a.reduce((x, y) => x + y, 0);
const THDIG = "๐๑๒๓๔๕๖๗๘๙";
const thNum = (n) => String(n).replace(/\d/g, (d) => THDIG[d]);

let toastT;
function toast(msg, kind = "") {
  const t = $("#toast");
  t.textContent = msg; t.className = "toast " + kind;
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.add("hidden"), kind === "err" ? 7000 : 3000);
}
const must = (r) => { if (r.error) throw new Error(r.error.message); return r.data; };
const busy = async (btn, fn) => {
  const old = btn?.innerHTML; if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin"></span>กำลังทำงาน...'; }
  const row = btn?.closest?.(".row") ?? btn?.parentElement; row?.parentElement?.querySelectorAll?.(":scope > .errline").forEach((x) => x.remove());
  try { return await fn(); } catch (e) {
    console.error(e); toast(e.message || String(e), "err");
    if (row) { const d = document.createElement("div"); d.className = "errline"; d.style.cssText = "color:#c0392b;font-weight:700;margin:4px 0"; d.textContent = "⚠ " + (e.message || e); row.after(d); }
  }
  finally { if (btn) { btn.disabled = false; btn.innerHTML = old; } }
};
function openModal(html) { $("#modalBody").innerHTML = html; $("#modal").showModal(); }
function closeModal() { $("#modal").close(); }

// ---------- state ----------
const S = {
  user: null, settings: null,
  subjects: [], curricula: [],
  curStructs: [], cs: null,          // tab 1
  courses: [], course: null, rows: [], // tab 2
  units: [], unit: null,              // tab 3/4
  plans: [], plan: null,
  indCache: {},                       // cs.id -> indicators[]
  keys: [],
  tab: "t1",
};
const subjName = (id) => S.subjects.find((s) => s.id === id)?.name ?? "";
const curName = (id) => S.curricula.find((c) => c.id === id)?.id ?? id;
const saveSel = () => { try { localStorage.setItem(wsk("lp_sel"), JSON.stringify({ cs: S.cs?.id, course: S.course?.id, unit: S.unit?.id, tab: S.tab })); } catch {} };

// ---------- auth ----------
function demoBanner() {
  if (!DEMO) return;
  let why = ""; try { why = sessionStorage.getItem("lp_err") || ""; } catch {}
  const d = document.createElement("div");
  d.style.cssText = "background:#b91c1c;color:#fff;padding:8px 12px;text-align:center;font-size:14px;position:sticky;top:0;z-index:50";
  d.textContent = "⚠ โหมดตัวอย่าง: ข้อมูล/API key ไม่ถูกบันทึก และ AI ใช้ไม่ได้" + (why ? " — เหตุผล: " + why : "");
  document.body.prepend(d);
}
async function boot() {
  demoBanner();
  let { data } = await sb.auth.getSession();
  const { AUTO_EMAIL, AUTO_PASS } = window.APP_CONFIG;
  if (!data.session && AUTO_EMAIL && AUTO_PASS) {
    const r = await sb.auth.signInWithPassword({ email: AUTO_EMAIL, password: AUTO_PASS });
    if (r.error) $("#authMsg").textContent = "เข้าอัตโนมัติไม่สำเร็จ: " + r.error.message; else data = r.data;
  }
  await onSession(data.session);
  sb.auth.onAuthStateChange((_e, session) => { if ((session?.user?.id ?? null) !== (S.user?.id ?? null)) onSession(session); });
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
}
async function onSession(session) {
  S.user = session?.user ?? null;
  $("#auth").classList.toggle("hidden", !!S.user);
  $("#app").classList.toggle("hidden", !S.user);
  if (S.user) { await loadAll(); drawQuota(); loadWallet(); }
}
document.addEventListener("click", (e) => { if (e.target.closest?.("#quota")) go("t7"); });
$("#authForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("#authEmail").value.trim(), password = $("#authPass").value;
  const { error } = await sb.auth.signInWithPassword({ email, password });
  $("#authMsg").textContent = error ? "เข้าสู่ระบบไม่สำเร็จ: " + error.message : "";
});
$("#googleBtn").addEventListener("click", async () => {
  const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname } });
  if (error) $("#authMsg").textContent = "เข้าสู่ระบบด้วย Google ไม่สำเร็จ: " + error.message;
});
$("#signupBtn").addEventListener("click", async () => {
  const email = $("#authEmail").value.trim(), password = $("#authPass").value;
  if (!email || password.length < 6) { $("#authMsg").textContent = "กรอกอีเมลและรหัสผ่านอย่างน้อย 6 ตัว"; return; }
  const { data, error } = await sb.auth.signUp({ email, password });
  $("#authMsg").textContent = error ? "สมัครไม่สำเร็จ: " + error.message
    : (data.session ? "" : "ส่งอีเมลยืนยันแล้ว เปิดลิงก์ในอีเมลก่อน จากนั้นกลับมาเข้าสู่ระบบ");
});
$("#logoutBtn").addEventListener("click", () => sb.auth.signOut());

// ---------- load ----------
async function wsInit() {
  if (DEMO || window.__noWS) return;
  let { data, error } = await sbRaw.from("workspaces").select("*").order("created_at");
  if (error) { WSP.id = null; WSP.list = []; return; } // ตารางยังไม่มี: ทำงานแบบเดิม
  if (!data.length) { const r = await sbRaw.from("workspaces").insert({ name: "ชุดหลัก" }).select().single(); if (r.error) throw new Error(r.error.message); data = [r.data]; }
  WSP.list = data;
  let pick = ""; try { pick = localStorage.getItem("lp_ws") || ""; } catch {}
  WSP.id = (data.find((w) => w.id === pick) ?? data[0]).id;
}
async function loadAll() {
  await wsInit();
  const [sj, cu, st, cs, co, ks] = await Promise.all([
    sb.from("subjects").select("*").order("id"),
    sb.from("curricula").select("*"),
    sb.from("app_settings").select("*").maybeSingle(),
    sb.from("curriculum_structures").select("*").order("created_at", { ascending: false }),
    sb.from("course_structures").select("*").order("created_at", { ascending: false }),
    sb.from("api_keys").select(KEYCOLS).order("priority").order("created_at"),
  ]);
  S.subjects = must(sj); S.curricula = must(cu); S.settings = must(st);
  S.curStructs = must(cs); S.courses = must(co); S.keys = must(ks);
  await loadTpl();
  let sel = {}; try { sel = JSON.parse(localStorage.getItem(wsk("lp_sel")) || "{}"); } catch {}
  S.cs = S.curStructs.find((x) => x.id === sel.cs) ?? null;
  try { const sf = Number(localStorage.getItem(wsk("lp_subj"))); S.subjF = S.subjects.some((x) => x.id === sf) ? sf : null; } catch { S.subjF = null; }
  if (S.subjF) { T1.subject = S.subjF; BK.subject = S.subjF; }
  S.course = S.courses.find((x) => x.id === sel.course) ?? null;
  if (S.course) { await loadRows(); await loadUnits(sel.unit); }
  go(sel.tab || "t1");
}
async function loadRows() {
  S.rows = must(await sb.from("course_structure_rows").select("*").eq("course_structure_id", S.course.id).order("seq")).map((r) => ({ ...r, indicator_codes: r.indicator_codes ?? [] }));
}
async function loadUnits(selId) {
  S.units = S.course ? must(await sb.from("units").select("*").eq("course_structure_id", S.course.id).order("seq")).map((u) => ({ ...u, indicator_codes: u.indicator_codes ?? [] })) : [];
  S.unit = S.units.find((u) => u.id === selId) ?? S.units[0] ?? null;
  await loadPlans();
}
async function loadPlans() {
  S.plans = S.unit ? must(await sb.from("lesson_plans").select("*").eq("unit_id", S.unit.id).order("seq")).map((p) => ({ ...p, indicator_codes: p.indicator_codes ?? [], sections: p.sections ?? {} })) : [];
  if (!S.plans.find((p) => p.id === S.plan?.id)) S.plan = S.plans[0] ?? null;
}

// ---- indicators/standards: official reference + user-imported (user rows override same code)
const PRESET_MODELS = ["gemini-3.7-flash", "gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.5-pro"];
const modelOptions = (list, cur) => [...new Set([cur, ...list].filter(Boolean))].map((m) => `<option value="${esc(m)}" ${m === cur ? "selected" : ""}>${esc(m)}</option>`).join("");
async function fetchModels() {
  const { data: { session } } = await sb.auth.getSession();
  const res = await fetch(`${SUPABASE_URL}/functions/v1/ai-generate`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}`, apikey: SUPABASE_KEY }, body: JSON.stringify({ action: "list_models" }) });
  const out = await res.json(); if (!res.ok) throw new Error(out.error || "ดึงรายชื่อโมเดลไม่สำเร็จ");
  S.models = out.models.map((m) => m.replace(/^models\//, "")).filter((m) => /gemini/.test(m)).sort().reverse();
  const sel = $("#sModel"); if (sel) sel.innerHTML = modelOptions(S.models, sel.value);
  return S.models.length;
}
async function loadInds(curriculum, subject, grade) {
  const [a, b] = await Promise.all([
    sb.from("indicators").select("code,description,kind,standard_code").eq("curriculum_id", curriculum).eq("subject_id", subject).eq("grade", grade).order("code"),
    sb.from("user_indicators").select("code,description,kind,standard_code").eq("curriculum_id", curriculum).eq("subject_id", subject).eq("grade", grade).order("code"),
  ]);
  const m = new Map(must(a).map((i) => [i.code, i])); must(b).forEach((i) => m.set(i.code, i));
  try { const { data } = await sb.from("core_contents").select("code,content").eq("curriculum_id", curriculum).eq("subject_id", subject).eq("grade", grade); (data ?? []).forEach((c) => { const i = m.get(c.code); if (i && c.content) m.set(c.code, { ...i, core: c.content }); }); } catch {}
  return [...m.values()].sort((x, y) => x.code.localeCompare(y.code, "th", { numeric: true }));
}
async function loadStds(curriculum, subject) {
  const [a, b] = await Promise.all([
    sb.from("standards").select("standard_code,strand_no,strand_name,description").eq("curriculum_id", curriculum).eq("subject_id", subject),
    sb.from("user_standards").select("standard_code,description,strand_no,strand_name").eq("curriculum_id", curriculum).eq("subject_id", subject),
  ]);
  const m = new Map(must(a).map((x) => [x.standard_code, x])); must(b).forEach((x) => { const o = m.get(x.standard_code) ?? {}; m.set(x.standard_code, { ...o, ...x, strand_no: x.strand_no ?? o.strand_no, strand_name: x.strand_name || o.strand_name }); });
  return [...m.values()];
}
// parse pasted curriculum text into standards + indicators for one grade
function parseCurriculumText(text, grade) {
  const T = "๐๑๒๓๔๕๖๗๘๙";
  const lines = String(text).replace(/[๐-๙]/g, (d) => T.indexOf(d)).replace(/[\u200b\u00a0]/g, " ").split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const stds = new Map(), strandOf = new Map(), inds = []; let curStd = null, last = null, curStrand = null;
  const reStrand = /^สาระที่\s*(\d+)\s*(.*)$/;
  const reStd = /^มาตรฐาน(?:การเรียนรู้)?(?:\s*ที่)?\s*([ก-ฮ])\s*(\d+)\s*\.\s*(\d+)\s*[:\-–]?\s*(.*)$/;
  const reInd = /^(?:([ก-ฮ])\s*(\d+)\s*\.\s*(\d+)\s+)?ป\.?\s*(\d)\s*\/\s*(\d+)\s*[:\-–.]?\s*(.*)$/;
  for (const l of lines) {
    const sm = l.match(reStrand); if (sm) { curStrand = { no: sm[1], name: sm[2].trim() }; last = null; continue; }
    if (/^(ตัวชี้วัด|ผลการเรียนรู้|ชั้น|สาระการเรียนรู้แกนกลาง)$/.test(l)) { last = last?.code ? null : last; continue; }
    let m = l.match(reStd);
    if (m) { curStd = `${m[1]} ${m[2]}.${m[3]}`; if (!stds.has(curStd)) stds.set(curStd, m[4]); strandOf.set(curStd, curStrand ?? { no: m[2], name: "" }); last = { std: curStd }; continue; }
    m = l.match(reInd);
    if (m) {
      const std = m[1] ? `${m[1]} ${m[2]}.${m[3]}` : curStd;
      if ((grade && Number(m[4]) !== grade) || !std) { last = null; continue; }
      const gr = Number(m[4]);
      let d = m[6], kind = null; const k = d.match(/\((ระหว่างทาง|ปลายทาง)\)\s*$/); if (k) { kind = k[1]; d = d.replace(k[0], "").trim(); }
      last = { code: `${std} ป.${gr}/${m[5]}`, grade: gr, standard_code: std, description: d, kind }; inds.push(last); continue;
    }
    if (last?.code) last.description = (last.description + " " + l).trim();
    else if (last?.std && stds.get(last.std) !== undefined) stds.set(last.std, (stds.get(last.std) + " " + l).trim());
  }
  inds.forEach((i) => { const k = i.description.match(/\((ระหว่างทาง|ปลายทาง)\)\s*$/); if (k) { i.kind = k[1]; i.description = i.description.replace(k[0], "").trim(); } });
  const seen = new Set(), out = inds.filter((i) => !seen.has(i.code) && seen.add(i.code));
  return { standards: [...stds].map(([standard_code, description]) => ({ standard_code, description, strand_no: strandOf.get(standard_code)?.no ?? null, strand_name: strandOf.get(standard_code)?.name || null })), indicators: out };
}

// ---- fetch curriculum indicators on demand (when the selected subject/grade has none in the DB)
const SRC_DOCS = { "ภาษาไทย": ["1KbyMm1nmBCeXTmvaEBd11XdNC1Kg6E3S", [22, 27, 31, 33, 33, 34]], "คณิตศาสตร์": ["1md7-JRZlSwKme8-BrMW6jSaCRVN6tBA3", [10, 16, 28, 22, 19, 21]], "วิทยาศาสตร์": ["1WHgfLEJniuNNSfvbX9VaEOmDaOlwqlOG", [15, 16, 25, 21, 32, 30]], "สังคม": ["1RFmH-pgQqVpbb-btPDAayeNss6DOTu2Y", [31, 34, 39, 38, 36, 39]], "ภาษาต่างประเทศ": ["19H6_GHYUfxnq6p3zb5KeAtTVAu0EAVVB", [16, 16, 18, 20, 20, 20]] };
function srcFor(name) { const k = Object.keys(SRC_DOCS).find((x) => String(name).includes(x)); return k ? { url: `https://docs.google.com/document/d/${SRC_DOCS[k][0]}/export?format=pdf`, expect: SRC_DOCS[k][1] } : null; }
async function fetchOfficial(subject, grade, curriculum) {
  const name = subjName(subject), src = srcFor(name);
  const cn = curriculum === "2551r60" ? "หลักสูตรแกนกลางการศึกษาขั้นพื้นฐาน พ.ศ. 2551 (ฉบับปรับปรุง พ.ศ. 2560)" : `หลักสูตร ${curriculum}`;
  const prompt = `ไปอ่านเอกสาร "มาตรฐานการเรียนรู้และตัวชี้วัด" กลุ่มสาระ${name} ของ${cn} ของ สพฐ./สสวท. ${src ? "เริ่มจากเอกสารนี้: " + src.url + " (ถ้าเปิดไม่ได้ให้ค้นเว็บหาเอกสารทางการ)" : "ค้นเว็บหาเอกสารทางการ (academic.obec.go.th, ipst.ac.th)"}
คัดลอกเฉพาะ ชั้นประถมศึกษาปีที่ ${grade} เป็นข้อความล้วน ห้ามแก้ไข ห้ามสรุป ห้ามแต่งเพิ่ม ถ้าหาไม่พบให้ตอบว่า NOTFOUND
รูปแบบ (ขึ้นบรรทัดใหม่ทุกสาระ มาตรฐาน และตัวชี้วัด):
สาระที่ N ชื่อสาระ
มาตรฐาน ท 1.1 ข้อความมาตรฐาน
ป.${grade}/1 ข้อความตัวชี้วัด (ระหว่างทาง|ปลายทาง ถ้าเอกสารระบุ)
ไม่ต้องมีคำอธิบายอื่น`;
  const { data: { session } } = await sb.auth.getSession();
  const res = await fetch(`${SUPABASE_URL}/functions/v1/curriculum-fetch`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}`, apikey: SUPABASE_KEY }, body: JSON.stringify({ prompt, system: "คุณคัดลอกข้อความจากเอกสารหลักสูตรทางการตามต้นฉบับเท่านั้น" }) });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) {
    const a = (out.attempts ?? []).slice(0, 3).map((x) => `${x.model}/${x.tools}: ${x.status} ${x.note}`).join(" | ");
    throw new Error(`${out.error || "ดึงไม่สำเร็จ"}${a ? " — " + a : ""}`);
  }
  refreshQuota(); const text = out.text;
  T1.fetchRaw = String(text).slice(0, 1500);
  const clean = String(text).replace(/[*#`>|]/g, "").replace(/^\s*[-•·]\s*/gm, "").replace(/^\s*\d+[.)]\s+(?=ป)/gm, "");
  if (/NOTFOUND/.test(clean) && !/ป\.?\s*\d\s*\/\s*\d/.test(clean)) return null;
  const r = parseCurriculumText(clean, grade);
  return r.indicators.length ? { ...r, expect: src?.expect?.[grade - 1] ?? null } : null;
}
// ---- สาระการเรียนรู้แกนกลาง (core content) per indicator — fetched once from the official document and stored per user
async function webResearch(plan, course, style) {
  const prompt = `ค้นเว็บหาแนวทางจัดการเรียนรู้เรื่อง "${plan.title}" วิชา${subjName(course.subject_id)} ชั้นประถมศึกษาปีที่ ${course.grade}${style ? ` แบบ${style}` : ""}
สรุปเป็นภาษาไทย ไม่เกิน 15 บรรทัด: เนื้อหาที่ถูกต้องตามหลักวิชาการ ตัวอย่างกิจกรรม/กติกา/อุปกรณ์ที่ครูนำไปใช้ได้ และท้ายสุดบอกชื่อเว็บหรือแหล่งที่มา ห้ามคัดลอกข้อความยาวจากเว็บ`;
  const { data: { session } } = await sb.auth.getSession();
  const res = await fetch(`${SUPABASE_URL}/functions/v1/curriculum-fetch`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}`, apikey: SUPABASE_KEY }, body: JSON.stringify({ prompt, system: "คุณเป็นผู้ช่วยครูประถม ค้นข้อมูลที่เชื่อถือได้และสรุปด้วยคำของตัวเอง" }) });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || "ค้นข้อมูลภายนอกไม่สำเร็จ");
  refreshQuota(); return String(out.text ?? "").slice(0, 3000);
}
async function fetchCore(subject, grade, curriculum, inds) {
  const name = subjName(subject), src = srcFor(name);
  const cn = curriculum === "2551r60" ? "หลักสูตรแกนกลางการศึกษาขั้นพื้นฐาน พ.ศ. 2551 (ฉบับปรับปรุง พ.ศ. 2560)" : `หลักสูตร ${curriculum}`;
  const prompt = `ไปอ่านเอกสาร "ตัวชี้วัดและสาระการเรียนรู้แกนกลาง" กลุ่มสาระ${name} ของ${cn} ${src ? "เริ่มจากเอกสารนี้: " + src.url + " (ถ้าเปิดไม่ได้ให้ค้นเว็บหาเอกสารทางการ)" : "ค้นเว็บหาเอกสารทางการ (academic.obec.go.th, ipst.ac.th)"}
ในตารางของชั้นประถมศึกษาปีที่ ${grade} คอลัมน์ขวาคือ "สาระการเรียนรู้แกนกลาง" ให้คัดลอกเนื้อหาของคอลัมน์นั้นที่อยู่ตรงกับตัวชี้วัดแต่ละข้อด้านล่าง ตามต้นฉบับ ห้ามแต่งเพิ่ม ห้ามสรุป (ถ้าหลายตัวชี้วัดใช้สาระเดียวกัน ให้ใส่ซ้ำได้)
ตัวชี้วัด:
${inds.map((i) => `${i.code} ${i.description}`).join("\n")}
รูปแบบคำตอบ บรรทัดละ 1 ตัวชี้วัด ใช้รหัสตามที่ให้ไว้ทุกตัวอักษร: รหัสตัวชี้วัด :: สาระการเรียนรู้แกนกลาง (หลายข้อย่อยคั่นด้วย ; )
ถ้าหาไม่พบให้ตอบว่า NOTFOUND`;
  const { data: { session } } = await sb.auth.getSession();
  const res = await fetch(`${SUPABASE_URL}/functions/v1/curriculum-fetch`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}`, apikey: SUPABASE_KEY }, body: JSON.stringify({ prompt, system: "คุณคัดลอกข้อความจากเอกสารหลักสูตรทางการตามต้นฉบับเท่านั้น" }) });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || "ดึงสาระแกนกลางไม่สำเร็จ");
  refreshQuota();
  const norm = (t) => String(t).replace(/\s+/g, "").replace(/[๐-๙]/g, (d) => "๐๑๒๓๔๕๖๗๘๙".indexOf(d));
  const byKey = new Map(inds.map((i) => [norm(i.code), i.code])), got = {};
  String(out.text ?? "").replace(/[*`#>|]/g, "").split(/\r?\n/).forEach((l) => {
    const m = l.match(/^\s*[-•·]?\s*(.+?)\s*::\s*(.+)$/); if (!m) return;
    const code = byKey.get(norm(m[1])); if (code && m[2].trim() && !/NOTFOUND/.test(m[2])) got[code] = m[2].trim().slice(0, 800);
  });
  return got;
}
let IMP = null;
async function indicatorsFor(cs) {
  if (!cs) return [];
  if (S.indCache[cs.id]) return S.indCache[cs.id];
  const r = await loadInds(cs.curriculum_id, cs.subject_id, cs.grade);
  return (S.indCache[cs.id] = r);
}
function drawWsBar() {
  const box = $("#wsBox"); if (!box) return;
  if (!WSP.id || WSP.list.length === 0) { box.classList.add("hidden"); return; }
  box.classList.remove("hidden");
  box.innerHTML = `<span class="muted small">ชุด</span><select id="wsSel">${WSP.list.map((w) => `<option value="${w.id}" ${w.id === WSP.id ? "selected" : ""}>${esc(w.name)}</option>`).join("")}</select>
    <button type="button" class="btn small" data-act="ws-new" title="สร้างชุดใหม่">＋</button><button type="button" class="btn small ghost" data-act="ws-ren" title="เปลี่ยนชื่อชุด">✎</button><button type="button" class="btn small ghost" data-act="ws-del" title="ลบชุดนี้">🗑</button>`;
  $("#wsSel").addEventListener("change", (e) => switchWs(e.target.value));
}
async function switchWs(id) {
  if (id === WSP.id) return;
  WSP.id = id; try { localStorage.setItem("lp_ws", id); } catch {}
  Object.assign(S, { cs: null, course: null, rows: [], units: [], unit: null, plans: [], plan: null, refs: null, indCache: {}, subjF: null });
  BK.books = null; BK.book = null; SCH.cur = null; SCH.data = null; T13.items = null; T13.header = null;
  toast("เปลี่ยนชุดแล้ว กำลังโหลด...", "ok"); await loadAll();
}
// ---- subject hub: filter lists by chosen subject (หมวดวิชา) ----
S.subjF = null;
const vis = (arr) => (S.subjF ? arr.filter((x) => x.subject_id === S.subjF) : arr);
const subjShort = (n) => String(n).replace(/^กลุ่มสาระการเรียนรู้/, "").trim();
function drawSubjBar() {
  let bar = $("#subjBar");
  if (!bar) { bar = document.createElement("div"); bar.id = "subjBar"; bar.className = "subjbar"; $("main").prepend(bar); }
  const cnt = (id) => S.curStructs.filter((c) => c.subject_id === id).length + S.courses.filter((c) => c.subject_id === id).length;
  bar.innerHTML = `<button type="button" class="schip ${S.subjF ? "" : "on"}" data-act="subj-pick" data-id="">📚 ทุกวิชา</button>` + (S.subjects || []).map((x) => `<button type="button" class="schip ${S.subjF === x.id ? "on" : ""}" data-act="subj-pick" data-id="${x.id}">${esc(subjShort(x.name))}${cnt(x.id) ? ` <b>${cnt(x.id)}</b>` : ""}</button>`).join("");
}
async function pickSubject(id) {
  S.subjF = id; try { localStorage.setItem(wsk("lp_subj"), id ?? ""); } catch {}
  if (id) {
    T1.subject = id; BK.subject = id;
    if (S.course && S.course.subject_id !== id) {
      const c = S.courses.find((x) => x.subject_id === id) ?? null;
      S.course = c; S.cs = c ? csOfCourse(c) : (S.curStructs.find((x) => x.subject_id === id) ?? null);
      if (c) { await loadRows(); await loadUnits(); } else { S.rows = []; S.units = []; S.unit = null; S.plans = []; S.plan = null; }
    } else if (!S.course && S.cs && S.cs.subject_id !== id) S.cs = S.curStructs.find((x) => x.subject_id === id) ?? null;
  }
  drawSubjBar(); saveSel();
  go(!id || S.tab === "t7" ? (S.tab === "t7" ? "t7" : "t1") : (S.course || ["t1", "t0", "t9", "t2"].includes(S.tab) ? S.tab : "t1"));
}
const hubCard = () => {
  if (S.subjF) { const sj = S.subjects.find((x) => x.id === S.subjF), nc = S.curStructs.filter((c) => c.subject_id === S.subjF).length, nr = S.courses.filter((c) => c.subject_id === S.subjF).length;
    return `<div class="card hub"><div class="row" style="justify-content:space-between"><div><h2 style="margin:0">หมวดวิชา: ${esc(sj?.name ?? "")}</h2><div class="muted small">หลักสูตรที่สร้างไว้ ${nc} รายการ · รายวิชา ${nr} รายการ — ด้านล่างเห็นเฉพาะของวิชานี้</div></div><button type="button" class="btn small" data-act="subj-pick" data-id="">← ทุกวิชา</button></div></div>`; }
  return `<div class="card hub"><h2 style="margin:0 0 8px">ภาพรวมทุกวิชา</h2><div class="hubgrid">${S.subjects.map((x) => { const nc = S.curStructs.filter((c) => c.subject_id === x.id).length, nr = S.courses.filter((c) => c.subject_id === x.id).length;
    return `<div class="hubitem"><b>${esc(subjShort(x.name))}</b><div class="muted small">หลักสูตร ${nc} · รายวิชา ${nr}</div><button type="button" class="btn small ${nc || nr ? "" : "primary"}" data-act="subj-pick" data-id="${x.id}">${nc || nr ? "เปิดวิชานี้" : "＋ สร้างหลักสูตรวิชานี้"}</button></div>`; }).join("")}</div></div>`;
};
const csOfCourse = (c) => S.curStructs.find((x) => x.id === c?.curriculum_structure_id) ?? null;
async function courseIndicators() {
  const cs = csOfCourse(S.course) ?? (S.course ? { id: "c" + S.course.id, curriculum_id: S.course.curriculum_id, subject_id: S.course.subject_id, grade: S.course.grade } : null);
  return indicatorsFor(cs);
}

// ---------- navigation ----------
function go(tab) {
  if (S.tab === "t5" && tab !== "t5" && $("#pTitle")) { try { collectPlan(); autosavePlan(); } catch {} }
  S.tab = tab; saveSel();
  $$(".tab").forEach((t) => t.classList.toggle("active", t.id === tab));
  $$(".step").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  const c = S.course ? `${subjName(S.course.subject_id)} ป.${S.course.grade} · ${S.course.curriculum_id}` : S.cs ? `${subjName(S.cs.subject_id)} ป.${S.cs.grade} · ${S.cs.curriculum_id}` : "";
  $("#crumb").textContent = c; drawWsBar(); drawSubjBar();
  ({ t13: render13, t12: render12, t11: render11, t10: render10, t1: render1, t2: render2, t3: render3, t4: render4, t5: render5, t6: render6, t7: render7, t8: render8, t9: render9, t0: render0 })[tab]();
}
$("#steps").addEventListener("click", (e) => { const b = e.target.closest("[data-tab]"); if (b) go(b.dataset.tab); });

// ---------- AI ----------
const ptDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
const keyUsed = (k) => (k.used_day === ptDay() ? k.used_today ?? 0 : 0);
const qColor = (pct) => `hsl(${Math.round(120 * (1 - Math.min(1, Math.max(0, pct))))} 75% 45%)`;
const qBar = (used, limit, h = 10) => { const pct = limit ? used / limit : 0; return `<div class="qbar" style="height:${h}px"><i style="width:${Math.min(100, Math.round(pct * 100))}%;background:${qColor(pct)}"></i></div>`; };
function drawQuota() {
  const el = $("#quota"); if (!el) return;
  const ks = (S.keys ?? []).filter((k) => k.enabled);
  if (!ks.length) { el.innerHTML = '<span class="muted small">ยังไม่มีคีย์ AI</span>'; return; }
  const used = ks.reduce((a, k) => a + keyUsed(k), 0), lim = ks.reduce((a, k) => a + (k.daily_limit ?? 250), 0), pct = lim ? used / lim : 0;
  el.title = `โควตา AI วันนี้: ใช้ ${used} จาก ${lim} ครั้ง (นับเอง รีเซ็ตเที่ยงคืนเวลาแปซิฟิก)`;
  el.innerHTML = `<span class="small">AI ${used}/${lim}</span>${qBar(used, lim, 8)}${pct >= 1 ? '<span class="pill bad">เต็ม</span>' : ""}`;
}
async function refreshQuota() { try { S.keys = must(await sb.from("api_keys").select(KEYCOLS).order("priority").order("created_at")); drawQuota(); } catch {} }
const pickRows = (out) => Array.isArray(out) ? out : [out?.rows, out?.units, out?.structure, ...Object.values(out ?? {})].find((x) => Array.isArray(x) && x.length && typeof x[0] === "object") ?? [];
function tolerantJson(t) {
  try { return JSON.parse(t); } catch {}
  const a = t.indexOf("{"), b = t.lastIndexOf("}"); if (a < 0) return undefined;
  const body = b > a ? t.slice(a, b + 1) : t.slice(a);
  const fix = (x) => x.replace(/[\u0000-\u001f]/g, (c) => c === "\n" ? "\\n" : c === "\t" ? "\\t" : c === "\r" ? "" : "");
  const tries = [body, fix(body)];
  for (const x of tries) { try { return JSON.parse(x); } catch {} }
  // truncated answer: close open string/brackets
  let x = fix(t.slice(a)), st = [], inS = false, esc = false;
  for (const ch of x) { if (inS) { if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === '"') inS = false; } else if (ch === '"') inS = true; else if (ch === "{" || ch === "[") st.push(ch); else if (ch === "}" || ch === "]") st.pop(); }
  x = x.replace(/,\s*$/, "") + (inS ? '"' : "") + st.reverse().map((c) => c === "{" ? "}" : "]").join("");
  try { return JSON.parse(x); } catch {}
  return undefined;
}
async function callAI(prompt, { json = true, system = SYSTEM_PROMPT, files, grounding, _retry, keyOffset } = {}) {
  const { data: { session } } = await sb.auth.getSession();
  const res = await fetch(`${SUPABASE_URL}/functions/v1/ai-generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}`, apikey: SUPABASE_KEY },
    body: JSON.stringify({ prompt, system: system === SYSTEM_PROMPT && !grounding ? system + knowledgeFor(prompt) : system, json: grounding ? false : json, files, grounding: grounding || undefined, key_offset: keyOffset || undefined, model: S.settings?.ai_model && S.settings.ai_model !== "gemini-2.5-flash" ? S.settings.ai_model : undefined }),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (out.code === "NO_KEYS") throw new Error("ยังไม่มี API key — ไปที่แถบ ⚙ ตั้งค่า แล้วเพิ่มคีย์ก่อน");
    throw new Error(out.error || "เรียก AI ไม่สำเร็จ");
  }
  refreshQuota();
  const used = out.attempts?.length ? ` (สลับคีย์ ${out.attempts.length} ครั้ง ใช้ "${out.key_label}")` : "";
  if (used) toast("ใช้คีย์สำรอง" + used);
  if (!json) return out.text;
  const clean = out.text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
  const got = tolerantJson(clean);
  if (got !== undefined) return deepFixMath(got);
  if (!_retry) return callAI(prompt + "\n\nสำคัญ: ตอบเป็น JSON ที่ถูกต้องสมบูรณ์เท่านั้น ห้ามมีข้อความอื่น ห้ามขึ้นบรรทัดใหม่ดิบในค่าสตริง (ใช้ \\n) และให้สั้นกระชับพอที่จะจบครบ", { json, system, files, grounding, _retry: true, keyOffset });
  throw new Error("AI ตอบไม่เป็น JSON ลองกดอีกครั้ง (คำตอบยาวเกินหรือถูกตัด)");
}

const KEY_STYLE = (answers, total) => `Edit this worksheet image into its ANSWER KEY. Keep the black-and-white line-art design, layout, illustrations, fonts and ALL printed Thai text EXACTLY the same, do not redesign anything. Add the correct answers on the answer lines in red handwriting-style Thai, write the score in red beside each item like "(1 คะแนน)", add a small badge "เฉลย" at the top corner, and in the score box at the bottom write "คะแนนเต็ม ${total} คะแนน". Answers (copy exactly):\n${answers}`;
const wsScores = (n, count) => { const per = count ? Math.round((n / count) * 2) / 2 : 1; return per; };
async function mkAnswers(k) {
  if (k.answers) return k.answers;
  const out = await callAI(`เขียนเฉลยใบงานต่อไปนี้ สำหรับครู ชั้นประถมศึกษาปีที่ ${S.course?.grade ?? ""} เรื่อง ${S.plan?.title ?? ""}
ใบงาน:
${String(k.content || k.prompt || "").slice(0, 3000)}
ตอบเป็น JSON: {"answers":["ข้อ 1: คำตอบสั้นกระชับ (1 คะแนน)","ข้อ 2: ... (1 คะแนน)"],"total":จำนวนคะแนนเต็มรวม} ให้ครบทุกข้อของใบงาน ทุกข้อต้องมีคะแนนกำกับท้ายข้อ (ปกติข้อละ 1 คะแนน) และ total ต้องเท่ากับผลรวมคะแนนทุกข้อ ภาษาไทยสะกดถูกต้อง`);
  const arr = (out.answers ?? []).map(String);
  k.total = Number(out.total) > 0 ? Number(out.total) : arr.length;
  return (k.answers = arr.join("\n") + `\nรวม ${k.total} คะแนน`);
}
async function mkGenerate(sec, i, ask) {
  const k = sec.media_kit?.[i]; if (!k) return; const old = mkAtt(sec, k);
  if (ask && !confirm(old ? `สร้างรูป "${k.name}" ใหม่ รูปเดิมจะถูกแทนที่ และใช้เครดิต OpenAI ${k.type === "ใบงาน" ? "2 รูป (ใบงาน + เฉลย)" : "1 รูป"} ดำเนินการต่อ?` : `สร้างรูป "${k.name}" ด้วย ChatGPT API ${k.type === "ใบงาน" ? "2 รูป (ใบงาน + เฉลย)" : "1 รูป"} จะใช้เครดิต OpenAI ของคุณ ดำเนินการต่อ?`)) return;
  if (ask) toast("ChatGPT กำลังวาดรูป อาจใช้เวลา 30-90 วินาที ห้ามปิดหน้าเว็บ...");
  const isWs = k.type === "ใบงาน", answers = isWs ? await mkAnswers(k) : "";
  const img = await callOpenAIImage(mkFullPrompt(k)), atts = sec.attachments ??= [];
  const data = await imgToData(new File([b64Blob(img)], "media.png", { type: "image/png" }), 1800);
  let a = mkAtt(sec, k); if (!a) { a = { title: k.name, body: "", images: [] }; atts.push(a); }
  a.hidden = false; a.images = [data];
  await savePlan();
  if (isWs) {
    if (ask) toast("ได้ใบงานแล้ว กำลังสร้างเฉลยให้เหมือนกัน... (อีก 30-90 วินาที)");
    if (ask) renderPlanEditor();
    const key = await callOpenAIImage(KEY_STYLE(answers, k.total ?? ""), img);
    const t = "เฉลย " + k.name; let ka = atts.find((x) => x.title === t); if (!ka) { ka = { title: t, body: "", images: [] }; atts.splice(atts.indexOf(a) + 1, 0, ka); }
    ka.hidden = false; ka.images = [await imgToData(new File([b64Blob(key)], "key.png", { type: "image/png" }), 1800)];
    await savePlan();
  }
  if (ask) { renderPlanEditor(); toast(`✔ สร้าง "${k.name}"${isWs ? " + เฉลย" : ""} และแนบท้ายแผนแล้ว ตรวจคำสะกดก่อนใช้`, "ok"); }
}
async function callOpenAIImage(prompt, refB64) {
  const { data: { session } } = await sb.auth.getSession();
  S.genN = (S.genN ?? 0) + 1; window.onbeforeunload = () => "กำลังสร้างรูปอยู่ ถ้าออกตอนนี้รูปจะไม่ถูกแนบ";
  let res, out;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/openai-image`, {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}`, apikey: SUPABASE_KEY },
      body: JSON.stringify({ prompt, image_b64: refB64 || undefined, quality: "medium" }),
    });
    out = await res.json().catch(() => ({}));
  } finally { if (--S.genN <= 0) window.onbeforeunload = null; }
  if (res.ok) { try { await saveWallet({ images: (S.wallet?.images ?? 0) + 1 }); } catch {} }
  if (!res.ok) throw new Error(/NO_KEY/.test(out.error ?? "") ? "ยังไม่ได้ตั้งคีย์ OPENAI_API_KEY ใน Supabase" : (out.error || "สร้างรูปด้วย ChatGPT ไม่สำเร็จ"));
  return out.image.data;
}
const b64Blob = (b64, mime = "image/png") => new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: mime });
async function callImage(prompt, { aspect = "3:4", files } = {}) {
  const { data: { session } } = await sb.auth.getSession();
  const res = await fetch(`${SUPABASE_URL}/functions/v1/ai-generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}`, apikey: SUPABASE_KEY },
    body: JSON.stringify({ prompt, image: true, aspect, files }),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || "สร้างรูปไม่สำเร็จ");
  const bin = atob(out.image.data), u8 = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new Blob([u8], { type: out.image.mime || "image/png" });
}

// ---------- reading images / PDFs ----------
async function fileToPart(file) {
  const b64 = (buf) => { let s = ""; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  if (file.type === "application/pdf") { if (file.size > 15e6) throw new Error(`${file.name} ใหญ่เกิน 15MB`); return { mime: "application/pdf", data: b64(await file.arrayBuffer()) }; }
  try {
    const bmp = await createImageBitmap(file); const max = 2000, k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.88));
    return { mime: "image/jpeg", data: b64(await blob.arrayBuffer()) };
  } catch { if (file.size > 15e6) throw new Error(`${file.name} ใหญ่เกิน 15MB`); return { mime: file.type || "image/jpeg", data: b64(await file.arrayBuffer()) }; }
}
const normCode = (c) => String(c ?? "").replace(/[๐-๙]/g, (d) => "๐๑๒๓๔๕๖๗๘๙".indexOf(d)).replace(/\s+/g, "").replace(/^([ก-ฮ])\.?/, "$1");
function matchCodes(list, valid) { const m = new Map(valid.map((i) => [normCode(i.code), i.code])); const ok = [], bad = []; (list ?? []).forEach((c) => { const v = m.get(normCode(c)); v ? ok.includes(v) || ok.push(v) : bad.push(String(c)); }); return { ok, bad }; }

// ---------- read teaching schedule from .docx (deterministic) ----------
const thToAr = (x) => String(x ?? "").replace(/[๐-๙]/g, (d) => "๐๑๒๓๔๕๖๗๘๙".indexOf(d));
async function docxBody(file) {
  const JSZip = globalThis.__JSZip ?? (await import("https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm")).default;
  const z = await JSZip.loadAsync(await file.arrayBuffer()); const xml = await z.file("word/document.xml")?.async("string");
  if (!xml) throw new Error("ไฟล์ .docx ไม่ถูกต้อง");
  const doc = new DOMParser().parseFromString(xml, "application/xml"), W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const txt = (el) => [...el.getElementsByTagNameNS(W, "t")].map((t) => t.textContent).join("").replace(/\s+/g, " ").trim();
  const body = doc.getElementsByTagNameNS(W, "body")[0], out = [];
  for (const ch of [...body.childNodes]) {
    if (ch.localName === "p") { const t = txt(ch); if (t) out.push({ p: t }); }
    else if (ch.localName === "tbl") {
      const last = []; const rows = [...ch.childNodes].filter((r) => r.localName === "tr").map((tr) => { const row = [];
        [...tr.childNodes].filter((c) => c.localName === "tc").forEach((tc) => {
          const pr = [...tc.childNodes].find((q) => q.localName === "tcPr"), gs = Number(pr && [...pr.childNodes].find((q) => q.localName === "gridSpan")?.getAttributeNS(W, "val")) || 1;
          const vm = pr && [...pr.childNodes].find((q) => q.localName === "vMerge"), cont = vm && vm.getAttributeNS(W, "val") !== "restart";
          let t = [...tc.childNodes].filter((q) => q.localName === "p").map(txt).filter(Boolean).join(" / ");
          const col = row.length; if (cont && !t) t = last[col] ?? ""; else if (vm) last[col] = t;
          for (let k = 0; k < gs; k++) row.push(t);
        }); return row; });
      out.push({ t: rows });
    }
  }
  return out;
}
const bodyText = (b) => b.map((x) => x.p ?? x.t.map((r) => r.join(" | ")).join("\n")).join("\n");
function parseSchedule(blocks, course) {
  const warn = []; let sums = [], hours = []; let head = { grade: null, sem: null };
  for (const b of blocks) {
    if (b.p) { const g = thToAr(b.p).match(/ชั้นประถมศึกษาปีที่\s*(\d)/), m = thToAr(b.p).match(/ภาคเรียนที่\s*(\d)/); if (g) head.grade = Number(g[1]); if (m) head.sem = Number(m[1]); continue; }
    const h = b.t[0]?.join(" ") ?? "";
    if (/หน่วยการเรียนรู้/.test(h) && /คะแนน/.test(h)) sums.push({ rows: b.t.slice(1), head: { ...head } });
    else if (/ชั่วโมงที่/.test(h) && /มาตรฐาน|ตัวชี้วัด/.test(h)) hours.push({ rows: b.t.slice(1), head: { ...head } });
  }
  if (!sums.length) return null;
  const gOf = (x) => x.head.grade;
  if ([...sums, ...hours].some(gOf) && course) {
    if (!sums.some((x) => gOf(x) === course.grade)) return { rows: [], warn: [], notFound: true };
    const mine = (x) => !gOf(x) || gOf(x) === course.grade; sums = sums.filter(mine); hours = hours.filter(mine);
  }
  const rows = [], numOf = (x) => num(thToAr(x).replace(/[^\d.]/g, ""));
  sums.forEach((sm, si) => {
    const sem = si + 1, hr = hours[si];
    if (sm.head.sem && sm.head.sem !== sem) warn.push(`หัวกระดาษของตารางที่ ${si + 1} เขียน "ภาคเรียนที่ ${sm.head.sem}" แต่เป็นตารางลำดับที่ ${si + 1} จึงนับเป็นภาคเรียนที่ ${sem}`);
    if (sm.head.grade && course && sm.head.grade !== course.grade) warn.push(`หัวกระดาษตารางที่ ${si + 1} เขียนชั้น ป.${sm.head.grade} แต่รายวิชานี้คือ ป.${course.grade}`);
    if (!hr) warn.push(`ไม่พบตารางรายชั่วโมงของภาคเรียนที่ ${sem} ตัวชี้วัดรายแผนจะว่าง`);
    const hmap = (hr?.rows ?? []).map((r) => ({ title: r[1] ?? "", hours: numOf(r[2]) || 1, codes: String(r[3] ?? "").split(/[,;،\n]+/).map((x) => x.trim()).filter(Boolean), used: false }));
    const units = new Map(); let stated = null; const rowsBefore = rows.length;
    sm.rows.forEach((r) => {
      const a = r[0] ?? "", title = r[1] ?? "";
      if (/^รวม/.test(a) || /^รวม/.test(title)) { if (/สอนในชั้นเรียน/.test(a + title)) stated = { h: numOf(r[2]), s: numOf(r[3]) }; return; }
      if (/^สอบ/.test(a)) { rows.push({ kind: "exam", semester: sem, name: a.replace(/\s*\(.*$/, "").trim(), indicator_codes: [], hours: numOf(r[2]), score_weight: numOf(r[3]), plans: [] }); return; }
      const uname = a.replace(/^หน่วยที่\s*[\d๐-๙]+\s*[:/]?\s*/, "").replace(/^[:/\s]+/, "").trim() || a;
      if (!units.has(uname)) { const u = { kind: "unit", semester: sem, name: uname, indicator_codes: [], hours: 0, score_weight: 0, plans: [] }; units.set(uname, u); rows.push(u); }
      const u = units.get(uname), hm = hmap.find((x) => !x.used && x.title.replace(/\s+/g, "") === title.replace(/\s+/g, ""));
      if (hm) hm.used = true; else warn.push(`เรื่อง "${title}" (ภาค ${sem}) ไม่พบในตารางรายชั่วโมง`);
      const hrs = numOf(r[2]) || 1; u.hours += hrs; u.score_weight += numOf(r[3]);
      u.plans.push({ title, hours: hrs, codes: hm?.codes ?? [] });
    });
    hmap.filter((x) => !x.used).forEach((x) => warn.push(`รายชั่วโมง "${x.title}" (ภาค ${sem}) ไม่มีในตารางสรุปหน่วย`));
    const mine = rows.slice(rowsBefore).filter((x) => x.kind === "unit"), ah = mine.reduce((a, x) => a + x.hours, 0), as = mine.reduce((a, x) => a + x.score_weight, 0);
    if (stated && (stated.h !== ah || stated.s !== as)) warn.push(`ภาคเรียนที่ ${sem}: เอกสารเขียน "รวมสอนในชั้นเรียน" ${stated.h} ชั่วโมง ${stated.s} คะแนน แต่นับจากรายการจริงได้ ${ah} ชั่วโมง ${as} คะแนน (ระบบใช้ตัวเลขที่นับจริง)`);
  });
  rows.filter((r) => r.kind === "unit").forEach((u) => { u.codes_raw = [...new Set(u.plans.flatMap((p) => p.codes))]; });
  return { rows, warn };
}
function resolveSchedule(parsed, inds) {
  parsed.rows.forEach((r) => {
    if (r.kind !== "unit") { r.bad = []; return; }
    const bad = [];
    r.plans.forEach((p) => { const m = matchCodes(p.codes, inds); p.indicator_codes = m.ok; bad.push(...m.bad); });
    r.indicator_codes = [...new Set(r.plans.flatMap((p) => p.indicator_codes))]; r.bad = [...new Set(bad)];
  });
  return parsed;
}
function scheduleChecks(READ, course, inds) {
  const rows = READ.rows, items = [], units = rows.filter((r) => r.kind === "unit");
  const H = rows.reduce((a, r) => a + num(r.hours), 0), SC = rows.reduce((a, r) => a + num(r.score_weight), 0);
  items.push({ ok: H === course.total_hours, t: `ชั่วโมงรวม ${H} / ${course.total_hours} ตามรายวิชา`, fix: H !== course.total_hours ? "set-hours" : null, fix2: H < course.total_hours ? "fill-hours" : null });
  [1, 2].forEach((m) => { const h = rows.filter((r) => r.semester === m).reduce((a, r) => a + num(r.hours), 0); if (h) items.push({ ok: Math.abs(h - course.total_hours / 2) < 1, t: `ภาคเรียนที่ ${m}: ${h} ชั่วโมง (ควร ${course.total_hours / 2})` }); });
  items.push({ ok: SC === 100, t: `คะแนนรวม ${SC} / 100`, fix: SC !== 100 ? "balance" : null });
  items.push({ ok: rows.filter((r) => r.kind === "exam").length >= (course.semester_count ?? 2), t: `แถวสอบปลายภาค ${rows.filter((r) => r.kind === "exam").length} / ${course.semester_count ?? 2} ภาคเรียน`, fix: rows.filter((r) => r.kind === "exam").length < (course.semester_count ?? 2) ? "add-exam" : null });
  const used = new Set(units.flatMap((r) => r.indicator_codes)), miss = inds.filter((i) => !used.has(i.code));
  items.push({ ok: !miss.length, t: `ตัวชี้วัดของหลักสูตรที่กำหนดการครอบคลุม ${inds.length - miss.length} / ${inds.length}`, miss });
  const bad = units.flatMap((r) => r.bad ?? []); if (bad.length) items.push({ ok: false, t: `รหัสตัวชี้วัดที่ไม่มีในหลักสูตร (ไม่ถูกนำไปใช้): ${[...new Set(bad)].join(", ")}` });
  const noCode = units.flatMap((r) => r.plans.filter((p) => !(p.indicator_codes ?? []).length).map((p) => p.title)); if (noCode.length) items.push({ ok: false, t: `แผนที่ไม่มีตัวชี้วัด ${noCode.length} แผน: ${noCode.slice(0, 3).join(", ")}${noCode.length > 3 ? "..." : ""}` });
  READ.warn?.forEach((w) => items.push({ ok: false, warn: true, t: w }));
  return items;
}

// ---------- generic "ข้อมูลจากครู" input (text + files) ----------
const inBox = (id, ph = "พิมพ์ข้อมูลที่ครูให้มา เช่น ชื่อหัวข้อ เนื้อหาที่สอน ตัวชี้วัด หรือวางข้อความจากเอกสาร") => `<details class="card" style="padding:8px;margin:8px 0"><summary class="small"><b>📎 ข้อมูลจากครู</b> <span class="muted">ใส่แค่บางช่องก็ได้ ระบบวิเคราะห์เติมที่ขาดตามหลักสูตร</span></summary><textarea id="${id}T" rows="4" placeholder="${ph}"></textarea><label class="small">แนบไฟล์ (Word / PDF / รูป / .txt)<input type="file" id="${id}F" accept="image/*,application/pdf,.docx,.txt" multiple></label></details>`;
async function readIn(id) {
  let text = ($("#" + id + "T")?.value ?? "").trim(); const files = [];
  for (const f of [...($("#" + id + "F")?.files ?? [])]) {
    if (/\.docx$/i.test(f.name)) text += `\n--- ${f.name} ---\n` + bodyText(await docxBody(f));
    else if (/\.txt$/i.test(f.name) || f.type === "text/plain") text += `\n--- ${f.name} ---\n` + (await f.text());
    else files.push(await fileToPart(f));
  }
  return { text: text.trim(), files: files.length ? files : undefined, has: !!(text.trim() || files.length) };
}
let READ = null;

// =====================================================================
// TAB 1 — school curriculum structure
// =====================================================================
const T1 = { subject: 5, curriculum: "2551r60", grade: 5, ind: null, std: null, total: 80, week: 2 };
const optList = (arr, val, label) => arr.map((o) => `<option value="${esc(o[val])}">${esc(o[label])}</option>`).join("");

function restartCard() {
  const sj = T1.subject, gr = T1.grade, nc = S.courses.filter((c) => c.subject_id === sj && c.grade === gr).length, ns = S.curStructs.filter((c) => c.subject_id === sj && c.grade === gr).length;
  return `<div class="card" style="border-color:#e8b4b4;background:#fff7f7"><div class="row spread"><div><b>🔄 ล้างแล้วเริ่มใหม่</b> <span class="muted small">— ${esc(subjName(sj))} ป.${gr}: ${ns} โครงสร้างหลักสูตร · ${nc} รายวิชา (รวมหน่วยและแผน)</span><div class="muted small">ล้างงานของวิชา/ชั้นนี้ตั้งแต่ขั้นแรก ชั้นอื่น หลักสูตรแกนกลาง ข้อมูลโรงเรียนและเอกสารอ้างอิงไม่ถูกลบ (เปลี่ยนวิชา/ชั้นที่ช่องด้านล่างก่อนกด)</div></div><button class="btn small danger" data-act="t1-restart" ${ns + nc ? "" : "disabled"}>ล้างแล้วเริ่มใหม่</button></div></div>`;
}
function render1() {
  const el = $("#t1");
  el.innerHTML = `${hubCard()}<div id="rstBox">${restartCard()}</div><div id="schBox"></div>
  <div class="card accent">
    <h2>0 · โครงสร้างหลักสูตรวิชา (ตัวชี้วัดและเวลาเรียนของวิชา)</h2>
    <p class="muted">เลือกวิชา ชั้น และหลักสูตร ระบบจะดึงมาตรฐานและตัวชี้วัดจริงจากฐานข้อมูลหลักสูตร (ไม่ให้ AI เดา)</p>
    <div class="grid">
      <label>กลุ่มสาระ/วิชา<select id="t1s">${optList(S.subjects, "id", "name")}</select></label>
      <label>หลักสูตร<select id="t1c">${S.curricula.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></label>
      <label>ชั้น<select id="t1g">${[1, 2, 3, 4, 5, 6].map((g) => `<option value="${g}">ป.${g}</option>`).join("")}</select></label>
    </div>
    <div class="row" style="margin-top:10px"><button class="btn primary" id="t1load" data-act="t1-load">ดึงมาตรฐานและตัวชี้วัด</button></div>
  </div>
  <div class="card" style="padding:10px"><b>📎 แนบไฟล์หลักสูตร</b> <span class="muted small">PDF / Word / รูป / .txt ของวิชาและชั้นที่เลือก (เช่น ไฟล์ตัวชี้วัดจาก สพฐ.) AI จะถอดเฉพาะชั้นที่เลือกให้</span>
    <details class="card" style="padding:8px;margin:8px 0" open><summary class="small"><b>🔗 ไม่มีไฟล์? ดาวน์โหลดจากเว็บทางการ (ทำครั้งเดียวต่อวิชา/ชั้น)</b></summary>
      <ol class="small" style="margin:6px 0 0 18px;line-height:1.7">
        <li>กดลิงก์ <a href="https://www.academic.obec.go.th/web/news/view/75" target="_blank" rel="noopener"><b>สพฐ. — มาตรฐานการเรียนรู้และตัวชี้วัด</b></a> (เปิดในแท็บใหม่) ทุกกลุ่มสาระยกเว้นคณิต/วิทย์/เทคโนโลยี</li>
        <li>คณิตศาสตร์ วิทยาศาสตร์ เทคโนโลยี ดูที่ <a href="https://www.ipst.ac.th" target="_blank" rel="noopener"><b>สสวท. (ipst.ac.th)</b></a> ค้นคำว่า “ตัวชี้วัด ฉบับปรับปรุง 2560”</li>
        <li>เลือกไฟล์ของ <b>กลุ่มสาระที่ต้องการ</b> แล้วกดดาวน์โหลด (ไฟล์ PDF หรือ Word) ไฟล์จะอยู่ในแอป “ไฟล์” ของ iPad</li>
        <li>กลับมาหน้านี้ เลือก <b>วิชา หลักสูตร และชั้น</b> ให้ตรงกับไฟล์ แล้วกด “เลือกไฟล์” ด้านล่าง เลือกไฟล์ที่เพิ่งโหลด (เลือกได้หลายไฟล์พร้อมกัน เช่น ไฟล์หลักสูตรกับไฟล์ประกอบอื่น ๆ)</li>
        <li>กด <b>อ่านไฟล์</b> รอสักครู่ แล้วตรวจจำนวนตัวชี้วัดในกล่องเหลือง ถ้าถูกกด “บันทึกไว้ใช้ครั้งต่อไป”</li>
      </ol><p class="muted small" style="margin:6px 0 0">ไฟล์ใหญ่เกิน 15 MB แนบไม่ได้ ให้แยกเฉพาะหน้าของชั้นนั้นก่อน ลิงก์เป็นหน้าข่าวของเว็บ ถ้าเปิดแล้วไม่เจอไฟล์ ให้ค้นชื่อกลุ่มสาระในเว็บนั้น</p></details>
    <div class="row" style="margin-top:6px"><input type="file" id="t1file" accept="application/pdf,image/*,.docx,.txt" multiple><button class="btn primary" data-act="t1-attach">อ่านไฟล์</button></div></div>
  <div id="t1prev"></div>
  <details class="card"><summary><b>นำเข้าตัวชี้วัดเอง</b> <span class="muted small">— สำหรับวิชา/ชั้น/หลักสูตรที่ยังไม่มีในระบบ</span></summary>
    <p class="muted small">คัดลอกตัวชี้วัดจากเอกสารหลักสูตรทางการหรือเอกสารของโรงเรียน (เลือกวิชา หลักสูตร ชั้น ด้านบนก่อน) มาวาง ระบบอ่านบรรทัดรูปแบบ "มาตรฐาน พ 1.1 ..." และ "ป.5/1 ..." ให้ แล้วให้ตรวจก่อนบันทึก</p>
    <div class="row" style="margin-bottom:6px"><input type="file" id="impFile" accept="image/*,application/pdf,.docx,.txt"><button class="btn small" data-act="imp-file">อ่านไฟล์ใส่ช่อง</button></div>
    <textarea id="impText" rows="8" placeholder="มาตรฐาน ท 1.1 ใช้กระบวนการอ่าน...&#10;ป.5/1 อ่านออกเสียงบทร้อยแก้ว..."></textarea>
    <label style="flex-direction:row;gap:6px;color:var(--text);margin-top:6px"><input type="checkbox" id="impAll" checked> อ่านทุกชั้น ป.1–6 ในครั้งเดียว (ไม่ติ๊ก = เฉพาะชั้นที่เลือก) และอ่านบรรทัด "สาระที่ ..." เป็นชื่อสาระ</label>
    <div class="row" style="margin-top:8px"><button class="btn" data-act="imp-parse">แปลงและตรวจ</button><button class="btn primary" data-act="imp-save">บันทึกลงระบบ</button></div><div id="impPrev" class="small" style="margin-top:8px"></div></details>
  <div class="card"><h3>โครงสร้างหลักสูตรที่บันทึกไว้</h3><div id="t1list" class="list"></div></div>`;
  $("#t1s").value = T1.subject; $("#t1c").value = T1.curriculum; $("#t1g").value = T1.grade;
  ["t1s", "t1c", "t1g"].forEach((id) => $("#" + id).addEventListener("change", () => {
    T1.subject = Number($("#t1s").value); if (S.subjF && S.subjF !== T1.subject) { S.subjF = T1.subject; try { localStorage.setItem(wsk("lp_subj"), S.subjF); } catch {} drawSubjBar(); } T1.curriculum = $("#t1c").value; T1.grade = Number($("#t1g").value); T1.ind = null; T1.fetched = null; T1.fetchErr = null; $("#t1prev").innerHTML = "";
    $("#rstBox").innerHTML = restartCard();
    actions["t1-load"]($("#t1load") ?? document.createElement("button"));
  }));
  renderT1Prev(); renderT1List();
  schLoad().then(renderSchool).catch((e) => toast(e.message, "err"));
}
function renderT1List() {
  $("#t1list").innerHTML = vis(S.curStructs).length ? vis(S.curStructs).map((c) => `
    <div class="item ${S.cs?.id === c.id ? "sel" : ""}">
      <div><div class="t">${esc(c.title)}</div><div class="muted small">${esc(subjName(c.subject_id))} · ป.${c.grade} · ${esc(c.curriculum_id)} · ${c.content?.indicators?.length ?? 0} ตัวชี้วัด · ${c.content?.time?.total_hours ?? "-"} ชม.</div></div>
      <div class="row"><button class="btn small primary" data-act="t1-use" data-id="${c.id}">ใช้ต่อ → แถบ 3</button><button class="btn small danger" data-act="t1-del" data-id="${c.id}">ลบ</button></div>
    </div>`).join("") : '<div class="muted">ยังไม่มี</div>';
}

// =====================================================================
// TAB 0 (top part) — school curriculum structure, built part by part
// =====================================================================
const SCH = { cur: null, data: null };
const SCH_LETTER = [["ไทย", "ท"], ["คณิต", "ค"], ["วิทยาศาสตร์", "ว"], ["สังคม", "ส"], ["สุขศึกษา", "พ"], ["ศิลปะ", "ศ"], ["การงาน", "ง"], ["ต่างประเทศ", "อ"]];
const schLetter = (n) => SCH_LETTER.find(([k]) => String(n).includes(k))?.[1] ?? "?";
// starting values only (NOT official): teacher must check against the school's own curriculum book
const SCH_DEF = [["ไทย", 200, 160], ["คณิต", 200, 160], ["วิทยาศาสตร์", 80, 80], ["สังคม", 80, 80], ["สุขศึกษา", 80, 80], ["ศิลปะ", 80, 80], ["การงาน", 40, 40], ["ต่างประเทศ", 40, 80]];
const schDefTime = () => Object.fromEntries(S.subjects.map((sj) => { const d = SCH_DEF.find(([k]) => sj.name.includes(k)); return [sj.id, [0, 1, 2, 3, 4, 5].map((g) => d ? d[g < 3 ? 1 : 2] : 0)]; }));
const schDefActs = () => [["แนะแนว", 40], ["ลูกเสือ/เนตรนารี/ยุวกาชาด", 40], ["ชุมนุม", 20], ["กิจกรรมเพื่อสังคมและสาธารณประโยชน์", 20]].map(([name, h]) => ({ name, h: [h, h, h, h, h, h] }));
async function schLoad() {
  if (SCH.cur === T1.curriculum && SCH.data) return;
  const r = must(await sb.from("school_structures").select("data").eq("curriculum_id", T1.curriculum).maybeSingle());
  SCH.cur = T1.curriculum; SCH.data = r?.data?.time ? r.data : { time: schDefTime(), acts: schDefActs(), courses: [], draft: true };
}
const schSum = (g) => ({ sub: Object.values(SCH.data.time).reduce((a, h) => a + (Number(h[g]) || 0), 0), act: SCH.data.acts.reduce((a, x) => a + (Number(x.h[g]) || 0), 0) });
function schTotals() {
  for (let g = 0; g < 6; g++) { const t = schSum(g), tot = t.sub + t.act, c = $(`#schTot${g}`); if (c) { c.innerHTML = `${t.sub}<br>+${t.act}<br><b>${tot}</b>`; c.style.color = tot > 1000 ? "var(--red)" : ""; } }
}
function renderSchool() {
  const box = $("#schBox"); if (!box || !SCH.data) return; const D = SCH.data;
  const num = (v, a) => `<input type="number" min="0" ${a} value="${v}" style="width:64px;padding:2px 4px">`;
  const th = [1, 2, 3, 4, 5, 6].map((g) => `<th>ป.${g}</th>`).join("");
  box.innerHTML = `<div class="card accent"><h2>โครงสร้างหลักสูตรสถานศึกษา — ทำทีละส่วน</h2>
    ${D.draft ? '<div class="warnbox">ตัวเลขเริ่มต้นเป็นค่าตัวอย่าง ไม่ใช่ค่าทางการ แก้ให้ตรงกับหลักสูตรโรงเรียนของคุณแล้วกดบันทึก</div>' : ""}
    <details class="sec" open><summary><b>ส่วนที่ 1 · เวลาเรียนรายปี (ชั่วโมง/ปี) ของแต่ละกลุ่มสาระ</b></summary><div class="body">
      ${inBox("sch1", "เช่น โรงเรียนใช้เวลาเรียนไทย 200 คณิต 200 ... หรือวางตารางเวลาเรียนของโรงเรียน")}
      <div class="tablewrap"><table><tr><th>กลุ่มสาระ</th>${th}</tr>
      ${S.subjects.map((sj) => `<tr><td>${esc(sj.name)}</td>${[0, 1, 2, 3, 4, 5].map((g) => `<td>${num(D.time[sj.id]?.[g] ?? 0, `data-sch="t" data-s="${sj.id}" data-g="${g}"`)}</td>`).join("")}</tr>`).join("")}
      <tr><td>รวมกลุ่มสาระ<br>+กิจกรรมฯ<br><b>รวมทั้งหมด</b> <span class="small muted">(ไม่เกิน 1,000)</span></td>${[0, 1, 2, 3, 4, 5].map((g) => `<td id="schTot${g}"></td>`).join("")}</tr></table></div>
      <div class="row" style="margin-top:8px"><button class="btn small accent" data-act="sch-ai1">✨ ให้ AI ร่าง/เติมส่วนนี้</button><button class="btn small" data-act="sch-reset1">ใช้ค่าตัวอย่างใหม่</button><button class="btn small primary" data-act="sch-save">บันทึก</button></div></div></details>
    <details class="sec"><summary><b>ส่วนที่ 2 · กิจกรรมพัฒนาผู้เรียน</b></summary><div class="body">
      ${inBox("sch2", "เช่น กิจกรรมที่โรงเรียนจัด ชั่วโมงต่อปีของแต่ละชั้น")}
      <div class="tablewrap"><table><tr><th>กิจกรรม</th>${th}<th></th></tr>
      ${D.acts.map((a, i) => `<tr><td><input value="${esc(a.name)}" data-sch="an" data-i="${i}"></td>${[0, 1, 2, 3, 4, 5].map((g) => `<td>${num(a.h[g] ?? 0, `data-sch="ah" data-i="${i}" data-g="${g}"`)}</td>`).join("")}<td><button class="btn small danger" data-act="sch-act-del" data-i="${i}">ลบ</button></td></tr>`).join("")}</table></div>
      <div class="row" style="margin-top:8px"><button class="btn small" data-act="sch-act-add">+ เพิ่มกิจกรรม</button><button class="btn small accent" data-act="sch-ai2">✨ ให้ AI ร่าง/เติมส่วนนี้</button><button class="btn small primary" data-act="sch-save">บันทึก</button></div></div></details>
    <details class="sec"><summary><b>ส่วนที่ 3 · รายวิชาพื้นฐาน (รหัสวิชา ชื่อ ชั่วโมง)</b></summary><div class="body">
      <p class="muted small">สร้างจากเวลาในส่วนที่ 1 แล้วแก้รหัส/ชื่อได้ รหัสตัวอย่าง ท15101 = ท + ประถม(1) + ชั้น(5) + พื้นฐาน(1) + ลำดับ(01)</p>
      <div class="row"><button class="btn small accent" data-act="sch-gen3">สร้างรายวิชาจากส่วนที่ 1</button><button class="btn small primary" data-act="sch-save">บันทึก</button></div>
      ${D.courses.length ? `<div class="tablewrap"><table><tr><th>ชั้น</th><th>รหัส</th><th>ชื่อรายวิชา</th><th>ชม./ปี</th></tr>${D.courses.map((c, i) => `<tr><td>ป.${c.grade}</td><td><input value="${esc(c.code)}" data-sch="cc" data-i="${i}" style="width:90px"></td><td><input value="${esc(c.name)}" data-sch="cn" data-i="${i}"></td><td>${num(c.hours, `data-sch="ch" data-i="${i}"`)}</td></tr>`).join("")}</table></div>` : ""}</div></details></div>`;
  schTotals();
}
document.addEventListener("change", (e) => {
  if (e.target?.dataset?.p === "media" && S.plan) { const sec = S.plan.sections; sec.media = e.target.value; if (syncMediaKit(sec)) { const el = document.getElementById("mkPanel"); if (el) el.innerHTML = mediaKitPanel(sec); toast("อัปเดตรายการสื่อในข้อ 18 แล้ว", "ok"); } }
  const t = e.target; if (!t?.dataset?.sch || !SCH.data) return; const D = SCH.data, d = t.dataset, i = Number(d.i), v = t.value; D.draft = false;
  if (d.sch === "t") (D.time[d.s] ??= [0, 0, 0, 0, 0, 0])[Number(d.g)] = Number(v) || 0;
  else if (d.sch === "an") D.acts[i].name = v;
  else if (d.sch === "ah") D.acts[i].h[Number(d.g)] = Number(v) || 0;
  else if (d.sch === "cc") D.courses[i].code = v; else if (d.sch === "cn") D.courses[i].name = v; else if (d.sch === "ch") D.courses[i].hours = Number(v) || 0;
  schTotals();
});
const schCtx = () => `หลักสูตร ${T1.curriculum} ระดับประถมศึกษา กลุ่มสาระ: ${S.subjects.map((x) => `${x.id}=${x.name}`).join(", ")}`;

function renderT1Prev() {
  const box = $("#t1prev"); if (!box || !T1.ind) return;
  if (!T1.ind.length) {
    box.innerHTML = `<div class="card"><b>ยังไม่มีข้อมูลตัวชี้วัดของ ${esc(subjName(T1.subject))} ป.${T1.grade} (${esc(T1.curriculum)}) ในระบบ</b>
      <p class="muted">${T1.fetchErr ? `<span style="color:var(--red)">ดึงอัตโนมัติไม่สำเร็จ: ${esc(T1.fetchErr)}</span><br>${T1.fetchRaw ? `<details><summary class="small">คำตอบดิบของ AI</summary><pre class="small" style="white-space:pre-wrap">${esc(T1.fetchRaw)}</pre></details>` : ""}<button class="btn small" data-act="t1-load">ลองดึงใหม่</button><br>` : ""}ต้องนำเข้าก่อนจึงจะสร้างโครงสร้างได้ ใช้ช่อง “นำเข้าตัวชี้วัดเอง” ด้านล่าง (วางข้อความจากเอกสารหลักสูตร) หรือกด “อ่านไฟล์” ด้านบนเพื่อแนบไฟล์หลักสูตร (ตอนนี้มีข้อมูลสำเร็จรูปเฉพาะสุขศึกษาและพลศึกษา)</p></div>`;
    return;
  }
  const by = {}; T1.ind.forEach((i) => (by[i.standard_code] ??= []).push(i));
  const F = T1.fetched, okN = F && F.expect != null ? F.indicators.length === F.expect : null;
  const fetchBox = F ? `<div class="${okN === false ? "errbox" : "warnbox"}"><b>ดึงจากเอกสารหลักสูตรออนไลน์ — ต้องตรวจก่อนใช้</b><br>ได้ ${F.indicators.length} ตัวชี้วัด${F.expect != null ? ` (ตารางสรุปของเอกสารระบุ ${F.expect} ${okN ? "— ตรงกัน" : "— ไม่ตรง อาจขาดหรือเกิน ตรวจรายการด้านล่าง"})` : " (ไม่มีจำนวนอ้างอิง)"}
    <div class="row" style="margin-top:8px"><button class="btn primary" data-act="t1-fetch-save">ตรวจแล้ว บันทึกไว้ใช้ครั้งต่อไป</button><button class="btn" data-act="t1-load">ดึงใหม่</button></div></div>` : "";
  const title = `โครงสร้างหลักสูตร ${subjName(T1.subject)} ป.${T1.grade}`;
  box.innerHTML = `${fetchBox}<div class="card">
    <h3>มาตรฐานและตัวชี้วัด (${T1.ind.length} ตัวชี้วัด)</h3>
    ${Object.entries(by).map(([sc, list]) => `<details class="sec" open><summary>มาตรฐาน ${esc(sc)} ${esc(T1.std[sc]?.description ?? "")}</summary><div class="body">
      <div class="tablewrap"><table><tr><th style="width:130px">รหัส</th><th>ตัวชี้วัด</th><th>สาระการเรียนรู้แกนกลาง</th><th style="width:90px">ประเภท</th></tr>
      ${list.map((i) => `<tr><td>${esc(i.code)}</td><td>${esc(i.description)}</td><td class="small">${i.core ? esc(i.core) : '<span class="muted">—</span>'}</td><td>${esc(i.kind ?? "")}</td></tr>`).join("")}</table></div></div></details>`).join("")}
    <div class="row" style="margin-top:8px"><button class="btn accent" data-act="t1-core" ${T1.fetched ? "disabled" : ""}>🌐 ดึงสาระการเรียนรู้แกนกลางจากเอกสารหลักสูตร</button><span class="muted small">${T1.ind.filter((i) => i.core).length}/${T1.ind.length} ตัวชี้วัดมีสาระแกนกลางแล้ว — ใช้ให้ AI เขียนเนื้อหาตรงหลักสูตร${T1.fetched ? " (บันทึกตัวชี้วัดก่อน)" : ""}</span></div>
  </div>
  <div class="card accent">
    <h3>โครงสร้างเวลาเรียน</h3>
    <div class="grid">
      <label>ชื่อโครงสร้าง<input id="t1title" value="${esc(title)}"></label>
      <label>เวลาเรียนรวมทั้งปี (ชั่วโมง)<input id="t1total" type="number" min="1" value="${T1.total}"></label>
      <label>ชั่วโมงต่อสัปดาห์<input id="t1week" type="number" min="0.5" step="0.5" value="${T1.week}"></label>
      <label>ชื่อโรงเรียน<input id="t1school" value="${esc(S.settings?.school_name ?? "")}"></label>
    </div>
    <div class="row" style="margin-top:10px"><button class="btn accent" data-act="t1-save">บันทึกโครงสร้างหลักสูตร</button></div>
  </div>`;
}

// =====================================================================
// TAB 2 — course structure
// =====================================================================
function render2() {
  const el = $("#t2");
  const csOpts = S.curStructs.map((c) => `<option value="${c.id}">${esc(c.title)} (ป.${c.grade})</option>`).join("");
  el.innerHTML = `
  <div class="card accent">
    <h2>3 · โครงสร้างรายวิชา</h2>
    <p class="muted">ดึงตัวชี้วัดจากโครงสร้างหลักสูตรในแถบ 0 แล้วกำหนดหน่วย เวลา และน้ำหนักคะแนน</p>
    ${S.curStructs.length ? `<div class="grid">
      <label>โครงสร้างหลักสูตรต้นทาง<select id="t2cs">${csOpts}</select></label>
      <label>รหัสวิชา<input id="t2code" placeholder="เช่น พ15101"></label>
      <label>ชื่อรายวิชา<input id="t2name" placeholder="เช่น สุขศึกษาและพลศึกษา"></label>
      <label>เวลาเรียนรวม (ชั่วโมง)<input id="t2hours" type="number" min="1"></label>
      <label>จำนวนภาคเรียน<select id="t2sem"><option>2</option><option>1</option></select></label>
    </div>
    <div class="row" style="margin-top:10px"><button class="btn primary" data-act="t2-create">สร้างโครงสร้างรายวิชา</button></div>` : `<p>ต้องสร้างโครงสร้างหลักสูตรในแถบ 0 ก่อน</p><button class="btn" data-act="goto" data-tab="t1">ไปแถบ 0</button>`}
  </div>
  <div class="card"><h3>รายวิชาที่สร้างไว้</h3><div class="list">${vis(S.courses).map((c) => `
    <div class="item ${S.course?.id === c.id ? "sel" : ""}"><div><div class="t">${esc(c.course_code ?? "")} ${esc(c.course_name)}</div>
      <div class="muted small">${esc(subjName(c.subject_id))} · ป.${c.grade} · ${c.total_hours} ชม.</div></div>
      <div class="row"><button class="btn small primary" data-act="t2-open" data-id="${c.id}">เปิดแก้ไข</button><button class="btn small danger" data-act="t2-del" data-id="${c.id}">ลบ</button></div></div>`).join("") || '<div class="muted">ยังไม่มี</div>'}</div></div>
  <div id="t2edit"></div>`;
  const cs = $("#t2cs"); if (cs) {
    if (S.cs) cs.value = S.cs.id;
    const fill = () => {
      const c = S.curStructs.find((x) => x.id === cs.value); if (!c) return;
      $("#t2hours").value = c.content?.time?.total_hours ?? 80;
      $("#t2name").value ||= subjName(c.subject_id);
    }; cs.addEventListener("change", fill); fill();
  }
  renderT2Edit();
}
function readPreview() {
  const r = READ, checks = r.checks ?? [], np = r.rows.reduce((a, x) => a + (x.plans?.length ?? 0), 0);
  const miss = checks.find((c) => c.miss)?.miss ?? [];
  return `<div class="card" style="padding:10px"><b>ผลตรวจกับหลักสูตร</b>${checks.map((c) => `<div class="small" style="margin:3px 0;color:${c.ok ? "var(--text)" : c.warn ? "#8a6100" : "#c62828"}">${c.ok ? "✅" : c.warn ? "⚠️" : "❌"} ${esc(c.t)}${c.fix === "set-hours" ? ` <button class="btn small" data-act="read-sethours">ปรับชั่วโมงรายวิชาเป็นตามกำหนดการ</button>` : ""}${c.fix2 === "fill-hours" ? ` <button class="btn small accent" data-act="read-fillhours">เติมชั่วโมงที่ขาด</button>` : ""}${c.fix === "balance" ? ` <button class="btn small accent" data-act="read-balance">เกลี่ยคะแนนให้รวม 100</button>` : ""}${c.fix === "add-exam" ? ` <button class="btn small accent" data-act="read-addexam">เพิ่มแถวสอบที่ขาด</button>` : ""}</div>`).join("")}
  ${miss.length ? `<details open style="margin-top:6px"><summary class="small"><b>ตัวชี้วัดที่ยังไม่มีในกำหนดการ (${miss.length})</b></summary>${miss.map((i) => `<div class="small">• ${esc(i.code)} ${esc(i.description)} <span class="muted">(${esc(i.kind ?? "")})</span></div>`).join("")}<div class="row" style="margin-top:6px"><button class="btn small accent" data-act="read-fill">ให้ AI เสนอแผนเสริมให้ตัวชี้วัดที่ขาด</button></div></details>` : ""}</div>
  ${r.notes ? `<p class="small">📝 ${esc(r.notes)}</p>` : ""}
  <div class="tablewrap"><table><tr><th>#</th><th>ภาค</th><th>หน่วย/สอบ</th><th>ตัวชี้วัด</th><th>ชม.</th><th>คะแนน</th>${r.withPlans ? "<th>หัวข้อแผน</th>" : ""}</tr>${r.rows.map((x, i) => `<tr><td>${i + 1}</td><td>${x.semester ?? ""}</td><td>${esc(x.name)}${x.kind === "exam" ? " (สอบ)" : ""}</td><td class="small">${x.indicator_codes.map(esc).join("<br>")}${x.bad?.length ? `<br><span style="color:#c62828">ไม่พบ: ${x.bad.map(esc).join(", ")}</span>` : ""}</td><td>${x.hours}</td><td>${x.score_weight}</td>${r.withPlans ? `<td class="small">${(x.plans ?? []).map((p, k) => `${k + 1}. ${esc(p.title)} (${p.hours} ชม.)${p.extra ? " ✚เสริม" : ""}${(p.indicator_codes ?? []).length ? `<br><span class="muted">${p.indicator_codes.map(esc).join(", ")}</span>` : ""}`).join("<br>")}</td>` : ""}</tr>`).join("")}</table></div>
  <p class="small">${r.rows.filter((x) => x.kind === "unit").length} หน่วย${r.withPlans ? ` · ${np} หัวข้อแผน` : ""} — ตรวจแล้วกดใช้ (แก้ไขรายละเอียดต่อได้ที่แถบ 3–5)</p>
  <div class="row"><button class="btn primary" data-act="read-apply">ใช้โครงสร้างนี้</button><button class="btn" data-act="read-clear">ทิ้ง</button></div>`;
}
async function renderT2Edit() {
  const box = $("#t2edit"); if (!box || !S.course) { if (box) box.innerHTML = ""; return; }
  const inds = await courseIndicators();
  const total = S.course.total_hours;
  const units = S.rows.filter((r) => r.kind === "unit");
  const uh = sum(S.rows.map((r) => num(r.hours))), uw = sum(S.rows.map((r) => num(r.score_weight)));
  const used = new Set(S.rows.flatMap((r) => r.indicator_codes));
  const missing = inds.filter((i) => !used.has(i.code));
  const stat = (id, label, val, ok) => `<div class="stat ${ok ? "ok" : "bad"}" id="${id}"><span class="muted small">${label}</span><b>${val}</b></div>`;
  box.innerHTML = `${inBox("st", "ข้อมูลที่ครูให้มา เช่น ชื่อหน่วยที่ต้องการ ลำดับ ชั่วโมงบางหน่วย (ใส่บางส่วนก็ได้ ปุ่ม 'ให้ AI ร่างหน่วย' จะใช้ข้อมูลนี้)")}<details class="card" data-dk2="read" ${READ ? "open" : ""}><summary><b>📷 อ่านโครงสร้างจากภาพ/ไฟล์</b> <span class="muted small">— มีโครงสร้างรายวิชา กำหนดการสอน หรือตารางสอนอยู่แล้ว ถ่ายรูปหรือแนบ PDF ให้ AI ถอดให้</span></summary>
    <p class="muted small">แนบได้หลายไฟล์ (สูงสุด 10): รูปภาพ PDF หรือไฟล์ Word (.docx) ของกำหนดการสอน ไฟล์ Word ที่เป็นตารางอ่านแบบตรงตัวไม่ต้องใช้ AI และไม่กินโควตา ระบบจับคู่ตัวชี้วัดกับรหัสจริงในฐานข้อมูลเท่านั้น</p>
    <input type="file" id="readFiles" accept="image/*,application/pdf,.docx" multiple>
    <label class="small" style="margin-top:6px;max-width:320px">นำเข้าเป็นภาคเรียน<select id="readSem"><option value="auto">อัตโนมัติ (ตามที่ไฟล์ระบุ)</option><option value="all">ทั้งปี (แทนที่ทั้งหมด)</option><option value="1">ภาคเรียนที่ 1 (แทนที่เฉพาะเทอม 1)</option><option value="2">ภาคเรียนที่ 2 (แทนที่เฉพาะเทอม 2)</option></select></label>
    <label style="flex-direction:row;gap:6px;color:var(--text);margin-top:6px"><input type="checkbox" id="readPlans" checked> สร้างหน่วยการเรียนรู้และหัวข้อแผนรายคาบให้ด้วย (ไปเขียนแผนต่อได้เลย)</label>
    <div class="row" style="margin-top:8px"><button class="btn primary" data-act="read-run">ให้ AI อ่าน</button></div><div id="readOut" style="margin-top:8px">${READ ? readPreview() : ""}</div></details>
  <div class="card accent">
    <div class="row spread"><h3>${esc(S.course.course_code ?? "")} ${esc(S.course.course_name)} — ${total} ชั่วโมง</h3>
    <div class="row"><button class="btn small accent" data-act="t2-ai">ให้ AI ร่างหน่วย</button><button class="btn small" data-act="t2-add">+ เพิ่มหน่วย</button><button class="btn small" data-act="t2-addexam">+ เพิ่มสอบ</button></div></div>
    <div class="check">${stat("stH", "ชั่วโมงรวม (หน่วย+สอบ)", `${uh}/${total}`, uh === total)}${stat("stW", "คะแนนรวม", `${uw}/100`, uw === 100)}${stat("stM", "ตัวชี้วัดที่ยังไม่ถูกใช้", missing.length, missing.length === 0)}</div>
    ${missing.length ? `<div class="muted small">ยังไม่ถูกใช้: ${missing.map((i) => esc(i.code)).join(", ")}</div>` : ""}
    <div class="tablewrap"><table><tr><th>#</th><th>ภาค</th><th>ประเภท</th><th>ชื่อหน่วย</th><th>ตัวชี้วัด</th><th>ชม.</th><th>คะแนน</th><th></th></tr>
    ${S.rows.map((r, i) => `<tr>
      <td>${i + 1}</td>
      <td class="num"><input data-row="${i}" data-f="semester" type="number" min="1" max="2" value="${r.semester ?? ""}"></td>
      <td><select data-row="${i}" data-f="kind"><option value="unit" ${r.kind === "unit" ? "selected" : ""}>หน่วย</option><option value="exam" ${r.kind === "exam" ? "selected" : ""}>สอบ</option></select></td>
      <td><input data-row="${i}" data-f="name" value="${esc(r.name)}"></td>
      <td>${r.kind === "unit" ? `<div class="chips">${r.indicator_codes.map((c) => `<span class="chip">${esc(c)}</span>`).join("")}</div><button class="btn small" data-act="t2-ind" data-row="${i}">เลือก (${r.indicator_codes.length})</button>` : ""}</td>
      <td class="num"><input data-row="${i}" data-f="hours" type="number" min="0" value="${r.hours}"></td>
      <td class="num"><input data-row="${i}" data-f="score_weight" type="number" min="0" value="${r.score_weight}"></td>
      <td><div class="row"><button class="btn small" data-act="t2-up" data-row="${i}">↑</button><button class="btn small" data-act="t2-down" data-row="${i}">↓</button><button class="btn small danger" data-act="t2-rm" data-row="${i}">✕</button></div></td></tr>`).join("")}
    </table></div>
    <div class="row" style="margin-top:10px"><button class="btn primary" data-act="t2-save">บันทึกโครงสร้างรายวิชา</button><button class="btn" data-act="goto" data-tab="t3">ไปแถบ 4 →</button></div>
  </div>`;
}

// =====================================================================
// TAB 3 — units
// =====================================================================
async function render3() {
  const el = $("#t3");
  const opts = vis(S.courses).map((c) => `<option value="${c.id}">${esc(c.course_code ?? "")} ${esc(c.course_name)} ป.${c.grade}</option>`).join("");
  el.innerHTML = `<div class="card accent"><h2>4 · หน่วยการเรียนรู้</h2>
    <p class="muted">สร้างจากโครงสร้างรายวิชา กี่หน่วยก็ได้ (แยกหรือเพิ่มหน่วยเองได้) ชั่วโมงรวมต้องไม่เกินชั่วโมงของรายวิชา</p>
    ${vis(S.courses).length ? `<div class="row"><label style="flex:1">รายวิชา<select id="t3c">${opts}</select></label></div>` : `<p>ต้องสร้างโครงสร้างรายวิชาในแถบ 3 ก่อน</p><button class="btn" data-act="goto" data-tab="t2">ไปแถบ 3</button>`}</div>
    <div id="t3body"></div>`;
  const sel = $("#t3c"); if (!sel) return;
  if (S.course && vis(S.courses).includes(S.course)) sel.value = S.course.id; else { S.course = vis(S.courses)[0]; await loadRows(); await loadUnits(); sel.value = S.course.id; }
  sel.addEventListener("change", async () => { S.course = S.courses.find((c) => c.id === sel.value); S.unit = null; await loadRows(); await loadUnits(); saveSel(); renderT3Body(); $("#crumb").textContent = `${subjName(S.course.subject_id)} ป.${S.course.grade} · ${S.course.curriculum_id}`; });
  renderT3Body();
}
async function renderT3Body() {
  const box = $("#t3body"); if (!box || !S.course) return;
  const inds = await courseIndicators();
  const total = S.course.total_hours, uh = sum(S.units.map((u) => num(u.hours))), eh = sum(S.rows.filter((r) => r.kind === "exam").map((r) => num(r.hours))), left = total - uh - eh;
  const canImport = !S.units.length && S.rows.some((r) => r.kind === "unit");
  box.innerHTML = `${inBox("un", "ข้อมูลเกี่ยวกับหน่วย เช่น เนื้อหาหลักของแต่ละหน่วย แนวทางที่ครูต้องการ (ใส่บางหน่วยก็ได้)")}<div class="row" style="margin-bottom:8px"><button class="btn small accent" data-act="t3-fill-all">🔍 วิเคราะห์และเติมสาระสำคัญทุกหน่วยที่ว่าง</button></div><div class="card">
    <div class="row spread"><div class="check"><div class="stat"><span class="muted small">ชั่วโมงหน่วย</span><b>${uh}</b></div><div class="stat"><span class="muted small">ชั่วโมงสอบ (จากแถบ 3)</span><b>${eh}</b></div><div class="stat ${left < 0 ? "bad" : left > 0 ? "warn" : ""}"><span class="muted small">รวมหน่วย+สอบ / รายวิชา</span><b>${uh + eh}/${total}</b>${left ? `<span class="small">${left > 0 ? "ยังขาด" : "เกิน"} ${Math.abs(left)} ชม.</span>` : ""}</div><div class="stat"><span class="muted small">จำนวนหน่วย</span><b>${S.units.length}</b></div></div>
    <div class="row">${canImport ? '<button class="btn primary" data-act="t3-import">สร้างหน่วยจากโครงสร้างรายวิชา</button>' : ""}<button class="btn" data-act="t3-add">+ เพิ่มหน่วย</button></div></div>
    <div class="list">${S.units.map((u, i) => `
      <details class="sec" ${S.unit?.id === u.id ? "open" : ""}><summary>หน่วยที่ ${u.seq} ${esc(u.name)} · ${u.hours} ชม. · ภาค ${u.semester ?? "-"}</summary><div class="body">
        <div class="grid">
          <label>ชื่อหน่วย<input data-u="${i}" data-f="name" value="${esc(u.name)}"></label>
          <label>ภาคเรียน<input data-u="${i}" data-f="semester" type="number" min="1" max="2" value="${u.semester ?? ""}"></label>
          <label>ชั่วโมง<input data-u="${i}" data-f="hours" type="number" min="1" value="${u.hours}"></label>
          <label>น้ำหนักคะแนน<input data-u="${i}" data-f="score_weight" type="number" min="0" value="${u.score_weight}"></label>
        </div>
        <label>สาระสำคัญ/ความคิดรวบยอด<textarea data-u="${i}" data-f="key_concept">${esc(u.key_concept ?? "")}</textarea></label>
        <div><div class="chips">${u.indicator_codes.map((c) => `<span class="chip">${esc(c)}</span>`).join("")}</div></div>
        <div class="row"><button class="btn small" data-act="t3-ind" data-u="${i}">เลือกตัวชี้วัด (${u.indicator_codes.length})</button><button class="btn small accent" data-act="t3-ai" data-u="${i}">ให้ AI ร่างสาระสำคัญ</button><button class="btn small primary" data-act="t3-save" data-u="${i}">บันทึกหน่วยนี้</button><button class="btn small" data-act="t3-plans" data-u="${i}">ไปแผนรายคาบ →</button><button class="btn small danger" data-act="t3-del" data-u="${i}">ลบ</button></div>
      </div></details>`).join("") || '<div class="muted">ยังไม่มีหน่วย</div>'}</div>`;
}

// =====================================================================
// TAB 4 — lesson plans
// =====================================================================
const planDone = (p) => !!String(p.sections?.key_idea ?? "").trim();
const growTa = (t) => { t.style.height = "auto"; t.style.height = t.scrollHeight + 2 + "px"; };
document.addEventListener("input", (e) => { if (e.target.matches?.("textarea[data-pf=title]")) growTa(e.target); });
async function render4() {
  const el = $("#t4");
  if (!S.units.length) { el.innerHTML = `<div class="card accent"><h2>5 · หัวข้อแผนรายคาบ (ร่างเรื่องคร่าวๆ ก่อน)</h2><p>ต้องมีหน่วยการเรียนรู้ในแถบ 4 ก่อน</p><button class="btn" data-act="goto" data-tab="t3">ไปแถบ 4</button></div>`; return; }
  let view = "table"; try { view = localStorage.getItem("lp_view") || "table"; } catch {}
  const unitOpts = S.units.map((u) => `<option value="${u.id}">หน่วยที่ ${u.seq} ${esc(u.name)} (${u.hours} ชม.)</option>`).join("");
  const ph = sum(S.plans.map((p) => num(p.hours)));
  const stCls = (p) => (p.status === "reviewed" ? "ตรวจแล้ว" : planDone(p) ? "ร่างแล้ว" : "ว่าง");
  const tableHtml = `<div class="tablewrap"><table class="plantbl"><tr><th>#</th><th>เรื่อง</th><th>ชม.</th><th>ตัวชี้วัด</th><th>วันที่สอน</th><th>สถานะ</th><th></th></tr>
    ${S.plans.map((p, i) => `<tr class="${S.plan?.id === p.id ? "sel" : ""}">
      <td>${p.seq}</td>
      <td><textarea data-pid="${p.id}" data-pf="title" rows="1">${esc(p.title)}</textarea></td>
      <td><input data-pid="${p.id}" data-pf="hours" type="number" min="1" value="${p.hours}" style="width:64px"></td>
      <td><div class="chips">${p.indicator_codes.map((c) => `<span class="chip" title="${esc(c)}">${esc(c.replace(/^\S+\s/, ""))} <a href="#" data-act="t4-ind-rm" data-id="${p.id}" data-code="${esc(c)}" style="text-decoration:none;color:var(--red)">×</a></span>`).join("")}<button class="btn small" data-act="t4-ind-edit" data-id="${p.id}" title="เพิ่ม/ลดตัวชี้วัด">＋/－</button></div>${p.indicator_codes.length ? "" : '<div class="small" style="color:var(--red)">ยังไม่มีตัวชี้วัด</div>'}</td>
      <td><input data-pid="${p.id}" data-pf="planned_date" type="date" value="${p.planned_date ?? ""}"></td>
      <td><select data-pid="${p.id}" data-pf="status"><option value="draft" ${p.status !== "reviewed" ? "selected" : ""}>${planDone(p) ? "ร่างแล้ว" : "ว่าง/ร่าง"}</option><option value="reviewed" ${p.status === "reviewed" ? "selected" : ""}>ตรวจแล้ว</option></select></td>
      <td style="white-space:nowrap"><button class="btn small" data-act="t4-up" data-id="${p.id}" ${i === 0 ? "disabled" : ""}>↑</button> <button class="btn small" data-act="t4-down" data-id="${p.id}" ${i === S.plans.length - 1 ? "disabled" : ""}>↓</button> <button class="btn small primary" data-act="t4-pick" data-id="${p.id}">เขียนแผน →</button> <button class="btn small" data-act="t4-copy" data-id="${p.id}">คัดลอก</button> ${num(p.hours) > 1 ? `<button class="btn small" data-act="t4-split" data-id="${p.id}">แยกรายชั่วโมง</button> ` : ""}<button class="btn small danger" data-act="t4-del-id" data-id="${p.id}">ลบ</button></td></tr>`).join("") || '<tr><td colspan="7" class="muted">ยังไม่มีแผน</td></tr>'}
    <tr><td></td><td><b>รวม</b></td><td><b>${ph}/${S.unit.hours}</b></td><td colspan="4"></td></tr></table></div>`;
  const listHtml = `<div class="list">${S.plans.map((p) => `<details class="item" style="display:block"><summary style="cursor:pointer"><b>แผนที่ ${p.seq}</b> ${esc(p.title)} ${p.sections?.use_central ? '<span class="pill ok">📋 เกณฑ์กลาง</span>' : ""} <span class="muted small">· ${p.hours} ชม. · ${stCls(p)}${p.planned_date ? " · " + p.planned_date : ""}</span></summary>
      <div class="small" style="margin-top:8px"><div class="chips">${p.indicator_codes.map((c) => `<span class="chip">${esc(c)}</span>`).join("")}<button class="btn small" data-act="t4-ind-edit" data-id="${p.id}">＋/－ ตัวชี้วัด</button></div>
      <p><b>สาระสำคัญ:</b> ${esc(p.sections?.key_idea || "-")}</p><p><b>จุดประสงค์:</b> ${esc([p.sections?.objectives?.K, p.sections?.objectives?.P, p.sections?.objectives?.A].filter(Boolean).join(" | ") || "-")}</p>
      <div class="row"><button class="btn small primary" data-act="t4-pick" data-id="${p.id}">เขียนแผน →</button> <button class="btn small" data-act="t4-copy" data-id="${p.id}">คัดลอก</button> ${num(p.hours) > 1 ? `<button class="btn small" data-act="t4-split" data-id="${p.id}">แยกรายชั่วโมง</button> ` : ""}<button class="btn small danger" data-act="t4-del-id" data-id="${p.id}">ลบ</button></div></div></details>`).join("") || '<div class="muted">ยังไม่มีแผน</div>'}</div>`;
  el.innerHTML = `<div class="card accent"><h2>5 · หัวข้อแผนรายคาบ (ร่างเรื่องคร่าวๆ ก่อน)</h2>
    <div class="row"><label style="flex:1">หน่วยการเรียนรู้<select id="t4u">${unitOpts}</select></label></div>
    <div class="check"><div class="stat ${ph === S.unit.hours ? "ok" : "bad"}"><span class="muted small">ชั่วโมงแผนรวม</span><b>${ph}/${S.unit.hours}</b></div><div class="stat"><span class="muted small">จำนวนแผน</span><b>${S.plans.length}</b></div><div class="stat"><span class="muted small">ร่างแล้ว</span><b>${S.plans.filter(planDone).length}/${S.plans.length}</b></div></div>
    ${inBox("ti", "พิมพ์รายการหัวข้อ/เรื่องที่ครูจะสอนในหน่วยนี้ (บรรทัดละเรื่อง) หรือแนบกำหนดการ ระบบจะคงหัวข้อของครูไว้ เติมที่ขาดให้ครบชั่วโมงและตัวชี้วัด")}<div class="row" style="margin-top:10px"><button class="btn small primary" data-act="t4-add">+ เพิ่มหัวข้อ</button><button class="btn small accent" data-act="t4-ai-titles">✨ AI วางหัวข้อทั้งหน่วย (ใช้ข้อมูลจากครูด้านล่างถ้ามี)</button><button class="btn small" data-act="t4-check">ตรวจความครบถ้วน</button><button class="btn small" data-act="t4-export-unit">ส่งออก Word ทั้งหน่วย</button></div></div>
    <div class="card" style="border-color:#f2c786;background:#fffaf0"><h3>💬 สั่ง AI สร้างแผนตามที่ครูเขียน</h3>
      <div class="muted small">เล่าว่าอยากสอนเรื่องอะไรในหน่วยนี้ เช่น "ต้องการแผนเกี่ยวกับตะกร้อทั้งหน่วย เริ่มจากพื้นฐาน" AI จะสร้างชื่อแผนเรียงต่อเนื่องเรื่องนั้นตั้งแต่แผนแรก และเลือกตัวชี้วัดของหน่วยที่เกี่ยวข้องให้ (แต่ละแผนมีจุดมุ่งหมายเชื่อมกัน ตอนกด "ให้ AI ร่างแผนนี้" AI จะเห็นลำดับแผนทั้งหน่วยและเขียนต่อเนื่องกัน)</div>
      <textarea id="tqT" rows="3" placeholder="เช่น ต้องการแผนเกี่ยวกับตะกร้อ 8 แผน เริ่มจากกติกาและความปลอดภัย แล้วฝึกการเตะ การรับ การส่งลูก จนเล่นเกมตะกร้อวง"></textarea>
      <div class="row" style="margin-top:6px;align-items:flex-end"><label class="small" style="max-width:130px">จำนวนแผน (ว่าง = ตามชั่วโมงหน่วย)<input id="tqN" type="number" min="1" max="40" placeholder="${Math.max(1, num(S.unit.hours) - ph) || num(S.unit.hours)}"></label>
        <label class="small" style="flex:1;min-width:200px">ถ้าหน่วยนี้มีแผนอยู่แล้ว<select id="tqM"><option value="append">เพิ่มต่อท้ายแผนเดิม</option><option value="replace">แทนที่แผนเดิมทั้งหน่วย (ลบแผนเดิม)</option></select></label>
        <button class="btn accent" data-act="t4-ai-req">✨ สร้างแผนตามที่เขียน</button></div></div>
    <div class="card"><div class="row spread"><h3>แผนในหน่วยนี้</h3><div class="row"><button class="btn small" data-act="t4-split-all" ${S.plans.some((p) => num(p.hours) > 1) ? "" : "disabled"}>✂️ แยกทุกแผนเป็นรายชั่วโมง</button><button class="btn small danger" data-act="t4-clear-unit" ${S.plans.length ? "" : "disabled"}>🧹 ล้างแผนหน่วยนี้ (${S.plans.length})</button><button class="btn small danger" data-act="t4-clear-all">🧹 ล้างแผนทั้งวิชานี้</button><button class="btn small ${view === "table" ? "primary" : ""}" data-act="t4-view" data-v="table">ตาราง</button><button class="btn small ${view === "list" ? "primary" : ""}" data-act="t4-view" data-v="list">รายการ</button></div></div>
      <div style="margin-top:8px">${view === "table" ? tableHtml : listHtml}</div></div>
`;
  $$("#t4 textarea[data-pf=title]").forEach(growTa);
  $("#t4u").value = S.unit.id;
  $("#t4u").addEventListener("change", async (e) => { S.unit = S.units.find((u) => u.id === e.target.value); S.plan = null; await loadPlans(); saveSel(); render4(); });
}
// ---------- แยกแผนเป็นรายชั่วโมง ----------
const planDrafted = (p) => { const s = p.sections ?? {}; return !!(s.content || s.key_idea || Object.values(s.objectives ?? {}).some((v) => String(v).trim()) || (s.process ?? []).some((v) => String(v).trim()) || (s.attachments ?? []).length); };
const periodRole = (i, n) => n === 2 ? (i === 1 ? "คาบแรก: นำเข้าสู่บทเรียนและฝึกพื้นฐาน" : "คาบหลัง: ทบทวนและประเมินผล") : i === 1 ? "คาบแรก: นำเข้าและปูพื้นฐาน" : i === n ? "คาบสุดท้าย: ประยุกต์ นำเสนอชิ้นงาน และประเมินผล" : "คาบกลาง: ฝึกปฏิบัติ เพิ่มความยากทีละขั้น";
const PERIOD_RULE = " แต่ละคาบสอนเรื่องเดียวกันแต่บทบาทต่างกัน ต้องมีจุดประสงค์เฉพาะคาบ ขั้นนำที่เชื่อมคาบก่อน กิจกรรมหลัก ตัวอย่างและสื่อ/ใบงาน การวัดผลย่อย และสิ่งที่ให้ฝึกหรือเตรียมมาคาบหน้า ห้ามซ้ำกิจกรรมกับคาบอื่น";
async function splitPlans(ids) {
  const set = new Set(ids), out = [];
  for (const p of S.plans) {
    const n = Math.round(num(p.hours));
    if (set.has(p.id) && n > 1) for (let i = 1; i <= n; i++) out.push({ src: p, row: { unit_id: p.unit_id, title: `${p.title} (คาบที่ ${i}/${n})`, hours: 1, indicator_codes: p.indicator_codes ?? [], sections: { ...newSections(), brief: `${p.title} — ${periodRole(i, n)}.${PERIOD_RULE}` } } });
    else out.push({ src: p, keep: true });
  }
  // เลขลำดับมี unique (unit_id, seq): ย้ายของเดิมออกไปช่วงสูงก่อน แล้วค่อยใส่เลขใหม่
  for (const p of S.plans) must(await sb.from("lesson_plans").update({ seq: 100000 + p.seq }).eq("id", p.id));
  const fresh = out.filter((x) => !x.keep).map((x, k) => x.row);
  let seq = 0; const keepSeq = new Map();
  const finalList = out.map((x) => ({ ...x, seq: ++seq }));
  for (const x of finalList) if (x.keep) { must(await sb.from("lesson_plans").update({ seq: x.seq }).eq("id", x.src.id)); }
  const rows = finalList.filter((x) => !x.keep).map((x) => ({ ...x.row, seq: x.seq }));
  // ตัวป้องกันในฐานข้อมูลนับชั่วโมงรวมไม่ให้เกินหน่วย: ลดชั่วโมงแผนเดิมเป็น 0 ก่อนใส่แผนย่อย (ถ้าพลาดจะคืนค่า)
  const olds = S.plans.filter((p) => set.has(p.id) && num(p.hours) > 1);
  for (const p of olds) must(await sb.from("lesson_plans").update({ hours: 0 }).eq("id", p.id));
  if (rows.length) {
    const ins = await sb.from("lesson_plans").insert(rows);
    if (ins.error) { for (const p of olds) await sb.from("lesson_plans").update({ hours: p.hours }).eq("id", p.id); must(ins); }
  }
  const del = [...set].filter((id) => S.plans.find((p) => p.id === id && num(p.hours) > 1));
  if (del.length) must(await sb.from("lesson_plans").delete().in("id", del));
  S.plan = null; await loadPlans(); render4(); return rows.length;
}

// จัดเลขลำดับใหม่ (unique ต่อรายวิชา): เรียงตามภาคเรียนแล้วตาม seq เดิม ย้ายไปช่วงสูงก่อนเพื่อไม่ชนกัน
async function renumber(tbl, courseId) {
  const rows = must(await sb.from(tbl).select("id,seq,semester").eq("course_structure_id", courseId));
  rows.sort((a, b) => (num(a.semester) || 1) - (num(b.semester) || 1) || a.seq - b.seq);
  for (const r of rows) must(await sb.from(tbl).update({ seq: 300000 + r.seq }).eq("id", r.id));
  for (let i = 0; i < rows.length; i++) must(await sb.from(tbl).update({ seq: i + 1 }).eq("id", rows[i].id));
}

async function render5() {
  const el = $("#t5");
  if (!S.units.length) { el.innerHTML = `<div class="card accent"><h2>6 · เขียนแผนรายคาบ</h2><p>ต้องมีหน่วยการเรียนรู้ในแถบ 4 ก่อน</p><button class="btn" data-act="goto" data-tab="t3">ไปแถบ 4</button></div>`; return; }
  const unitOpts = S.units.map((u) => `<option value="${u.id}">หน่วยที่ ${u.seq} ${esc(u.name)} (${u.hours} ชม.)</option>`).join("");
  const idx = S.plans.findIndex((p) => p.id === S.plan?.id);
  el.innerHTML = `<div class="card accent"><h2>6 · เขียนแผนรายคาบ <span class="muted small">— ทีละแผน ทีละหน่วย</span></h2>
    <div class="grid"><label>หน่วยการเรียนรู้<select id="t5u">${unitOpts}</select></label>
    <label>แผน (หัวข้อจากแถบ 5)<select id="t5p">${S.plans.map((p) => `<option value="${p.id}">แผนที่ ${p.seq} ${planDone(p) ? "✓ " : ""}${esc(p.title)}</option>`).join("")}</select></label></div>
    ${S.plans.length ? `<div class="row" style="margin-top:10px"><button class="btn small" data-act="t5-prev" ${idx <= 0 ? "disabled" : ""}>← แผนก่อนหน้า</button><span class="muted small">แผนที่ ${idx + 1}/${S.plans.length} · เขียนแล้ว ${S.plans.filter(planDone).length}</span><button class="btn small" data-act="t5-next" ${idx >= S.plans.length - 1 ? "disabled" : ""}>แผนถัดไป →</button></div>` : `<p class="muted">ยังไม่มีหัวข้อแผนในหน่วยนี้ ไปสร้างหัวข้อที่แถบ 5 ก่อน</p><button class="btn" data-act="goto" data-tab="t4">ไปแถบ 5</button>`}</div>
    <div id="t4edit"></div>`;
  $("#t5u").value = S.unit.id; if (S.plan) $("#t5p").value = S.plan.id;
  $("#t5u").addEventListener("change", async (e) => { await autosavePlan(); S.unit = S.units.find((u) => u.id === e.target.value); S.plan = null; await loadPlans(); saveSel(); render5(); });
  $("#t5p").addEventListener("change", async (e) => { await autosavePlan(); S.plan = S.plans.find((p) => p.id === e.target.value); render5(); });
  renderPlanEditor();
}
async function render6() {
  const el = $("#t6");
  const t6Units = S.units.length ? `<label style="flex:1">หน่วยการเรียนรู้<select id="t6u">${S.units.map((u) => `<option value="${u.id}"${u.id === S.unit?.id ? " selected" : ""}>หน่วยที่ ${u.seq} ${esc(u.name)} (${u.hours} ชม.)</option>`).join("")}</select></label>` : "";
  const t6Bind = () => $("#t6u")?.addEventListener("change", async (e) => { S.unit = S.units.find((u) => u.id === e.target.value); S.plan = null; await loadPlans(); S.plan = S.plans[0] ?? null; saveSel(); render6(); });
  if (!S.plan && S.plans.length) S.plan = S.plans[0];
  if (!S.plans.length || !S.plan) { el.innerHTML = `<div class="card accent"><h2>7 · พรีวิวแผน</h2><div class="row">${t6Units}</div><p>หน่วยนี้ยังไม่มีแผนให้ดู สร้างหัวข้อที่แถบ 5 แล้วเขียนที่แถบ 6 ก่อน</p><button class="btn" data-act="goto" data-tab="t4">ไปแถบ 5</button></div>`; t6Bind(); return; }
  const idx = S.plans.findIndex((p) => p.id === S.plan.id);
  const ctx = await exportCtx();
  const { planPreviewHtml } = await import("./preview.js");
  el.innerHTML = `<div class="card accent"><h2>7 · พรีวิวแผน <span class="muted small">— หน้าตาตามแผนต้นฉบับ 12 หัวข้อ</span></h2>
    <div class="row">${t6Units}</div>
    <div class="small" style="margin:4px 0"><b>หน่วยที่ ${S.unit?.seq ?? ""} ${esc(S.unit?.name ?? "")}</b> <span class="muted">· ${S.unit?.hours ?? "-"} ชม. · ${S.plans.length} แผน · ตัวชี้วัดของหน่วย: ${esc((S.unit?.indicator_codes ?? []).join(", ") || "-")}</span></div>
    <div class="row"><label style="flex:1">แผน<select id="t6p">${S.plans.map((p) => `<option value="${p.id}">แผนที่ ${p.seq} ${planDone(p) ? "✓ " : ""}${esc(p.title)}</option>`).join("")}</select></label></div>
    <div class="row" style="margin-top:10px"><button class="btn small" data-act="t6-prev" ${idx <= 0 ? "disabled" : ""}>← ก่อนหน้า</button><button class="btn small" data-act="t6-next" ${idx >= S.plans.length - 1 ? "disabled" : ""}>ถัดไป →</button>${/คณิต/.test(subjName(S.course?.subject_id)) ? `<button class="btn small" data-act="mfig-all">🔢 วาดรูปคณิตให้แผนนี้</button>` : ""}<button class="btn small primary" data-act="t6-edit">แก้ไขแผนนี้</button><button class="btn small accent" data-act="t4-export">ส่งออก Word</button></div></div>
    ${planPreviewHtml(ctx, S.plan)}`;
  $("#t6p").value = S.plan.id;
  $("#t6p").addEventListener("change", (e) => { S.plan = S.plans.find((p) => p.id === e.target.value); render6(); });
  t6Bind();
}
async function autosavePlan() { try { if (S.plan && $("#pTitle")) { collectPlan(); await savePlan(); } } catch (e) { toast("บันทึกอัตโนมัติไม่สำเร็จ: " + e.message, "err"); } }
async function stepPlan(d) { await autosavePlan(); const i = S.plans.findIndex((p) => p.id === S.plan?.id) + d; if (S.plans[i]) { S.plan = S.plans[i]; await render5(); window.scrollTo?.(0, 0); } }
// คะแนนใบงานรวม 10 พอดี: ใช้ score ที่ AI ให้ถ้ารวมได้ 10 และเป็นจำนวนเต็ม ไม่งั้นกระจายเอง (ข้อท้ายได้มากกว่า)
function wsNorm(ws) {
  const qs = ws.questions ?? [], n = qs.length || 1, sc = qs.map((q) => Number(q.score));
  const ok = sc.every((x) => Number.isInteger(x) && x >= 1) && sc.reduce((a, b) => a + b, 0) === 10;
  if (!ok) { const base = Math.floor(10 / n), extra = 10 - base * n; qs.forEach((q, i) => { q.score = base + (i >= n - extra ? 1 : 0); }); }
  ws.total_score = 10; return ws;
}
function wsToText(ws) {
  return (ws.instructions ? `คำชี้แจง: ${ws.instructions}\n` : "") + (ws.questions ?? []).map((q, i) => {
    let t = `${i + 1}. ${q.q}${q.score ? ` (${q.score} คะแนน)` : ""}`;
    if (q.type === "choice") t += "\n" + (q.options ?? []).map((o, k) => `   ${"กขคง"[k] ?? k + 1}. ${o}`).join("\n");
    else if (q.type === "tf") t += "\n   ☐ ถูก   ☐ ผิด";
    else if (q.type === "draw") t += "\n   (วาดภาพในกรอบด้านล่าง)\n.........................................................................................";
    else if (q.type !== "fill") t += "\n" + Array.from({ length: q.lines ?? 2 }, () => "ตอบ: ......................................................................................").join("\n");
    return t;
  }).join("\n\n");
}
const wsTotal = (ws) => ws.total_score ?? (ws.questions ?? []).length;
const wsKey = (ws) => { const qs = ws.questions ?? []; return qs.map((q, i) => `${i + 1}. ${q.answer ?? "-"} (${q.score ?? wsScores(wsTotal(ws), qs.length)} คะแนน)`).join("\n") + `\nรวม ${wsTotal(ws)} คะแนน`; };
const wsThemeName = (a) => ({ blue: "ฟ้า", pink: "ชมพู", green: "เขียว", orange: "ส้ม", purple: "ม่วง" })[a.theme] ?? "ฟ้า";
const aiBtns = (t) => `<div class="row"><button type="button" class="btn small accent" data-act="open-chatgpt" data-t="${t}" style="font-size:15px;padding:10px 14px">💬 คัดลอก + เปิด ChatGPT</button><button type="button" class="btn small accent" data-act="open-chatgpt" data-u="https://gemini.google.com/app" data-t="${t}" style="font-size:15px;padding:10px 14px">✨ คัดลอก + เปิด Gemini</button><button type="button" class="btn small" data-act="open-chatgpt" data-u="https://copilot.microsoft.com/" data-t="${t}" style="font-size:15px;padding:10px 14px">🪟 คัดลอก + เปิด Copilot</button></div>`;
function quickPanel(a, i) {
  if (/แบบประเมิน|เฉลย|เกณฑ์/.test(a.title ?? "") || !String(a.body ?? "").trim()) return "";
  const pr = `Create ONE printable BLACK-AND-WHITE LINE-ART worksheet page (ใบงานลายเส้น, A4 portrait, 1.5 cm margins) for Thai primary school grade ${S.course?.grade ?? ""}. Pure white background, ONLY clean black outlines (NO colour fills, NO gradients, NO shading, NO grey areas), simple black line border, rounded outline boxes, cute simple outline illustrations related to the topic like a coloring-book page, prints well on a black-and-white printer.
CRITICAL: all text is Thai. Copy every Thai word below EXACTLY, letter by letter, with correct spelling, tone marks and vowels. Do not translate, shorten, rewrite or invent other text. Use large, clear, rounded Thai font.
Layout: title banner at top; line "ชื่อ-นามสกุล ........ ชั้น ........ เลขที่ ........"; then the content below with space to write answers (dotted lines); small centered footer: ${a.title} · เรื่อง ${S.plan?.title ?? ""}
TITLE: ${a.title}
CONTENT:
${a.body}`;
  return `<div class="card" style="padding:10px;background:var(--panel2)"><b class="small">คำสั่งสร้างรูปใบงานนี้ (ส่งไป AI ได้ทันที)</b><textarea id="attP${i}" rows="4" readonly>${esc(pr)}</textarea><div class="row"><button type="button" class="btn small primary" data-act="copy-text" data-t="attP${i}">📋 คัดลอกคำสั่ง</button></div>${aiBtns("attP" + i)}</div>`;
}
function wsPanel(a, i) {
  const prompt = promptWorksheetImage(a.ws, { theme: wsThemeName(a), grade: S.course?.grade ?? "", sub: a.sub ?? "" }) + `

IMPORTANT: create TWO separate images in this one reply, using the SAME design:
IMAGE 1 = the blank worksheet exactly as described above (empty answer lines).
IMAGE 2 = the ANSWER KEY: identical layout, illustrations, colours, fonts and wording as image 1 (copy it exactly, do not redesign), but with the correct answers written on the answer lines in red handwriting-style Thai, and a small badge "เฉลย" at the top corner. Answers (copy exactly):
${wsKey(a.ws)}`;
  return `<div class="card" style="padding:10px;background:var(--panel2)"><b class="small">พร้อมใช้งาน</b>
    <label>คำสั่งสร้างรูป ใบงาน + เฉลย พร้อมกัน 2 รูป (วางใน ChatGPT/Gemini)<textarea id="wsPr${i}" rows="5" readonly>${esc(prompt)}</textarea></label>
    <div class="row"><button type="button" class="btn small primary" data-act="copy-text" data-t="wsPr${i}">📋 คัดลอกคำสั่ง</button></div>
    <div class="row"><button type="button" class="btn small accent" data-act="open-chatgpt" data-t="wsPr${i}" style="font-size:15px;padding:10px 14px">💬 คัดลอก + เปิด ChatGPT</button><button type="button" class="btn small accent" data-act="open-chatgpt" data-u="https://gemini.google.com/app" data-t="wsPr${i}" style="font-size:15px;padding:10px 14px">✨ คัดลอก + เปิด Gemini</button><button type="button" class="btn small" data-act="open-chatgpt" data-u="https://copilot.microsoft.com/" data-t="wsPr${i}" style="font-size:15px;padding:10px 14px">🪟 คัดลอก + เปิด Copilot</button></div>
    <div class="row"><button type="button" class="btn small" data-act="t4-ws-card" data-i="${i}">🎨 วาดรูปแบบการ์ดให้เลย</button>
      <button type="button" class="btn small" data-act="t4-ws-gem" data-i="${i}">🖼 สร้างรูปด้วย Gemini</button></div>
    <div class="row"><button type="button" class="btn small accent" data-act="t4-ws-gpt" data-i="${i}" style="font-size:15px;padding:10px 14px">🖼 สร้างรูปด้วย ChatGPT (ใบงาน + เฉลย ตรงกัน)</button><button type="button" class="btn small" data-act="t4-gpt-ping">🔑 ทดสอบคีย์ ChatGPT</button></div><div>${wLine()}</div>
    <label style="margin-top:8px">เฉลยใบงาน (สำหรับครู)<textarea id="wsKey${i}" rows="5" readonly>${esc(wsKey(a.ws))}</textarea></label>
    <div class="row"><button type="button" class="btn small primary" data-act="copy-text" data-t="wsKey${i}">📋 คัดลอกเฉลย</button>
      <button type="button" class="btn small" data-act="t4-ws-key" data-i="${i}">＋ ใส่เฉลยเป็นเอกสารแนบท้ายแผน</button></div>
    <label class="small">🖼 ได้รูป "เฉลย" จาก AI แล้ว? แนบที่นี่ (ไปเป็นหน้าเฉลยแยกต่อจากใบงาน) <input type="file" accept="image/*" multiple data-keyimg="${i}"></label></div>`;
}

// ---------- แถบ 10: เกณฑ์ประเมินกลาง (ใช้กับหลายแผน) เก็บใน reference_docs kind="central_rubric" แยกตามรายวิชา+ชั้น ----------
const CEN = { draft: [], plans: [], loaded: null };
const cenDoc = () => (S.refs ?? []).find((r) => r.kind === "central_rubric" && r.data?.course_id === S.course?.id) ?? null;
const cenHead = (name) => `เกณฑ์การวัดและประเมินผล เรื่อง {เรื่อง} : ${name}`;
const cenSnap = (rubrics, plan) => RUB_NAMES.map((n, i) => ({ name: plan.sections?.assessment?.[i]?.item || n, body: String(rubrics[i] ?? "").trim().replace(/\{เรื่อง\}/g, plan.title ?? "") })).filter((x) => x.body);
const cenSync = () => document.querySelectorAll("[data-cenbox]").forEach((el) => { CEN.draft[Number(el.dataset.cenbox)] = el.querySelector(".tablewrap,[data-rt]") ? rubFromDom(el) : ""; });
async function render11() {
  const el = $("#t11"), c = S.course;
  if (!c) { el.innerHTML = '<div class="card">เลือกรายวิชาที่แถบ 3 ก่อน</div>'; return; }
  if (!S.refs) await loadRefs();
  const doc = cenDoc(); if (CEN.loaded !== c.id) { CEN.draft = [...(doc?.data?.rubrics ?? [])]; CEN.loaded = c.id; }
  const units = S.units ?? [], ids = units.map((u) => u.id);
  CEN.plans = ids.length ? must(await sb.from("lesson_plans").select("id,unit_id,seq,title,sections").in("unit_id", ids).order("seq")) : [];
  const sel = new Set(doc?.data?.plans ?? CEN.plans.filter((p) => p.sections?.use_central).map((p) => p.id));
  el.innerHTML = `<div class="card accent"><h2>10 · เกณฑ์ประเมินกลาง <span class="muted small">— ${esc(subjName(c.subject_id))} ป.${c.grade} · เขียนครั้งเดียว ใช้ได้กับทุกแผนที่เลือก</span></h2>
    <p class="muted small">เกณฑ์ทั้ง 6 รายการ (K, P, A, คุณลักษณะ, เศรษฐกิจพอเพียง, สมรรถนะ) พิมพ์/แก้ในตารางได้เลย หรือกดให้ AI ร่าง แล้วเลือกแผนที่จะใช้ด้านล่าง แผนที่เลือกจะขึ้นว่า "ใช้เกณฑ์กลางอยู่" และใน Word จะใช้เกณฑ์กลางแทนเกณฑ์เดิมของแผน</p>
    ${activeRoster() ? "" : '<div class="warnbox" style="margin:8px 0">⚠ <b>ยังไม่มีรายชื่อนักเรียน</b> — เกณฑ์กลางใช้ได้ แต่ระบบยังทำตารางรายชื่อนักเรียนท้ายแผนไม่ได้ กรุณาไปที่ <a href="#" data-act="go-settings">⚙ ตั้งค่า → 👩‍🎓 รายชื่อนักเรียน</a> ดาวน์โหลดไฟล์ตัวอย่าง กรอกแล้วอัปโหลด จากนั้นกลับมากด "บันทึกเกณฑ์กลาง" อีกครั้ง</div>'}
    <div class="row"><button class="btn small accent" data-act="cen-ai" data-i="all">✨ AI ร่างเกณฑ์กลางทั้งหมด</button></div>
    ${cenPreview(CEN.draft)}
    <h3 style="margin-top:10px">✏ แก้ไขเกณฑ์</h3>
    ${RUB_NAMES.map((n, i) => `<details class="sec"><summary>${i + 1}. ${esc(n)} ${CEN.draft[i] ? '<span class="pill ok">มีเกณฑ์แล้ว</span>' : '<span class="pill bad">ยังไม่มี</span>'}</summary><div class="body">
      <div class="muted small">แตะที่ช่องในตารางเพื่อแก้ไขได้</div><div data-cenbox="${i}">${rubTable(CEN.draft[i] ?? "")}</div>
      <div class="row">${i === 3 ? '<button type="button" class="btn small accent" data-act="cen-trait">📝 สร้างจากคุณลักษณะ 8 ประการ (สพฐ.)</button>' : `<button type="button" class="btn small accent" data-act="cen-ai" data-i="${i}">✨ AI ร่างข้อนี้</button>`}${CEN.draft[i] ? `<button type="button" class="btn small danger" data-act="cen-del" data-i="${i}">🗑 ลบ</button>` : ""}</div></div></details>`).join("")}
    <h3 style="margin-top:14px">เลือกแผนที่ใช้เกณฑ์กลาง</h3>
    <div class="row"><button class="btn small" data-act="cen-all" data-v="1">เลือกทั้งหมด</button><button class="btn small" data-act="cen-all" data-v="0">ไม่เลือกเลย</button></div>
    ${units.map((u) => { const ps = CEN.plans.filter((p) => p.unit_id === u.id); return `<div class="card" style="padding:8px"><label style="flex-direction:row;gap:8px;align-items:center;color:var(--text)"><input type="checkbox" data-act="cen-unit" data-u="${u.id}"> <b>หน่วยที่ ${u.seq} ${esc(u.name)}</b> <span class="muted small">(${ps.length} แผน)</span></label>
      ${ps.map((p) => `<label style="flex-direction:row;gap:8px;align-items:center;margin-left:22px;color:var(--text)"><input type="checkbox" data-cenplan="${p.id}" data-cu="${u.id}" ${sel.has(p.id) ? "checked" : ""}> แผนที่ ${p.seq} ${esc(p.title)} ${p.sections?.use_central ? '<span class="pill ok">ใช้เกณฑ์กลางอยู่</span>' : ""}</label>`).join("") || '<div class="muted small" style="margin-left:22px">ยังไม่มีแผนในหน่วยนี้</div>'}</div>`; }).join("") || '<div class="muted">ยังไม่มีหน่วยการเรียนรู้</div>'}
    <div class="row" style="margin-top:10px"><button class="btn primary" data-act="cen-save">💾 บันทึกเกณฑ์กลาง + ใช้กับแผนที่เลือก</button></div>
    <div class="muted small">แผนที่ติ๊กออกจะกลับไปใช้เกณฑ์เดิมของแผนนั้น</div></div>`;
}

function cenPreview(rs) {
  const view = (body) => parseAtt(body).map((b) => b.t === "tbl" ? `<div class="tablewrap"><table><tr>${b.head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr>${b.rows.map((r) => `<tr>${r.map((x) => `<td>${esc(x)}</td>`).join("")}</tr>`).join("")}</table></div>` : b.t === "h" ? `<b>${esc(b.text ?? "")}</b>` : `<div class="small">${esc(b.text ?? "")}</div>`).join("");
  return `<details class="sec" open><summary>👁 พรีวิวเกณฑ์กลาง (อ่านอย่างเดียว · ตามที่พิมพ์/ร่างไว้ด้านล่าง)</summary><div class="body">${RUB_NAMES.map((n, i) => `<details class="sec"><summary>${i + 1}. ${esc(n)} ${rs[i] ? '<span class="pill ok">มี</span>' : '<span class="pill bad">ยังไม่มี</span>'}</summary><div class="body">${rs[i] ? view(rs[i]) : '<div class="muted small">ยังไม่มีเกณฑ์</div>'}</div></details>`).join("")}</div></details>`;
}

// ---------- แท็บ 11: บันทึกหลังแผน (หัวข้อข้อ 13 ปรับได้ + AI ตรวจแผนแล้วเขียน) ----------
const PN = { items: [], criteria: "", plans: [], loaded: null, running: new Set(), view: "b" };
const pnDoc = () => (S.refs ?? []).find((r) => r.kind === "post_note" && r.data?.course_id === S.course?.id) ?? null;
const PN_KIND = { h: "หัวข้อ (13.1, 13.2…)", l: "ช่องให้เขียน", d: "ช่องว่างเส้นประ", p: "ข้อความคงที่", p2: "ข้อความคงที่ (เยื้อง)" };
function pnSync() {
  const rows = [...document.querySelectorAll("#t12 [data-pnrow]")]; if (!rows.length) return;
  PN.items = rows.map((r) => ({ k: r.querySelector("[data-pnk]").value, t: r.querySelector("[data-pnt]").value.trim() }));
  const cr = $("#pnCrit"); if (cr) PN.criteria = cr.value;
}

const PN_REQ = [["จุดประสงค์ K", (x) => x.objectives?.K], ["จุดประสงค์ P", (x) => x.objectives?.P], ["จุดประสงค์ A", (x) => x.objectives?.A], ["เนื้อหา", (x) => x.content], ["สาระสำคัญ", (x) => x.key_idea], ["คุณลักษณะ", (x) => (x.traits ?? []).length], ["กิจกรรมครบ 5 ขั้น", (x) => (x.process ?? []).filter((t) => String(t ?? "").trim()).length >= 5], ["สื่อ/แหล่งเรียนรู้", (x) => x.media || x.resources?.inside], ["การวัดและประเมินผล", (x) => (x.assessment ?? []).length]];
const pnMissing = (p) => PN_REQ.filter(([, f]) => !(f(p.sections ?? {}) && String(f(p.sections ?? {})).trim())).map(([n]) => n);
function pnPreviewHtml(items) {
  let hn = 0; const dots = '<div style="border-bottom:1px dotted #555;height:18px"></div>';
  return `<div style="background:#fff;border:1px solid var(--line);border-radius:8px;padding:10px 14px;line-height:1.6"><b>13. บันทึกหลังการสอน</b>${items.map((it) => {
    const t = esc(it.t ?? ""), v = esc(String(it.v ?? "").trim()).replace(/\n/g, "<br>");
    if (it.k === "h") return `<div style="margin-top:6px"><b>13.${++hn} ${t}</b></div>`;
    if (it.k === "p" || it.k === "p2") return `<div style="margin-left:${it.k === "p" ? 18 : 36}px">${t}</div>`;
    if (it.k === "d") return v ? `<div style="margin-left:18px">${v}</div>` : dots + dots;
    return v ? `<div style="margin-left:18px">${t} <span style="color:#1f5fbf">${v}</span></div>` : `<div style="margin-left:18px">${t}${dots}</div>`; }).join("")}</div>`;
}
async function render12() {
  const el = $("#t12"), c = S.course;
  if (!c) { el.innerHTML = '<div class="card">เลือกรายวิชาที่แถบ 3 ก่อน</div>'; return; }
  if (!S.refs) await loadRefs();
  const doc = pnDoc(); if (PN.loaded !== c.id) { PN.items = (doc?.data?.items ?? PN_DEFAULT()).map((x) => ({ ...x })); PN.criteria = doc?.data?.criteria ?? PN_CRITERIA; PN.loaded = c.id; }
  const units = S.units ?? [], ids = units.map((u) => u.id);
  PN.plans = ids.length ? must(await sb.from("lesson_plans").select("id,unit_id,seq,title,sections,indicator_codes").in("unit_id", ids).order("seq")) : [];
  let hn = 0;
  const row = (it, i) => { const lab = it.k === "h" ? `13.${++hn}` : ""; return `<div class="row" data-pnrow style="gap:4px;margin:2px 0;flex-wrap:nowrap"><span class="small muted" style="width:34px">${lab}</span>
    <select data-pnk style="width:128px">${Object.entries(PN_KIND).map(([k, v]) => `<option value="${k}" ${it.k === k ? "selected" : ""}>${v}</option>`).join("")}</select>
    <input data-pnt value="${esc(it.t)}" placeholder="${it.k === "d" ? "(ไม่ต้องพิมพ์)" : "ข้อความ"}" style="flex:1;min-width:0">
    <button type="button" class="btn small ghost" data-act="pn-mv" data-i="${i}" data-d="-1">↑</button><button type="button" class="btn small ghost" data-act="pn-mv" data-i="${i}" data-d="1">↓</button><button type="button" class="btn small danger" data-act="pn-rm" data-i="${i}">✕</button></div>`; };
  const filled = (p) => (p.sections?.post_note?.items ?? []).filter((x) => String(x.v ?? "").trim()).length;
  el.innerHTML = `<div class="card accent"><h2>11 · บันทึกหลังแผน <span class="muted small">— หัวข้อข้อ 13 ในแผน · ${esc(subjName(c.subject_id))} ป.${c.grade}</span></h2>
    <p class="muted small">แก้/เพิ่มหัวข้อได้ แล้วให้ AI อ่านหัวข้อ ตรวจเทียบกับแผน และเขียนบันทึกให้ (ไม่แต่งตัวเลขผลสอนจริง) ติ๊กแผนที่ต้องการให้ <b>แสดง</b> ข้อ 13 ใน Word ส่วนแผนที่ไม่ติ๊กจะซ่อนข้อ 13 (ข้อมูลยังอยู่)</p>
    <div class="pnbar"><button type="button" class="btn small ${PN.view === "b" ? "primary" : ""}" data-act="pn-view" data-v="b">✅ แผนและสถานะ</button><button type="button" class="btn small ${PN.view === "a" ? "primary" : ""}" data-act="pn-view" data-v="a">📝 หัวข้อ/เกณฑ์ AI</button><button type="button" class="btn small ${PN.view === "c" ? "primary" : ""}" data-act="pn-view" data-v="c">👁 พรีวิว Word</button><button type="button" class="btn small ${PN.view === "d" ? "primary" : ""}" data-act="pn-view" data-v="d">⬇ ดาวน์โหลด Word/PDF</button></div>
    <div data-pnpanel="b" ${PN.view === "b" ? "" : "hidden"}>
    <div class="card" style="padding:8px;margin:8px 0"><b>สถานะบันทึกหลังแผน</b>
      <div class="check"><div class="stat"><span class="muted small">เขียนบันทึกแล้ว</span><b>${PN.plans.filter(filled).length}/${PN.plans.length}</b></div><div class="stat warn"><span class="muted small">AI กำลังตรวจ</span><b id="pnRunN">${PN.running.size}</b></div><div class="stat bad"><span class="muted small">ยังไม่ได้บันทึก</span><b>${PN.plans.filter((p) => !filled(p)).length}</b></div><div class="stat ${PN.plans.some((p) => pnMissing(p).length) ? "warn" : ""}"><span class="muted small">แผนสร้างครบตามหัวข้อ</span><b>${PN.plans.filter((p) => !pnMissing(p).length).length}/${PN.plans.length}</b></div></div>
      <div class="small muted">สถานะรายแผนดูด้านล่าง (ป้ายหลังชื่อแผน) · กด 👁 พรีวิว/แก้ เพื่อดูบันทึกของแผนนั้น</div><div class="row" style="margin-top:6px"><button type="button" class="btn small danger" data-act="pn-clear" ${PN.plans.some((p) => p.sections?.post_note) ? "" : "disabled"}>🧽 ล้างบันทึกหลังแผนทั้งวิชา</button><button type="button" class="btn small danger" data-act="pl-clear-all">🧹 ล้างแผนทั้งวิชานี้</button></div></div>
    <h3 style="margin-top:12px">เลือกแผนที่แสดงบันทึกหลังแผน</h3>
    <div class="row"><button class="btn small" data-act="pn-all" data-v="1">เลือกทั้งหมด</button><button class="btn small" data-act="pn-all" data-v="0">ไม่เลือกเลย</button></div>
    ${units.map((u) => { const ps = PN.plans.filter((p) => p.unit_id === u.id); return `<div class="card" style="padding:8px"><b>หน่วยที่ ${u.seq} ${esc(u.name)}</b> <span class="muted small">(${ps.length} แผน)</span> <button type="button" class="btn small danger" data-act="pl-clear-unit" data-id="${u.id}" ${ps.length ? "" : "disabled"}>🧹 ล้างแผนหน่วยนี้</button> <button type="button" class="btn small danger" data-act="pn-clear" data-u="${u.id}" ${ps.some((p) => p.sections?.post_note) ? "" : "disabled"}>🧽 ล้างบันทึกหน่วยนี้</button>
      ${ps.map((p) => { const ms = pnMissing(p), fl = filled(p); return `<div style="margin-left:14px"><div class="row" style="gap:6px;align-items:center"><label style="flex-direction:row;gap:8px;align-items:center;color:var(--text);flex:1"><input type="checkbox" data-pnplan="${p.id}" ${p.sections?.hide?.[13] ? "" : "checked"}> แผนที่ ${p.seq} ${esc(p.title)}</label>
        <span id="pnst-${p.id}">${PN.running.has(p.id) ? '<span class="pill warn">⏳ AI กำลังตรวจ</span>' : fl ? `<span class="pill ok">✔ บันทึกแล้ว ${fl} ช่อง</span>` : '<span class="pill bad">ยังไม่ได้บันทึก</span>'}</span>
        ${ms.length ? `<span class="pill warn" title="${esc(ms.join(", "))}">แผนยังไม่ครบ ${ms.length} หัวข้อ</span>` : '<span class="pill ok">แผนครบ</span>'}${p.sections?.hide?.[13] ? '<span class="pill warn">ไม่แสดงใน Word</span>' : ""}
        <button type="button" class="btn small" data-act="pn-pv" data-id="${p.id}">👁 พรีวิว/แก้</button><button type="button" class="btn small danger" data-act="pn-clear" data-id="${p.id}" ${p.sections?.post_note ? "" : "disabled"}>🧽 ล้างบันทึก</button><button type="button" class="btn small danger" data-act="pl-clear-one" data-id="${p.id}">🧹 ล้างแผน</button></div>
        ${ms.length ? `<div class="small muted" style="margin-left:26px">ยังขาด: ${esc(ms.join(", "))}</div>` : ""}<div data-pnpv="${p.id}" hidden></div></div>`; }).join("")}</div>`; }).join("")}
    <div class="row" style="margin-top:10px"><button class="btn primary" data-act="pn-save">💾 บันทึกหัวข้อ + ใช้กับแผนที่เลือก</button><button class="btn accent" data-act="pn-ai">✨ AI ตรวจแผนที่เลือก แล้วเขียนบันทึก</button></div>
    <div class="muted small">AI เขียนทีละแผน (ประมาณ 20-60 วินาทีต่อแผน) แผนที่เคยเขียนแล้วจะถูกเขียนทับ</div>
    ${PN.plans.some(filled) ? `<h3 style="margin-top:12px">ตรวจ/แก้ข้อความที่ AI เขียน</h3>${PN.plans.filter(filled).map((p) => `<details class="sec"><summary>แผนที่ ${p.seq} ${esc(p.title)}</summary><div class="body">${p.sections.post_note.items.map((it, i) => (it.k === "l" || it.k === "d") ? `<label class="small">${esc(it.t || "(ช่องว่าง)")}<textarea rows="2" data-pv="${p.id}:${i}">${esc(it.v ?? "")}</textarea></label>` : "").join("")}</div></details>`).join("")}<div class="row" style="margin-top:8px"><button class="btn small primary" data-act="pn-vsave">💾 บันทึกข้อความที่แก้</button></div>` : ""}</div>
    <div data-pnpanel="a" ${PN.view === "a" ? "" : "hidden"}>
    <details class="sec" open><summary>หัวข้อบันทึกหลังการสอน <span class="pill ok">${PN.items.filter((x) => x.k === "h").length} หัวข้อ</span></summary><div class="body">
      ${PN.items.map(row).join("")}
      <div class="row" style="margin-top:6px"><button type="button" class="btn small accent" data-act="pn-add" data-k="h">＋ หัวข้อ</button><button type="button" class="btn small accent" data-act="pn-add" data-k="l">＋ ช่องให้เขียน</button><button type="button" class="btn small" data-act="pn-add" data-k="d">＋ ช่องว่างเส้นประ</button><button type="button" class="btn small danger" data-act="pn-reset">↺ กลับค่าเริ่มต้น</button></div></div></details>
    <details class="sec"><summary>เกณฑ์ที่ AI ใช้ตรวจ (ดู/แก้ได้)</summary><div class="body"><textarea id="pnCrit" rows="9" style="width:100%">${esc(PN.criteria)}</textarea>
      <div class="row"><button type="button" class="btn small danger" data-act="pn-crit-reset">↺ กลับเกณฑ์เริ่มต้น</button></div></div></details>
</div>
    <div data-pnpanel="c" ${PN.view === "c" ? "" : "hidden"}><div class="row"><select id="pnPvSel" style="flex:1;min-width:0">${PN.plans.map((p) => `<option value="${p.id}">แผนที่ ${p.seq} ${esc(p.title)}</option>`).join("")}</select><button type="button" class="btn small" data-act="pn-pv-step" data-d="-1">◀</button><button type="button" class="btn small" data-act="pn-pv-step" data-d="1">▶</button></div>
      <div class="small muted" id="pnPvNote" style="margin:4px 0"></div><div id="pnPaper" class="paper" style="margin-top:6px"></div></div>
    <div data-pnpanel="d" ${PN.view === "d" ? "" : "hidden"}><p class="muted small">ไฟล์นี้มีเฉพาะ "13. บันทึกหลังการสอน" ของแผนที่เลือก (แผนละ 1 หน้า) แยกจากไฟล์แผนเต็มที่หน้า 9</p>
      <div class="row"><button class="btn small" data-act="pn-dl-all" data-v="1">เลือกทั้งหมด</button><button class="btn small" data-act="pn-dl-all" data-v="0">ล้างที่เลือก</button><span class="small muted" id="pnDlN"></span></div>
      ${units.map((u) => { const ps = PN.plans.filter((p) => p.unit_id === u.id); return `<div class="card" style="padding:8px"><b>หน่วยที่ ${u.seq} ${esc(u.name)}</b>${ps.map((p) => `<label style="flex-direction:row;gap:8px;align-items:center;margin-left:14px;color:var(--text)"><input type="checkbox" data-pndl="${p.id}" ${p.sections?.hide?.[13] ? "" : "checked"}> แผนที่ ${p.seq} ${esc(p.title)}</label>`).join("")}</div>`; }).join("")}
      <div class="row" style="margin-top:8px"><button class="btn primary" data-act="pn-dl-word">📄 ดาวน์โหลด Word (.docx)</button><button class="btn accent" data-act="pn-dl-pdf">📕 ดาวน์โหลด PDF</button></div>
      <div class="muted small">PDF: จะเปิดหน้าต่างพิมพ์ เลือก "บันทึกเป็น PDF" (iPad: กดแชร์ → บันทึกลงไฟล์)</div></div>
</div>`;
}

const pnChosen = () => [...document.querySelectorAll("[data-pndl]:checked")].map((x) => PN.plans.find((p) => p.id === x.dataset.pndl)).filter(Boolean).map((p) => { const u = (S.units ?? []).find((x) => x.id === p.unit_id); return { ...p, indicator_codes: p.indicator_codes ?? [], sections: p.sections ?? {}, _un: u ? `${u.seq} ${u.name}` : "" }; });
const pnDlCount = () => { const n = $("#pnDlN"); if (n) n.textContent = `เลือก ${document.querySelectorAll("[data-pndl]:checked").length} แผน`; };
async function pnPaper() {
  const sel = $("#pnPvSel"), box = $("#pnPaper"); if (!sel || !box) return; const p = PN.plans.find((x) => x.id === sel.value); if (!p) { box.innerHTML = '<div class="muted">ยังไม่มีแผน</div>'; return; }
  box.innerHTML = '<div class="muted">กำลังสร้างพรีวิว...</div>';
  try {
    const { planPreviewHtml } = await import("./preview.js"), u = (S.units ?? []).find((x) => x.id === p.unit_id), ctx = await exportCtx(u);
    box.innerHTML = planPreviewHtml({ ...ctx, pnOnly: true }, { ...p, indicator_codes: p.indicator_codes ?? [], sections: p.sections ?? {}, _un: u ? `${u.seq} ${u.name}` : "" }).replace(/^<div class="paper">/, "").replace(/<\/div>$/, "");
    const n = $("#pnPvNote"); if (n) n.innerHTML = (p.sections?.post_note ? "หน้าตาข้อ 13 ที่จะออกใน Word (ตัวหนังสือที่ AI เขียนอยู่ในบรรทัดเดียวกับหัวข้อ)" : "แผนนี้ยังไม่ได้ใช้หัวข้อใหม่ — กดบันทึกที่แท็บ \"แผนและสถานะ\" ก่อน") + (p.sections?.hide?.[13] ? " · ⚠ แผนนี้ซ่อนข้อ 13 ไม่ให้ออกในไฟล์แผนเต็ม" : "");
  } catch (e) { box.innerHTML = `<div class="errbox small">${esc(e.message)}</div>`; }
}
document.addEventListener("change", (e) => { if (e.target?.id === "pnPvSel") pnPaper(); if (e.target?.dataset?.pndl != null) pnDlCount(); });
async function pnApply(items, selIds, valsOf) {
  for (const p of PN.plans) {
    const want = selIds.has(p.id), old = p.sections?.post_note?.items ?? [], used = new Set(); let sections = { ...(p.sections ?? {}) };
    if (want) {
      const its = items.map((it) => { const j = old.findIndex((o, k) => !used.has(k) && o.k === it.k && o.t === it.t); if (j >= 0) used.add(j); const v = valsOf?.(p, it, items.indexOf(it)) ?? (j >= 0 ? old[j].v : undefined); return v ? { ...it, v } : { ...it }; });
      sections.post_note = { items: its }; sections.hide = { ...(sections.hide ?? {}), 13: false };
    } else sections.hide = { ...(sections.hide ?? {}), 13: true };
    must(await sb.from("lesson_plans").update({ sections, updated_at: new Date().toISOString() }).eq("id", p.id)); p.sections = sections;
    if (S.plan?.id === p.id) S.plan.sections = { ...S.plan.sections, post_note: sections.post_note, hide: sections.hide };
  }
}
async function pnSaveDoc() {
  const c = S.course, { data: { user } } = await sb.auth.getUser(); await loadRefs(); const doc = pnDoc(), data = { course_id: c.id, items: PN.items, criteria: PN.criteria }, title = `บันทึกหลังแผน ${subjName(c.subject_id)} ป.${c.grade}`;
  if (doc) must(await sb.from("reference_docs").update({ data, title }).eq("id", doc.id)); else must(await sb.from("reference_docs").insert({ owner_id: user.id, title, kind: "post_note", source_name: "บันทึกหลังแผน", data }));
  await loadRefs();
}
const RUB_NAMES = ["พุทธิพิสัย (K)", "ทักษะ/กระบวนการ (P)", "จิตพิสัย (A)", "คุณลักษณะอันพึงประสงค์", "เศรษฐกิจพอเพียง (S)", "สมรรถนะผู้เรียน"];
const rubName = (sec, i) => sec.assessment?.[i]?.item || RUB_NAMES[i] || `รายการที่ ${i + 1}`;
const rubTitle = (sec, i) => `แบบประเมิน${rubName(sec, i)}`;
const rubTable = (body) => {
  const ce = ' contenteditable="true" data-rc="1"';
  const bl = parseAtt(body).filter((b) => b.t === "tbl" || b.t === "p" || b.t === "h");
  return bl.map((b) => b.t === "tbl" ? `<div class="tablewrap"><table><tr>${b.head.map((h) => `<th${ce}>${esc(h)}</th>`).join("")}</tr>${b.rows.map((r) => `<tr>${r.map((c) => `<td${ce}>${esc(c)}</td>`).join("")}</tr>`).join("")}</table></div>` : b.t === "h" ? `<div data-rt="1" data-rh="1"${ce} style="font-weight:700;text-align:center;font-size:1.05em">${esc(b.text)}</div>` : `<div class="small" data-rt="1"${ce}>${esc(b.text)}</div>`).join("") || '<div class="muted small">(ยังไม่มีตาราง — กดปุ่มสร้างด้านล่าง)</div>';
};
const rubFromDom = (el) => [...el.children].map((n) => n.matches(".tablewrap") ? [...n.querySelectorAll("tr")].map((tr) => [...tr.children].map((c) => c.textContent.replace(/\|/g, "/").trim()).join(" | ")).join("\n") : (n.dataset.rh ? "# " : "") + n.textContent.trim()).filter(Boolean).join("\n");
const hideBtn = (sec, n) => sec.hide?.[n] ? ` <span class="pill warn">ไม่ใส่ใน Word</span> <button type="button" class="btn small" data-act="t4-hide" data-n="${n}">👁 เอากลับมา</button>` : ` <button type="button" class="btn small ghost" data-act="t4-hide" data-n="${n}">🚫 ไม่ใส่ใน Word</button>`;
const rubHeading = (sec, i) => `เกณฑ์การวัดและประเมินผล เรื่อง ${S.plan?.title ?? ""} : ${rubName(sec, i)}`;
const rubEnsureHead = (sec, i, body) => { const b = String(body ?? "").trim(); return b && !/^#\s/.test(b) ? `# ${rubHeading(sec, i)}\n${b}` : b; };
const isTraitItem = (sec, i) => /คุณลักษณะ/.test(rubName(sec, i));
const rubImagePrompt = (sec, i) => `Create ONE clean printable assessment form page (A4 portrait, white background, thin table borders, fills the page with 1.5 cm margins) for Thai primary school grade ${S.course?.grade ?? ""}.
CRITICAL: all text is Thai. Copy every Thai word below EXACTLY, letter by letter, with correct spelling, tone marks and vowels. Do not translate, shorten, rewrite or invent other text. Keep the table layout; checkbox cells stay empty.
CONTENT:
${String(sec.rubric?.[i] ?? "").replace(/^#\s+/gm, "TITLE (centered, bold): ").replace(/ \| /g, "  |  ")}`;

// ---------- รายชื่อนักเรียนสำหรับประเมิน (เก็บใน reference_docs kind="roster") ----------
const rosterTitle = (sec, i) => `${ROSTER_PREFIX}${rubName(sec, i)}`;
const activeRoster = () => { const r = (S.refs ?? []).filter((x) => x.kind === "roster"); return r.find((x) => x.data?.active) ?? r[0] ?? null; };
function parseRosterText(text) {
  const t = String(text ?? "").replace(/^﻿/, ""), delim = t.includes("\t") ? "\t" : (t.split(/\r?\n/)[0] ?? "").includes(";") && !(t.split(/\r?\n/)[0] ?? "").includes(",") ? ";" : ",";
  const rows = t.split(/\r?\n/).map((l) => { const out = []; let cur = "", q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === delim && !q) { out.push(cur); cur = ""; } else cur += ch; } out.push(cur); return out.map((c) => c.trim()); }).filter((r) => r.some(Boolean));
  const out = []; let n = 0;
  for (let r of rows) {
    if (r.length === 1) { const m = r[0].match(/^([0-9๐-๙]+)[.)\s]+(.+)$/); if (m) r = [m[1], m[2]]; }
    if (/เลขที่|ชื่อ\s*-?\s*สกุล|^no$/i.test(r[0] ?? "") && !/\d/.test((r[0] ?? "").replace(/เลขที่/g, ""))) continue;
    const num = /^[0-9๐-๙]+$/.test(r[0] ?? "") ? r[0] : null, name = (num !== null ? r.slice(1).filter(Boolean).join(" ") : r.filter(Boolean).join(" ")).replace(/\|/g, "/").trim();
    if (!name) continue; n++; out.push({ no: num !== null ? String(Number(String(num).replace(/[๐-๙]/g, (d) => "๐๑๒๓๔๕๖๗๘๙".indexOf(d)))) || String(n) : String(n), name });
  }
  return out;
}
// รายการประเมินจากเกณฑ์ที่ใช้อยู่ของแผน (เกณฑ์กลางถ้าเปิดใช้, ไม่งั้นเกณฑ์ของแผน) -> ใช้เป็นคอลัมน์ในตารางรายชื่อ
function rubItems(body) {
  rubItems.lv = 3;
  const L = String(body ?? "").split(/\r?\n/), h = L.findIndex((l) => /^รายการประเมิน\s*\|/.test(l)), out = []; if (h < 0) return out;
  for (let k = h + 1; k < L.length; k++) { const l = L[k]; if (!l.includes("|")) break; const c = l.split("|")[0].trim(); if (!c || /^(เกณฑ์|ประเด็น|ช่วงคะแนน)/.test(c)) break; if (/\|\s*☐/.test(l)) { const nb = (l.match(/☐/g) ?? []).length; if (nb >= 3 && nb <= 4) rubItems.lv = nb; } if (/\|\s*☐/.test(l)) out.push(c.replace(/^\d+(\.\d+)*[.)]?\s*/, "")); }
  return out;
}
const bandsText = (mx) => { const a = Math.ceil(mx * 8 / 9), b = Math.ceil(mx * 6 / 9), c = Math.ceil(mx * 4 / 9); return `เกณฑ์ตัดสินระดับคุณภาพ (คะแนนเต็ม ${mx}): ${a}-${mx} คะแนน ดีมาก, ${b}-${a - 1} ดี (ผ่านเกณฑ์), ${c}-${b - 1} พอใช้, ต่ำกว่า ${c} ปรับปรุง`; };
const rosterBody = (sec, i, roster, title = S.plan?.title ?? "") => {
  const name = rubName(sec, i), cen = sec.use_central ? (sec.central_rubric ?? []).find((x) => x.name === name)?.body : null, own = cen ?? sec.rubric?.[i] ?? "";
  const kws = i === kIndex(sec) && sec.k_ws && !cen && (sec.attachments ?? []).find((a) => a.ws)?.ws;
  const head = `# บัญชีรายชื่อนักเรียนเพื่อประเมิน เรื่อง ${title} : ${name}${roster.data?.room ? ` (${roster.data.room})` : ""}${cen ? " — ใช้เกณฑ์กลาง รายชื่อตามเกณฑ์กลาง" : ""}`, st = roster.data?.students ?? [];
  let cols = [], mx, tail = [], grid = null;
  if (kws) { cols = (kws.questions ?? []).map((q, k) => `ข้อ ${k + 1} (${q.score} คะแนน)`); mx = 10; tail = ["รวม (10 คะแนน)", "ร้อยละ", "ผลการประเมิน (ผ่าน/ไม่ผ่าน)"]; }
  else { const its = rubItems(own), LV = rubItems.lv || 3; if (its.length && its.length <= 5) { mx = its.length * LV; grid = its; } else { mx = its.length ? its.length * LV : 9; } }
  const INS = "คำชี้แจง : ให้ผู้สอนสังเกตการปฏิบัติ/ผลงานของนักเรียนในระหว่างเรียนและนอกเวลาเรียน แล้วขีด ✓ ลงในช่องที่ตรงกับระดับคะแนน";
  if (kws) { tail = ["รวม (10 คะแนน)", "ร้อยละ", "ผลการประเมิน (ผ่าน/ไม่ผ่าน)"]; }
  const all = [...cols, ...tail], blank = all.map(() => "   ").join(" | ");
  if (!kws) {
    const LV = rubItems.lv || 3, lvs = Array.from({ length: LV }, (_, k) => String(LV - k)), gh = grid ? grid.flatMap((_, k) => [`ข้อ ${k + 1}`, ...Array(LV - 1).fill("")]) : [], gs = grid ? grid.flatMap(() => lvs) : [], gb = grid ? grid.flatMap(() => lvs.map(() => "   ")) : [];
    const th = ["เลขที่", "ชื่อ - สกุล", ...gh, grid ? "รวม" : `คะแนนรวม (เต็ม ${mx})`, "ผ่าน", "ไม่ผ่าน"].join(" | ");
    const sub = grid ? ["ระดับคะแนน", "", ...gs, "", "", ""].join(" | ") : null;
    return [head, INS, th, ...(sub ? [sub] : []), ...st.map((s) => [s.no, s.name, ...gb, "   ", "   ", "   "].join(" | "))].join("\n");
  }
  return [head, INS, `เลขที่ | ชื่อ - สกุล | ${all.join(" | ")}`, ...st.map((s) => `${s.no} | ${s.name} | ${blank}`)].join("\n");
};
// แนบ/อัปเดตรายชื่อนักเรียนตามเกณฑ์ที่ใช้อยู่ของแผน (เกณฑ์กลางหรือเกณฑ์ของแผน)
function rosterAttach(sec, roster, title, which) {
  sec.attachments ??= [];
  for (const i of which) { const t = rosterTitle(sec, i), body = rosterBody(sec, i, roster, title), ex = sec.attachments.find((a) => a.title === t); if (ex) { ex.body = body; ex.compact = true; } else sec.attachments.push({ title: t, body, compact: true }); }
}
function rosterSection(sec, i) {
  const n = (sec.assessment ?? []).length, no = 15 + 2 * i, r = activeRoster(), title = rosterTitle(sec, i), att = (sec.attachments ?? []).some((a) => a.title === title);
  const pill = (att ? '<span class="pill ok">แนบ Word แล้ว</span>' : '<span class="pill bad">ยังไม่แนบ Word</span>') + (sec.use_central ? ' <span class="pill ok">ใช้เกณฑ์กลาง</span>' : "");
  const body = r ? `<div class="muted small">ใช้รายชื่อ: <b>${esc(r.title)}</b> · ${(r.data?.students ?? []).length} คน (เปลี่ยน/อัปโหลดรายชื่อที่หน้าตั้งค่า)</div>${sec.use_central ? '<div class="small" style="color:#1f9d63"><b>📋 ใช้เกณฑ์กลาง — รายชื่อนักเรียนตามเกณฑ์กลาง</b> (คอลัมน์ตามรายการในเกณฑ์กลาง)</div>' : ""}
    <div class="tablewrap" style="max-height:220px;overflow:auto"><table><tr><th>เลขที่</th><th>ชื่อ - สกุล</th></tr>${(r.data?.students ?? []).map((s) => `<tr><td>${esc(s.no)}</td><td>${esc(s.name)}</td></tr>`).join("")}</table></div>
    <div class="row"><button type="button" class="btn small ${att ? "green" : "danger"}" data-act="t4-ros-att" data-i="${i}">${att ? "✔ แนบแล้ว (กดเพื่ออัปเดตใน Word)" : "＋ แนบรายชื่อต่อท้ายไฟล์ Word"}</button>${i === 0 ? '<button type="button" class="btn small accent" data-act="t4-ros-att" data-i="all">＋ แนบรายชื่อครบทุกรายการ</button>' : ""}${att ? `<button type="button" class="btn small danger" data-act="t4-ros-del" data-i="${i}">🗑 เอาออกจาก Word</button>` : ""}</div>`
    : `${sec.use_central ? '<div class="warnbox" style="margin-bottom:6px">⚠ แผนนี้ใช้เกณฑ์กลาง แต่ <b>ยังไม่มีรายชื่อนักเรียน</b> จึงยังไม่มีตารางรายชื่อตามเกณฑ์กลาง อัปโหลดรายชื่อแล้วกดบันทึกเกณฑ์กลางที่หน้า 10 อีกครั้ง (หรือกด "แนบ" ที่นี่)</div>' : ""}<div class="muted small">ยังไม่มีรายชื่อนักเรียน ไปที่ <a href="#" data-act="go-settings">⚙ ตั้งค่า → 👩‍🎓 รายชื่อนักเรียน</a> ดาวน์โหลดไฟล์ตัวอย่าง กรอกแล้วอัปโหลด</div>`;
  return `<details class="sec"><summary>${no}. รายชื่อนักเรียนเพื่อประเมิน: ${esc(rubName(sec, i))} ${pill}</summary><div class="body">${body}</div></details>`;
}
function rosterCard() {
  const refs = S.refs, list = (refs ?? []).filter((x) => x.kind === "roster");
  return `<div class="card"><h3>👩‍🎓 รายชื่อนักเรียน (อยู่ต่อจากแบบประเมินแต่ละด้านในแผน)</h3>
    <p class="muted small">ทุกการประเมิน (พุทธิพิสัย ทักษะ จิตพิสัย คุณลักษณะ เศรษฐกิจพอเพียง สมรรถนะ) ต้องแนบรายชื่อนักเรียน อัปโหลดครั้งเดียว ระบบเอาไปใส่ท้ายแผนให้ทุกรายการ</p>
    <div class="row"><button class="btn" data-act="ros-template">⬇ ดาวน์โหลดไฟล์ตัวอย่าง (.csv เปิดด้วย Excel/Google Sheets)</button></div>
    <div class="grid" style="margin-top:8px"><label>ชื่อห้อง/ชั้น<input id="rosTitle" placeholder="เช่น ป.5/1"></label><label>ไฟล์รายชื่อ (.csv)<input id="rosFile" type="file" accept=".csv,.txt,text/csv,text/plain"></label></div>
    <label>หรือวางรายชื่อที่นี่ (บรรทัดละ 1 คน: เลขที่ ชื่อ-สกุล)<textarea id="rosText" rows="4" placeholder="1 เด็กชายสมชาย ใจดี&#10;2 เด็กหญิงสมใจ รักเรียน"></textarea></label>
    <div class="row" style="margin:8px 0"><button class="btn accent" data-act="ros-add">📥 บันทึกรายชื่อ</button></div>
    <div class="list">${refs ? list.map((r) => `<div class="item"><div><div class="t">${esc(r.title)} ${r.data?.active ? '<span class="pill ok">ใช้อยู่</span>' : ""}</div><div class="small muted">${(r.data?.students ?? []).length} คน</div></div><div class="row">${r.data?.active ? "" : `<button class="btn small primary" data-act="ros-use" data-id="${r.id}">ใช้ห้องนี้</button>`}<button class="btn small danger" data-act="ref-del" data-id="${r.id}">ลบ</button></div></div>`).join("") || '<div class="muted">ยังไม่มีรายชื่อ</div>' : '<div class="muted">กำลังโหลด...</div>'}</div></div>`;
}

// ใบงาน -> เกณฑ์ประเมินด้าน K (พุทธิพิสัย): แต่ละข้อของใบงาน = ข้อละ 1 คะแนน เฉลยเป็นแนวให้คะแนน
const kIndex = (sec) => Math.max(0, (sec.assessment ?? []).findIndex((a) => /พุทธิ|\(K\)/.test(a.item ?? "")));
function kRubricFromWs(sec, ws) {
  wsNorm(ws); const k = kIndex(sec), qs = ws.questions ?? [], total = 10, pass = 6, cl = (t) => String(t ?? "").replace(/\s*\n\s*/g, " ").replace(/\|/g, "/").trim();
  const what = { short: "เขียนตอบ", choice: "เลือกคำตอบ", tf: "ถูก/ผิด", fill: "เติมคำ", draw: "วาดภาพ/ผังความคิด" };
  const body = `ข้อที่ | รายการที่ประเมิน (จากใบงาน) | เฉลย / แนวการให้คะแนน | คะแนน\n` + qs.map((q, i) => `${i + 1} | ${cl(q.q).slice(0, 140)} (${what[q.type] ?? "ตอบ"}) | ${cl(q.answer) || "-"} | ${q.score}`).join("\n") + `\nรวม |  |  | ${total}`
    + `\nเกณฑ์ตัดสิน: ได้คะแนนตั้งแต่ ${pass} คะแนนขึ้นไป จากคะแนนเต็ม ${total} คะแนน (ร้อยละ 60) ถือว่าผ่าน`;
  sec.rubric ??= []; sec.rubric[k] = rubEnsureHead(sec, k, body); sec.k_ws = true;
  const a = sec.assessment[k]; a.tool = `ใบงาน ${ws.title ?? ""}`.trim(); a.criteria = `ได้คะแนนตั้งแต่ ${pass} จาก ${total} คะแนน (ร้อยละ 60) ขึ้นไป`;
  const at = (sec.attachments ?? []).find((x) => x.title === rubTitle(sec, k)); if (at) at.body = sec.rubric[k];
}

// ---------- ข้อสอบก่อนเรียน/หลังเรียนของหน่วย (ข้อ 19): แผนแรก = ก่อนเรียน, แผนสุดท้าย = หลังเรียน ใช้ข้อสอบชุดเดียวกัน เก็บใน reference_docs kind="unit_test" ----------
const rubNo = (i) => 14 + 2 * i;
const UT_L = ["ก", "ข", "ค", "ง"], UT_LV = ["ความจำ", "เข้าใจ", "ประยุกต์ใช้", "วิเคราะห์", "ประเมินค่า", "สร้างสรรค์"];
const utDoc = (unitId) => (S.refs ?? []).find((r) => r.kind === "unit_test" && r.data?.unit_id === unitId) ?? null;
const utRoles = (p) => { const ps = S.plans ?? []; if (!ps.length) return []; const mn = Math.min(...ps.map((x) => x.seq)), mx = Math.max(...ps.map((x) => x.seq)), r = []; if (p.seq === mn) r.push("ก่อนเรียน"); if (p.seq === mx) r.push("หลังเรียน"); return r; };
const utSnap = (p) => { const d = S.unit && utDoc(S.unit.id); return d ? { subjectLine: S.course ? `แบบทดสอบรายวิชา${subjName(S.course.subject_id)}${S.course.course_code ? ` รหัสวิชา ${S.course.course_code}` : ""} ชั้นประถมศึกษาปีที่ ${S.course.grade}` : "", unitSeq: S.unit.seq, unitName: S.unit.name, roles: utRoles(p), questions: d.data.questions ?? [] } : null; };
function testSection(sec, p) {
  const n = (sec.assessment ?? []).length, no = 14 + 2 * n, roles = utRoles(p), d = S.unit && utDoc(S.unit.id), on = !!sec.use_unit_test;
  const pill = on ? '<span class="pill ok">แนบ Word แล้ว</span>' : '<span class="pill bad">ไม่ได้แนบ</span>';
  if (!roles.length) return `<details class="sec"><summary>${no}. ข้อสอบก่อนเรียน/หลังเรียนของหน่วย <span class="pill">ไม่ใช้ในแผนนี้</span></summary><div class="body"><div class="muted small">ใช้เฉพาะแผนแรก (ก่อนเรียน) และแผนสุดท้าย (หลังเรียน) ของหน่วย แผนนี้อยู่ตรงกลาง</div></div></details>`;
  const qs = d?.data?.questions ?? [];
  return `<details class="sec" ${on ? "open" : ""}><summary>${no}. แบบทดสอบ${roles.join(" + ")}ของหน่วย ${pill}</summary><div class="body">
    <div class="muted small">ข้อสอบ 10 ข้อ ข้อละ 1 คะแนน ชุดเดียวใช้ทั้งก่อนเรียน (แผนแรก) และหลังเรียน (แผนสุดท้าย) ของหน่วยที่ ${S.unit?.seq ?? ""} · ใน Word ได้ 2 แผ่น คือแผ่นข้อสอบ และแผ่นเฉลย</div>
    ${qs.length ? `<div id="utBox">${qs.map((q, i) => `<div class="card" style="padding:8px"><label>ข้อ ${i + 1}<textarea data-ut="${i}.q" rows="2">${esc(q.q)}</textarea></label><div class="grid">${UT_L.map((l, k) => `<label>${l}.<input data-ut="${i}.o${k}" value="${esc(q.options?.[k] ?? "")}"></label>`).join("")}</div><div class="row"><label style="flex-direction:row;gap:6px;align-items:center">เฉลย<select data-ut="${i}.a" style="width:auto">${UT_L.map((l, k) => `<option value="${k}" ${Number(q.answer) === k ? "selected" : ""}>${l}</option>`).join("")}</select></label><label style="flex-direction:row;gap:6px;align-items:center">พุทธิพิสัย<select data-ut="${i}.l" style="width:auto"><option value="">-</option>${UT_LV.map((v) => `<option ${(q.level === "จำ" ? "ความจำ" : q.level) === v ? "selected" : ""}>${v}</option>`).join("")}</select></label></div><div class="row"><label style="flex:1;min-width:200px">ตัวชี้วัดที่วัด<input data-ut="${i}.c" value="${esc((q.ind ?? []).join(", "))}" placeholder="เช่น พ 4.1 ป.5/1"></label><label style="flex:1;min-width:200px">เหตุผลสั้น ๆ<input data-ut="${i}.w" value="${esc(q.why ?? "")}"></label></div></div>`).join("")}</div>` : '<div class="muted small">ยังไม่มีข้อสอบของหน่วยนี้ กดให้ AI สร้างได้เลย</div>'}
    <div class="row"><button type="button" class="btn small accent" data-act="ut-ai">✨ ${qs.length ? "AI สร้างข้อสอบใหม่ (แทนชุดเดิม)" : "AI สร้างข้อสอบ 10 ข้อ"}</button>${qs.length ? '<button type="button" class="btn small primary" data-act="ut-save">💾 บันทึกที่แก้</button><button type="button" class="btn small accent" data-act="ut-tag">🏷 AI ระบุตัวชี้วัด + พุทธิพิสัยทุกข้อ</button>' : ""}${qs.length ? `<button type="button" class="btn small ${on ? "green" : "danger"}" data-act="ut-toggle">${on ? "✔ แนบลงแผนนี้อยู่ (กดเพื่อปิด)" : "＋ เปิดแนบลงแผนนี้"}</button>` : ""}</div></div></details>`;
}
const utCodes = (arr, valid) => (Array.isArray(arr) ? arr : [arr]).map((x) => String(x ?? "").trim()).filter(Boolean).map((x) => valid.find((v) => v === x) ?? valid.find((v) => x.includes(v) || v.includes(x)) ?? "").filter(Boolean);
function utFromDom() { const box = document.getElementById("utBox"); if (!box) return null; const qs = []; box.querySelectorAll("[data-ut]").forEach((el) => { const [i, f] = el.dataset.ut.split("."), n = Number(i); qs[n] ??= { q: "", options: ["", "", "", ""], answer: 0, why: "" }; if (f === "q") qs[n].q = el.value.trim(); else if (f === "a") qs[n].answer = Number(el.value); else if (f === "w") qs[n].why = el.value.trim(); else if (f === "l") qs[n].level = el.value; else if (f === "c") qs[n].ind = el.value.split(/[,،]|\s{2,}/).map((x) => x.trim()).filter(Boolean); else qs[n].options[Number(f.slice(1))] = el.value.trim(); }); return qs.filter(Boolean); }
async function utSaveDoc(qs) {
  const { data: { user } } = await sb.auth.getUser(); await loadRefs(); const d = utDoc(S.unit.id), data = { unit_id: S.unit.id, questions: qs };
  if (d) must(await sb.from("reference_docs").update({ data }).eq("id", d.id)); else must(await sb.from("reference_docs").insert({ owner_id: user.id, title: `ข้อสอบหน่วย ${S.unit.name}`, kind: "unit_test", source_name: "ข้อสอบก่อน/หลังเรียน", data }));
  await loadRefs();
  for (const x of S.plans) if (x.sections?.use_unit_test) { x.sections.unit_test_snap = utSnap(x); must(await sb.from("lesson_plans").update({ sections: x.sections }).eq("id", x.id)); if (S.plan?.id === x.id) S.plan.sections = x.sections; }
}
function rubricSection(sec, i) {
  if (sec.use_central) { const c = (sec.central_rubric ?? []).find((x) => x.name === rubName(sec, i));
    return `<details class="sec"><summary>${rubNo(i)}. แบบประเมิน: ${esc(rubName(sec, i))} <span class="pill ok">📋 ใช้เกณฑ์กลางอยู่</span></summary><div class="body">
      <div class="muted small">แผนนี้ใช้เกณฑ์ประเมินกลาง (แก้ที่แถบ 10 เกณฑ์ประเมินกลาง) เกณฑ์เดิมของแผนยังเก็บไว้ ไม่หาย และจะกลับมาใช้เมื่อเลิกใช้เกณฑ์กลาง</div>
      ${c ? `<div class="tablewrap" style="pointer-events:none;opacity:.9">${rubTable(c.body).replace(/ contenteditable="true"/g, "")}</div>` : '<div class="muted small">ยังไม่มีเกณฑ์กลางของรายการนี้</div>'}
      ${i === 0 ? '<div class="row"><button type="button" class="btn small danger" data-act="t4-cen-off">เลิกใช้เกณฑ์กลางของแผนนี้</button></div>' : ""}</div></details>`; }
  sec.rubric ??= []; sec.rubric[i] = rubEnsureHead(sec, i, sec.rubric[i] ?? ""); const att = (sec.attachments ?? []).some((a) => a.title === rubTitle(sec, i)), as = sec.assessment?.[i] ?? {}, tr = isTraitItem(sec, i);
  const pill = att ? '<span class="pill ok">แนบ Word แล้ว</span>' : '<span class="pill bad">ยังไม่แนบ Word</span>';
  const aiBtn = tr ? '<button type="button" class="btn small accent" data-act="t4-trait-form">📝 สร้างแบบประเมินจากข้อ 5 (1 หน้า A4)</button>'
    : `<button type="button" class="btn small accent" data-act="t4-rub-ai" data-i="${i}">✨ AI เขียนเกณฑ์ข้อนี้</button>${i === 0 ? '<button type="button" class="btn small accent" data-act="t4-rub-ai" data-i="all">✨ AI เขียนทุกรายการ</button>' : ""}`, allAtt = i === 0 ? '<button type="button" class="btn small danger" data-act="t4-rub-att" data-i="all">＋ แนบทุกรายการต่อท้ายไฟล์ Word</button>' : "";
  return `<details class="sec" ${sec.rubric[i] ? "open" : ""}><summary>${rubNo(i)}. แบบประเมิน: ${esc(rubName(sec, i))} ${pill}</summary><div class="body">
    <div class="muted small">วิธีวัด: ${esc(as.method || "-")} · เครื่องมือ: ${esc(as.tool || "-")}</div>
    ${tr ? '<div class="muted small">แบบประเมินสร้างจากคุณลักษณะที่เลือกในข้อ 5 ตามแนวทางของ สพฐ. (ตัวชี้วัด/พฤติกรรมบ่งชี้ + ระดับ 0–3)</div>' + traitPicker(sec) : ""}
    <div class="muted small">แตะที่ช่องในตารางเพื่อแก้ไขได้</div><div id="rubTbl${i}" data-rubbox="${i}">${rubTable(sec.rubric[i])}</div>
    <div class="row">${aiBtn}${allAtt}<button type="button" class="btn small ${att ? "green" : "danger"}" data-act="t4-rub-att" data-i="${i}">${att ? "✔ แนบแล้ว (กดเพื่ออัปเดตใน Word)" : "＋ แนบต่อท้ายไฟล์ Word"}</button>${sec.rubric[i] ? `<button type="button" class="btn small danger" data-act="t4-rub-del" data-i="${i}">🗑 ลบเกณฑ์นี้</button>` : ""}</div>
    ${sec.rubric[i] ? `<div class="card" style="padding:10px;background:var(--panel2)"><b class="small">คำสั่งสร้างรูปแบบประเมินนี้ (ส่งไป AI ได้ทันที)</b><textarea id="rubP${i}" rows="3" readonly>${esc(rubImagePrompt(sec, i))}</textarea><div class="row"><button type="button" class="btn small primary" data-act="copy-text" data-t="rubP${i}">📋 คัดลอกคำสั่ง</button></div>${aiBtns("rubP" + i)}</div>` : ""}
    <div class="muted small">แก้แล้วกด "แนบ" อีกครั้งเพื่ออัปเดตในไฟล์ Word</div></div></details>`;
}
const mkNorm = (t) => String(t ?? "").replace(/^\s*(\d+[.)]|[-•])\s*/, "").replace(/\s+/g, " ").trim();
function syncMediaKit(sec) {
  const names = String(sec.media ?? "").split(/\r?\n/).map(mkNorm).filter(Boolean), old = sec.media_kit ?? [], used = new Set();
  const subj = S.course ? subjName(S.course.subject_id) : "", gr = S.course?.grade ?? "", un = S.unit?.name ?? "", tt = S.plan?.title ?? "";
  const next = names.map((n) => {
    const k = old.findIndex((x, j) => !used.has(j) && mkNorm(x.name) === n); if (k >= 0) { used.add(k); return old[k]; }
    const type = /ใบงาน/.test(n) ? "ใบงาน" : /ใบความรู้/.test(n) ? "ใบความรู้" : /ภาพ|รูป|โปสเตอร์|แผนภาพ|แผนผัง|บัตร/.test(n) ? "ภาพประกอบ" : "อื่นๆ";
    return { name: n, type, content: "", prompt: `ช่วยสร้าง "${n}" สำหรับการสอนวิชา${subj} ชั้นประถมศึกษาปีที่ ${gr} หน่วย "${un}" เรื่อง "${tt}"\nภาษาไทย ตัวอักษรอ่านง่าย เหมาะกับเด็กประถม ออกแบบสวยงาม สีสดใส พิมพ์ลงกระดาษ A4 ได้${type === "ใบงาน" ? " มีช่องให้เขียนตอบและชื่อ-ชั้น-เลขที่ด้านบน" : ""}` };
  });
  old.forEach((x, j) => { if (!used.has(j) && ((x.images ?? []).length || String(x.content ?? "").trim())) next.push(x); });
  const changed = JSON.stringify(next.map((x) => x.name)) !== JSON.stringify(old.map((x) => x.name)); sec.media_kit = next; return changed;
}
const MK_COL = [["#ffe3ec", "#e0457b"], ["#d9f5e6", "#1f9d63"], ["#dcecff", "#2f7fe0"], ["#e8defa", "#7b4fd0"], ["#fff0d1", "#e08a00"], ["#d6f5f2", "#0f9d95"]];
const mkFullPrompt = (k) => {
  let base = String(k.prompt ?? "").replace(/No (Thai|English)( or (Thai|English))? text( in the image)?\.?/gi, "").replace(/ไม่ต้องมีตัวอักษร[^\n.]*\.?/g, "").trim();
  const topic = S.plan?.title ?? "";
  if (k.type === "ใบงาน") base = base.replace(/colou?rful|full[- ]colou?r|สีสัน[^\n.]*/gi, "").trim() + `
STYLE (ใบงานลายเส้น): include a small score box at the bottom "คะแนน ..... / N" and next to each question its score like "(1 คะแนน)", N = total of all items (e.g. 5 items = 5 points). BLACK-AND-WHITE LINE ART ONLY. Pure white background, clean black outlines, NO colour fills, NO gradients, NO shading, NO grey areas, simple black line border, cute simple outline illustrations (coloring-book style), prints well on a black-and-white printer.`;
  if (k.type === "ใบงาน" || k.type === "ใบความรู้") return `${base}

LAYOUT (important):
- ONE portrait A4 page, white background, decorative border, 1.5 cm clear margins, content centered and evenly spread so the page looks full but not crowded.
- Big title banner at the top, then${k.type === "ใบงาน" ? ' a line "ชื่อ-นามสกุล ........ ชั้น ........ เลขที่ ........", an instruction box, numbered questions with dotted answer lines' : " short readable paragraphs with simple cute illustrations"}.
- Child-friendly ${k.type === "ใบงาน" ? "black-and-white line-art" : "colourful"} style for Thai primary school. Use large, clear, rounded Thai font. Copy every Thai word EXACTLY with correct spelling, tone marks and vowels; do not invent other text.
- Small footer, centered: ${k.name} · เรื่อง ${topic}`;
  return `${base}

LAYOUT (important):
- Portrait A4 page, plain white or very light background with generous empty margins (at least 15% on every side).
- Place the illustrated object(s) in the CENTER of the page. Keep them MEDIUM sized: the whole picture should take only about 50-60% of the page width and about 40% of the page height. Do NOT enlarge the object to fill the A4 page.
- Real-world proportions, clean flat vector style, bright colors suitable for primary school children, no background clutter.
- Under the picture, centered, add a short Thai caption in clear large letters (spell Thai exactly as written, do not add other text):
  Line 1: ${k.name}
  Line 2: ประเภท: [write the equipment/media category in Thai, e.g. อุปกรณ์กีฬา, อุปกรณ์ฝึกทักษะ, อุปกรณ์สร้างแรงจูงใจ]
  Line 3: สื่อประกอบการสอนเรื่อง ${topic}`;
};
const mkAtt = (sec, k) => (sec.attachments ?? []).find((x) => x.title === k.name && (x.images ?? []).length);

// ---------- บัตรคำ (สื่อการสอน) 6x9 ซม. 9 ใบ/แผ่น A4 ----------
const cdOf = (sec) => sec.cards ?? { head: "", sheets: 3, cards: [] };
function cardsPanel(sec) {
  const d = cdOf(sec), cs = d.cards ?? [], have = cs.filter((c) => c.img?.data).length;
  return `<div class="card" style="padding:10px;margin-top:10px;border-style:dashed"><b>🃏 บัตรคำ</b> <span class="muted small">— บัตรขนาด 6×9 ซม. วาง 9 ใบต่อ A4 (3×3) สร้างอย่างน้อย 3 แผ่น = 27 ใบ ระบบวาดกรอบและตัวอักษรไทยให้ ครูแนบรูปการ์ตูนเอง</span>
    <div class="row" style="margin-top:6px"><label class="small" style="flex:1;min-width:160px">หัวบัตร (ข้อความบนทุกใบ เช่น สำนวนไทย)<input id="cdHead" value="${esc(d.head ?? "")}" placeholder="เว้นว่างให้ AI ตั้งให้"></label><label class="small">จำนวนแผ่น A4<select id="cdSheets" style="width:auto">${[3, 4, 5, 6].map((n) => `<option value="${n}" ${Number(d.sheets) === n ? "selected" : ""}>${n} แผ่น (${n * 9} ใบ)</option>`).join("")}</select></label></div>
    <div class="row"><button type="button" class="btn small accent" data-act="cd-ai">✨ AI ร่างบัตรคำจากแผนนี้</button>${cs.length ? '<button type="button" class="btn small primary" data-act="cd-make">🖨 สร้างหน้า A4 แนบท้าย Word</button>' : ""}</div>
    ${cs.length ? `<div class="small muted" style="margin:6px 0">มี ${cs.length} ใบ · มีรูปแล้ว ${have} ใบ</div>
    <details class="sec"><summary>รายการบัตร (แก้คำ/ความหมายได้)</summary><div class="body">${cs.map((c, i) => `<div class="row" style="gap:4px;align-items:center;flex-wrap:nowrap;margin:2px 0"><span class="small muted" style="width:24px">${i + 1}</span><input data-cdw="${i}" value="${esc(c.word ?? "")}" style="width:28%;min-width:0"><input data-cdm="${i}" value="${esc(c.meaning ?? "")}" style="flex:1;min-width:0">${c.img?.data ? `<img src="${c.img.data}" alt="" style="height:34px;border-radius:4px">` : '<span class="pill bad">ไม่มีรูป</span>'}<label class="btn small" style="margin:0">รูป<input type="file" accept="image/*" data-cdimg="${i}" hidden></label></div>`).join("")}</div></details>
    <div class="row"><label class="small">แนบรูปทั้งหมดทีเดียว (เลือกหลายไฟล์ เรียงตามชื่อไฟล์ = บัตรที่ 1, 2, 3…)<input type="file" accept="image/*" multiple data-cdbulk></label></div>
    <div class="row"><button type="button" class="btn small accent" data-act="cd-gpt-all">🖼 ให้ ChatGPT วาดรูปทุกใบที่ยังไม่มีรูป</button><button type="button" class="btn small" data-act="cd-copy-all">📋 คัดลอกคำสั่งสร้างรูปทั้งหมด</button></div>
    <textarea id="cdAllP" rows="4" readonly hidden></textarea>` : ""}</div>`;
}
function cdSync() {
  const sec = S.plan?.sections; if (!sec) return; const d = sec.cards ??= { head: "", sheets: 3, cards: [] };
  const h = $("#cdHead"); if (h) d.head = h.value.trim(); const sh = $("#cdSheets"); if (sh) d.sheets = Number(sh.value) || 3;
  document.querySelectorAll("[data-cdw]").forEach((x) => { const c = d.cards[Number(x.dataset.cdw)]; if (c) c.word = x.value.trim(); });
  document.querySelectorAll("[data-cdm]").forEach((x) => { const c = d.cards[Number(x.dataset.cdm)]; if (c) c.meaning = x.value.trim(); });
  return d;
}
document.addEventListener("change", async (e) => {
  const one = e.target.closest?.("[data-cdimg]"), many = e.target.closest?.("[data-cdbulk]"), inp = one || many; if (!inp || !S.plan || !inp.files.length) return;
  try {
    collectPlan(); const d = cdSync();
    if (one) d.cards[Number(one.dataset.cdimg)].img = await imgToData(inp.files[0], 700);
    else { const fs = [...inp.files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })); for (let i = 0; i < fs.length && i < d.cards.length; i++) d.cards[i].img = await imgToData(fs[i], 700); }
    await savePlan(); renderPlanEditor(); toast("แนบรูปบัตรคำแล้ว กด \"สร้างหน้า A4\" เพื่อจัดหน้าใหม่", "ok");
  } catch (err) { toast(err.message ?? String(err), "err"); }
});
function mediaKitPanel(sec) {
  const kit = sec.media_kit ?? []; if (!kit.length) return "";
  return `<div class="row" style="margin-top:8px"><button type="button" class="btn small accent" data-act="t4-mk-gpt-all" style="font-size:15px;padding:10px 14px">🖼 สร้างรูปด้วย ChatGPT ทุกชิ้นที่ยังไม่มีรูป</button></div><div class="tablewrap" style="margin-top:8px"><table><tr><th>#</th><th>ชื่อสื่อ</th><th>ชนิด</th><th>สถานะ</th></tr>${kit.map((k, i) => `<tr style="background:${MK_COL[i % MK_COL.length][0]}"><td><b style="color:${MK_COL[i % MK_COL.length][1]}">${i + 1}</b></td><td>${esc(k.name)}</td><td>${esc(k.type)}</td><td>${mkAtt(sec, k) ? `<b style="color:#1f9d63">✔ แนบรูปแล้ว (${mkAtt(sec, k).images.length})</b>` : "รอสร้างรูป"}</td></tr>`).join("")}</table></div><div class="card" style="padding:10px;background:var(--panel2);margin-top:8px"><b class="small">พร้อมสร้าง — คัดลอกคำสั่งไปวางใน ChatGPT / Gemini</b>${kit.map((k, i) => `<div style="margin-top:10px;padding:10px;border-radius:10px;background:${MK_COL[i % MK_COL.length][0]};border:2px solid ${MK_COL[i % MK_COL.length][1]};border-left:10px solid ${MK_COL[i % MK_COL.length][1]}"><b style="background:${MK_COL[i % MK_COL.length][1]};color:#fff;border-radius:999px;padding:2px 10px">${i + 1}</b> <b>${esc(k.name)}</b> <span class="pill ok">${esc(k.type)}</span>
    <label>คำสั่งสร้างสื่อ<textarea id="mkP${i}" rows="9" readonly>${esc(mkFullPrompt(k))}</textarea></label>
    <div class="row"><button type="button" class="btn small primary" data-act="copy-text" data-t="mkP${i}">📋 คัดลอกคำสั่ง</button></div>
    ${mkAtt(sec, k) ? `<div class="row">${mkAtt(sec, k).images.map((m, n) => `<div style="position:relative"><img src="${m.data}" alt="" style="height:90px;border:1px solid var(--line);border-radius:6px"><button type="button" class="btn small danger" data-act="t4-att-imgdel" data-i="${sec.attachments.indexOf(mkAtt(sec, k))}" data-k="${n}" style="position:absolute;top:2px;right:2px;padding:0 6px">×</button></div>`).join("")}</div><div class="small" style="color:#1f9d63"><b>✔ แนบท้ายแผนแล้ว</b> — ไม่ชอบรูป: กด × ลบ หรือกดสร้างใหม่ด้านล่าง</div>` : ""}
    <div class="row"><button type="button" class="btn small accent" data-act="t4-mk-gpt" data-i="${i}" style="font-size:15px;padding:10px 14px">${mkAtt(sec, k) ? "🔄 สร้างรูปใหม่ด้วย ChatGPT (แทนรูปเดิม)" : "🖼 สร้างรูปด้วย ChatGPT เลย (แนบให้อัตโนมัติ)"}</button><button type="button" class="btn small" data-act="t4-gpt-ping">🔑 ทดสอบคีย์</button></div><div>${wLine()}</div>
    <div class="row"><button type="button" class="btn small accent" data-act="open-chatgpt" data-t="mkP${i}" style="font-size:15px;padding:10px 14px">💬 คัดลอก + เปิด ChatGPT</button><button type="button" class="btn small accent" data-act="open-chatgpt" data-u="https://gemini.google.com/app" data-t="mkP${i}" style="font-size:15px;padding:10px 14px">✨ คัดลอก + เปิด Gemini</button><button type="button" class="btn small" data-act="open-chatgpt" data-u="https://copilot.microsoft.com/" data-t="mkP${i}" style="font-size:15px;padding:10px 14px">🪟 คัดลอก + เปิด Copilot</button></div>
    <label class="small">ได้รูปจาก ChatGPT/Gemini แล้ว? แนบรูปที่นี่ จะต่อท้ายไฟล์ Word เป็นหน้าสุดท้าย<input type="file" accept="image/*" multiple data-mkimg="${i}"></label>${k.content ? `<label>เนื้อหาพร้อมใช้<textarea id="mkC${i}" rows="5" readonly>${esc(k.content)}</textarea></label><div class="row"><button type="button" class="btn small" data-act="copy-text" data-t="mkC${i}">📋 คัดลอกเนื้อหา</button><button type="button" class="btn small" data-act="t4-media-att" data-i="${i}">＋ ใส่เป็นเอกสารแนบท้ายแผน</button></div>` : ""}</div>`).join("")}</div>`;
}
// ---- video clips (YouTube) -> QR code ----
const ytId = (u) => String(u ?? "").match(/(?:youtube\.com\/(?:watch\?(?:[^\s#]*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/)?.[1];
const ytUrl = (id) => `https://www.youtube.com/watch?v=${id}`;
async function ytCheck(id) {
  try {
    const r = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(ytUrl(id))}&format=json`);
    if ([400, 401, 403, 404].includes(r.status)) return { ok: false };
    if (!r.ok) return { ok: null };
    const j = await r.json(); return { ok: true, title: j.title, channel: j.author_name };
  } catch { return { ok: null }; }
}
async function findVideos(plan, course) {
  const prompt = `ค้นหาคลิปวิดีโอบน YouTube ที่เหมาะใช้สอนเรื่อง "${plan.title}" วิชา${subjName(course.subject_id)} ชั้นประถมศึกษาปีที่ ${course.grade} เป็นภาษาไทย ความยาวไม่เกิน 10 นาที ถูกต้องตามหลักวิชาการ เหมาะกับเด็ก จากช่องที่เชื่อถือได้
ให้ 6 คลิป บรรทัดละ 1 คลิป รูปแบบ: ชื่อคลิป :: https://www.youtube.com/watch?v=รหัส11ตัว :: ชื่อช่อง :: ความยาวโดยประมาณ :: เหตุผลสั้น ๆ
ใช้เฉพาะลิงก์ที่เห็นจริงในผลการค้นหา ห้ามเดาหรือสร้างลิงก์เอง ถ้าไม่แน่ใจให้ข้าม`;
  const { data: { session } } = await sb.auth.getSession();
  const res = await fetch(`${SUPABASE_URL}/functions/v1/curriculum-fetch`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}`, apikey: SUPABASE_KEY }, body: JSON.stringify({ prompt, system: "คุณเป็นผู้ช่วยครูประถม ค้นหาคลิปที่มีอยู่จริงบน YouTube เท่านั้น" }) });
  const out = await res.json().catch(() => ({})); if (!res.ok) throw new Error(out.error || "ค้นหาคลิปไม่สำเร็จ"); refreshQuota();
  const seen = new Set(), list = [];
  String(out.text ?? "").split(/\r?\n/).forEach((l) => { const id = ytId(l); if (!id || seen.has(id)) return; seen.add(id); const f = l.replace(/[*`#>|]/g, "").split("::").map((x) => x.trim()); list.push({ id, title: f[0]?.replace(/^[-•\d.\s]+/, "") || "", channel: f[2] ?? "", len: f[3] ?? "", why: f[4] ?? "" }); });
  const checked = await Promise.all(list.map(async (v) => ({ ...v, ...(await ytCheck(v.id)) })));
  const dead = checked.filter((v) => v.ok === false).length;
  return { list: checked.filter((v) => v.ok !== false).map((v) => ({ ...v, title: v.title || "(ไม่ทราบชื่อ)", channel: v.channel || "" })), dead, total: list.length };
}
function vidBox(sec, plan) {
  const vids = sec.videos ?? [], fnd = S.vidFound?.pid === plan.id ? S.vidFound.list : [];
  const q = encodeURIComponent(plan.title + " " + (S.course ? subjName(S.course.subject_id) : "") + " ป." + (S.course?.grade ?? ""));
  return `<div class="card" style="margin-top:10px"><b>🎬 คลิปประกอบการสอน (แสดงเป็น QR Code ในแผน)</b>
    <p class="small muted">ให้ AI ค้นคลิปจาก YouTube แล้วระบบตรวจว่าคลิปมีอยู่จริง ครูดูคลิปก่อนเลือกใช้ทุกครั้ง</p>
    <div class="row"><button class="btn small primary" data-act="t4-vid-find">🔎 ให้ AI หาคลิป YouTube</button><a class="btn small" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=${q}">เปิดค้นใน YouTube เอง</a></div>
    ${fnd.length ? `<div class="small" style="margin-top:8px"><b>ผลที่ AI หาได้ (${fnd.length} คลิป ${S.vidFound.dead ? `· ตัดที่ลิงก์เสีย ${S.vidFound.dead}` : ""})</b></div>` + fnd.map((v, i) => `<div class="row" style="align-items:flex-start;margin:6px 0;gap:8px"><div style="flex:1"><b class="small">${esc(v.title)}</b><div class="small muted">${esc([v.channel, v.len].filter(Boolean).join(" · "))}${v.ok === null ? " · ตรวจลิงก์ไม่ได้ (ดูก่อนใช้)" : ""}${v.why ? "<br>" + esc(v.why) : ""}</div><a class="small" target="_blank" rel="noopener" href="${ytUrl(v.id)}">▶ ดูคลิป</a></div><button class="btn small" data-act="t4-vid-pick" data-i="${i}">เลือกใช้</button></div>`).join("") : ""}
    ${vids.length ? `<div class="small" style="margin-top:10px"><b>คลิปที่เลือกใช้ในแผน</b></div>` + vids.map((v, i) => `<div class="row" style="align-items:center;margin:6px 0;gap:10px">${qrSvg(v.url, 72)}<div style="flex:1"><b class="small">${esc(v.title)}</b><div class="small muted">${esc(v.channel ?? "")}</div></div><button class="btn small danger" data-act="t4-vid-del" data-i="${i}">ลบ</button></div>`).join("") : ""}
    <div class="row" style="margin-top:8px"><input id="vidUrl" placeholder="หรือวางลิงก์ YouTube ที่ครูเลือกเอง" style="flex:1"><button class="btn small" data-act="t4-vid-add">เพิ่ม</button></div></div>`;
}
async function renderPlanEditor() {
  const box = $("#t4edit"); if (!box) return;
  if (!S.plan) { box.innerHTML = '<div class="card muted">เลือกหรือเพิ่มแผนทางซ้าย</div>'; return; }
  const p = S.plan, sec = { ...emptySections(), ...p.sections };
  sec.process = (((sec.process ?? []).slice(1).some((t) => String(t ?? "").trim())) ? sec.process : splitProcess(sec.process ?? [])).map((t) => String(t ?? "").replace(/ครูถามว่า\s*([:：])/g, "คำถาม$1"));
  p.sections = sec; syncTraitRubric(sec); if (!(sec.assessment ?? []).some((a) => /เศรษฐกิจพอเพียง/.test(a.item))) (sec.assessment ??= []).push({ item: "เศรษฐกิจพอเพียง (S)", method: "สังเกตพฤติกรรม", tool: "แบบประเมินเศรษฐกิจพอเพียง", criteria: "ผ่านระดับ 2 ขึ้นไป" }); fixRubricNumbers(sec); sec.assessment?.forEach((a) => { if (/สมรรถนะ/.test(a.item) && /^ผ่านระดับ 2/.test(a.criteria ?? "")) a.criteria = "ผ่านเกณฑ์ระดับพอใช้ (1 คะแนน) ขึ้นไป เฉลี่ยร้อยละ 40 ขึ้นไป"; }); if (!(sec.assessment ?? []).some((a) => /สมรรถนะ/.test(a.item))) sec.assessment.push({ item: "สมรรถนะผู้เรียน", method: "สังเกตพฤติกรรมและตรวจผลงาน", tool: "แบบประเมินสมรรถนะผู้เรียน", criteria: "ผ่านเกณฑ์ระดับพอใช้ (1 คะแนน) ขึ้นไป เฉลี่ยร้อยละ 40 ขึ้นไป" }); sec.objectives = { S: "", ...sec.objectives }; syncMediaKit(sec); if (cleanQA(sec)) { toast("ลบบรรทัดครูถาม/ตัวอย่างคำตอบที่อยู่นอกขั้นการสอนออกแล้ว (บันทึกเมื่อกดบันทึก)"); }
  if (!S.refs) await loadRefs();
  const allInds = await courseIndicators();
  const sel = allInds.filter((i) => p.indicator_codes.includes(i.code));
  const AIF = ["objectives.K", "objectives.P", "objectives.A", "content", "key_idea", "media", "process.0", "process.1", "process.2", "process.3", "process.4"];
  const ta = (path, label, rows = 3) => `<label>${label}<textarea data-p="${path}" rows="${rows}">${esc(path.split(".").reduce((o, k) => o?.[k], sec) ?? "")}</textarea></label>${AIF.includes(path) ? `<button type="button" class="btn small" data-act="t4-ai-field" data-path="${path}" data-label="${esc(label)}">✨ AI เขียนหัวข้อนี้ใหม่</button>` : ""}${path.startsWith("process.") ? `<button type="button" class="btn small" data-act="t5-qa" data-path="${path}">＋ ครูถาม/นักเรียนตอบ</button><button type="button" class="btn small accent" data-act="t5-act" data-path="${path}" data-label="${esc(label)}">＋ เพิ่มกิจกรรม (AI)</button>` : ""}`;
  const inp = (path, label) => `<label>${label}<input data-p="${path}" value="${esc(path.split(".").reduce((o, k) => o?.[k], sec) ?? "")}"></label>`;
  const chk = (path, list) => list.map((t, i) => `<label style="flex-direction:row;gap:8px;align-items:flex-start;color:var(--text)"><input type="checkbox" data-pc="${path}" value="${esc(t)}" ${(path.split(".").reduce((o, k) => o?.[k], sec) ?? []).includes(t) ? "checked" : ""}> ${esc(t)}</label>`).join("");
  box.innerHTML = `<div class="card accent">
    <div class="row spread"><h3>แผนที่ ${p.seq} ${sec.use_central ? '<span class="pill ok">📋 ใช้เกณฑ์กลางอยู่</span>' : ""}</h3><div class="row">
      <button class="btn small accent" data-act="t4-ai">ให้ AI ร่างแผนนี้</button>
      <button class="btn small" data-act="t4-preview">ดูพรีวิว</button>
      <button class="btn small" data-act="t4-export">ส่งออก Word</button>
      <button class="btn small danger" data-act="t4-del">ลบ</button></div></div>
    ${inBox("pl", "พิมพ์สิ่งที่ครูมี เช่น จุดประสงค์ กิจกรรมที่จะสอน สื่อที่ใช้ หรือวางแผนเดิม/เนื้อหา (ใส่บางช่องก็ได้)")}
    <div class="grid" style="margin:8px 0"><label>รูปแบบ/แนวการสอนที่ครูอยากใช้ (เฉพาะแผนนี้)<select id="plStyle"><option value="">— ไม่ระบุ —</option>${["บอร์ดเกม","ชุดการเรียนรู้","สถานีการเรียนรู้ (ฐาน)","เกมการเรียนรู้","การทดลอง/สาธิต","แสดงบทบาทสมมติ","โครงงาน/ชิ้นงาน"].map((x) => `<option>${x}</option>`).join("")}</select></label>
      <label style="flex-direction:row;gap:6px;align-items:center;color:var(--text)"><input type="checkbox" id="plWeb"> ค้นข้อมูลภายนอกเพิ่ม (เฉพาะแผนนี้)</label></div>
    <div class="row"><button class="btn small primary" data-act="t5-fill">🔍 วิเคราะห์ข้อมูลจากครูแล้วเติมแผน</button><label class="small" style="flex-direction:row;gap:6px;color:var(--text)"><input type="checkbox" id="plOnly" checked> เติมเฉพาะช่องที่ว่าง (ไม่ทับที่เขียนไว้แล้ว)</label></div>
    <div class="grid" style="margin:10px 0">
      <label>เรื่อง<input id="pTitle" value="${esc(p.title)}"></label>
      <label>เวลา (ชั่วโมง)<input id="pHours" type="number" min="1" value="${p.hours}"></label>
      <label>สถานะ<select id="pStatus"><option value="draft" ${p.status === "draft" ? "selected" : ""}>ฉบับร่าง</option><option value="reviewed" ${p.status === "reviewed" ? "selected" : ""}>ตรวจแล้ว</option></select></label>
    </div>
    <details class="sec" open><summary>1. ${SECTIONS[0].title}</summary><div class="body">
      <div class="chips">${p.indicator_codes.map((c) => `<span class="chip">${esc(c)}</span>`).join("") || '<span class="muted">ยังไม่ได้เลือกตัวชี้วัด</span>'}</div>
      <div class="autotext">${esc(sel.map((i) => `${i.code} ${i.description}`).join("\n"))}</div>
      <button class="btn small" data-act="t4-ind">เลือกตัวชี้วัดของแผนนี้ (จากหน่วย)</button></div></details>
    <details class="sec"><summary>2. ${SECTIONS[1].title}</summary><div class="body">${ta("objectives.K", "ด้านความรู้ ความเข้าใจ (K)", 2)}${ta("objectives.P", "ด้านทักษะกระบวนการ (P)", 2)}${ta("objectives.A", "ด้านคุณลักษณะ (A)", 2)}</div></details>
    <details class="sec"><summary>3. ${SECTIONS[2].title}${hideBtn(sec, 3)}</summary><div class="body">${ta("content", "สาระการเรียนรู้ (หนึ่งบรรทัดต่อหนึ่งข้อ)", 3)}</div></details>
    <details class="sec"><summary>4. ${SECTIONS[3].title}${hideBtn(sec, 4)}</summary><div class="body">${ta("key_idea", "สาระสำคัญ", 4)}</div></details>
    <details class="sec"><summary>5. ${SECTIONS[4].title}${hideBtn(sec, 5)} <button type="button" class="btn small accent" data-act="t4-chk-sel" data-k="traits">🔍 ตรวจสอบกับแผน</button></summary><div class="body">${chk("traits", TRAITS)}</div></details>
    <details class="sec"><summary>6. ${SECTIONS[5].title}${hideBtn(sec, 6)}</summary><div class="body">${ta("competencies.key", "สมรรถนะหลักของผู้เรียน (หนึ่งบรรทัดต่อหนึ่งข้อ ตามหลักสูตรแกนกลาง)", 6)}</div></details>
    <details class="sec"><summary>7. ${SECTIONS[6].title}${hideBtn(sec, 7)}</summary><div class="body">${SUFFICIENCY.map(([k, l]) => ta("sufficiency." + k, l, 2)).join("")}</div></details>
    <details class="sec"><summary>8. ${SECTIONS[7].title}${hideBtn(sec, 8)} <button type="button" class="btn small accent" data-act="t4-chk-sel" data-k="focus">🔍 ตรวจสอบกับแผน</button></summary><div class="body"><b>3Rs</b>${chk("focus.r3", R3)}<b>8Cs</b>${chk("focus.c8", C8)}</div></details>
    <details class="sec"><summary>9. ${SECTIONS[8].title}${hideBtn(sec, 9)}</summary><div class="body">${PROCESS_STEPS.map((s, i) => ta("process." + i, s, 6) + diagBox(sec, i) + stepImgBox(sec, i)).join("")}<div class="row"><button type="button" class="btn small" data-act="t5-diag-all">🖼 ให้ AI วาดรูปประกอบทุกขั้น</button>${/คณิต/.test(subjName(S.course?.subject_id)) ? `<button type="button" class="btn small" data-act="mfig-all">🔢 วาดรูปคณิตทุกขั้น</button>` : ""}<span class="muted small">รูปแบบแถว/วงกลมเหมาะกับวิชาพลศึกษา/ทักษะ · รูปคณิตใช้กับวิชาคณิตศาสตร์</span></div></div></details>
    <details class="sec" ${(sec.videos?.length || S.vidFound?.pid === p.id) ? "open" : ""}><summary>10. ${SECTIONS[9].title}${hideBtn(sec, 10)}</summary><div class="body">${ta("media", "สื่อการเรียนการสอน (หนึ่งบรรทัดต่อหนึ่งข้อ)", 3)}${vidBox(sec, p)}</div></details>
    <details class="sec"><summary>11. ${SECTIONS[10].title}${hideBtn(sec, 11)}</summary><div class="body">${ta("resources.inside", "แหล่งเรียนรู้ภายในโรงเรียน", 2)}${ta("resources.outside", "แหล่งเรียนรู้ภายนอกห้องเรียน", 2)}${ta("resources.local", "ภูมิปัญญาท้องถิ่น", 2)}</div></details>
    <details class="sec"><summary>12. ${SECTIONS[11].title}</summary><div class="body"><div class="tablewrap"><table><tr><th>รายการประเมิน</th><th>วิธีการวัด</th><th>เครื่องมือวัด</th><th>เกณฑ์การประเมินผล</th><th></th></tr>
      ${sec.assessment.map((a, i) => `<tr><td><input data-p="assessment.${i}.item" value="${esc(a.item)}"></td><td><textarea data-p="assessment.${i}.method" rows="2">${esc(a.method)}</textarea></td><td><textarea data-p="assessment.${i}.tool" rows="2">${esc(a.tool)}</textarea></td><td><textarea data-p="assessment.${i}.criteria" rows="2">${esc(a.criteria)}</textarea></td><td><button class="btn small danger" data-act="t4-as-del" data-i="${i}">✕</button></td></tr>`).join("")}</table></div><button class="btn small" data-act="t4-as-add">+ เพิ่มรายการประเมิน</button></div></details>
    ${(sec.custom ?? []).map((c, i) => `<details class="sec"><summary>${200 + c.id}. ${esc(c.title)}</summary><div class="body">
      <div class="row" style="align-items:center"><button type="button" class="btn small ${c.off ? "" : "accent"}" data-act="t4-cs-toggle" data-i="${i}">${c.off ? "☐ ไม่แทรกลงแผน (เก็บไว้ดูเฉย ๆ)" : "☑ แทรกลงแผน (ออกใน Word/PDF)"}</button><span class="small muted">กดเพื่อ${c.off ? "แทรก" : "ไม่แทรก"}หัวข้อนี้ใน Word/PDF</span></div>
      <label>ชื่อหัวข้อ<input data-p="custom.${i}.title" value="${esc(c.title)}"></label>
      ${customBlocks(c).map((b, j) => cusBlockHtml(b, i, j, customBlocks(c).length)).join("") || '<div class="muted small">หน้าเปล่า — กดเลือกสิ่งที่ต้องการใส่ในหัวข้อนี้ด้านล่าง</div>'}
      <div class="card" style="padding:8px;border-style:dashed"><b class="small">＋ เพิ่มลงในหัวข้อนี้ (เลือกได้หลายอย่าง เรียงลำดับได้)</b>
        <div class="row" style="margin-top:6px">${Object.entries(CUS_KINDS).map(([k, l]) => `<button type="button" class="btn small" data-act="t4-cs-blk" data-i="${i}" data-k="${k}">${l}</button>`).join("")}</div></div>
      <div class="row"><button type="button" class="btn small accent" data-act="t4-cs-prev" data-i="${i}">👁 พรีวิวหัวข้อนี้</button><button type="button" class="btn small danger" data-act="t4-cs-del" data-i="${i}">🗑 ลบหัวข้อนี้</button></div></div></details>`).join("")}
    <details class="sec" ${(sec.attachments ?? []).some((x) => (x.images ?? []).length) ? "open" : ""}><summary>13. เอกสารแนบ (ใบงาน / เกณฑ์รูบริก) <span class="muted small">— ต่อท้ายไฟล์ Word</span></summary><div class="body">
      ${(sec.attachments ?? []).map((a, i) => `<div class="card" style="padding:10px"><div class="small"><b>${i + 1}. ${esc(a.title)}</b> ${(a.images ?? []).length ? `<span class="pill ok">🖼 มีรูป ${a.images.length} รูป</span>` : '<span class="pill">ไม่มีรูป</span>'}</div>${a.hidden ? '<div><span class="pill warn">ไม่ใส่ใน Word</span> ' : "<div>"}<button type="button" class="btn small ${a.hidden ? "" : "ghost"}" data-act="t4-att-hide" data-i="${i}">${a.hidden ? "👁 เอากลับมาใส่ใน Word" : "🚫 ไม่ใส่เอกสารนี้ใน Word"}</button></div><label>ชื่อเอกสาร<input data-p="attachments.${i}.title" value="${esc(a.title)}"></label><label>เนื้อหา<textarea data-p="attachments.${i}.body" rows="8">${esc(a.body)}</textarea></label>
        ${a.ws ? wsPanel(a, i) : quickPanel(a, i) + `<button type="button" class="btn small accent" data-act="t4-ws-prep" data-i="${i}">📋 เตรียมคำสั่งสร้างรูป + เฉลย จากใบงานนี้</button>`}
        <div class="small muted" style="margin-top:6px">🖼 รูปใบงาน/รูปประกอบ (เช่น รูปที่ ChatGPT สร้าง) — เมื่อแนบรูปแล้ว จะแสดงเฉพาะรูปเต็มความกว้างหน้ากระดาษ ไม่แสดงข้อความเนื้อหาของเอกสารนี้</div>
        <div class="row">${(a.images ?? []).map((m, k) => `<div style="position:relative"><img src="${m.data}" alt="" style="height:90px;border:1px solid var(--line);border-radius:6px"><button type="button" class="btn small danger" data-act="t4-att-imgdel" data-i="${i}" data-k="${k}" style="position:absolute;top:2px;right:2px;padding:0 6px">×</button></div>`).join("")}</div>
        <input type="file" accept="image/*" multiple data-attimg="${i}">
        <button class="btn small danger" data-act="t4-att-del" data-i="${i}">ลบเอกสารนี้</button></div>`).join("") || '<div class="muted">ยังไม่มีเอกสารแนบ</div>'}
      <div class="card" style="padding:10px;border-style:dashed"><b class="small">🧾 สร้างใบงาน (ข้อความ + คำสั่งสร้างรูป + เฉลย)</b><div class="row" style="margin-top:6px"><label class="small" style="flex-direction:row;gap:6px;align-items:center">จำนวนข้อ<input type="number" id="wsN" value="7" min="3" max="10" style="width:70px"></label><label class="small" style="flex-direction:row;gap:6px;align-items:center">สี<select id="wsTheme" style="width:auto"><option value="blue">ฟ้า</option><option value="pink">ชมพู</option><option value="green">เขียว</option><option value="orange">ส้ม</option><option value="purple">ม่วง</option></select></label><input id="wsExtra" placeholder="ข้อความเพิ่มเติม (ถ้ามี) เช่น เน้นข้อวาดภาพ" style="flex:1;min-width:180px"><button class="btn small primary" data-act="t4-ws">✨ สร้างใบงาน</button></div></div>
      <div class="card" style="padding:10px;border-style:dashed"><b class="small">💡 รูปแบบใบงานอื่น (บัตรคำ จับคู่ เติมคำ ผังความคิด ตารางบันทึก)</b>
        <div class="row" style="margin-top:6px"><button class="btn small accent" data-act="t4-wk-suggest">💡 ให้ AI เสนอรูปแบบที่เหมาะกับแผนนี้</button></div>
        <div id="wkSug" class="small" style="margin:6px 0"></div>
        <div class="row"><select id="wkKind" style="width:auto">${Object.entries(WS_KINDS).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join("")}</select><button class="btn small primary" data-act="t4-wk-make">✨ สร้างใบงานรูปแบบนี้</button></div>
        <div class="muted small">ใบงานรูปแบบนี้ต่อท้ายไฟล์ Word เป็นตาราง ใช้ช่องข้อความเพิ่มเติมด้านบน (ถ้ามี) เป็นคำสั่งเพิ่ม</div></div>
      <div class="row"><button class="btn small" data-act="t4-att-add">+ เพิ่มเอกสารแนบ</button><button class="btn small accent" data-act="t4-att-ai">✨ AI ร่างใบงาน + รูบริก</button></div></div></details>
    ${(sec.assessment ?? []).map((_, i) => rubricSection(sec, i) + rosterSection(sec, i)).join("")}${testSection(sec, p)}
    <details class="sec" ${(sec.media_kit ?? []).length ? "open" : ""}><summary>${15 + 2 * (sec.assessment ?? []).length}. พร้อมสร้างสื่อการสอน <span class="muted small">— คำสั่งคัดลอกไปสร้างสื่อ + แนบรูปที่ได้ต่อท้าย Word</span></summary><div class="body">
      <p class="muted small">ระบบอ่านรายการสื่อในข้อ 10 แล้วเตรียมคำสั่งให้ทีละชิ้น คัดลอกไปสร้างใน ChatGPT/Gemini แล้วนำรูปที่ได้มาแนบกลับที่นี่</p>
      <div class="row"><button type="button" class="btn small accent" data-act="t4-media-kit">📋 เตรียมคำสั่งสร้างสื่อทุกชิ้น (คัดลอกไปสร้าง)</button></div><div id="mkPanel">${mediaKitPanel(sec)}</div>${cardsPanel(sec)}</div></details>
    <div class="card" style="padding:10px;margin-top:10px;background:var(--panel2)"><b>⬇ ดาวน์โหลดแผนนี้ (รวมเอกสารแนบทุกแผ่น)</b>
      <div class="row" style="margin-top:6px"><button type="button" class="btn small primary" data-act="t4-export">📄 ดาวน์โหลด Word (.docx)</button><button type="button" class="btn small accent" data-act="t4-pdf">📕 ดาวน์โหลด PDF</button></div>
      <div class="muted small">PDF: จะเปิดหน้าต่างพิมพ์ เลือก "บันทึกเป็น PDF" (iPad: กดปุ่มแชร์ → บันทึกลงไฟล์)</div></div>
    <div class="row" style="margin-top:10px"><button class="btn primary" data-act="t4-save">บันทึกแผนนี้</button><button class="btn" data-act="t4-save-next">บันทึกและไปแผนถัดไป →</button></div>
  </div>`;
  planTabsInit(box);
}

// ---------- แท็บเลือกหัวข้อ 1–27 ในหน้าเขียนแผน (แสดงทีละหัวข้อ ไม่ต้องเลื่อนยาว) สีพาสเทล: เขียว=สร้างแล้ว แดง=ยังไม่สร้าง ส้ม=สร้างไม่เสร็จ ----------
const PT_SHORT = { 1: "ตัวชี้วัด", 2: "จุดประสงค์", 3: "สาระ", 4: "สาระสำคัญ", 5: "คุณลักษณะ", 6: "สมรรถนะ", 7: "พอเพียง", 8: "3Rs 8Cs", 9: "กระบวนการ", 10: "สื่อ", 11: "แหล่งเรียนรู้", 12: "วัดผล", 13: "เอกสารแนบ" };
function cusBlockHtml(b, i, j, n) {
  const P = `custom.${i}.blocks.${j}`, head = `<div class="row" style="justify-content:space-between"><b class="small">${CUS_KINDS[b.k] ?? b.k}</b><span><button type="button" class="btn small ghost" data-act="t4-cs-bmv" data-i="${i}" data-j="${j}" data-d="-1" ${j ? "" : "disabled"}>↑</button> <button type="button" class="btn small ghost" data-act="t4-cs-bmv" data-i="${i}" data-j="${j}" data-d="1" ${j < n - 1 ? "" : "disabled"}>↓</button> <button type="button" class="btn small danger" data-act="t4-cs-bdel" data-i="${i}" data-j="${j}">✕</button></span></div>`;
  let body = "";
  if (b.k === "text" || b.k === "list") body = `<textarea data-p="${P}.v" rows="5" placeholder="${b.k === "list" ? "หนึ่งบรรทัดต่อหนึ่งข้อ (ระบบใส่เลขให้เอง)" : "พิมพ์ข้อความ (หนึ่งบรรทัดต่อหนึ่งย่อหน้า)"}">${esc(b.v ?? "")}</textarea><div class="row"><button type="button" class="btn small accent" data-act="t4-cs-ai" data-i="${i}" data-j="${j}">✨ AI เขียนให้ (ต่อจากที่พิมพ์ไว้)</button></div>`;
  else if (b.k === "dots") body = `<div class="row"><label style="flex:1;min-width:180px">ข้อความนำ (ไม่ใส่ก็ได้)<input data-p="${P}.label" value="${esc(b.label ?? "")}" placeholder="เช่น สิ่งที่ได้เรียนรู้"></label><label>จำนวนเส้น<input type="number" min="1" max="15" data-p="${P}.n" value="${b.n ?? 3}" style="width:80px"></label></div>`;
  else if (b.k === "table") body = `<div class="tablewrap"><table><tr>${(b.cols ?? []).map((c, k) => `<th><input data-p="${P}.cols.${k}" value="${esc(c)}" placeholder="หัวคอลัมน์"></th>`).join("")}<th></th></tr>${(b.rows ?? []).map((r, q) => `<tr>${(b.cols ?? []).map((_, k) => `<td><textarea rows="1" data-p="${P}.rows.${q}.${k}">${esc(r?.[k] ?? "")}</textarea></td>`).join("")}<td><button type="button" class="btn small danger" data-act="t4-cs-tbl" data-i="${i}" data-j="${j}" data-o="delrow" data-q="${q}">✕</button></td></tr>`).join("")}</table></div><div class="row"><button type="button" class="btn small" data-act="t4-cs-tbl" data-i="${i}" data-j="${j}" data-o="addrow">＋ แถว</button><button type="button" class="btn small" data-act="t4-cs-tbl" data-i="${i}" data-j="${j}" data-o="addcol">＋ คอลัมน์</button><button type="button" class="btn small ghost" data-act="t4-cs-tbl" data-i="${i}" data-j="${j}" data-o="delcol">− คอลัมน์ท้าย</button></div>`;
  else if (b.k === "img") body = `<div class="row">${(b.images ?? []).map((m, k) => `<div style="position:relative"><img src="${m.data}" alt="" style="height:90px;border:1px solid var(--line);border-radius:6px"><button type="button" class="btn small danger" data-act="t4-cs-imgdel" data-i="${i}" data-j="${j}" data-k="${k}" style="position:absolute;top:2px;right:2px;padding:0 6px">×</button></div>`).join("")}</div><input type="file" accept="image/*" multiple data-csimg="${i}.${j}"><div class="small muted">รูปแสดงเต็มความกว้างหน้ากระดาษใน Word/PDF</div>
    <div class="card" style="padding:8px;background:#fffdf5"><b class="small">🎨 สร้างใบงาน/ใบความรู้เป็นรูป จากเนื้อหาที่พิมพ์ไว้ในหัวข้อนี้</b>
      <label class="small">แบบที่ต้องการ<select data-p="${P}.style"><option value="ws" ${b.style !== "kn" ? "selected" : ""}>ใบงาน (ลายเส้นขาว-ดำ มีช่องคะแนน)</option><option value="kn" ${b.style === "kn" ? "selected" : ""}>ใบความรู้ / อินโฟกราฟิก (สีสัน)</option></select></label>
      <div class="row"><button type="button" class="btn small accent" data-act="t4-cs-imgai" data-i="${i}" data-j="${j}">✨ ให้ AI เขียนคำสั่งสร้างรูป (prompt)</button></div>
      <label class="small">คำสั่งสร้างรูป (แก้ไขได้)<textarea id="csPr${i}_${j}" data-p="${P}.prompt" rows="6" placeholder="กด ✨ ให้ AI เขียนให้ หรือพิมพ์เอง">${esc(b.prompt ?? "")}</textarea></label>
      <div class="row"><button type="button" class="btn small accent" data-act="open-chatgpt" data-t="csPr${i}_${j}">💬 คัดลอก + เปิด ChatGPT</button><button type="button" class="btn small accent" data-act="t4-cs-imggpt" data-i="${i}" data-j="${j}">🖼 สร้างรูปด้วย ChatGPT แล้วใส่ในหัวข้อนี้</button></div>
      <div class="small muted">สร้างรูปจากเว็บใช้เครดิต OpenAI 1 รูป/ครั้ง · หรือคัดลอกคำสั่งไปสร้างเอง แล้วแนบรูปที่ช่องด้านบน</div></div>`;
  const hideBox = ["text", "list", "table"].includes(b.k) ? `<label class="small" style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="checkbox" data-cshide="${i}.${j}" ${b.hide ? "checked" : ""} style="width:auto"> ซ่อนส่วนนี้ในเอกสาร Word/PDF ${b.hide ? '<b style="color:#b45309">(ซ่อนอยู่ — ยังใช้เป็นข้อมูลให้ AI สร้างรูปได้)</b>' : "(ยังเก็บไว้เป็นข้อมูลให้ AI)"}</label>` : "";
  return `<div class="card" style="padding:8px${b.hide ? ";opacity:.75;border-style:dashed" : ""}">${head}${body}${hideBox}</div>`;
}
function ptState(n, sec, det) {
  const T = (v) => !!String(v ?? "").trim(), cnt = (arr) => { const f = arr.filter(T).length; return f === 0 ? "none" : f === arr.length ? "done" : "part"; }, A = (sec.assessment ?? []).length;
  if (n === 1) return (S.plan?.indicator_codes ?? []).length ? "done" : "none";
  if (n === 2) return cnt([sec.objectives?.K, sec.objectives?.P, sec.objectives?.A]);
  if (n === 3) return T(sec.content) ? "done" : "none";
  if (n === 4) return T(sec.key_idea) ? "done" : "none";
  if (n === 5) return (sec.traits ?? []).length ? "done" : "none";
  if (n === 6) return T(sec.competencies?.key) ? "done" : "none";
  if (n === 7) return cnt(SUFFICIENCY.map(([k]) => sec.sufficiency?.[k]));
  if (n === 8) { const a = (sec.focus?.r3 ?? []).length > 0, b = (sec.focus?.c8 ?? []).length > 0; return a && b ? "done" : a || b ? "part" : "none"; }
  if (n === 9) return cnt(PROCESS_STEPS.map((_, i) => sec.process?.[i]));
  if (n === 10) return T(sec.media) ? "done" : "none";
  if (n === 11) return cnt([sec.resources?.inside, sec.resources?.outside, sec.resources?.local]);
  if (n === 12) { const r = sec.assessment ?? []; if (!r.length) return "none"; const f = r.filter((a) => T(a.method) && T(a.tool)).length; return f === r.length ? "done" : r.some((a) => T(a.method) || T(a.tool)) ? "part" : "none"; }
  if (n >= 200) return (() => { const c = (sec.custom ?? []).find((x) => 200 + x.id === n); return c && customBlocks(c).some((b) => T(b.v) || (b.images ?? []).length || (b.rows ?? []).flat().some(T) || b.k === "dots") ? "done" : "none"; })();
  if (n === 13) return (sec.attachments ?? []).length ? "done" : "none";
  if (n >= 14 && n < 14 + 2 * A) {
    const i = (n - 14) >> 1, att = (t) => (sec.attachments ?? []).some((x) => x.title === t);
    if ((n - 14) % 2 === 0) return sec.use_central || att(rubTitle(sec, i)) ? "done" : T(sec.rubric?.[i]) ? "part" : "none";
    return att(rosterTitle(sec, i)) ? "done" : "none";
  }
  if (n === 14 + 2 * A) { const pl = det?.querySelector("summary")?.innerHTML ?? ""; return /ไม่ใช้ในแผนนี้/.test(pl) ? "na" : det?.querySelector("summary .pill.ok") ? "done" : "none"; }
  if (n === 15 + 2 * A) return (sec.media_kit ?? []).length ? "done" : "none";
  return "na";
}
function planTabsInit(box) {
  const card = box.querySelector(":scope > .card"); if (!card || !S.plan) return;
  const dets = [...card.querySelectorAll(":scope > details.sec")]; if (!dets.length) return;
  const sec = S.plan.sections ?? {}, A = (sec.assessment ?? []).length;
  let tabs = dets.map((d, idx) => {
    const sm = d.querySelector(":scope > summary"), m = (sm?.textContent ?? "").trim().match(/^(\d+)\./), n = m ? Number(m[1]) : idx + 1;
    let lb = PT_SHORT[n];
    if (!lb && n >= 200) lb = String((sec.custom ?? []).find((c) => 200 + c.id === n)?.title ?? "หัวข้อเพิ่ม").slice(0, 14);
    if (!lb && n >= 14 && n < 14 + 2 * A) { const i = (n - 14) >> 1, nm = String(rubName(sec, i)).replace(/\s*\(.*?\)\s*/g, " ").trim().slice(0, 9); lb = ((n - 14) % 2 === 0 ? "เกณฑ์ " : "รายชื่อ ") + nm; }
    if (!lb && n === 14 + 2 * A) lb = "ข้อสอบ"; if (!lb && n === 15 + 2 * A) lb = "สื่อการสอน"; lb ??= "ส่วนที่ " + n;
    return { n, lb, d, sm };
  });
  // เรียงแท็บ 1–12 + หัวข้อเพิ่มตามลำดับที่ลากไว้ (sec.order) ส่วน 13+ อยู่ท้ายตามเดิม; เลขที่แสดง = ตำแหน่งจริง (ตรงกับเลขข้อใน Word)
  const isZ = (n) => n <= 12 || n >= 200, ord = secOrder(sec), nCus = (sec.custom ?? []).length, idN = (x) => typeof x === "number" ? x : 200 + Number(x.slice(1));
  const lay = secLayout(sec); tabs = [...lay.zone.map((x) => tabs.find((t) => t.n === idN(x))), ...tabs.filter((t) => t.n > 12 && t.n < 200), ...lay.tail.map((x) => tabs.find((t) => t.n === idN(x)))].filter(Boolean);
  const baseN = Math.max(...tabs.filter((t) => t.n < 200).map((t) => t.n), 0); tabs.forEach((t) => { t.disp = t.n >= 200 ? baseN + (sec.custom ?? []).findIndex((c) => 200 + c.id === t.n) + 1 : t.n; const t0 = t.sm?.firstChild; if (t0?.nodeType === 3) t0.nodeValue = t0.nodeValue.replace(/^\s*\d+\./, t.disp + "."); });
  const cur = S.ptab?.id === S.plan.id && tabs.some((t) => t.n === S.ptab.n) ? S.ptab.n : tabs[0].n;
  const bar = document.createElement("div"); bar.className = "ptabs"; bar.innerHTML = tabs.map((t) => `<button type="button" class="ptab${isZ(t.n) ? " z" : ""}"${isZ(t.n) ? ' draggable="true"' : ""} data-ptn="${t.n}"><b>${t.disp}</b>${esc(t.lb)}</button>`).join("")
    + '<button type="button" class="ptab ptadd" data-act="t4-cs-add"><b>＋</b>เพิ่มหัวข้อ</button><div class="ptleg small"><span class="ptd s-done"></span>สร้างแล้ว <span class="ptd s-part"></span>สร้างไม่เสร็จ <span class="ptd s-none"></span>ยังไม่สร้าง · ลากแท็บเพื่อเรียงลำดับ (Word/PDF ตามนี้) <br>ย้ายแท็บที่เลือก (ข้อ 1–12 และหัวข้อเพิ่ม): <button type="button" class="btn small" data-act="t4-tab-mv" data-d="-1">◀ ซ้าย</button> <button type="button" class="btn small" data-act="t4-tab-mv" data-d="1">ขวา ▶</button> <button type="button" class="btn small ghost" data-act="t4-ord-all">ใช้ลำดับนี้กับทุกแผนในหน่วย</button></div>';
  card.insertBefore(bar, dets[0]);
  const paint = () => { const sc = S.plan?.sections ?? sec; bar.querySelectorAll(".ptab[data-ptn]").forEach((b) => { const t = tabs.find((x) => x.n === Number(b.dataset.ptn)); b.className = "ptab" + (b.classList.contains("z") ? " z" : "") + " s-" + ptState(t.n, sc, t.d) + (Number(b.dataset.ptn) === S.ptab?.n ? " on" : ""); }); };
  const show = (n) => { S.ptab = { id: S.plan.id, n }; tabs.forEach((t) => { const on = t.n === n; t.d.style.display = on ? "" : "none"; if (on) t.d.open = true; }); paint(); };
  bar.addEventListener("click", (e) => { const b = e.target.closest(".ptab"); if (!b || !b.dataset.ptn || bar._drag) return; try { collectPlan(); } catch {} show(Number(b.dataset.ptn)); if (bar.getBoundingClientRect().top < 0) bar.scrollIntoView({ block: "start" }); });
  // ลากแท็บ (ใช้ได้ทั้งเมาส์และนิ้วบน iPad)
  let dg = null;
  bar.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse") return; const b = e.target.closest(".ptab.z"); if (!b) return; dg = { b, x: e.clientX, y: e.clientY, on: false, over: null }; });
  bar.addEventListener("pointermove", (e) => {
    if (!dg) return;
    if (!dg.on) { if (Math.hypot(e.clientX - dg.x, e.clientY - dg.y) < 10) return; dg.on = true; bar._drag = true; dg.b.classList.add("drag"); try { dg.b.setPointerCapture(e.pointerId); } catch {} }
    const t = document.elementFromPoint(e.clientX, e.clientY)?.closest?.(".ptab[data-ptn]"); bar.querySelectorAll(".over").forEach((x) => x.classList.remove("over"));
    dg.over = t && t !== dg.b ? t : null; if (dg.over) dg.over.classList.add("over");
  });
  const endDrag = async () => { try { await endDrag0(); } catch (e) { toast("ลากไม่สำเร็จ: " + (e.message ?? e), "err"); } };
  const endDrag0 = async () => {
    if (!dg) return; const d = dg; dg = null; d.b.classList.remove("drag"); bar.querySelectorAll(".over").forEach((x) => x.classList.remove("over"));
    setTimeout(() => { bar._drag = false; }, 50); if (!d.on || !d.over) return;
    try { collectPlan(); } catch {}
    await moveTab(idN2(d.b), idN2(d.over));
  };
  const moveTab = async (a, z) => { // z = เลขข้อ 1–12 | "c<id>" | "FIXED" (แท็บ 13+ ที่ย้ายไม่ได้ = ท้ายเอกสาร)
    if (a === z) return; try { collectPlan(); } catch {}
    const sc = S.plan.sections, lay = secLayout(sc), isC = typeof a === "string", c = isC ? (sc.custom ?? []).find((x) => "c" + x.id === a) : null;
    const tailT = z === "FIXED" || lay.tail.includes(z);
    if (!isC && tailT) { toast("ข้อ 1–12 ย้ายได้เฉพาะในกลุ่มก่อนเอกสารแนบ (หัวข้อที่เพิ่มเองย้ายไปท้ายได้)", "err"); return; }
    const zoneL = lay.zone.filter((x) => x !== a), tailL = lay.tail.filter((x) => x !== a), src = tailT ? lay.tail : lay.zone, fromIdx = src.indexOf(a), toIdx = src.indexOf(z);
    if (c) c.end = tailT;
    if (z === "FIXED") tailL.push(a); else { const L = tailT ? tailL : zoneL, k = L.indexOf(z); L.splice(k + (fromIdx >= 0 && fromIdx < toIdx ? 1 : 0), 0, a); }
    sc.order = [...zoneL, ...tailL]; await savePlan(); renderPlanEditor(); toast("เรียงลำดับแท็บแล้ว (Word/PDF ตามนี้)" + (tailT ? " · หัวข้อนี้อยู่ท้ายเอกสาร" : ""), "ok");
  };
  // เมาส์: ใช้การลากมาตรฐานของเบราว์เซอร์ (HTML5 drag & drop) ทุกเบราว์เซอร์รองรับ · นิ้ว/ปากกา: ใช้ pointer ด้านบน
  let nd = null; const clr = () => bar.querySelectorAll(".drag,.over").forEach((x) => x.classList.remove("drag", "over"));
  bar.addEventListener("dragstart", (e) => { const b = e.target.closest?.(".ptab.z"); if (!b) { e.preventDefault(); return; } nd = b; try { e.dataTransfer.setData("text/plain", b.dataset.ptn); e.dataTransfer.effectAllowed = "move"; } catch {} b.classList.add("drag"); });
  bar.addEventListener("dragover", (e) => { const t = e.target.closest?.(".ptab[data-ptn]"); if (!nd || !t) return; e.preventDefault(); e.dataTransfer.dropEffect = "move"; bar.querySelectorAll(".over").forEach((x) => x.classList.remove("over")); if (t !== nd) t.classList.add("over"); });
  bar.addEventListener("drop", async (e) => { const t = e.target.closest?.(".ptab[data-ptn]"); if (!nd || !t) return; e.preventDefault(); const a = nd; nd = null; clr(); try { await moveTab(idN2(a), idN2(t)); } catch (er) { toast("ลากไม่สำเร็จ: " + (er.message ?? er), "err"); } });
  bar.addEventListener("dragend", () => { nd = null; clr(); });
  const idN2 = (el) => { const n = Number(el.dataset.ptn); return n >= 200 ? "c" + (n - 200) : n > 12 ? "FIXED" : n; };
    bar.addEventListener("pointerup", endDrag); bar.addEventListener("pointercancel", () => { dg = null; bar.querySelectorAll(".drag,.over").forEach((x) => x.classList.remove("drag", "over")); });
  let tm; box.addEventListener("focusout", () => { clearTimeout(tm); tm = setTimeout(() => { if (!bar.isConnected) return; try { collectPlan(); } catch {} paint(); }, 300); });
  dets.forEach((d) => d.querySelector(":scope > summary")?.addEventListener("click", (e) => { if (!e.target.closest("button,a,input,label,select")) e.preventDefault(); })); // ไม่ให้พับหัวข้อที่กำลังดูโดยไม่ตั้งใจ
  show(cur);
}
// =====================================================================
// TAB 5 — settings & API keys
// =====================================================================
// ---------- tab 9: school curriculum + teaching schedule files ----------
const T9 = { subject: 5, curriculum: "2551r60", grade: 5 };
function render9() {
  const el = $("#t9");
  const cl = vis(S.courses).map((c) => `<div class="item"><div><div class="t">${esc(c.course_code ?? "")} ${esc(c.course_name)}</div><div class="muted small">${esc(subjName(c.subject_id))} · ป.${c.grade} · ${esc(c.curriculum_id)} · ${c.total_hours} ชม.${csOfCourse(c)?.content?.doc?.course_description ? " · มีเนื้อหาหลักสูตรแล้ว" : ""}</div></div>
    <div class="row"><button class="btn small primary" data-act="t9-cur" data-id="${c.id}">หลักสูตรสถานศึกษา (Word)</button><button class="btn small accent" data-act="t9-sch" data-id="${c.id}">กำหนดการสอน (Word)</button><button class="btn small accent" data-act="t9-hour" data-id="${c.id}">กำหนดการสอนรายชั่วโมง (Word)</button><button class="btn small" data-act="t9-aidoc" data-id="${c.id}">AI ร่างเนื้อหาหลักสูตร</button></div>
    <div class="muted small" style="margin-top:6px">ดาวน์โหลดแยกส่วน (Word ตาราง):</div><div class="row"><button class="btn small" data-act="t9-sch" data-id="${c.id}">📋 โครงสร้างรายวิชา</button><button class="btn small" data-act="t9-units" data-id="${c.id}">📋 หน่วยการเรียนรู้</button><button class="btn small" data-act="t9-planlist" data-id="${c.id}">📋 รายการแผนการสอน</button><button class="btn small" data-act="t9-schstruct" data-id="${c.id}">📋 โครงสร้างหลักสูตรสถานศึกษา</button></div></div>`).join("") || '<div class="muted">ยังไม่มีรายวิชา ใช้ฟอร์มด้านบนสร้างได้เลย</div>';
  el.innerHTML = `<div class="card accent"><h2>2 · หลักสูตรสถานศึกษา และกำหนดการสอน <span class="muted small">— สร้างตั้งแต่ต้นด้วย AI แล้วโหลดเป็น Word</span></h2>
    <p class="muted small">กดครั้งเดียว ระบบดึงตัวชี้วัดจริงจากฐานข้อมูล → AI ร่างเนื้อหาหลักสูตร → AI ร่างหน่วยการเรียนรู้ ชั่วโมง คะแนน → สร้างหน่วย แก้ไขต่อได้ที่แถบ 0 กับแถบ 3–4</p>
    <div class="grid">
      <label>กลุ่มสาระ/วิชา<select id="t9s">${optList(S.subjects, "id", "name")}</select></label>
      <label>หลักสูตร<select id="t9c">${S.curricula.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></label>
      <label>ชั้น<select id="t9g">${[1, 2, 3, 4, 5, 6].map((g) => `<option value="${g}">ป.${g}</option>`).join("")}</select></label>
      <label>รหัสวิชา<input id="t9code" placeholder="พ15101"></label>
      <label>ชื่อรายวิชา<input id="t9name" placeholder="สุขศึกษาและพลศึกษา"></label>
      <label>ชั่วโมงทั้งปี<input id="t9hours" type="number" value="80"></label>
      <label>ภาคเรียน<select id="t9sem"><option>2</option><option>1</option></select></label>
    </div>
    ${inBox("t9x", "แนบหรือวางโครงสร้างหลักสูตร/กำหนดการของโรงเรียน (ระบุหน่วยการเรียนรู้แต่ละชั้น) AI จะตรวจว่ามีวิชา/ชั้นนี้ไหม ถ้าไม่มีจะแจ้งก่อน ถ้าไม่แนบ AI ร่างหน่วยจากตัวชี้วัดและชั่วโมงอย่างเดียว")}
    <div class="row" style="margin-top:10px"><button class="btn primary" data-act="t9-all">สร้างทั้งชุดด้วย AI</button></div><div class="muted small" id="t9st" style="margin-top:6px"></div></div>
    <div class="card"><h3>รายวิชาของฉัน</h3><div class="list">${cl}</div></div>`;
  $("#t9s").value = T9.subject; $("#t9c").value = T9.curriculum; $("#t9g").value = T9.grade;
  ["s", "c", "g"].forEach((k) => $("#t9" + k).addEventListener("change", () => { T9.subject = Number($("#t9s").value); T9.curriculum = $("#t9c").value; T9.grade = Number($("#t9g").value); }));
}
async function t9Ctx(courseId) {
  const c = S.courses.find((x) => x.id === courseId), cs = csOfCourse(c);
  const [rows, units] = await Promise.all([
    sb.from("course_structure_rows").select("*").eq("course_structure_id", c.id).order("seq"),
    sb.from("units").select("*").eq("course_structure_id", c.id).order("seq"),
  ]);
  const inds = await loadInds(c.curriculum_id, c.subject_id, c.grade);
  const stds = cs?.content?.standards ?? (await loadStds(c.curriculum_id, c.subject_id));
  const R = must(rows), used = new Set(R.flatMap((r) => r.indicator_codes ?? []));
  return { c, cs, thNum, school: S.settings?.school_name ?? "", year: S.settings?.academic_year ?? "", subject: subjName(c.subject_id), grade: c.grade, curriculumName: S.curricula.find((x) => x.id === c.curriculum_id)?.name ?? c.curriculum_id,
    totalHours: c.total_hours, perWeek: cs?.content?.time?.hours_per_week, doc: cs?.content?.doc, standards: stds,
    indicators: used.size ? inds.filter((i) => used.has(i.code)) : inds, courseName: c.course_name, courseCode: c.course_code, semesters: c.semester_count, rows: R, units: must(units) };
}
async function t9Draft(cx) {
  const out = await callAI(promptCurriculumDoc({ subject: cx.subject, grade: cx.grade, curriculum: cx.curriculumName, school: cx.school, indicators: cx.indicators, standards: cx.standards }));
  const doc = { vision: out.vision ?? "", course_description: out.course_description ?? "", competencies: out.competencies ?? "", approach: out.approach ?? "" };
  if (cx.cs) { const content = { ...cx.cs.content, doc }; must(await sb.from("curriculum_structures").update({ content }).eq("id", cx.cs.id)); cx.cs.content = content; }
  cx.doc = doc; return doc;
}
let HOURLY = null;
const t9HourSave = async () => { const cx = HOURLY; if (!cx) return; await t9Save(await (await import("./curdoc.js")).buildHourlyDoc(cx), `กำหนดการสอนรายชั่วโมง_${cx.courseCode || cx.courseName}`); toast(cx.model.issues.length ? `ดาวน์โหลดแล้ว (ยังมี ${cx.model.issues.length} จุดที่ควรตรวจ)` : "ดาวน์โหลดแล้ว — ชั่วโมงและตัวชี้วัดตรงกับหน่วยทุกจุด", cx.model.issues.length ? "" : "ok"); };
const t9Msg = (m) => { const e = $("#t9st"); if (e) e.textContent = m; };
const t9Save = async (doc, name) => (await import("./export.js")).saveBlob(await (await import("./curdoc.js")).docBlob(doc), safeName(name) + ".docx");
// ---------- tab 0: school curriculum book ----------
const DEF_HOURS = { 1: [200, 200, 200, 160, 160, 160], 2: [200, 200, 200, 160, 160, 160], 3: [120, 120, 120, 120, 120, 120], 4: [120, 120, 120, 120, 120, 120], 5: [80, 80, 80, 80, 80, 80], 6: [80, 80, 80, 80, 80, 80], 7: [40, 40, 40, 40, 40, 40], 8: [40, 40, 40, 80, 80, 80] };
const DEF_TT = () => [
  { group: true, name: "รายวิชาพื้นฐาน" },
  { name: "ภาษาไทย", h: [200, 200, 200, 160, 160, 160] }, { name: "คณิตศาสตร์", h: [200, 200, 200, 160, 160, 160] },
  { name: "วิทยาศาสตร์และเทคโนโลยี", h: [120, 120, 120, 120, 120, 120] }, { name: "สังคมศึกษา ศาสนา และวัฒนธรรม", h: [80, 80, 80, 80, 80, 80] },
  { name: "ประวัติศาสตร์", indent: true, h: [40, 40, 40, 40, 40, 40] }, { name: "สุขศึกษาและพลศึกษา", h: [80, 80, 80, 80, 80, 80] },
  { name: "ศิลปะ", h: [80, 80, 80, 80, 80, 80] }, { name: "การงานอาชีพ", h: [40, 40, 40, 40, 40, 40] }, { name: "ภาษาต่างประเทศ", h: [40, 40, 40, 80, 80, 80] },
  { group: true, name: "กิจกรรมพัฒนาผู้เรียน" },
  { name: "กิจกรรมแนะแนว", indent: true, h: [40, 40, 40, 40, 40, 40] }, { name: "ลูกเสือ เนตรนารี / ยุวกาชาด", indent: true, h: [40, 40, 40, 40, 40, 40] },
  { name: "ชุมนุม", indent: true, h: [30, 30, 30, 30, 30, 30] }, { name: "กิจกรรมเพื่อสังคมและสาธารณประโยชน์", indent: true, h: [10, 10, 10, 10, 10, 10] },
];
const BK = { open: new Set(), subject: 5, curriculum: "2551r60", book: null, books: null, busy: false };
const bkGet = (o, path) => path.split(".").reduce((a, k) => a?.[k], o);
const bkSet = (o, path, v) => { const ks = path.split("."); const last = ks.pop(); const t = ks.reduce((a, k) => (a[k] ??= {}), o); t[last] = v; };
let bkTimer;
const bkSave = () => { clearTimeout(bkTimer); bkTimer = setTimeout(async () => { try { if (BK.book) must(await sb.from("curriculum_books").update({ data: BK.book.data, updated_at: new Date().toISOString() }).eq("id", BK.book.id)); const e = $("#bkst"); if (e && !BK.busy) e.textContent = "บันทึกแล้ว"; } catch (e) { toast("บันทึกไม่สำเร็จ: " + e.message, "err"); } }, 700); };
async function bkLoad() { BK.books = must(await sb.from("curriculum_books").select("*").order("created_at", { ascending: false })); if (BK.book) BK.book = BK.books.find((b) => b.id === BK.book.id) ?? null; }
async function render0() {
  const el = $("#t0");
  if (!BK.books) await bkLoad();
  const list = vis(BK.books).map((b) => `<div class="item ${BK.book?.id === b.id ? "sel" : ""}"><div><div class="t">${esc(b.title)}</div><div class="muted small">${esc(subjName(b.subject_id))} · ${esc(b.curriculum_id)}</div></div><div class="row"><button class="btn small primary" data-act="bk-open" data-id="${b.id}">เปิด</button><button class="btn small danger" data-act="bk-del" data-id="${b.id}">ลบ</button></div></div>`).join("") || '<div class="muted">ยังไม่มีเล่มหลักสูตร</div>';
  el.innerHTML = `<div class="card accent"><h2>1 · เล่มหลักสูตรสถานศึกษา <span class="muted small">— ต้องทำก่อน แล้วค่อยไปรายวิชา หน่วย และแผน</span></h2>
    <p class="muted small">สร้างเล่มเต็ม (ปก คำนำ ความนำ มาตรฐาน คุณภาพผู้เรียน ตัวชี้วัดระหว่างทาง/ปลายทาง สาระแกนกลาง คำอธิบายและโครงสร้างรายวิชา ป.1–6 เวลาเรียน เกณฑ์ประเมิน อภิธานศัพท์) มาตรฐานและตัวชี้วัดดึงจากฐานข้อมูลจริง ส่วนที่ AI เขียนต้องตรวจก่อนใช้</p>
    <div class="grid"><label>กลุ่มสาระ/วิชา<select id="b0s">${optList(S.subjects, "id", "name")}</select></label><label>หลักสูตร<select id="b0c">${S.curricula.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></label></div>
    <div class="row" style="margin-top:10px"><button class="btn primary" data-act="bk-new">สร้างเล่มใหม่</button></div></div>
    <div class="card"><h3>เล่มของฉัน</h3><div class="list">${list}</div></div><div id="bkedit"></div>`;
  $("#b0s").value = BK.subject; $("#b0c").value = BK.curriculum;
  ["s", "c"].forEach((k) => $("#b0" + k).addEventListener("change", () => { BK.subject = Number($("#b0s").value); BK.curriculum = $("#b0c").value; }));
  if (BK.book) { BK.stds = await loadStds(BK.book.curriculum_id, BK.book.subject_id); renderBook(); }
}
const bkStrandNo = (st) => String(st.strand_no ?? st.standard_code.match(/\d+/)?.[0] ?? "");
const bkStrands = () => [...new Set((BK.stds ?? []).map(bkStrandNo))].sort((a, b) => Number(a) - Number(b));
const bkStrandName = (n) => (BK.stds ?? []).find((x) => bkStrandNo(x) === n)?.strand_name ?? "";
function renderBook() {
  const b = BK.book, d = b.data, ed = $("#bkedit"); if (!ed) return;
  const sy = window.scrollY;
  const filled = (v) => (v && String(v).trim() ? "✓" : "○");
  d.school_info ??= ""; const ta = (path, rows = 6) => `<textarea rows="${rows}" data-bk="${path}">${esc(bkGet(d, path) ?? "")}</textarea>`;
  const texts = BOOK_TEXTS.map(([k, t]) => `<details class="card" data-dk="t_${k}"><summary><b>${filled(d.texts?.[k])}${d.reviewed?.["t_" + k] ? "✔" : ""} ${esc(t)}</b></summary><div class="row" style="margin:8px 0"><button class="btn small primary" data-act="bk-ai-text" data-k="${k}">AI ร่างเฉพาะส่วนนี้</button><label style="flex-direction:row;gap:6px;color:var(--text)"><input type="checkbox" data-bk="reviewed.t_${k}" ${d.reviewed?.["t_" + k] ? "checked" : ""}> ตรวจแล้ว</label></div>${inBox("bk_" + k, "ข้อมูลสำหรับส่วนนี้ที่ครู/โรงเรียนมี (ใส่บางส่วนก็ได้)")}${ta("texts." + k, 12)}</details>`).join("");
  const gr = [1, 2, 3, 4, 5, 6].map((g) => { const x = d.grades?.[g] ?? {}; const st = x.structure ?? [];
    return `<details class="card" data-dk="g${g}"><summary><b>${filled(x.desc)}${st.length ? "✓" : "○"}${Object.keys(x.core ?? {}).length ? "✓" : "○"}${d.reviewed?.["g" + g] ? "✔" : ""} ชั้นประถมศึกษาปีที่ ${g}</b> <span class="muted small">${st.length} แถวโครงสร้าง · ${Object.keys(x.core ?? {}).length} สาระแกนกลาง</span></summary>
      <div class="grid" style="margin:8px 0"><label>รหัสวิชา<input data-bk="grades.${g}.code" value="${esc(x.code ?? "")}"></label><label>ชื่อรายวิชา<input data-bk="grades.${g}.name" value="${esc(x.name ?? "")}"></label><label>ชั่วโมง/ปี<input type="number" data-bk="grades.${g}.hours" value="${x.hours ?? 80}"></label></div>
      <div class="row" style="margin-bottom:8px"><button class="btn small" data-act="bk-use-course" data-g="${g}">ใช้โครงสร้างจากรายวิชาที่สร้างไว้ (แถบ 3)</button></div>
      <div class="card" style="padding:10px"><div class="row"><b>① สาระการเรียนรู้แกนกลาง</b><span class="muted small">ทำทีละสาระ</span></div><div class="row" style="margin-top:6px">${bkStrands().map((n) => `<button class="btn small" data-act="bk-ai-core" data-g="${g}" data-n="${n}">AI สาระที่ ${n}</button>`).join("") || '<span class="muted small">ไม่พบสาระ</span>'}</div>
      <details style="margin-top:8px" data-dk="gc${g}"><summary>แก้ไขรายตัวชี้วัด (${Object.keys(x.core ?? {}).length})</summary>${Object.entries(x.core ?? {}).map(([c, v]) => `<label>${esc(c.replace(/‧/g, "."))} — สาระแกนกลาง<textarea rows="2" data-bk="grades.${g}.core.${c}">${esc(v)}</textarea></label><label class="small">สาระท้องถิ่น<textarea rows="1" data-bk="grades.${g}.local.${c}">${esc(x.local?.[c] ?? "")}</textarea></label>`).join("") || '<div class="muted small">ยังไม่มี</div>'}</details></div>
      <div class="card" style="padding:10px"><div class="row"><b>② โครงสร้างรายวิชา</b><button class="btn small" data-act="bk-ai-struct" data-g="${g}">AI ร่างหน่วย/ชั่วโมง/คะแนน</button></div>
      ${st.map((r, i) => `<div class="card" style="padding:8px"><div class="grid"><label>ชื่อหน่วย<input data-bk="grades.${g}.structure.${i}.name" value="${esc(r.name ?? "")}"></label><label>ตัวชี้วัด (คั่นด้วย ,)<input data-bkl="grades.${g}.structure.${i}.indicator_codes" value="${esc((r.indicator_codes ?? []).join(", "))}"></label><label>ชั่วโมง<input type="number" data-bk="grades.${g}.structure.${i}.hours" value="${r.hours ?? 0}"></label><label>คะแนน<input type="number" data-bk="grades.${g}.structure.${i}.score_weight" value="${r.score_weight ?? 0}"></label></div><label>เนื้อหา</label><textarea rows="2" data-bk="grades.${g}.structure.${i}.content">${esc(r.content ?? "")}</textarea></div>`).join("") || '<div class="muted small">ยังไม่มี</div>'}</div>
      <div class="card" style="padding:10px"><div class="row"><b>③ คำอธิบายรายวิชา</b><button class="btn small" data-act="bk-ai-desc" data-g="${g}">AI ร่างคำอธิบาย</button></div>${ta(`grades.${g}.desc`, 8)}</div>
      <label style="flex-direction:row;gap:6px;color:var(--text);margin-top:6px"><input type="checkbox" data-bk="reviewed.g${g}" ${d.reviewed?.["g" + g] ? "checked" : ""}> ตรวจชั้นนี้แล้ว</label>
      </details></details>`; }).join("");
  if (!d.time_table) d.time_table = DEF_TT(); d.extra ??= [];
  const ttHtml = d.time_table.map((r, i) => `<div class="row" style="gap:4px;margin:3px 0"><input style="flex:2;min-width:160px${r.group ? ";font-weight:bold" : ""}" data-bk="time_table.${i}.name" value="${esc(r.name)}">${r.group ? '<span class="muted small" style="flex:3">หัวข้อกลุ่ม</span>' : [0, 1, 2, 3, 4, 5].map((k) => `<input type="number" style="width:62px" title="ป.${k + 1}" data-bk="time_table.${i}.h.${k}" value="${r.h?.[k] ?? 0}">`).join("")}<button class="btn small danger" data-act="bk-tt-del" data-i="${i}">ลบ</button></div>`).join("");
  const exHtml = d.extra.map((x, i) => `<div class="card" style="padding:8px"><div class="grid"><label>ชั้น ป.<input type="number" min="1" max="6" data-bk="extra.${i}.grade" value="${x.grade ?? 1}"></label><label>รหัสวิชา<input data-bk="extra.${i}.code" value="${esc(x.code ?? "")}"></label><label>ชื่อรายวิชา<input data-bk="extra.${i}.name" value="${esc(x.name ?? "")}"></label><label>ชั่วโมง/ปี<input type="number" data-bk="extra.${i}.hours" value="${x.hours ?? 40}"></label></div>
    <label>ขอบข่ายที่ต้องการ (ให้ AI ใช้)<input data-bk="extra.${i}.note" value="${esc(x.note ?? "")}" placeholder="เช่น ว่ายน้ำเพื่อความปลอดภัย"></label>
    <div class="row" style="margin:6px 0"><button class="btn small" data-act="bk-ai-extra" data-i="${i}">AI ร่างคำอธิบาย</button><button class="btn small danger" data-act="bk-ex-del" data-i="${i}">ลบรายวิชา</button></div>${ta(`extra.${i}.desc`, 6)}</div>`).join("");
  const noData = !(BK.stds ?? []).length;
  ed.innerHTML = `${noData ? `<div class="card" style="border:2px solid var(--red)"><b>⚠ ยังไม่มีมาตรฐาน/ตัวชี้วัดของวิชานี้ในระบบ</b><p class="small">AI จะเขียนโดยไม่มีข้อมูลจริงอ้างอิง ไปแถบ 0 → "นำเข้าตัวชี้วัดเอง" วางมาตรฐานและตัวชี้วัด ป.1–6 จากเอกสารหลักสูตรก่อน แล้วกลับมากด AI ใหม่</p><button class="btn small" data-act="goto" data-tab="t1">ไปแถบ 0</button></div>` : ""}<div class="card accent"><h3>${esc(b.title)}</h3><div class="row"><button class="btn accent" data-act="bk-doc">ดาวน์โหลด Word ทั้งเล่ม</button><button class="btn" data-act="bk-next">ไปรายวิชา → แถบ 3</button></div>
    <div class="muted small" style="margin-top:6px">กด AI ทีละส่วน ตรวจแล้วติ๊ก "ตรวจแล้ว" ✔ = ตรวจแล้ว ✓ = มีเนื้อหา ○ = ยังว่าง</div><div class="muted small" id="bkst" style="margin-top:6px"></div></div>
    <div class="card"><b>ข้อมูลทั่วไปของโรงเรียน</b> <span class="muted small">— ใช้กับทุกส่วนของเล่ม (วิสัยทัศน์ พันธกิจ บริบทชุมชน จุดเด่นของโรงเรียน ฯลฯ ใส่เท่าที่มี)</span><textarea rows="4" data-bk="school_info" placeholder="เช่น วิสัยทัศน์ของโรงเรียน บริบทชุมชน กิจกรรมเด่น ภูมิปัญญาท้องถิ่น">${esc(d.school_info ?? "")}</textarea></div><h3>ส่วนหน้า/ท้ายเล่ม</h3>${texts}<h3>รายชั้น ป.1–6</h3>${gr}
    <details class="card" data-dk="extra"><summary><b>${d.extra.length ? "✓" : "○"} รายวิชาเพิ่มเติม (${d.extra.length})</b></summary><p class="muted small">ใช้ "ผลการเรียนรู้" แทนตัวชี้วัด</p>${exHtml}<button class="btn small" data-act="bk-ex-add">+ เพิ่มรายวิชาเพิ่มเติม</button></details>
    <details class="card" data-dk="tt"><summary><b>✓ โครงสร้างเวลาเรียนทั้งโรงเรียน</b></summary><p class="muted small">ค่าเริ่มต้นเป็นตัวอย่าง ตรวจและแก้ให้ตรงกับโรงเรียน (ช่องตัวเลข = ป.1 ถึง ป.6) แถววิชานี้จะใช้ชั่วโมงจากรายชั้นอัตโนมัติ รายวิชาเพิ่มเติมจะเพิ่มเข้าตารางเอง</p>${ttHtml}<div class="row" style="margin-top:6px"><button class="btn small" data-act="bk-tt-add">+ เพิ่มแถว</button><button class="btn small" data-act="bk-tt-reset">คืนค่าเริ่มต้น</button></div></details>`;
  $$("#bkedit details[data-dk]").forEach((x) => { if (BK.open.has(x.dataset.dk)) x.open = true; });
  window.scrollTo?.(0, sy);
}
document.addEventListener("toggle", (e) => { const x = e.target; if (x?.dataset?.dk) x.open ? BK.open.add(x.dataset.dk) : BK.open.delete(x.dataset.dk); }, true);
const bkSub = () => subjName(BK.book.subject_id);
async function bkCtx() {
  const b = BK.book, d = b.data;
  const stds = await loadStds(b.curriculum_id, b.subject_id);
  const inds = []; for (let g = 1; g <= 6; g++) inds.push(...(await loadInds(b.curriculum_id, b.subject_id, g)));
  return { stds, inds };
}
const bkMsg = (m) => { const e = $("#bkst"); if (e) e.textContent = m; };
async function bkRetry(fn) { try { return await fn(); } catch (e) { await new Promise((r) => setTimeout(r, 2500)); return await fn(); } }
async function bkAiText(k, c, extra) {
  if (!c.inds.length) throw new Error("ยังไม่มีตัวชี้วัดของวิชานี้ในระบบ นำเข้าที่แถบ 0 ก่อน");
  const b = BK.book, cn = S.curricula.find((x) => x.id === b.curriculum_id)?.name ?? b.curriculum_id;
  const out = await bkRetry(() => callAI(promptBookText(k, { school: S.settings?.school_name ?? "", subject: bkSub(), curriculum: cn, standards: c.stds, indicators: c.inds, material: [BK.book.data.school_info, extra?.text].filter(Boolean).join("\n") }), { files: extra?.files }));
  bkSet(b.data, "texts." + k, String(out.text ?? ""));
}
const bkGradeInds = (g, c) => c.inds.filter((i) => new RegExp(`ป\\.${g}/`).test(i.code));
async function bkAiCore(g, n, c) {
  const b = BK.book, gd = (b.data.grades[g] ??= {}), codes = new Set((c.stds ?? []).filter((x) => bkStrandNo(x) === String(n)).map((x) => x.standard_code));
  const gi = bkGradeInds(g, c).filter((i) => codes.has(i.standard_code));
  if (!gi.length) throw new Error(`ไม่มีตัวชี้วัด ป.${g} ในสาระที่ ${n}`);
  const o = await bkRetry(() => callAI(promptCore({ subject: bkSub(), grade: g, indicators: gi, school: S.settings?.school_name ?? "" })));
  gd.core ??= {}; gd.local ??= {}; gi.forEach((i) => { const k = i.code.replace(/\./g, "‧"), v = o.core?.[i.code], lv = o.local?.[i.code]; if (v) gd.core[k] = String(v); if (lv && !gd.local[k]) gd.local[k] = String(lv); });
}
async function bkAiStruct(g, c) {
  const b = BK.book, gd = (b.data.grades[g] ??= {}), gi = bkGradeInds(g, c);
  if (!gi.length) throw new Error(`ไม่มีตัวชี้วัด ป.${g} ในระบบ`);
  const o = await bkRetry(() => callAI(promptStructure({ subject: bkSub(), grade: g, curriculum: b.curriculum_id, totalHours: Number(gd.hours) || 80, semesters: 2, indicators: gi })));
  const valid = new Set(gi.map((i) => i.code));
  gd.structure = (o.rows ?? []).map((r) => { const codes = r.kind === "exam" ? [] : (r.indicator_codes ?? []).filter((x) => valid.has(x)); return { kind: r.kind === "exam" ? "exam" : "unit", name: String(r.name ?? ""), indicator_codes: codes, hours: Math.round(num(r.hours)), score_weight: num(r.score_weight), content: codes.map((cd) => gd.core?.[cd.replace(/\./g, "‧")]).filter(Boolean).join(", ") }; });
}
async function bkAiDesc(g, c) {
  const b = BK.book, gd = (b.data.grades[g] ??= {}), gi = bkGradeInds(g, c);
  const o = await bkRetry(() => callAI(promptGradeDesc({ subject: bkSub(), grade: g, name: gd.name || bkSub(), hours: gd.hours || 80, indicators: gi, units: (gd.structure ?? []).filter((r) => r.kind !== "exam").map((r) => r.name) })));
  gd.desc = String(o.text ?? "");
}
async function bkRun(tasks) {
  BK.busy = true; const errs = []; let n = 0;
  for (const [label, fn] of tasks) { bkMsg(`(${++n}/${tasks.length}) ${label}...`); try { await fn(); must(await sb.from("curriculum_books").update({ data: BK.book.data, updated_at: new Date().toISOString() }).eq("id", BK.book.id)); } catch (e) { errs.push(`${label}: ${e.message}`); } }
  BK.busy = false; renderBook(); bkMsg(errs.length ? `เสร็จ แต่มี ${errs.length} ส่วนไม่สำเร็จ (กดอีกครั้งเพื่อทำส่วนที่ว่างต่อ): ${errs.join(" | ")}` : "เสร็จแล้ว ตรวจเนื้อหาแล้วโหลด Word ได้");
}
function bkTimeTable(d, grades) {
  const sub = bkSub(), rows = (d.time_table ?? DEF_TT()).map((r) => (r.name === sub ? { ...r, h: [1, 2, 3, 4, 5, 6].map((g) => grades[g]?.hours ?? r.h?.[g - 1]) } : r));
  const ex = (d.extra ?? []).filter((x) => x.name);
  if (ex.length) { rows.push({ group: true, name: "รายวิชาเพิ่มเติม" }); ex.forEach((x) => rows.push({ name: x.name, indent: true, h: [1, 2, 3, 4, 5, 6].map((g) => (Number(x.grade) === g ? Number(x.hours) || 0 : 0)) })); }
  return rows;
}
async function bkDoc() {
  const b = BK.book, d = b.data, c = await bkCtx(), m = await import("./bookdoc.js");
  const grades = {}; for (let g = 1; g <= 6; g++) { const x = d.grades?.[g] ?? {}; const fix = (o) => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k.replace(/‧/g, "."), v])); grades[g] = { ...x, core: fix(x.core), local: fix(x.local) }; }
  const blob = await m.bookBlob({ thNum, school: S.settings?.school_name ?? "", year: S.settings?.academic_year ?? "", subject: bkSub(), curriculumName: S.curricula.find((x) => x.id === b.curriculum_id)?.name ?? b.curriculum_id, texts: d.texts ?? {}, grades, standards: c.stds, indicators: c.inds, extra: d.extra ?? [], timeTable: bkTimeTable(d, grades) });
  (await import("./export.js")).saveBlob(blob, safeName(`เล่มหลักสูตร_${bkSub()}`) + ".docx");
}
document.addEventListener("change", async (e) => {
  const t = e.target;
  if (t.dataset?.klim) { try { must(await sb.from("api_keys").update({ daily_limit: Math.max(1, num(t.value)) }).eq("id", t.dataset.klim)); await refreshQuota(); render7(); } catch (er) { toast(er.message, "err"); } return; }
  if (!BK.book) return;
  if (t.dataset?.bk) { let v = t.type === "checkbox" ? t.checked : t.value; if (t.type === "number") v = num(v); bkSet(BK.book.data, t.dataset.bk, v); bkSave(); }
  if (t.dataset?.bkl) { bkSet(BK.book.data, t.dataset.bkl, t.value.split(",").map((x) => x.trim()).filter(Boolean)); bkSave(); }
});

// ---------- tab 8: downloads ----------
const planState = (p) => {
  const x = p.sections ?? {}, T = (v) => !!String(v ?? "").trim(), miss = [];
  if (!T(x.objectives?.K) && !T(x.objectives?.P)) miss.push("จุดประสงค์");
  if (!T(x.content)) miss.push("สาระการเรียนรู้");
  PROCESS_STEPS.forEach((st, i) => { if (!T(x.process?.[i])) miss.push(`ขั้นที่ ${i + 1}`); });
  if (!(x.assessment ?? []).some((a) => T(a.method) || T(a.criteria))) miss.push("การวัดผล");
  const empty = miss.length >= 8;
  return { done: !miss.length, empty, miss };
};
const planPill = (p) => { const st = planState(p); return st.done ? '<span class="pill ok">✅ สร้างเสร็จแล้ว</span>' : st.empty ? '<span class="pill bad">⬜ ยังไม่ได้เขียนแผน</span>' : `<span class="pill warn">⏳ ยังไม่เสร็จ — ขาด: ${esc(st.miss.slice(0, 4).join(", "))}${st.miss.length > 4 ? " …" : ""}</span>`; };
const t8Name = (p) => { const u = S.units.find((x) => x.id === p.unit_id); return `${S.course?.course_code || "แผน"}_หน่วย${u?.seq ?? ""}_แผน${p.seq}_${String(p.title ?? "").trim().slice(0, 40)}`.replace(/[\\/:*?"<>|\n]/g, "_"); };
const T8 = { sel: new Set(), names: {} };
const safeName = (x) => String(x).replace(/[\\/:*?"<>|]/g, "_").trim();
// =====================================================================
// TAB 8 — indicator usage check
// =====================================================================
async function render10() {
  const el = $("#t10");
  if (!S.course) { el.innerHTML = `<div class="card accent"><h2>8 · ตรวจตัวชี้วัด</h2><p>เลือกรายวิชาที่แถบ 3 ก่อน</p><button class="btn" data-act="goto" data-tab="t2">ไปแถบ 3</button></div>`; return; }
  el.innerHTML = `<div class="card accent"><h2>8 · ตรวจตัวชี้วัด</h2><p class="muted">กำลังนับ...</p></div>`;
  const c = S.course, inds = await courseIndicators(), stds = await loadStds(c.curriculum_id, c.subject_id);
  const ids = S.units.map((u) => u.id);
  const plans = ids.length ? must(await sb.from("lesson_plans").select("unit_id,seq,title,indicator_codes").in("unit_id", ids)) : [];
  const uOf = new Map(S.units.map((u) => [u.id, u]));
  const info = new Map(inds.map((i) => [i.code, { i, units: [], plans: [] }]));
  S.units.forEach((u) => (u.indicator_codes ?? []).forEach((k) => info.get(k)?.units.push(u)));
  plans.forEach((p) => (p.indicator_codes ?? []).forEach((k) => info.get(k)?.plans.push(p)));
  const unknown = [...new Set([...S.units.flatMap((u) => u.indicator_codes ?? []), ...plans.flatMap((p) => p.indicator_codes ?? [])])].filter((k) => !info.has(k));
  const stdOf = new Map(stds.map((x) => [x.standard_code, x]));
  const groups = new Map();
  inds.forEach((i) => { const sd = stdOf.get(i.standard_code), key = sd?.strand_no ? `สาระที่ ${sd.strand_no}${sd.strand_name ? " " + sd.strand_name : ""}` : "ไม่ระบุสาระ"; const g = groups.get(key) ?? new Map(); const arr = g.get(i.standard_code) ?? []; arr.push(info.get(i.code)); g.set(i.standard_code, arr); groups.set(key, g); });
  const used = (x) => x.plans.length, tot = sum(inds.map((i) => used(info.get(i.code)))), covered = inds.filter((i) => used(info.get(i.code)) > 0).length;
  const miss = inds.filter((i) => !used(info.get(i.code)) && !info.get(i.code).units.length), unitOnly = inds.filter((i) => !used(info.get(i.code)) && info.get(i.code).units.length);
  const color = (x) => (!x.plans.length ? (x.units.length ? "var(--warn)" : "var(--red)") : "inherit");
  const bg = (x) => (!x.plans.length ? (x.units.length ? "var(--warnbg)" : "var(--redbg)") : "transparent");
  const body = [...groups].map(([name, g]) => {
    const all = [...g.values()].flat(), gUsed = sum(all.map(used)), gCov = all.filter((x) => used(x) > 0).length;
    return `<details class="sec" open><summary>${esc(name)} · ใช้ ${gUsed} ครั้ง · ครอบคลุม ${gCov}/${all.length} ตัว</summary><div class="body">${[...g].map(([sc, arr]) => `<div class="small"><b>${esc(sc ?? "-")}</b> ${esc(stdOf.get(sc)?.description ?? "")} <span class="muted">· ใช้ ${sum(arr.map(used))} ครั้ง</span></div>
      <div class="tablewrap"><table><tr><th>ตัวชี้วัด</th><th>ในหน่วย</th><th>ในแผน (ครั้ง)</th><th>แผนที่ใช้</th></tr>${arr.map((x) => `<tr style="background:${bg(x)};color:${color(x)}"><td>${esc(x.i.code)} ${esc(x.i.description)}</td><td>${x.units.length}</td><td><b>${x.plans.length}</b></td><td class="small">${x.plans.map((p) => `หน่วย ${uOf.get(p.unit_id)?.seq ?? "?"} แผน ${p.seq}`).join(", ") || "—"}</td></tr>`).join("")}</table></div>`).join("")}</div></details>`;
  }).join("");
  el.innerHTML = `<div class="card accent"><h2>8 · ตรวจตัวชี้วัด <span class="muted small">— ใช้ในแผนกี่ครั้ง</span></h2>
    <div class="check"><div class="stat"><span class="muted small">ใช้รวมทั้งหมด (ครั้ง)</span><b>${tot}</b></div><div class="stat"><span class="muted small">ครอบคลุม</span><b>${covered}/${inds.length}</b></div><div class="stat ${miss.length ? "bad" : ""}"><span class="muted small">ยังไม่ใช้เลย</span><b>${miss.length}</b></div><div class="stat ${unitOnly.length ? "warn" : ""}"><span class="muted small">อยู่ในหน่วย แต่ยังไม่มีแผน</span><b>${unitOnly.length}</b></div></div>
    <p class="small muted">แดง = ไม่อยู่ในหน่วยหรือแผนใดเลย · เหลือง = อยู่ในหน่วยแล้วแต่ยังไม่มีแผนรองรับ · ตัวเลข "ครั้ง" นับจำนวนแผนรายคาบที่เลือกตัวชี้วัดนั้น</p>
    ${unknown.length ? `<div class="errbox small">รหัสที่ไม่พบในหลักสูตร: ${unknown.map(esc).join(", ")}</div>` : ""}
    <div class="row" style="margin:8px 0"><button class="btn small" data-act="t10-refresh">นับใหม่</button></div></div>
    <div class="card"><h3>ตัวชี้วัดทั้งหมด · ใช้ในแผนกี่ครั้ง</h3><div style="display:flex;flex-wrap:wrap;gap:6px">${inds.map((i) => { const x = info.get(i.code); return `<span title="${esc(i.description)}" style="border:1px solid var(--line);border-radius:999px;padding:3px 10px;font-size:13px;background:${bg(x)};color:${color(x)}">${esc(i.code)} · <b>${x.plans.length}</b> ครั้ง</span>`; }).join("")}</div></div>${body || '<div class="card muted">ยังไม่มีตัวชี้วัดของวิชานี้</div>'}`;
}

async function render8() {
  const el = $("#t8");
  if (!S.course) { el.innerHTML = `<div class="card accent"><h2>9 · ดาวน์โหลด</h2><p>เลือกรายวิชาที่แถบ 3 ก่อน</p><button class="btn" data-act="goto" data-tab="t2">ไปแถบ 3</button></div>`; return; }
  const ids = S.units.map((u) => u.id);
  const plans = ids.length ? must(await sb.from("lesson_plans").select("*").in("unit_id", ids).order("seq")) : [];
  T8.plans = plans;
  const body = S.units.map((u) => {
    const ps = plans.filter((p) => p.unit_id === u.id);
    return `<div class="card"><div class="row"><label style="flex-direction:row;gap:8px;color:var(--text)"><input type="checkbox" data-t8u="${u.id}"> <b>หน่วยที่ ${u.seq} ${esc(u.name)}</b></label><span class="muted small">${ps.length} แผน</span><button class="btn small" data-act="t8-unit" data-id="${u.id}" ${ps.length ? "" : "disabled"}>โหลดทั้งหน่วย (1 ไฟล์)</button><button class="btn small danger" data-act="pl-clear-unit" data-id="${u.id}" ${ps.length ? "" : "disabled"}>🧹 ล้างแผนหน่วยนี้</button></div>
      ${ps.map((p) => `<div class="row" style="margin-top:6px"><label style="flex:1;flex-direction:row;gap:8px;color:var(--text)"><input type="checkbox" data-t8p="${p.id}" data-u="${u.id}" ${T8.sel.has(p.id) ? "checked" : ""}> แผนที่ ${p.seq} ${esc(p.title)} ${planPill(p)}</label><button class="btn small" data-act="t8-prev" data-id="${p.id}">👁 พรีวิว</button><button class="btn small" data-act="t8-one" data-id="${p.id}">โหลด Word</button><button class="btn small accent" data-act="t8-pdf1" data-id="${p.id}">📕 PDF</button><button class="btn small danger" data-act="pl-clear-one" data-id="${p.id}">🧹 ล้าง</button></div>
      <div class="row small" style="margin:2px 0 4px 26px"><label style="flex:1;flex-direction:row;gap:6px;align-items:center">ชื่อไฟล์<input data-t8name="${p.id}" value="${esc(T8.names[p.id] ?? t8Name(p))}" style="flex:1;min-width:160px"></label></div>
      <div id="t8pv-${p.id}" class="hidden"></div>`).join("") || '<div class="muted small">ยังไม่มีแผน</div>'}</div>`;
  }).join("") || '<div class="muted">ยังไม่มีหน่วยการเรียนรู้</div>';
  el.innerHTML = `<div class="card accent"><h2>9 · ดาวน์โหลด <span class="muted small">— เลือกแล้วโหลดเป็นไฟล์ Word แยกรายแผน</span></h2>
    <div class="row"><button class="btn small" data-act="t8-all">เลือกทั้งหมด</button><button class="btn small" data-act="t8-none">ล้างที่เลือก</button><button class="btn small primary" data-act="t8-zip">โหลดที่เลือก (ZIP แยกไฟล์)</button><button class="btn small accent" data-act="t8-each">โหลดที่เลือกทีละไฟล์</button><button class="btn small accent" data-act="t8-pdf">📕 PDF ที่เลือก (รวมไฟล์เดียว)</button><button class="btn small danger" data-act="pl-clear-all">🧹 ล้างแผนทั้งวิชานี้</button></div>
    <div class="muted small" id="t8n" style="margin-top:6px">เลือก 0 แผน</div><div class="small" style="margin-top:6px"><b>สร้างเสร็จแล้ว ${plans.filter((p) => planState(p).done).length} / ${plans.length} แผน</b>${plans.filter((p) => !planState(p).done).length ? ` · ยังไม่เสร็จ: ${plans.filter((p) => !planState(p).done).map((p) => "แผนที่ " + p.seq).join(", ")}` : ""}</div></div>
    ${body}
    <div class="card"><h3>ข้อมูลหลักสูตรของรายวิชานี้</h3><p class="muted small">มาตรฐานและตัวชี้วัดที่ใช้อยู่ในรายวิชา</p><div class="row"><button class="btn small" data-act="t8-csv">โหลดตัวชี้วัด (CSV)</button><button class="btn small" data-act="t8-json">โหลดข้อมูลทั้งหมด (JSON)</button></div></div>`;
  t8Count();
}
function t8Count() { const n = $("#t8n"); if (n) n.textContent = `เลือก ${T8.sel.size} แผน`; $$("[data-t8u]").forEach((c) => { const ps = (T8.plans ?? []).filter((p) => p.unit_id === c.dataset.t8u); c.checked = ps.length > 0 && ps.every((p) => T8.sel.has(p.id)); }); }
document.addEventListener("change", (e) => {
  const t = e.target;
  if (t.dataset?.t8name) { T8.names[t.dataset.t8name] = t.value.trim(); }
  if (t.dataset?.t8p) { t.checked ? T8.sel.add(t.dataset.t8p) : T8.sel.delete(t.dataset.t8p); t8Count(); }
  if (t.dataset?.t8u) { (T8.plans ?? []).filter((p) => p.unit_id === t.dataset.t8u).forEach((p) => { t.checked ? T8.sel.add(p.id) : T8.sel.delete(p.id); $(`[data-t8p="${p.id}"]`).checked = t.checked; }); t8Count(); }
});
async function t8Files(list) {
  const m = await import("./export.js"); const out = [];
  for (const p of list) { const u = S.units.find((x) => x.id === p.unit_id); const { blob, name } = await m.planBlob(await exportCtx(u), [{ ...p, indicator_codes: p.indicator_codes ?? [], sections: p.sections ?? {} }]); out.push({ blob, name: (T8.names[p.id] || t8Name(p)).replace(/\.docx$/i, "").replace(/[\\/:*?"<>|]/g, "_") + ".docx" }); }
  return out;
}
// PDF file name = document title of the page being printed (Edge/Chrome use the top page title), so set it during printing
// สไตล์ PDF ของแผน: ฟอนต์ TH SarabunIT๙ จริง (ความสูงบรรทัดตามฟอนต์ Word) + หน้า A4 ขอบเดียวกับไฟล์ Word
const PDF_CSS = `body{background:#fff!important;color:#000;margin:0}@page{size:A4;margin:0}.pg{padding:2.2cm 1.75cm 2.2cm 1.75cm;box-decoration-break:clone;-webkit-box-decoration-break:clone}
@font-face{font-family:"TH SarabunIT๙";src:url(assets/fonts/THSarabunIT9-Regular.woff) format("woff");font-weight:400;font-style:normal}
@font-face{font-family:"TH SarabunIT๙";src:url(assets/fonts/THSarabunIT9-Bold.woff) format("woff");font-weight:700;font-style:normal}
@font-face{font-family:"TH SarabunIT๙";src:url(assets/fonts/THSarabunIT9-Italic.woff) format("woff");font-weight:400;font-style:italic}
@font-face{font-family:"TH SarabunIT๙";src:url(assets/fonts/THSarabunIT9-BoldItalic.woff) format("woff");font-weight:700;font-style:italic}
.paper,.paper *{font-family:"TH SarabunIT๙","TH Sarabun New","Sarabun",sans-serif!important;font-size:16pt!important;line-height:1.36!important}.paper h3,.paper h4{margin-left:0!important}
.paper{box-shadow:none!important;border:0!important;padding:0!important;max-width:none!important;border-radius:0!important}
.paper hr{border:0!important;margin:0!important;height:0;page-break-after:always;break-after:page}
.paper .dl{border-bottom:1px dotted #000!important;min-height:1.36em!important;padding-left:34px}.paper .dots{border-bottom:1px dotted #000!important;height:1.2em!important;margin-bottom:0!important}
.pdfplan{page-break-after:always;break-after:page}.pdfplan:last-child{page-break-after:auto;break-after:auto}
.paper img.att{width:auto!important;max-width:19cm;max-height:26.2cm;display:block;margin:-1.2cm 0 0 0!important;position:relative;left:50%;transform:translateX(-50%)}.paper table,.paper tr{page-break-inside:avoid}`;
async function printNamed(fr, name) {
  const old = document.title; document.title = name; try { fr.contentDocument.title = name; } catch {}
  const back = () => { document.title = old; window.removeEventListener("afterprint", back); };
  window.addEventListener("afterprint", back); setTimeout(back, 120000);
  fr.contentWindow.focus(); fr.contentWindow.print();
}
async function printPlansPdf(list, title, pnOnly = false) {
  const { planPreviewHtml } = await import("./preview.js");
  const css = await fetch("assets/app.css").then((r) => r.text()).catch(() => "");
  let html = "";
  for (const p of list) { const u = S.units.find((x) => x.id === p.unit_id), ctx = await exportCtx(u); html += `<div class="pdfplan">${planPreviewHtml(pnOnly ? { ...ctx, pnOnly: true } : ctx, { ...p, indicator_codes: p.indicator_codes ?? [], sections: p.sections ?? {}, _un: p._un ?? "" })}</div>`; }
  const fr = document.createElement("iframe"); fr.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  fr.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${css}
${PDF_CSS}</style></head><body><div class="pg">${html}</div></body></html>`;
  document.body.appendChild(fr);
  await new Promise((res) => { fr.onload = res; setTimeout(res, 1500); });
  try { await fr.contentDocument.fonts.load("16pt 'TH SarabunIT๙'", "กขค"), fr.contentDocument.fonts.load("bold 16pt 'TH SarabunIT๙'", "กขค"); await fr.contentDocument.fonts.ready; } catch {}
  await new Promise((r) => setTimeout(r, 400)); await printNamed(fr, title);
  setTimeout(() => fr.remove(), 60000); toast("เปิดหน้าต่างพิมพ์แล้ว เลือกบันทึกเป็น PDF (iPad: กดแชร์ → บันทึกลงไฟล์)", "ok");
}
const t8Chosen = () => (T8.plans ?? []).filter((p) => T8.sel.has(p.id));
function t8Download(blob, name) { return import("./export.js").then((m) => m.saveBlob(blob, name)); }
// ---------- ChatGPT (OpenAI) credit — estimate only (OpenAI does not expose balance to normal keys) ----------
const WDEF = { topup_usd: 0, images: 0, per_image_usd: 0.063, thb_rate: 35, currency: "THB" };
async function loadWallet() { try { const { data } = await sb.from("openai_wallet").select("*").maybeSingle(); S.wallet = { ...WDEF, ...(data ?? {}) }; } catch { S.wallet = { ...WDEF }; } return S.wallet; }
async function saveWallet(patch) {
  S.wallet = { ...(S.wallet ?? WDEF), ...patch };
  const w = S.wallet; const { data: { user } } = await sb.auth.getUser();
  must(await sb.from("openai_wallet").upsert({ owner_id: user.id, topup_usd: w.topup_usd, images: w.images, per_image_usd: w.per_image_usd, thb_rate: w.thb_rate, currency: w.currency, updated_at: new Date().toISOString() }));
}
const wMoney = (usd, w = S.wallet ?? WDEF) => w.currency === "THB" ? `฿${Math.round(usd * w.thb_rate).toLocaleString("th-TH")}` : `$${usd.toFixed(2)}`;
const wStat = (w = S.wallet ?? WDEF) => { const used = w.images * w.per_image_usd, left = Math.max(0, w.topup_usd - used); return { used, left, imgsLeft: Math.floor(left / (w.per_image_usd || 1)) }; };
const wLine = () => { const w = S.wallet; if (!w || !w.topup_usd) return ""; const t = wStat(w); return `<span class="muted small">เครดิต ChatGPT (ประมาณ): เหลือ ${wMoney(t.left)} ≈ ${t.imgsLeft} รูป</span>`; };
function walletCard() {
  const w = S.wallet ?? WDEF, t = wStat(w), pct = w.topup_usd ? Math.min(100, Math.round((t.used / w.topup_usd) * 100)) : 0;
  return `<div class="card"><h3>💳 เครดิต ChatGPT (ประมาณการ)</h3>
    <p class="muted small">OpenAI ไม่ให้เว็บดูยอดจริง ตัวเลขนี้นับจากจำนวนรูปที่สร้างผ่านเว็บนี้ ดูยอดจริงที่ platform.openai.com → Billing</p>
    <div class="row"><label class="small">แสดงเป็น<select id="wCur"><option value="THB"${w.currency === "THB" ? " selected" : ""}>บาท (฿)</option><option value="USD"${w.currency === "USD" ? " selected" : ""}>ดอลลาร์ ($)</option></select></label>
    <label class="small">อัตราแลก (บาท/ดอลลาร์)<input id="wRate" type="number" step="0.1" value="${w.thb_rate}" style="width:90px"></label>
    <label class="small">ราคาต่อรูป (ดอลลาร์)<input id="wPer" type="number" step="0.001" value="${w.per_image_usd}" style="width:90px"></label>
    <button class="btn small" data-act="w-save">บันทึก</button></div>
    <div class="row" style="margin-top:8px"><label class="small">เติมเครดิต<input id="wAmt" type="number" placeholder="จำนวนเงิน" style="width:120px"></label>
    <label class="small">สกุล<select id="wAmtCur"><option value="THB">บาท</option><option value="USD">ดอลลาร์</option></select></label>
    <button class="btn small accent" data-act="w-topup">＋ เติมเครดิต</button></div>
    <div class="row" style="margin-top:8px"><label class="small">ยอดคงเหลือตามหน้า Billing<input id="wSync" type="number" step="0.01" placeholder="เช่น 9.89" style="width:120px"></label>
    <label class="small">สกุล<select id="wSyncCur"><option value="USD">ดอลลาร์</option><option value="THB">บาท</option></select></label>
    <button class="btn small accent" data-act="w-sync">⟳ ตั้งให้ตรงกับ Billing</button><a class="btn small" href="https://platform.openai.com/settings/organization/billing/overview" target="_blank" rel="noopener">เปิดหน้า Billing ↗</a></div>
    <div style="margin:10px 0">${qBar(t.used, w.topup_usd || 1, 12)}</div>
    <div class="small">เติมรวม <b>${wMoney(w.topup_usd)}</b> · ใช้ไปประมาณ <b>${wMoney(t.used)}</b> (${w.images} รูป · ${pct}%) · เหลือประมาณ <b>${wMoney(t.left)}</b> ≈ ${t.imgsLeft} รูป</div>
    <div class="row" style="margin-top:8px"><button class="btn small danger" data-act="w-reset">รีเซ็ตตัวนับ</button></div></div>`;
}
// ---------- คลังเอกสารอ้างอิง (ส่วนตัว) ----------
const REF_COMP = [["สื่อสาร", "ความสามารถในการสื่อสาร"], ["คิด", "ความสามารถในการคิด"], ["แก้ปัญหา", "ความสามารถในการแก้ปัญหา"], ["ทักษะชีวิต", "ความสามารถในการใช้ทักษะชีวิต"], ["เทคโนโลยี", "ความสามารถในการใช้เทคโนโลยี"]];
async function loadRefs() { try { S.refs = must(await sb.from("reference_docs").select("id,title,kind,source_name,data,created_at").order("created_at", { ascending: false })); } catch { S.refs = []; } return S.refs; }
async function refBlock(sec) {
  const refs = S.refs ?? await loadRefs(), d = refs.find((r) => r.kind === "competency" && r.data?.active) ?? refs.find((r) => r.kind === "competency");
  const comps = d?.data?.competencies ?? []; if (!comps.length) return "";
  const key = String(sec?.competencies?.key ?? ""), pick = comps.filter((c) => REF_COMP.some(([k]) => key.includes(k) && String(c.name).includes(k)));
  const use = pick.length ? pick : comps;
  return use.map((c) => `สมรรถนะ: ${c.name}\n` + (c.indicators ?? []).map((i) => `- ตัวชี้วัด ${i.no ?? ""} ${i.text ?? ""}\n` + (i.behaviors ?? []).map((b) => `   • พฤติกรรมบ่งชี้: ${b.text} | ดีเยี่ยม: ${b.l3 ?? "-"} | ดี: ${b.l2 ?? "-"} | ผ่าน: ${b.l1 ?? "-"}`).join("\n")).join("\n")).join("\n\n").slice(0, 9000);
}
async function readCompetencyDoc(file, name, progress) {
  const part = await fileToPart(file), files = [part];
  const list = await callAI(`จากเอกสารที่แนบ (คู่มือประเมินสมรรถนะสำคัญของผู้เรียน) ระบุรายชื่อสมรรถนะทั้งหมดที่เอกสารกำหนด และตัวชี้วัดของแต่ละสมรรถนะ
ตอบเป็น JSON: {"competencies":[{"name":"ความสามารถในการสื่อสาร","indicators":[{"no":"1","text":"ข้อความตัวชี้วัด"}]}]} คัดลอกข้อความตามเอกสารให้ตรง ภาษาไทยสะกดถูกต้อง`, { files });
  const comps = (list.competencies ?? []).filter((c) => c?.name); if (!comps.length) throw new Error("อ่านรายชื่อสมรรถนะจากเอกสารไม่ได้ ลองไฟล์อื่น");
  const out = [];
  for (let k = 0; k < comps.length; k++) {
    progress?.(`กำลังอ่านสมรรถนะ ${k + 1}/${comps.length}: ${comps[k].name}`);
    try {
      const r = await callAI(`จากเอกสารที่แนบ ให้ถอด "เกณฑ์การประเมินคุณภาพ (Rubric)" ของสมรรถนะ "${comps[k].name}" ทุกตัวชี้วัด โดยแต่ละตัวชี้วัดมีพฤติกรรมบ่งชี้ และคำอธิบายระดับคุณภาพ ดีเยี่ยม(3) ดี(2) พอใช้/ผ่าน(1) ปรับปรุง(0)
ตอบเป็น JSON: {"indicators":[{"no":"1","text":"ข้อความตัวชี้วัด","behaviors":[{"text":"พฤติกรรมบ่งชี้","l3":"คำอธิบายระดับดีเยี่ยม","l2":"ระดับดี","l1":"ระดับผ่าน","l0":"ระดับปรับปรุง"}]}]} คัดลอกถ้อยคำตามเอกสารให้ตรง ห้ามแต่งเอง ถ้าตารางอ่านไม่ชัดให้เว้นช่องนั้นเป็น ""`, { files });
      out.push({ name: comps[k].name, indicators: (r.indicators ?? []).length ? r.indicators : comps[k].indicators ?? [] });
    } catch (e) { out.push({ name: comps[k].name, indicators: comps[k].indicators ?? [], error: String(e.message ?? e).slice(0, 80) }); }
  }
  return { competencies: out };
}
function refCard() {
  const refs = S.refs && S.refs.filter((x) => x.kind !== "roster" && x.kind !== "plan_template" && x.kind !== "textbook");
  return `<div class="card"><h3>📚 คลังเอกสารอ้างอิง (ส่วนตัว)</h3>
    <p class="muted small">อัปโหลดคู่มือประเมินสมรรถนะ (PDF) ให้ AI อ่านครั้งเดียว ระบบเก็บไว้ในบัญชีของคุณเท่านั้น แล้วใช้เป็นฐานเมื่อกด "AI เขียนเกณฑ์" ของแบบประเมินสมรรถนะผู้เรียน (ใช้เวลาประมาณ 1-3 นาที)</p>
    <div class="grid"><label>ชื่อเอกสาร<input id="refTitle" placeholder="เช่น คู่มือประเมินสมรรถนะ ป.6 (สทศ.)"></label><label>ไฟล์ PDF (ไม่เกิน 15MB)<input id="refFile" type="file" accept="application/pdf"></label></div>
    <div class="row" style="margin:8px 0"><button class="btn accent" data-act="ref-add">📥 อ่านและบันทึกเอกสาร</button></div>
    <div class="list">${refs ? refs.map((r) => { const cs = r.data?.competencies ?? [], nb = cs.reduce((a, c) => a + (c.indicators ?? []).reduce((x, i) => x + (i.behaviors ?? []).length, 0), 0), bad = cs.filter((c) => c.error).length;
      return `<div class="item"><div><div class="t">${esc(r.title)} ${r.data?.active ? '<span class="pill ok">ใช้อยู่</span>' : ""}${bad ? `<span class="pill warn">อ่านไม่ครบ ${bad} สมรรถนะ</span>` : ""}</div><div class="small muted">${cs.length} สมรรถนะ · ${nb} พฤติกรรมบ่งชี้ · ${esc(r.source_name ?? "")}</div></div><div class="row">${r.data?.active ? "" : `<button class="btn small primary" data-act="ref-use" data-id="${r.id}">ใช้เล่มนี้</button>`}<button class="btn small danger" data-act="ref-del" data-id="${r.id}">ลบ</button></div></div>`; }).join("") || '<div class="muted">ยังไม่มีเอกสาร</div>' : '<div class="muted">กำลังโหลด...</div>'}</div></div>`;
}
function render7() {
  const st = S.settings ?? {};
  $("#t7").innerHTML = `
  <div class="card accent"><h2>⚙ ตั้งค่า</h2>
    <div class="grid">
      <label>ชื่อโรงเรียน<input id="sSchool" value="${esc(st.school_name ?? "")}"></label>
      <label>ชื่อครูผู้สอน<input id="sTeacher" value="${esc(st.teacher_name ?? "")}"></label>
      <label>ตำแหน่งครูผู้สอน<input id="sTeacherT" placeholder="ครูผู้สอน" value="${esc(st.teacher_title ?? "")}"><span class="muted small">หมายเหตุ: ถ้าไม่กรอก ระบบจะแสดงว่า "ครูผู้สอน"</span></label>
      <label>ชื่อรองผู้อำนวยการ<input id="sDeputy" value="${esc(st.deputy_name ?? "")}"></label>
      <label>ตำแหน่งรองผู้อำนวยการ<input id="sDeputyT" placeholder="รองผู้อำนวยการ" value="${esc(st.deputy_title ?? "")}"><span class="muted small">ถ้าไม่กรอก จะแสดงว่า "รองผู้อำนวยการ"</span></label>
      <label style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" id="sShowDeputy" ${st.show_deputy === false ? "" : "checked"} style="width:auto"> แสดงช่องความเห็นรองผู้อำนวยการในแผน <span class="muted small">(ปิดเมื่อไม่มีรองผู้อำนวยการ)</span></label>
      <label style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" id="sShowDirector" ${st.show_director === false ? "" : "checked"} style="width:auto"> แสดงช่องความเห็นผู้อำนวยการในแผน <span class="muted small">(ปิดเมื่อไม่ต้องการช่องลงชื่อผู้อำนวยการ)</span></label>
      <label>ชื่อผู้อำนวยการ<input id="sDirector" value="${esc(st.director_name ?? "")}"></label>
      <label>ตำแหน่งผู้อำนวยการ<input id="sDirectorT" placeholder="ผู้อำนวยการ" value="${esc(st.director_title ?? "")}"><span class="muted small">ถ้าไม่กรอก จะแสดงว่า "ผู้อำนวยการ"</span></label>
      <label>ปีการศึกษา<input id="sYear" value="${esc(st.academic_year ?? "")}" placeholder="เช่น 2569"></label>
      <label>โมเดล Gemini<select id="sModel">${modelOptions(S.models ?? PRESET_MODELS, st.ai_model ?? "gemini-2.5-flash")}</select></label>
    </div>
    <div class="row" style="margin-top:10px"><button class="btn primary" data-act="s-save">บันทึกการตั้งค่า</button><button class="btn" data-act="s-models">ดึงรายชื่อโมเดลจากคีย์</button></div>
  </div>
  <div class="card"><h3>Google API Key (Gemini)</h3>
    <p class="muted small">หลอดโควตาเป็นการนับเองจากจำนวนครั้งที่ระบบเรียก AI วันนี้ (Google ไม่บอกโควตาที่เหลือ) ปรับตัวเลขเพดานให้ตรงกับของคีย์คุณได้ รีเซ็ตเที่ยงคืนเวลาแปซิฟิก เขียว = เหลือเยอะ แดง = ใกล้เต็ม</p><p class="muted small">วางได้หลายอัน ระบบใช้ตามลำดับ ถ้าอันแรกหมดโควตาจะข้ามไปอันถัดไปเองและพักอันนั้นไว้ คีย์เก็บในฐานข้อมูลของคุณและถูกใช้ผ่านฟังก์ชันฝั่งเซิร์ฟเวอร์เท่านั้น</p>
    <div class="grid"><label>ชื่อเรียก<input id="kLabel" placeholder="เช่น คีย์ 1"></label><label>API Key<input id="kVal" type="password" placeholder="AIza..." autocomplete="off"></label></div>
    <div class="row" style="margin:10px 0"><button class="btn accent" data-act="k-add">+ เพิ่มคีย์</button><button class="btn" data-act="k-check-all">ตรวจคีย์จริงทั้งหมด</button></div>
    <div class="list">${S.keys.map((k, i) => {
      const cooling = k.exhausted_until && new Date(k.exhausted_until) > new Date();
      const pill = !k.enabled ? '<span class="pill bad">ปิดอยู่</span>' : cooling ? `<span class="pill warn">โควตาหมด ถึง ${new Date(k.exhausted_until).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" })}</span>` : '<span class="pill ok">พร้อมใช้</span>';
      return `<div class="item"><div><div class="t">${i + 1}. ${esc(k.label)} ${pill}</div><div style="min-width:220px;margin:4px 0">${qBar(keyUsed(k), k.daily_limit ?? 250, 12)}<div class="small">ใช้วันนี้ ${keyUsed(k)} / <input type="number" data-klim="${k.id}" value="${k.daily_limit ?? 250}" style="width:80px;display:inline-block;padding:2px 6px"> ครั้ง</div></div><div class="small" data-kres="${k.id}">${KRES[k.id] ?? ""}</div><div class="muted small">${esc(k.last_error ?? "")}${k.last_used_at ? " · ใช้ล่าสุด " + new Date(k.last_used_at).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" }) : ""}</div></div>
      <div class="row"><button class="btn small primary" data-act="k-check" data-id="${k.id}">ตรวจ</button><button class="btn small" data-act="k-up" data-id="${k.id}">↑</button><button class="btn small" data-act="k-down" data-id="${k.id}">↓</button><button class="btn small" data-act="k-toggle" data-id="${k.id}">${k.enabled ? "ปิด" : "เปิด"}</button><button class="btn small" data-act="k-reset" data-id="${k.id}">ล้างสถานะ</button><button class="btn small danger" data-act="k-del" data-id="${k.id}">ลบ</button></div></div>`;
    }).join("") || '<div class="muted">ยังไม่มีคีย์</div>'}</div>
  </div>
  ${walletCard()}
  ${refCard()}
  ${rosterCard()}
  <div class="card"><h3>สำรอง / กู้คืนข้อมูล</h3>
    <p class="muted small">ดาวน์โหลดโครงสร้าง หน่วย และแผนทั้งหมดเป็นไฟล์ .json เก็บไว้ (ไม่รวม API Key) และนำกลับเข้ามาได้ทุกเครื่อง</p>
    <div class="row"><button class="btn" data-act="bk-export">⬇ สำรองข้อมูล</button><label class="btn" style="cursor:pointer">⬆ กู้คืนจากไฟล์<input id="bkFile" type="file" accept=".json,application/json" style="display:none"></label></div>
  </div>`;
  if (!S.refs) loadRefs().then(() => { if ($("#t7")?.classList.contains("active")) render7(); });
}

// =====================================================================
// actions (event delegation)
// =====================================================================
const KRES = {};
async function checkKey(id) {
  const { data: { session } } = await sb.auth.getSession();
  const res = await fetch(`${SUPABASE_URL}/functions/v1/key-check`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}`, apikey: SUPABASE_KEY }, body: JSON.stringify({ id }) });
  const o = await res.json().catch(() => ({}));
  const good = o.state === "ok", warn = o.state === "minute";
  KRES[id] = `<span style="color:${good ? "#2e7d32" : warn ? "var(--warn)" : "var(--red)"}"><b>${good ? "✓" : warn ? "!" : "✗"} ${esc(o.message || o.error || "ตรวจไม่สำเร็จ")}</b> <span class="muted">(${new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })})</span></span>`;
}
const actions = {
  "t5-act": (b) => busy(b, async () => {
    collectPlan(); const c = S.course, all = await courseIndicators(), sec = S.plan.sections, idx = Number(String(b.dataset.path).split(".")[1]);
    const cur = String(sec.process?.[idx] ?? "").replace(/\s+$/, ""), nextNo = (cur.match(/^\s*\d+[.)]/gm) ?? []).length + 1;
    const others = (sec.process ?? []).map((t, k) => k === idx || !String(t).trim() ? "" : `${PROCESS_STEPS[k]}:\n${String(t).slice(0, 500)}`).filter(Boolean).join("\n");
    const out = await callAI(promptActivity({ subject: subjName(c.subject_id), grade: c.grade, unit: S.unit, plan: S.plan, stepName: b.dataset.label, current: cur, nextNo, others, indicators: all.filter((i) => S.plan.indicator_codes.includes(i.code)) }));
    const add = (Array.isArray(out.text) ? out.text.join("\n") : String(out.text ?? "")).trim(); if (!add) throw new Error("AI ตอบไม่ครบ ลองใหม่");
    const t = document.querySelector(`[data-p="${b.dataset.path}"]`); const nv = (cur ? cur + "\n" : "") + add; if (t) t.value = nv; setPath(sec, b.dataset.path, nv);
    await savePlan(); toast(`เพิ่มกิจกรรมข้อ ${nextNo} แล้ว`, "ok"); if (t) { t.focus(); t.scrollTop = t.scrollHeight; }
  }),
  "mfig-all": (b) => busy(b, async () => {
    if ($("#pTitle")) collectPlan(); const sec = S.plan.sections;
    const out = await callAI(promptMathFigs({ title: S.plan.title, steps: sec.process ?? [] }));
    const arr = Array.isArray(out.figures) ? out.figures : []; sec.mfigs = Array.from({ length: 5 }, (_, i) => cleanFigs(Array.isArray(arr[i]) ? arr[i] : []));
    const n = sec.mfigs.flat().length; await savePlan();
    if (S.tab === "t6") await render6(); else renderPlanEditor();
    toast(n ? `วาดรูปคณิตแล้ว ${n} รูป` : "AI เห็นว่าแผนนี้ไม่ต้องใช้รูป ลองกดวาดทีละขั้นที่ข้อ 9", n ? "ok" : undefined);
  }),
  "t5-bookpic": (b) => busy(b, async () => { await openBookPicker(Number(b.dataset.i), Number(b.dataset.pg) || 0); }),
  "t5-mfig-del": async (b) => { collectPlan(); S.plan.sections.mfigs?.[Number(b.dataset.i)]?.splice(Number(b.dataset.k), 1); await savePlan(); renderPlanEditor(); },
  "t5-mfig-ai": (b) => busy(b, async () => {
    collectPlan(); const sec = S.plan.sections, i = Number(b.dataset.i);
    const out = await callAI(promptMathFigs({ title: S.plan.title, steps: (sec.process ?? []).map((t, k) => (k === i ? t : "")) }));
    const arr = Array.isArray(out.figures?.[i]) ? out.figures[i] : []; const f = cleanFigs(arr);
    (sec.mfigs ??= [])[i] = f; await savePlan(); renderPlanEditor(); toast(f.length ? `วาดรูปขั้นที่ ${i + 1} แล้ว ${f.length} รูป` : "ขั้นนี้ AI เห็นว่าไม่ต้องใช้รูป", f.length ? "ok" : undefined);
  }),
  "t5-simg-del": async (b) => { collectPlan(); S.plan.sections.step_imgs?.[Number(b.dataset.i)]?.splice(Number(b.dataset.k), 1); await savePlan(); renderPlanEditor(); },
  "t5-diag-add": async (b) => { collectPlan(); const i = Number(b.dataset.i); (S.plan.sections.diagrams ??= [])[i] = cleanSpec({}); await savePlan(); renderPlanEditor(); },
  "t5-diag-del": async (b) => { collectPlan(); S.plan.sections.diagrams[Number(b.dataset.i)] = null; await savePlan(); renderPlanEditor(); },
  "t5-diag-all": (b) => busy(b, async () => { await drawDiagrams([0, 1, 2, 3, 4]); }),
  "t5-diag-ai": (b) => busy(b, async () => { await drawDiagrams([Number(b.dataset.i)]); }),
  "t4-chk-sel": (b) => busy(b, async () => {
    collectPlan(); const k = b.dataset.k, sec = S.plan.sections, all = k === "traits" ? TRAITS : [...R3, ...C8];
    const out = await callAI(promptCheckSel(S.plan, k)), sel = (Array.isArray(out.selected) ? out.selected : []).map(String).filter((t) => all.includes(t));
    if (!sel.length) throw new Error("AI ตอบไม่ตรงรายการ ลองใหม่");
    const cur = k === "traits" ? (sec.traits ?? []) : [...(sec.focus?.r3 ?? []), ...(sec.focus?.c8 ?? [])];
    S.chkSel = { k, sel };
    const row = (t) => { const a = cur.includes(t), r = sel.includes(t); return (a || r) ? `<tr style="background:${a && r ? "var(--panel2)" : r ? "#e6f7ee" : "var(--redbg)"}"><td>${esc(t)}</td><td>${a ? "✔" : ""}</td><td>${r ? "✔" : ""}</td><td class="small">${esc(out.reasons?.[t] ?? (a && !r ? "ไม่เห็นในกิจกรรมของแผนนี้" : ""))}</td></tr>` : ""; };
    openModal(`<h3>ผลตรวจ ${k === "traits" ? "ข้อ 5 คุณลักษณะอันพึงประสงค์" : "ข้อ 8 จุดเน้น 3Rs 8Cs"}</h3><p>${esc(out.summary ?? "")}</p>
      <div class="tablewrap"><table><tr><th>รายการ</th><th>ครูติ๊ก</th><th>AI แนะนำ</th><th>เหตุผล</th></tr>${all.map(row).join("")}</table></div>
      <p class="small muted">เขียว = ควรเพิ่ม · แดง = ไม่เห็นในกิจกรรม ควรเอาออก</p>
      <div class="row"><button class="btn primary" data-act="t4-chk-apply">ใช้ตามที่ AI แนะนำ</button><button class="btn" data-act="close-modal">ปิด</button></div>`);
  }),
  "t4-chk-apply": async () => {
    const c = S.chkSel; if (!c || !S.plan) return; const sec = S.plan.sections;
    if (c.k === "traits") sec.traits = c.sel; else sec.focus = { ...(sec.focus ?? {}), r3: c.sel.filter((t) => R3.includes(t)), c8: c.sel.filter((t) => C8.includes(t)) };
    syncTraitRubric(sec); closeModal(); await savePlan(); renderPlanEditor(); toast(c.k === "traits" ? "ปรับข้อ 5 แล้ว (แบบประเมินข้อ 17 ปรับตาม)" : "ปรับข้อ 8 แล้ว", "ok");
  },
  "t4-rub-ai": (b) => busy(b, async () => {
    collectPlan(); const c = S.course, all = await courseIndicators(), sec = S.plan.sections, which = b.dataset.i === "all" ? sec.assessment.map((_, k) => k).filter((k) => !isTraitItem(sec, k) && !(sec.k_ws && k === kIndex(sec))) : [Number(b.dataset.i)];
    const out = await callAI(promptRubric({ subject: subjName(c.subject_id), grade: c.grade, unit: S.unit, plan: S.plan, indicators: all.filter((i) => S.plan.indicator_codes.includes(i.code)), assessment: sec.assessment, which, reference: which.some((k) => /สมรรถนะ/.test(rubName(sec, k))) ? await refBlock(sec) : "" }));
    if (!Array.isArray(out.rubrics) || !out.rubrics.length) throw new Error("AI ตอบไม่ครบ ลองใหม่");
    sec.rubric ??= []; let n = 0;
    out.rubrics.forEach((r) => { const k = Number(r.index); if (!which.includes(k)) return;
      const raw = (Array.isArray(r.items) ? r.items : []).slice(0, k === kIndex(sec) ? 4 : 99); // ด้าน K ไม่เกิน 4 หัวข้อ
      const rn = (t, j) => `${k + 1}.${j + 1} ${String(t).replace(/^\s*\d+(\.\d+)*[.)]?\s*/, "")}`;
      const its = raw.map((x) => stripQA(String(typeof x === "object" && x ? x.item ?? "" : x ?? "")).trim()).filter(Boolean).map(rn);
      const levels = raw.filter((x) => x && typeof x === "object" && x.item).map((x, j) => ({ item: rn(stripQA(String(x.item)).trim(), j), l3: String(x.l3 ?? "").trim(), l2: String(x.l2 ?? "").trim(), l1: String(x.l1 ?? "").trim(), l0: String(x.l0 ?? "").trim() })), four = /สมรรถนะ/.test(rubName(sec, k));
      if (its.length) { sec.rubric[k] = rubricFormBody({ title: rubHeading(sec, k), levels, rows: its, four, kind: /\(K\)/.test(rubName(sec, k)) ? "K" : /\(P\)/.test(rubName(sec, k)) ? "P" : "A" }); n++; }
      else if (r.table) { sec.rubric[k] = stripQA(Array.isArray(r.table) ? r.table.join("\n") : r.table); n++; } });
    if (!n) throw new Error("AI ตอบไม่ตรงรายการ ลองใหม่"); await savePlan(); renderPlanEditor(); toast(`AI เขียนเกณฑ์ ${n} รายการแล้ว ตรวจแล้วกด "แนบต่อท้ายไฟล์ Word"`, "ok");
  }),
  "t4-cs-del": async (b) => {
    collectPlan(); const sec = S.plan.sections, i = Number(b.dataset.i), c = sec.custom?.[i]; if (!c || !confirm(`ลบหัวข้อ "${c.title}" ?`)) return;
    sec.custom.splice(i, 1); sec.order = (sec.order ?? []).filter((x) => x !== "c" + c.id); S.ptab = { id: S.plan.id, n: 1 }; await savePlan(); renderPlanEditor(); toast("ลบหัวข้อแล้ว", "ok");
  },
  "t4-tab-mv": async (b) => {
    collectPlan(); const sec = S.plan.sections, n = S.ptab?.id === S.plan.id ? S.ptab.n : 0, d = Number(b.dataset.d);
    if (!(n >= 1 && n <= 12) && n < 201) { toast("เลือกแท็บข้อ 1–12 หรือหัวข้อที่เพิ่มก่อน แล้วกดย้าย", "err"); return; }
    const id = n >= 200 ? "c" + (n - 200) : n, lay = secLayout(sec), c = typeof id === "string" ? sec.custom.find((x) => "c" + x.id === id) : null, inTail = lay.tail.includes(id), L = inTail ? lay.tail : lay.zone, f = L.indexOf(id), t = f + d;
    if (t >= 0 && t < L.length) { [L[f], L[t]] = [L[t], L[f]]; }
    else if (c && !inTail && d > 0) { c.end = true; L.splice(f, 1); lay.tail.unshift(id); }       // ขวาสุดของกลุ่มบน → ข้ามไปท้ายเอกสาร
    else if (c && inTail && d < 0) { c.end = false; L.splice(f, 1); lay.zone.push(id); }          // ซ้ายสุดของท้ายเอกสาร → กลับขึ้นมา
    else return;
    sec.order = [...lay.zone, ...lay.tail]; await savePlan(); renderPlanEditor();
  },
  "t4-cs-add": () => {
    collectPlan(); openModal(`<h3>＋ เพิ่มหัวข้อใหม่</h3><label>ชื่อหัวข้อ<input id="csT" placeholder="เช่น ใบความรู้กติกาตะกร้อ"></label>
      <p class="small muted">สร้างเป็นหน้าเปล่าก่อน แล้วเลือกสิ่งที่จะใส่ (ข้อความ รายการ ตาราง รูป เส้นประให้เขียน) ในหน้าหัวข้อนั้น</p>
      <div class="row"><button class="btn primary" data-act="t4-cs-make">สร้างหัวข้อ</button><button class="btn" data-act="close-modal">ยกเลิก</button></div>`);
  },
  "t4-cs-make": async () => {
    const title = ($("#csT").value ?? "").trim(); if (!title) { toast("พิมพ์ชื่อหัวข้อก่อน", "err"); return; }
    const sec = S.plan.sections; sec.custom ??= []; const id = Math.max(0, ...sec.custom.map((c) => c.id)) + 1; let l0 = secLayout(sec); sec.order = [...l0.zone, ...l0.tail];
    sec.custom.push({ id, title, blocks: [] }); l0 = secLayout(sec); sec.order = [...l0.zone, ...l0.tail];
    closeModal(); S.ptab = { id: S.plan.id, n: 200 + id }; await savePlan(); renderPlanEditor(); toast("เพิ่มหัวข้อแล้ว (หน้าเปล่า) กดเลือกสิ่งที่ต้องการใส่ได้เลย", "ok");
  },
  "t4-cs-blk": async (b) => { collectPlan(); const c = S.plan.sections.custom[Number(b.dataset.i)]; customBlocks(c).push(newBlock(b.dataset.k)); S.ptab = { id: S.plan.id, n: 200 + c.id }; await savePlan(); renderPlanEditor(); },
  "t4-cs-imgai": (b) => busy(b, async () => {
    collectPlan(); const c = S.plan.sections.custom[Number(b.dataset.i)], bl = customBlocks(c)[Number(b.dataset.j)];
    if (!customBlocks(c).some((x) => ["text", "list", "table"].includes(x.k) && (String(x.v ?? '').trim() || (x.rows ?? []).flat().some((v) => String(v ?? '').trim())))) throw new Error("ยังไม่มีเนื้อหาให้สร้างรูป พิมพ์เนื้อหาในช่องข้อความ/รายการ/ตารางของหัวข้อนี้ก่อน");
    const out = await callAI(promptCustomImage(S.plan, c, bl)), t = String(out.prompt ?? "").trim(); if (!t) throw new Error("AI ตอบไม่ครบ ลองใหม่");
    bl.prompt = t; S.ptab = { id: S.plan.id, n: 200 + c.id }; await savePlan(); renderPlanEditor(); toast("AI เขียนคำสั่งสร้างรูปแล้ว ตรวจ แล้วกด 🖼 สร้างรูปด้วย ChatGPT", "ok");
  }),
  "t4-cs-imggpt": (b) => busy(b, async () => {
    collectPlan(); const c = S.plan.sections.custom[Number(b.dataset.i)], bl = customBlocks(c)[Number(b.dataset.j)]; if (!String(bl.prompt ?? '').trim()) throw new Error("ยังไม่มีคำสั่งสร้างรูป กด ✨ ให้ AI เขียนก่อน");
    if (!confirm("สร้างรูป 1 รูปด้วย ChatGPT จะใช้เครดิต OpenAI ของคุณ (ใช้เวลา 30-90 วินาที ห้ามปิดหน้าเว็บ) ดำเนินการต่อ?")) return;
    toast("ChatGPT กำลังวาดรูป...");
    const suffix = bl.style === "kn" ? "\nSTYLE: colorful, friendly kid-style infographic page, A4 portrait, large clear Thai text, plenty of white space, prints well." : "\nSTYLE (ใบงานลายเส้น): BLACK-AND-WHITE LINE ART ONLY. Pure white background, clean black outlines, NO colour fills, NO gradients, NO shading, NO grey areas, simple black line border, cute simple outline illustrations (coloring-book style), prints well on a black-and-white printer.";
    const img = await callOpenAIImage(String(bl.prompt).trim() + suffix);
    (bl.images ??= []).push(await imgToData(new File([b64Blob(img)], "cs.png", { type: "image/png" }), 1800));
    customBlocks(c).forEach((x) => { if (["text", "list", "table"].includes(x.k)) x.hide = true; }); // รูปสรุปเนื้อหาแล้ว → ซ่อนข้อความเดิมในเอกสาร (ติ๊กแสดงกลับได้)
    S.ptab = { id: S.plan.id, n: 200 + c.id }; await savePlan(); renderPlanEditor(); toast("✔ สร้างรูปแล้ว ใส่ในหัวข้อนี้ และซ่อนข้อความด้านบนในเอกสารให้แล้ว (ติ๊กที่ข้อความเพื่อแสดงกลับได้) ตรวจคำสะกดก่อนใช้", "ok");
  }),
  "t4-cs-prev": (b) => busy(b, async () => {
    collectPlan(); const c = S.plan.sections.custom[Number(b.dataset.i)]; if (!c) return;
    const { planPreviewHtml } = await import("./preview.js"), ctx = await exportCtx(), html = await planPreviewHtml({ ...ctx, onlyCustom: c.id }, S.plan), tail = secLayout(S.plan.sections).tail.includes("c" + c.id);
    openModal(`<h3>👁 พรีวิว: ${esc(c.title)}</h3><div class="small muted">${tail ? "หัวข้อนี้อยู่ท้ายเอกสาร (ขึ้นหน้าใหม่ หลังเอกสารแนบ)" : "หัวข้อนี้อยู่ในตัวแผน ตามลำดับแท็บ"} · หน้าตาใน Word/PDF ใกล้เคียงนี้</div>
      <div class="pg" style="max-height:65vh;overflow:auto;background:#fff;border:1px solid var(--line);padding:12px;margin:8px 0">${html}</div><div class="row"><button class="btn" data-act="close-modal">ปิด</button></div>`);
  }),
  "t4-cs-toggle": async (b) => { collectPlan(); const c = S.plan.sections.custom[Number(b.dataset.i)]; c.off = !c.off; S.ptab = { id: S.plan.id, n: 200 + c.id }; await savePlan(); renderPlanEditor(); toast(c.off ? "ไม่แทรกหัวข้อนี้ใน Word/PDF แล้ว" : "แทรกหัวข้อนี้ใน Word/PDF แล้ว", "ok"); },
  "t4-cs-bdel": async (b) => { collectPlan(); const c = S.plan.sections.custom[Number(b.dataset.i)]; if (!confirm("ลบส่วนนี้?")) return; customBlocks(c).splice(Number(b.dataset.j), 1); S.ptab = { id: S.plan.id, n: 200 + c.id }; await savePlan(); renderPlanEditor(); },
  "t4-cs-bmv": async (b) => { collectPlan(); const c = S.plan.sections.custom[Number(b.dataset.i)], a = customBlocks(c), j = Number(b.dataset.j), t = j + Number(b.dataset.d); if (t < 0 || t >= a.length) return; [a[j], a[t]] = [a[t], a[j]]; S.ptab = { id: S.plan.id, n: 200 + c.id }; await savePlan(); renderPlanEditor(); },
  "t4-cs-tbl": async (b) => {
    collectPlan(); const c = S.plan.sections.custom[Number(b.dataset.i)], t = customBlocks(c)[Number(b.dataset.j)], o = b.dataset.o, nc = (t.cols ?? []).length;
    if (o === "addrow") t.rows.push(Array(nc).fill("")); else if (o === "delrow") t.rows.splice(Number(b.dataset.q), 1); else if (o === "addcol") { t.cols.push(""); t.rows.forEach((r) => r.push("")); } else if (o === "delcol" && nc > 1) { t.cols.pop(); t.rows.forEach((r) => r.pop()); }
    S.ptab = { id: S.plan.id, n: 200 + c.id }; await savePlan(); renderPlanEditor();
  },
  "t4-cs-imgdel": async (b) => { collectPlan(); const c = S.plan.sections.custom[Number(b.dataset.i)]; customBlocks(c)[Number(b.dataset.j)].images.splice(Number(b.dataset.k), 1); S.ptab = { id: S.plan.id, n: 200 + c.id }; await savePlan(); renderPlanEditor(); },
  "t4-cs-ai": (b) => busy(b, async () => {
    collectPlan(); const sec = S.plan.sections, c = sec.custom?.[Number(b.dataset.i)], bl = c && customBlocks(c)[Number(b.dataset.j)]; if (!bl) return;
    const out = await callAI(promptCustom(S.plan, c, bl)), t = Array.isArray(out.body) ? out.body.join("\n") : String(out.body ?? "").trim();
    if (!t) throw new Error("AI ตอบไม่ครบ ลองใหม่"); bl.v = t; S.ptab = { id: S.plan.id, n: 200 + c.id }; await savePlan(); renderPlanEditor(); toast("AI เขียนให้แล้ว (ตรวจก่อนใช้จริง)", "ok");
  }),
  "t4-ord-all": async () => {
    collectPlan(); const sec = S.plan.sections, ps = S.plans.filter((x) => x.unit_id === S.plan.unit_id && x.id !== S.plan.id);
    if (!ps.length || !confirm(`ใช้ลำดับหัวข้อนี้กับอีก ${ps.length} แผนในหน่วยนี้?`)) return;
    await savePlan(); const ord = secOrder(sec).filter((x) => typeof x === "number");
    for (const x of ps) { const o = secOrder({ ...(x.sections ?? {}), order: ord }); await updatePlanRow(x.id, { sections: { ...(x.sections ?? {}), order: o } }); }
    await loadPlans(); toast(`ใช้ลำดับนี้กับ ${ps.length} แผนแล้ว`, "ok");
  },
  "t4-hide": async (b) => {
    collectPlan(); const sec = S.plan.sections, n = Number(b.dataset.n); sec.hide = { ...(sec.hide ?? {}), [n]: !sec.hide?.[n] };
    await savePlan(); renderPlanEditor(); toast(sec.hide[n] ? `ซ่อนข้อ ${n} จากไฟล์ Word แล้ว ข้อถัดไปเลื่อนเลขขึ้นมา (ข้อมูลยังอยู่ครบ)` : `ใส่ข้อ ${n} กลับในไฟล์ Word แล้ว`, "ok");
  },
  "t4-rub-del": async (b) => {
    collectPlan(); const sec = S.plan.sections, i = Number(b.dataset.i), title = rubTitle(sec, i);
    if (!confirm(`ลบเกณฑ์ "${rubName(sec, i)}" (รวมถึงที่แนบท้ายไฟล์ Word)?`)) return;
    sec.rubric[i] = ""; sec.attachments = (sec.attachments ?? []).filter((a) => a.title !== title); await savePlan(); renderPlanEditor(); toast("ลบเกณฑ์แล้ว", "ok");
  },
  "t4-tpick-clear": async () => { collectPlan(); S.plan.sections.trait_pick = []; await tpickApply(); },
  "t4-trait-form": (b) => busy(b, async () => {
    collectPlan(); const sec = S.plan.sections, i = (sec.assessment ?? []).findIndex((_, k) => isTraitItem(sec, k));
    if (i < 0) throw new Error("ไม่พบรายการคุณลักษณะในตารางข้อ 12"); const body = traitFormBody(sec.traits, rubHeading(sec, i), traitPick(sec));
    if (!body) throw new Error("ยังไม่ได้เลือกคุณลักษณะในข้อ 5 ติ๊กเลือกก่อน");
    sec.rubric ??= []; sec.rubric[i] = body; await savePlan(); renderPlanEditor(); toast("สร้างแบบประเมินคุณลักษณะแล้ว ตรวจแล้วกด แนบต่อท้ายไฟล์ Word", "ok");
  }),
  "t4-rub-att": (b) => busy(b, async () => {
    collectPlan(); const sec = S.plan.sections; sec.attachments ??= [];
    const which = b.dataset.i === "all" ? sec.assessment.map((_, k) => k).filter((k) => String(sec.rubric?.[k] ?? "").trim()) : [Number(b.dataset.i)];
    if (!which.length || !which.every((i) => String(sec.rubric?.[i] ?? "").trim())) throw new Error(b.dataset.i === "all" ? "ยังไม่มีเกณฑ์ที่เขียนไว้เลย กด AI เขียนทุกรายการก่อน" : "ยังไม่มีเกณฑ์ในข้อนี้ กด AI เขียนเกณฑ์ก่อน");
    for (const i of which) { const title = rubTitle(sec, i), body2 = rubEnsureHead(sec, i, String(sec.rubric[i]).trim()), ex = sec.attachments.find((a) => a.title === title);
      if (ex) { ex.body = body2; ex.images = ex.images ?? []; ex.compact = true; } else sec.attachments.push({ title, body: body2, compact: true }); }
    await savePlan(); renderPlanEditor(); toast(which.length > 1 ? `แนบเกณฑ์ ${which.length} รายการต่อท้ายไฟล์ Word แล้ว` : "แนบเกณฑ์ต่อท้ายไฟล์ Word แล้ว (ดูที่ข้อ 13 และพรีวิว)", "ok");
  }),
  "t4-media-kit": (b) => busy(b, async () => {
    collectPlan(); const c = S.course, all = await courseIndicators(), media = S.plan.sections.media;
    if (!String(media ?? "").trim()) throw new Error("ช่องสื่อการเรียนการสอนยังว่าง ใส่รายการสื่อก่อน หรือกด AI เขียนหัวข้อนี้ใหม่");
    const out = await callAI(promptMediaKit({ subject: subjName(c.subject_id), grade: c.grade, unit: S.unit, plan: S.plan, indicators: all.filter((i) => S.plan.indicator_codes.includes(i.code)), media }));
    if (!Array.isArray(out.items) || !out.items.length) throw new Error("AI ตอบไม่ครบ ลองใหม่");
    S.plan.sections.media_kit = out.items.map((x) => ({ name: String(x.name ?? ""), type: String(x.type ?? "อื่นๆ"), content: stripQA(x.content ?? ""), prompt: String(x.prompt ?? "") }));
    await savePlan(); renderPlanEditor(); toast("เตรียมคำสั่งสร้างสื่อแล้ว ดูที่ข้อสุดท้าย (พร้อมสร้างสื่อการสอน)", "ok");
  }),
  "t4-media-att": (b) => busy(b, async () => {
    collectPlan(); const k = S.plan.sections.media_kit[Number(b.dataset.i)];
    S.plan.sections.attachments.push({ title: k.name, body: k.content });
    await savePlan(); renderPlanEditor(); toast("เพิ่มเป็นเอกสารแนบแล้ว", "ok");
  }),
  "t1-attach": (b) => busy(b, async () => {
    const files = [...($("#t1file")?.files ?? [])]; if (!files.length) throw new Error("เลือกไฟล์ก่อน");
    const TH = "๐๑๒๓๔๕๖๗๘๙", dg = (x) => String(x ?? "").replace(/[๐-๙]/g, (d) => TH.indexOf(d));
    const stds = new Map(), inds = new Map(); let text = "", notes = [], n = 0;
    for (const f of files) {
      if (/\.docx$/i.test(f.name)) { text += "\n" + bodyText(await docxBody(f)); continue; }
      if (/\.txt$/i.test(f.name)) { text += "\n" + await f.text(); continue; }
      toast(`AI กำลังอ่านไฟล์ ${++n}: ${f.name} (ไฟล์ใหญ่ใช้เวลาสักครู่)`); const part = await fileToPart(f);
      const o = await callAI(`อ่านเอกสารหลักสูตรที่แนบ แล้วคัดลอก "มาตรฐานการเรียนรู้" และ "ตัวชี้วัด" ของ กลุ่มสาระ${subjName(T1.subject)} เฉพาะชั้นประถมศึกษาปีที่ ${T1.grade} (รหัสลงท้าย ป.${T1.grade}/n) ตามถ้อยคำในเอกสารทุกตัวอักษร ห้ามสรุป ห้ามแต่งเพิ่ม
ตอบ JSON: {"found":true,"standards":[{"code":"ต 1.1","strand_no":1,"strand_name":"ชื่อสาระ","description":"ข้อความมาตรฐาน"}],"indicators":[{"standard_code":"ต 1.1","no":1,"description":"ข้อความตัวชี้วัด","kind":"ระหว่างทาง หรือ ปลายทาง หรือ null"}]}
ถ้าเอกสารไม่มีตัวชี้วัดของชั้นนี้ ตอบ {"found":false,"note":"บอกสั้น ๆ ว่าเอกสารนี้มีเนื้อหาอะไร ชั้นไหนบ้าง"}`, { files: [part] });
      if (!o?.found) { notes.push(`${f.name}: ${o?.note ?? "ไม่พบ"}`); continue; }
      const nc = (c) => dg(c).replace(/\s+/g, " ").replace(/([ก-ฮ])\s*(\d)/, "$1 $2").replace(/\s*\.\s*/g, ".").trim();
      (o.standards ?? []).forEach((x) => { const c = nc(x.code); if (c && !stds.has(c)) stds.set(c, { standard_code: c, description: String(x.description ?? "").trim(), strand_no: x.strand_no ?? null, strand_name: x.strand_name ?? null }); });
      (o.indicators ?? []).forEach((x) => { const sc = nc(x.standard_code), no = Number(dg(x.no)); if (!sc || !no) return; const code = `${sc} ป.${T1.grade}/${no}`;
        if (!inds.has(code)) inds.set(code, { code, grade: T1.grade, standard_code: sc, description: String(x.description ?? "").trim(), kind: /ระหว่าง/.test(x.kind ?? "") ? "ระหว่างทาง" : /ปลาย/.test(x.kind ?? "") ? "ปลายทาง" : null }); });
    }
    if (text.trim()) { const r0 = parseCurriculumText(String(text).replace(/[*#`>|]/g, ""), T1.grade); r0.standards.forEach((x) => stds.has(x.standard_code) || stds.set(x.standard_code, x)); r0.indicators.forEach((x) => inds.has(x.code) || inds.set(x.code, x)); }
    if (!inds.size) { T1.fetchRaw = null; T1.fetchErr = `อ่านไฟล์แล้วไม่พบตัวชี้วัด ป.${T1.grade} ของ${subjName(T1.subject)}${notes.length ? " — AI รายงานว่า: " + notes.join(" / ").slice(0, 500) : ""}`; T1.ind = []; renderT1Prev(); return; }
    const r = { standards: [...stds.values()], indicators: [...inds.values()].sort((x, y) => x.code.localeCompare(y.code, "th", { numeric: true })) };
    T1.fetchErr = null; T1.fetched = { ...r, expect: srcFor(subjName(T1.subject))?.expect?.[T1.grade - 1] ?? null };
    T1.ind = r.indicators; T1.std = Object.fromEntries(r.standards.map((x) => [x.standard_code, x])); renderT1Prev();
  }),

  "sch-save": (b) => busy(b, async () => {
    SCH.data.draft = false;
    must(await sb.from("school_structures").upsert({ owner_id: S.user.id, curriculum_id: T1.curriculum, data: SCH.data, updated_at: new Date().toISOString() }, { onConflict: "owner_id,curriculum_id" }));
    toast("บันทึกโครงสร้างหลักสูตรสถานศึกษาแล้ว", "ok"); renderSchool();
  }),
  "sch-reset1": () => { SCH.data.time = schDefTime(); SCH.data.draft = true; renderSchool(); },
  "sch-act-add": () => { SCH.data.acts.push({ name: "กิจกรรมใหม่", h: [0, 0, 0, 0, 0, 0] }); renderSchool(); },
  "sch-act-del": (b) => { SCH.data.acts.splice(Number(b.dataset.i), 1); renderSchool(); },
  "sch-ai1": (b) => busy(b, async () => {
    const inp = await readIn("sch1");
    const out = await callAI(`กำหนดเวลาเรียนรายปี (ชั่วโมง/ปี) ของแต่ละกลุ่มสาระ ชั้น ป.1-ป.6 สำหรับ ${schCtx()}
ค่าปัจจุบัน: ${JSON.stringify(SCH.data.time)}
ใช้ตัวเลขที่ครูให้มาก่อน เติมเฉพาะที่ขาดโดยยึดกรอบเวลาเรียนของหลักสูตรแกนกลาง รวมกลุ่มสาระของแต่ละชั้นรวมกับกิจกรรมพัฒนาผู้เรียนแล้วไม่เกิน 1000 ชั่วโมง/ปี${withMaterial(inp.text)}
ตอบ JSON: {"time":{"<รหัสกลุ่มสาระ>":[ป.1,ป.2,ป.3,ป.4,ป.5,ป.6]}}`, { files: inp.files });
    if (!out.time) throw new Error("AI ตอบไม่ครบ ลองใหม่"); Object.entries(out.time).forEach(([k, v]) => { if (Array.isArray(v) && v.length === 6 && S.subjects.some((x) => String(x.id) === String(k))) SCH.data.time[k] = v.map((x) => Number(x) || 0); });
    SCH.data.draft = true; renderSchool(); toast("AI ร่างเวลาเรียนแล้ว ตรวจก่อนกดบันทึก", "ok");
  }),
  "sch-ai2": (b) => busy(b, async () => {
    const inp = await readIn("sch2");
    const out = await callAI(`กำหนดกิจกรรมพัฒนาผู้เรียนและชั่วโมง/ปี ของชั้น ป.1-ป.6 ตาม ${schCtx()}
กิจกรรมปัจจุบัน: ${JSON.stringify(SCH.data.acts)}
ใช้ข้อมูลที่ครูให้ก่อน เติมที่ขาด ประกอบด้วยแนะแนว ลูกเสือ/เนตรนารี/ยุวกาชาด ชุมนุม กิจกรรมเพื่อสังคมและสาธารณประโยชน์ รวมไม่เกิน 120 ชั่วโมง/ปี${withMaterial(inp.text)}
ตอบ JSON: {"acts":[{"name":"...","h":[ป.1,ป.2,ป.3,ป.4,ป.5,ป.6]}]}`, { files: inp.files });
    if (!Array.isArray(out.acts) || !out.acts.length) throw new Error("AI ตอบไม่ครบ ลองใหม่");
    SCH.data.acts = out.acts.map((a) => ({ name: String(a.name), h: [0, 1, 2, 3, 4, 5].map((g) => Number(a.h?.[g]) || 0) })); SCH.data.draft = true; renderSchool(); toast("AI ร่างกิจกรรมแล้ว ตรวจก่อนกดบันทึก", "ok");
  }),
  "sch-gen3": () => {
    const old = new Map(SCH.data.courses.map((c) => [`${c.sid}|${c.grade}`, c]));
    SCH.data.courses = [1, 2, 3, 4, 5, 6].flatMap((g) => S.subjects.filter((sj) => (SCH.data.time[sj.id]?.[g - 1] ?? 0) > 0).map((sj) => {
      const o = old.get(`${sj.id}|${g}`); return { sid: sj.id, grade: g, code: o?.code ?? `${schLetter(sj.name)}1${g}101`, name: o?.name ?? sj.name, hours: SCH.data.time[sj.id][g - 1], type: "พื้นฐาน" };
    }));
    renderSchool(); toast("สร้างรายวิชาแล้ว ตรวจรหัสและชื่อ", "ok");
  },

  "k-check": (b) => busy(b, async () => { await checkKey(b.dataset.id); await reloadKeys(); }),
  "k-check-all": (b) => busy(b, async () => { for (const k of S.keys.filter((x) => x.enabled)) await checkKey(k.id); await reloadKeys(); }),
  goto: (b) => go(b.dataset.tab),

  // ---- tab 1
  "imp-file": (b) => busy(b, async () => {
    const f = $("#impFile")?.files?.[0]; if (!f) throw new Error("เลือกไฟล์ก่อน");
    if (/\.docx$/i.test(f.name)) $("#impText").value = bodyText(await docxBody(f));
    else if (/\.txt$/i.test(f.name)) $("#impText").value = await f.text();
    else { toast("AI กำลังถอดข้อความจากไฟล์ อาจใช้เวลาครู่หนึ่ง"); const part = await fileToPart(f);
      $("#impText").value = await callAI("ถอดข้อความมาตรฐานและตัวชี้วัดจากเอกสารที่แนบเป็นข้อความล้วน ห้ามแก้ไขถ้อยคำ รูปแบบ:\nสาระที่ N ชื่อสาระ\nมาตรฐาน พ 1.1 ...\nป.1/1 ...\nขึ้นบรรทัดใหม่ทุกมาตรฐานและทุกตัวชี้วัด ไม่ต้องมีคำอธิบายอื่น", { json: false, files: [part] }); }
    toast("ใส่ข้อความในช่องแล้ว กด 'แปลงและตรวจ' ต่อ", "ok");
  }),
  "imp-parse": () => {
    const all = $("#impAll")?.checked; IMP = parseCurriculumText($("#impText").value, all ? 0 : T1.grade);
    const byG = [1, 2, 3, 4, 5, 6].map((g) => [g, IMP.indicators.filter((i) => i.grade === g).length]).filter((x) => x[1]).map(([g, n]) => `ป.${g}: ${n}`).join(" · ");
    $("#impPrev").innerHTML = IMP.indicators.length ? `<p>พบมาตรฐาน ${IMP.standards.length} ข้อ (สาระ ${new Set(IMP.standards.map((x) => x.strand_no)).size}) ตัวชี้วัด ${IMP.indicators.length} ข้อ (${byG}) — ตรวจรายการ:</p><div class="tablewrap"><table>${IMP.indicators.map((i) => `<tr><td style="white-space:nowrap">${esc(i.code)}</td><td>${esc(i.description)}</td></tr>`).join("")}</table></div>` : '<p class="muted">ไม่พบตัวชี้วัดของชั้นนี้ในข้อความ ตรวจว่ามีบรรทัดขึ้นต้นด้วย "ป.5/1" และมีบรรทัด "มาตรฐาน ..." และเลือกชั้นตรงกัน</p>';
  },
  "imp-save": (b) => busy(b, async () => {
    if (!IMP?.indicators.length) throw new Error("กด 'แปลงและตรวจ' ก่อน");
    const base = { owner_id: S.user.id, curriculum_id: T1.curriculum, subject_id: T1.subject };
    const stdRows = IMP.standards.map((x) => ({ ...base, standard_code: x.standard_code, description: x.description, strand_no: x.strand_no, strand_name: x.strand_name }));
    const indRows = IMP.indicators.map((i) => ({ ...base, grade: i.grade, standard_code: i.standard_code, code: i.code, description: i.description, kind: i.kind }));
    if (stdRows.length) must(await sb.from("user_standards").upsert(stdRows, { onConflict: "owner_id,curriculum_id,subject_id,standard_code" }));
    must(await sb.from("user_indicators").upsert(indRows, { onConflict: "owner_id,curriculum_id,subject_id,grade,code" }));
    S.indCache = {}; IMP = null; $("#impPrev").innerHTML = ""; $("#impText").value = "";
    toast(`บันทึกตัวชี้วัด ${indRows.length} ข้อแล้ว`, "ok");
    T1.ind = await loadInds(T1.curriculum, T1.subject, T1.grade);
    T1.std = Object.fromEntries((await loadStds(T1.curriculum, T1.subject)).map((x) => [x.standard_code, x])); renderT1Prev();
  }),
  "t1-load": (b) => busy(b, async () => {
    const key = `${T1.curriculum}|${T1.subject}|${T1.grade}`;
    T1.ind = await loadInds(T1.curriculum, T1.subject, T1.grade);
    T1.std = Object.fromEntries((await loadStds(T1.curriculum, T1.subject)).map((x) => [x.standard_code, x]));
    T1.fetched = null; T1.fetchErr = null; T1.fetchRaw = null;
    if (!T1.ind.length) {
      toast("ยังไม่มีในระบบ กำลังไปดึงจากเอกสารหลักสูตร (ครั้งแรกใช้เวลาสักครู่)");
      try {
        const r = await fetchOfficial(T1.subject, T1.grade, T1.curriculum);
        if (key !== `${T1.curriculum}|${T1.subject}|${T1.grade}`) return;
        if (r) { T1.fetched = r; T1.ind = r.indicators; T1.std = Object.fromEntries(r.standards.map((x) => [x.standard_code, x])); }
        else T1.fetchErr = "AI ตอบกลับมาแต่แปลงเป็นตัวชี้วัดไม่ได้ (ดูคำตอบดิบด้านล่าง)";
      } catch (e) { T1.fetchErr = e.message; }
    }
    renderT1Prev();
  }),
  "t1-core": (b) => busy(b, async () => {
    if (!T1.ind?.length) return; toast("กำลังอ่านเอกสารหลักสูตร อาจใช้เวลา 30-90 วินาที...");
    const got = await fetchCore(T1.subject, T1.grade, T1.curriculum, T1.ind), rows = Object.entries(got).map(([code, content]) => ({ owner_id: S.user.id, curriculum_id: T1.curriculum, subject_id: T1.subject, grade: T1.grade, code, content, updated_at: new Date().toISOString() }));
    if (!rows.length) throw new Error("ไม่พบสาระการเรียนรู้แกนกลางในเอกสาร ลองใหม่อีกครั้ง");
    must(await sb.from("core_contents").upsert(rows, { onConflict: "owner_id,curriculum_id,subject_id,grade,code" }));
    S.indCache = {}; T1.ind = await loadInds(T1.curriculum, T1.subject, T1.grade); renderT1Prev();
    toast(`บันทึกสาระแกนกลาง ${rows.length}/${T1.ind.length} ตัวชี้วัดแล้ว ตรวจเทียบเอกสารก่อนใช้`, rows.length < T1.ind.length ? "" : "ok");
  }),
  "t1-fetch-save": (b) => busy(b, async () => {
    const r = T1.fetched; if (!r) return;
    const base = { owner_id: S.user.id, curriculum_id: T1.curriculum, subject_id: T1.subject };
    const stdRows = r.standards.map((x) => ({ ...base, standard_code: x.standard_code, description: x.description, strand_no: x.strand_no, strand_name: x.strand_name }));
    const indRows = r.indicators.map((i) => ({ ...base, grade: i.grade, standard_code: i.standard_code, code: i.code, description: i.description, kind: i.kind }));
    if (stdRows.length) must(await sb.from("user_standards").upsert(stdRows, { onConflict: "owner_id,curriculum_id,subject_id,standard_code" }));
    must(await sb.from("user_indicators").upsert(indRows, { onConflict: "owner_id,curriculum_id,subject_id,grade,code" }));
    S.indCache = {}; T1.fetched = null; toast(`บันทึกตัวชี้วัด ${indRows.length} ข้อแล้ว ครั้งต่อไปไม่ต้องดึงใหม่`, "ok"); renderT1Prev();
  }),
  "t1-save": (b) => busy(b, async () => {
    const total = num($("#t1total").value), week = num($("#t1week").value);
    if (!total) throw new Error("กรอกเวลาเรียนรวม");
    const content = {
      school_name: $("#t1school").value.trim(),
      standards: Object.values(T1.std), indicators: T1.ind,
      time: { total_hours: total, hours_per_week: week },
    };
    const row = must(await sb.from("curriculum_structures").insert({
      subject_id: T1.subject, curriculum_id: T1.curriculum, grade: T1.grade,
      school_name: content.school_name, title: $("#t1title").value.trim() || "โครงสร้างหลักสูตร", content,
    }).select().single());
    S.curStructs.unshift(row); S.cs = row; saveSel(); toast("บันทึกแล้ว", "ok"); renderT1List(); $("#crumb").textContent = `${subjName(row.subject_id)} ป.${row.grade} · ${row.curriculum_id}`;
  }),
  "ws-new": async () => { const name = (prompt("ชื่อชุดใหม่ (เช่น ชื่อโรงเรียน)") ?? "").trim(); if (!name) return;
    const r = must(await sbRaw.from("workspaces").insert({ name }).select().single()); WSP.list.push(r); WSP.id = null; await switchWs(r.id);
    if (confirm("สร้างชุดแล้ว ตั้งหัวแผนและหัวข้อแผนของโรงเรียนนี้เลยไหม? (แนบแผนตัวอย่าง ตั้งเอง หรือคัดลอกจากชุดอื่น)")) { T13.items = null; T13.header = null; go("t13"); } },
  "ws-ren": async () => { const w = WSP.list.find((x) => x.id === WSP.id), name = (prompt("ชื่อใหม่ของชุด", w?.name ?? "") ?? "").trim(); if (!name || !w) return;
    must(await sbRaw.from("workspaces").update({ name }).eq("id", w.id)); w.name = name; drawWsBar(); toast("เปลี่ยนชื่อแล้ว", "ok"); },
  "ws-del": async () => { const w = WSP.list.find((x) => x.id === WSP.id); if (!w) return; if (WSP.list.length < 2) return toast("ต้องมีอย่างน้อย 1 ชุด", "err");
    const t = (prompt(`ลบชุด "${w.name}" จะลบหลักสูตร หน่วย แผน เอกสารที่แนบ และข้อมูลโรงเรียนของชุดนี้ทั้งหมด กู้คืนไม่ได้\nพิมพ์ชื่อชุดเพื่อยืนยัน`) ?? "").trim(); if (t !== w.name) return toast("ยกเลิก (ชื่อไม่ตรง)");
    must(await sbRaw.from("workspaces").delete().eq("id", w.id)); WSP.list = WSP.list.filter((x) => x.id !== w.id); WSP.id = null; await switchWs(WSP.list[0].id); toast("ลบชุดแล้ว", "ok"); },
  "subj-pick": (b) => pickSubject(b.dataset.id ? Number(b.dataset.id) : null),
  "t1-use": (b) => { S.cs = S.curStructs.find((c) => c.id === b.dataset.id); saveSel(); go("t2"); },
  "t1-restart": (b) => busy(b, async () => {
    const sj = T1.subject, gr = T1.grade, label = `${subjName(sj)} ป.${gr}`, cs = S.curStructs.filter((c) => c.subject_id === sj && c.grade === gr), co = S.courses.filter((c) => c.subject_id === sj && c.grade === gr);
    if (!cs.length && !co.length) return;
    const say = prompt(`จะลบงานของ "${label}" ทั้งหมด: ${cs.length} โครงสร้างหลักสูตร ${co.length} รายวิชา พร้อมหน่วยและแผนทุกแผน ย้อนกลับไม่ได้\n(ชั้นอื่นและหลักสูตรแกนกลางไม่ถูกลบ)\nพิมพ์คำว่า ล้าง เพื่อยืนยัน`);
    if (String(say ?? "").trim() !== "ล้าง") return toast("ยกเลิกแล้ว ไม่ได้ลบอะไร");
    if (co.length) must(await sb.from("course_structures").delete().in("id", co.map((c) => c.id)));
    if (cs.length) must(await sb.from("curriculum_structures").delete().in("id", cs.map((c) => c.id)));
    S.courses = S.courses.filter((c) => !co.includes(c)); S.curStructs = S.curStructs.filter((c) => !cs.includes(c));
    if (S.course && co.some((c) => c.id === S.course.id)) { S.course = null; S.rows = []; S.units = []; S.unit = null; S.plans = []; S.plan = null; }
    if (S.cs && cs.some((c) => c.id === S.cs.id)) S.cs = null;
    saveSel(); render1(); toast(`ล้าง ${label} แล้ว เริ่มใหม่ได้ที่ขั้นแรก`, "ok");
  }),
  "t1-del": async (b) => {
    if (!confirm("ลบโครงสร้างหลักสูตรนี้? (รายวิชาที่สร้างจากมันจะยังอยู่)")) return;
    must(await sb.from("curriculum_structures").delete().eq("id", b.dataset.id));
    S.curStructs = S.curStructs.filter((c) => c.id !== b.dataset.id); if (S.cs?.id === b.dataset.id) S.cs = null; renderT1List();
  },

  // ---- tab 2
  "t2-create": (b) => busy(b, async () => {
    const cs = S.curStructs.find((c) => c.id === $("#t2cs").value);
    const total = num($("#t2hours").value), name = $("#t2name").value.trim();
    if (!cs || !total || !name) throw new Error("กรอกชื่อวิชาและเวลาเรียนรวม");
    const row = must(await sb.from("course_structures").insert({
      curriculum_structure_id: cs.id, subject_id: cs.subject_id, curriculum_id: cs.curriculum_id, grade: cs.grade,
      course_code: $("#t2code").value.trim() || null, course_name: name, total_hours: total, semester_count: Number($("#t2sem").value),
    }).select().single());
    S.courses.unshift(row); S.course = row; S.cs = cs; S.rows = []; S.units = []; S.unit = null; S.plans = []; S.plan = null; saveSel();
    toast("สร้างโครงสร้างรายวิชาแล้ว กด 'ให้ AI ร่างหน่วย' หรือเพิ่มเอง", "ok"); render2();
  }),
  "t2-open": (b) => busy(b, async () => { S.course = S.courses.find((c) => c.id === b.dataset.id); await loadRows(); await loadUnits(); saveSel(); go("t2"); }),
  "t2-del": async (b) => {
    if (!confirm("ลบรายวิชานี้พร้อมหน่วยและแผนทั้งหมด?")) return;
    must(await sb.from("course_structures").delete().eq("id", b.dataset.id));
    S.courses = S.courses.filter((c) => c.id !== b.dataset.id);
    if (S.course?.id === b.dataset.id) { S.course = null; S.rows = []; S.units = []; S.unit = null; S.plans = []; S.plan = null; }
    saveSel(); render2();
  },
  "t2-add": () => { S.rows.push({ id: uid(), kind: "unit", semester: 1, name: "หน่วยใหม่", indicator_codes: [], hours: 1, score_weight: 0 }); renderT2Edit(); },
  "t2-addexam": () => { const n = S.rows.filter((r) => r.kind === "exam").length + 1; S.rows.push({ id: uid(), kind: "exam", semester: n, name: `สอบปลายภาคเรียนที่ ${n}`, indicator_codes: [], hours: 1, score_weight: 10 }); renderT2Edit(); },
  "t2-rm": (b) => { S.rows.splice(Number(b.dataset.row), 1); renderT2Edit(); },
  "t2-up": (b) => { const i = Number(b.dataset.row); if (i > 0) { [S.rows[i - 1], S.rows[i]] = [S.rows[i], S.rows[i - 1]]; renderT2Edit(); } },
  "t2-down": (b) => { const i = Number(b.dataset.row); if (i < S.rows.length - 1) { [S.rows[i + 1], S.rows[i]] = [S.rows[i], S.rows[i + 1]]; renderT2Edit(); } },
  "t2-ind": async (b) => pickIndicators(await courseIndicators(), S.rows[Number(b.dataset.row)].indicator_codes, (codes) => { S.rows[Number(b.dataset.row)].indicator_codes = codes; renderT2Edit(); }),
  "t2-save": (b) => busy(b, async () => {
    const rows = S.rows.map((r, i) => ({ id: r.id, course_structure_id: S.course.id, seq: i + 1, kind: r.kind, semester: r.semester || null, name: r.name, indicator_codes: r.kind === "unit" ? r.indicator_codes : [], hours: num(r.hours), score_weight: num(r.score_weight) }));
    if (rows.length) must(await sb.from("course_structure_rows").upsert(rows, { onConflict: "id" }));
    const keep = rows.map((r) => r.id);
    let del = sb.from("course_structure_rows").delete().eq("course_structure_id", S.course.id);
    if (keep.length) del = del.not("id", "in", `(${keep.join(",")})`);
    must(await del); await loadRows(); toast("บันทึกแล้ว", "ok"); renderT2Edit();
  }),
  "t2-ai": (b) => busy(b, async () => {
    if (S.rows.length && !confirm("แทนที่แถวทั้งหมดด้วยที่ AI ร่าง?")) return;
    const inds = await courseIndicators(), c = S.course;
    const inp = await readIn("st"); const out = await callAI(promptStructure({ subject: subjName(c.subject_id), grade: c.grade, curriculum: c.curriculum_id, totalHours: c.total_hours, semesters: c.semester_count, indicators: inds, material: inp.text }), { files: inp.files });
    const valid = new Set(inds.map((i) => i.code));
    const list = pickRows(out);
    if (!list.length) throw new Error(`AI ตอบกลับมาแต่ไม่มีรายการหน่วย (ได้: ${Array.isArray(out) ? "รายการว่าง" : Object.keys(out ?? {}).join(", ") || "ข้อมูลว่าง"}) กดร่างอีกครั้ง ถ้ายังเป็นอีกให้แจ้งผม`);
    S.rows = list.map((r) => ({ id: uid(), kind: r.kind === "exam" || /สอบ/.test(String(r.kind ?? "")) ? "exam" : "unit", semester: num(r.semester) || 1, name: String(r.name ?? ""), indicator_codes: (r.indicator_codes ?? []).filter((x) => valid.has(x)), hours: Math.round(num(r.hours)), score_weight: num(r.score_weight) }));
    toast("AI ร่างแล้ว ตรวจตัวเลขแล้วกดบันทึก", "ok"); renderT2Edit();
  }),

  // ---- tab 3
  "t3-import": (b) => busy(b, async () => {
    const list = S.rows.filter((r) => r.kind === "unit").map((r, i) => ({ course_structure_id: S.course.id, source_row_id: r.id, seq: i + 1, semester: r.semester, name: r.name, indicator_codes: r.indicator_codes, hours: Math.max(1, num(r.hours)), score_weight: num(r.score_weight) }));
    must(await sb.from("units").insert(list)); await loadUnits(); toast(`สร้าง ${list.length} หน่วย`, "ok"); renderT3Body();
  }),
  "t3-add": (b) => busy(b, async () => {
    const seq = (S.units.at(-1)?.seq ?? 0) + 1;
    must(await sb.from("units").insert({ course_structure_id: S.course.id, seq, name: "หน่วยใหม่", hours: 1, semester: 1 }));
    await loadUnits(); renderT3Body();
  }),
  "t3-ind": async (b) => { const i = Number(b.dataset.u); pickIndicators(await courseIndicators(), S.units[i].indicator_codes, (codes) => { S.units[i].indicator_codes = codes; renderT3Body(); }); },
  "t3-fill-all": (b) => busy(b, async () => {
    const inp = await readIn("un"), all = await courseIndicators(), c = S.course; let n = 0;
    for (const u of S.units) { if ((u.key_concept ?? "").trim()) continue;
      const out = await callAI(promptKeyIdea({ subject: subjName(c.subject_id), grade: c.grade, unit: u, indicators: all.filter((x) => u.indicator_codes.includes(x.code)), material: inp.text }), { files: inp.files });
      u.key_concept = String(out.key_idea ?? ""); must(await sb.from("units").update({ key_concept: u.key_concept }).eq("id", u.id)); n++; }
    toast(n ? `เติมสาระสำคัญ ${n} หน่วย` : "ทุกหน่วยมีสาระสำคัญแล้ว", "ok"); renderT3Body();
  }),
  "t3-ai": (b) => busy(b, async () => {
    const u = S.units[Number(b.dataset.u)], all = await courseIndicators();
    const out = await callAI(promptKeyIdea({ material: (await readIn("un")).text, subject: subjName(S.course.subject_id), grade: S.course.grade, unit: u, indicators: all.filter((x) => u.indicator_codes.includes(x.code)) }));
    u.key_concept = out.key_idea ?? ""; renderT3Body();
  }),
  "t3-save": (b) => busy(b, async () => {
    const u = S.units[Number(b.dataset.u)];
    must(await sb.from("units").update({ name: u.name, semester: u.semester || null, hours: num(u.hours), score_weight: num(u.score_weight), key_concept: u.key_concept, indicator_codes: u.indicator_codes }).eq("id", u.id));
    toast("บันทึกหน่วยแล้ว", "ok"); await loadUnits(u.id); renderT3Body();
  }),
  "t3-plans": async (b) => { S.unit = S.units[Number(b.dataset.u)]; S.plan = null; await loadPlans(); saveSel(); go("t4"); },
  "t3-del": async (b) => {
    const u = S.units[Number(b.dataset.u)]; if (!confirm(`ลบหน่วย "${u.name}" พร้อมแผนทั้งหมด?`)) return;
    must(await sb.from("units").delete().eq("id", u.id)); await loadUnits(); renderT3Body();
  },

  // ---- tab 4
  "close-modal": () => closeModal(),
  "t4-view": (b) => { try { localStorage.setItem("lp_view", b.dataset.v); } catch {} render4(); },
  "t4-up": (b) => busy(b, async () => { const i = S.plans.findIndex((p) => p.id === b.dataset.id); if (i > 0) { await swapSeq(S.plans[i], S.plans[i - 1]); await loadPlans(); render4(); } }),
  "t4-down": (b) => busy(b, async () => { const i = S.plans.findIndex((p) => p.id === b.dataset.id); if (i >= 0 && i < S.plans.length - 1) { await swapSeq(S.plans[i], S.plans[i + 1]); await loadPlans(); render4(); } }),
  "t4-split": (b) => busy(b, async () => {
    const p = S.plans.find((x) => x.id === b.dataset.id); if (!p || num(p.hours) < 2) return;
    if (planDrafted(p) && !confirm("แผนนี้ร่างเนื้อหาไว้แล้ว การแยกจะลบเนื้อที่ร่างเดิม (ต้องร่างใหม่ทีละคาบ) ต้องการทำต่อ?")) return;
    const n = await splitPlans([p.id]); toast(`แยกเป็น ${n} แผน แผนละ 1 ชั่วโมง`, "ok");
  }),
  "t4-split-all": (b) => busy(b, async () => {
    const todo = S.plans.filter((p) => num(p.hours) > 1 && !planDrafted(p)), skip = S.plans.filter((p) => num(p.hours) > 1 && planDrafted(p)).length;
    if (!todo.length) return toast(skip ? "แผนที่เหลือร่างเนื้อหาไว้แล้ว ใช้ปุ่มแยกรายแผนแทน" : "ทุกแผนเป็น 1 ชั่วโมงอยู่แล้ว", "err");
    if (!confirm(`แยก ${todo.length} แผนเป็นรายชั่วโมง${skip ? ` (ข้าม ${skip} แผนที่ร่างเนื้อหาแล้ว)` : ""}? เวลารวมไม่เปลี่ยน`)) return;
    const n = await splitPlans(todo.map((p) => p.id)); toast(`แยกแล้ว รวม ${n} แผน`, "ok");
  }),
  "t4-copy": (b) => busy(b, async () => {
    const src = S.plans.find((p) => p.id === b.dataset.id), seq = (S.plans.at(-1)?.seq ?? 0) + 1;
    const row = must(await sb.from("lesson_plans").insert({ unit_id: S.unit.id, seq, title: src.title + " (สำเนา)", hours: src.hours, indicator_codes: src.indicator_codes, sections: JSON.parse(JSON.stringify(src.sections ?? {})) }).select().single());
    await loadPlans(); S.plan = S.plans.find((p) => p.id === row.id); toast("คัดลอกแผนแล้ว", "ok"); render4();
  }),
  // ล้างแผน: ลบแถวใน lesson_plans จริง (ไม่แตะหน่วย/โครงสร้างรายวิชา/เกณฑ์กลาง/รายชื่อ) แล้วนับจากฐานข้อมูลว่าลบได้กี่แผน
  "t4-clear-unit": (b) => busy(b, async () => {
    if (!S.unit) return; const n = S.plans.length; if (!n) return toast("หน่วยนี้ยังไม่มีแผน", "err");
    if (!confirm(`ล้างแผนทั้งหมดของ "หน่วยที่ ${S.unit.seq} ${S.unit.name}" (${n} แผน) และลบออกจากฐานข้อมูลด้วย?\nย้อนกลับไม่ได้`)) return;
    const del = must(await sb.from("lesson_plans").delete().eq("unit_id", S.unit.id).select("id"));
    S.plan = null; await loadPlans(); render4(); toast(`ล้างแล้ว ${del.length} แผน${S.plans.length ? ` (ยังเหลือ ${S.plans.length} แผน ลบไม่ได้ ตรวจสิทธิ์ฐานข้อมูล)` : ""}`, S.plans.length ? "err" : "ok");
  }),
  "t4-clear-all": (b) => busy(b, async () => {
    const ids = S.units.map((u) => u.id); if (!ids.length) return;
    const have = must(await sb.from("lesson_plans").select("id").in("unit_id", ids)).length; if (!have) return toast("วิชานี้ยังไม่มีแผน", "err");
    const say = prompt(`จะล้างแผนทุกหน่วยของ "${subjName(S.course.subject_id)} ป.${S.course.grade}" รวม ${have} แผน และลบออกจากฐานข้อมูลด้วย ย้อนกลับไม่ได้\n(หน่วย โครงสร้างรายวิชา เกณฑ์กลาง และรายชื่อไม่ถูกลบ)\nพิมพ์คำว่า ล้าง เพื่อยืนยัน`);
    if (String(say ?? "").trim() !== "ล้าง") return toast("ยกเลิกแล้ว ไม่ได้ลบอะไร");
    const del = must(await sb.from("lesson_plans").delete().in("unit_id", ids).select("id"));
    S.plan = null; await loadPlans(); render4(); toast(`ล้างแผนทั้งวิชาแล้ว ${del.length} แผน`, del.length === have ? "ok" : "err");
  }),
  // ล้างแผนจากแถบ 9 และ 11 (ลบแถวใน lesson_plans จริง)
  // ล้างเฉพาะบันทึกหลังแผน (ข้อ 13) ออกจากแผน เก็บเนื้อหาแผนส่วนอื่นไว้ ตัด post_note ออกจาก sections ในฐานข้อมูลจริง
  "pn-clear": (b) => busy(b, async () => {
    const all = b.dataset.id ? PN.plans.filter((p) => p.id === b.dataset.id) : b.dataset.u ? PN.plans.filter((p) => p.unit_id === b.dataset.u) : PN.plans, list = all.filter((p) => p.sections?.post_note);
    if (!list.length) return toast("ยังไม่มีบันทึกหลังแผนให้ล้าง", "err");
    const what = b.dataset.id ? `แผนที่ ${list[0].seq} ${list[0].title}` : b.dataset.u ? `หน่วยนี้ (${list.length} แผน)` : `ทั้งวิชา (${list.length} แผน)`;
    if (!b.dataset.id && !b.dataset.u) { const say = prompt(`จะล้างบันทึกหลังแผนของ${what} ย้อนกลับไม่ได้ (เนื้อหาแผนส่วนอื่นไม่ถูกลบ)\nพิมพ์คำว่า ล้าง เพื่อยืนยัน`); if (String(say ?? "").trim() !== "ล้าง") return toast("ยกเลิกแล้ว ไม่ได้ลบอะไร"); }
    else if (!confirm(`ล้างบันทึกหลังแผนของ ${what}?\nเนื้อหาแผนส่วนอื่นไม่ถูกลบ ย้อนกลับไม่ได้`)) return;
    let ok = 0;
    for (const p of list) { const sections = { ...p.sections }; delete sections.post_note; const r = must(await sb.from("lesson_plans").update({ sections, updated_at: new Date().toISOString() }).eq("id", p.id).select("id")); if (r.length) { ok++; p.sections = sections; if (S.plan?.id === p.id) { const q = { ...S.plan.sections }; delete q.post_note; S.plan.sections = q; } } }
    await render12(); toast(`ล้างบันทึกหลังแผนแล้ว ${ok} แผน${ok < list.length ? ` (ลบไม่ครบ ${list.length - ok} แผน)` : ""}`, ok < list.length ? "err" : "ok");
  }),
  "pl-clear-one": (b) => busy(b, async () => {
    const p = (T8.plans ?? []).find((x) => x.id === b.dataset.id) ?? PN.plans.find((x) => x.id === b.dataset.id) ?? S.plans.find((x) => x.id === b.dataset.id);
    if (!confirm(`ล้างแผนที่ ${p?.seq ?? ""} ${p?.title ?? ""} และลบออกจากฐานข้อมูลด้วย?\nย้อนกลับไม่ได้`)) return;
    await plClear(must(await sb.from("lesson_plans").delete().eq("id", b.dataset.id).select("id")).length, 1);
  }),
  "pl-clear-unit": (b) => busy(b, async () => {
    const u = S.units.find((x) => x.id === b.dataset.id); if (!u) return;
    const have = must(await sb.from("lesson_plans").select("id").eq("unit_id", u.id)).length; if (!have) return toast("หน่วยนี้ยังไม่มีแผน", "err");
    if (!confirm(`ล้างแผนทั้งหมดของ "หน่วยที่ ${u.seq} ${u.name}" (${have} แผน) และลบออกจากฐานข้อมูลด้วย?\nย้อนกลับไม่ได้`)) return;
    await plClear(must(await sb.from("lesson_plans").delete().eq("unit_id", u.id).select("id")).length, have);
  }),
  "pl-clear-all": (b) => busy(b, async () => {
    const ids = S.units.map((u) => u.id); if (!ids.length) return;
    const have = must(await sb.from("lesson_plans").select("id").in("unit_id", ids)).length; if (!have) return toast("วิชานี้ยังไม่มีแผน", "err");
    const say = prompt(`จะล้างแผนทุกหน่วยของ "${subjName(S.course.subject_id)} ป.${S.course.grade}" รวม ${have} แผน และลบออกจากฐานข้อมูลด้วย ย้อนกลับไม่ได้\n(หน่วย โครงสร้างรายวิชา เกณฑ์กลาง และรายชื่อไม่ถูกลบ)\nพิมพ์คำว่า ล้าง เพื่อยืนยัน`);
    if (String(say ?? "").trim() !== "ล้าง") return toast("ยกเลิกแล้ว ไม่ได้ลบอะไร");
    await plClear(must(await sb.from("lesson_plans").delete().in("unit_id", ids).select("id")).length, have);
  }),
  "t4-del-id": async (b) => {
    if (!confirm("ลบแผนนี้?")) return;
    try { must(await sb.from("lesson_plans").delete().eq("id", b.dataset.id)); if (S.plan?.id === b.dataset.id) S.plan = null; await loadPlans(); render4(); } catch (e) { toast(e.message, "err"); }
  },
  "t4-check": (b) => busy(b, checkCourse),
  "t6-prev": () => { const i = S.plans.findIndex((p) => p.id === S.plan?.id); if (S.plans[i - 1]) { S.plan = S.plans[i - 1]; render6(); } },
  "t6-next": () => { const i = S.plans.findIndex((p) => p.id === S.plan?.id); if (S.plans[i + 1]) { S.plan = S.plans[i + 1]; render6(); } },
  "t6-edit": () => go("t5"),
  "t4-preview": () => go("t6"),
  "t5-prev": () => stepPlan(-1),
  "t5-next": () => stepPlan(1),
  "t4-save-next": (b) => busy(b, async () => { collectPlan(); await savePlan(); toast("บันทึกแผนแล้ว", "ok"); await stepPlan(1); }),
  "t4-ai-titles": (b) => busy(b, async () => {
    const all = await courseIndicators(), c = S.course;
    const unitInds = all.filter((i) => S.unit.indicator_codes.includes(i.code));
    const have = sum(S.plans.map((p) => num(p.hours))), count = Math.max(0, Math.min(40, num(S.unit.hours) - have));
    if (!count) throw new Error("ชั่วโมงแผนครบตามหน่วยแล้ว (เพิ่มชั่วโมงของหน่วยในแถบ 4 หรือลบหัวข้อก่อน)");
    toast("AI กำลังวางหัวข้อแผน...");
    const inp = await readIn("ti"); const out = await callAI(promptPlanTitles({ subject: subjName(c.subject_id), grade: c.grade, unit: S.unit, indicators: unitInds, count, material: inp.text }), { files: inp.files });
    const list = (out.plans ?? []).slice(0, count);
    if (!list.length) throw new Error("AI ไม่ได้ส่งรายการหัวข้อกลับมา");
    const valid = new Set(S.unit.indicator_codes);
    let seq = S.plans.at(-1)?.seq ?? 0;
    for (const it of list) {
      const codes = (it.indicator_codes ?? []).filter((x) => valid.has(x));
      must(await sb.from("lesson_plans").insert({ unit_id: S.unit.id, seq: ++seq, title: String(it.title ?? `แผนที่ ${seq}`), hours: 1, indicator_codes: codes.length ? codes : S.unit.indicator_codes, sections: newSections() }));
    }
    await loadPlans(); render4(); toast(`วางหัวข้อ ${list.length} แผนแล้ว ตรวจและแก้ชื่อได้ในตาราง แล้วกด “เขียนแผน →”`, "ok");
  }),
  // ครูเล่าว่าอยากสอนเรื่องอะไร -> AI สร้างลำดับแผนต่อเนื่องเรื่องนั้น (เลือกตัวชี้วัดของหน่วยที่เกี่ยวข้อง) เก็บ note เป็นจุดมุ่งหมายของแต่ละแผน
  "t4-ai-req": (b) => busy(b, async () => {
    const req = ($("#tqT")?.value ?? "").trim(); if (!req) throw new Error("เขียนก่อนว่าอยากได้แผนเกี่ยวกับเรื่องอะไร");
    const replace = $("#tqM")?.value === "replace" && S.plans.length, keep = replace ? [] : S.plans, have = sum(keep.map((p) => num(p.hours)));
    const asked = Math.round(num($("#tqN")?.value)), count = Math.max(1, Math.min(40, asked || (replace ? num(S.unit.hours) : num(S.unit.hours) - have)));
    if (!asked && !replace && num(S.unit.hours) - have <= 0) throw new Error("ชั่วโมงแผนครบตามหน่วยแล้ว ใส่จำนวนแผนที่ต้องการเพิ่ม หรือเลือกแทนที่แผนเดิม");
    if (replace && !confirm(`จะลบแผนเดิมของหน่วยนี้ ${S.plans.length} แผน (รวมเนื้อหาที่เขียนไว้) แล้วสร้างแผนใหม่ ${count} แผนตามที่เขียน?\nย้อนกลับไม่ได้`)) return;
    const all = await courseIndicators(), c = S.course, unitInds = all.filter((i) => S.unit.indicator_codes.includes(i.code));
    toast("AI กำลังสร้างแผนตามที่เขียน...");
    const inp = await readIn("tq"), out = await callAI(promptPlanRequest({ subject: subjName(c.subject_id), grade: c.grade, unit: S.unit, indicators: unitInds, count, request: req, material: inp.text.replace(req, "").trim(), existing: keep.map((p) => p.title) }), { files: inp.files });
    const list = (out.plans ?? []).slice(0, 40); if (!list.length) throw new Error("AI ไม่ได้ส่งรายการแผนกลับมา ลองใหม่");
    if (replace) must(await sb.from("lesson_plans").delete().eq("unit_id", S.unit.id));
    const valid = new Set(S.unit.indicator_codes); let seq = replace ? 0 : S.plans.at(-1)?.seq ?? 0;
    for (const it of list) {
      const codes = (it.indicator_codes ?? []).filter((x) => valid.has(x));
      must(await sb.from("lesson_plans").insert({ unit_id: S.unit.id, seq: ++seq, title: String(it.title ?? `แผนที่ ${seq}`), hours: 1, indicator_codes: codes.length ? codes : S.unit.indicator_codes, sections: { ...newSections(), brief: String(it.note ?? "").trim() } }));
    }
    S.plan = null; await loadPlans(); render4(); toast(`สร้าง ${list.length} แผนแล้ว ตรวจชื่อ/ตัวชี้วัดในตาราง แล้วกด “เขียนแผน →” ทีละแผน`, "ok");
  }),
  "t4-ai-all": (b) => busy(b, async () => {
    const all = await courseIndicators(), c = S.course;
    const unitInds = all.filter((i) => S.unit.indicator_codes.includes(i.code));
    if (!S.plans.length) {
      const count = Math.max(1, Math.min(40, num(S.unit.hours)));
      toast("AI กำลังวางหัวข้อแผน...");
      const out = await callAI(promptPlanTitles({ subject: subjName(c.subject_id), grade: c.grade, unit: S.unit, indicators: unitInds, count }));
      const list = (out.plans ?? []).slice(0, count);
      if (!list.length) throw new Error("AI ไม่ได้ส่งรายการแผนกลับมา");
      const valid = new Set(S.unit.indicator_codes);
      for (let i = 0; i < list.length; i++) {
        const codes = (list[i].indicator_codes ?? []).filter((x) => valid.has(x));
        must(await sb.from("lesson_plans").insert({ unit_id: S.unit.id, seq: i + 1, title: String(list[i].title ?? `แผนที่ ${i + 1}`), hours: 1, indicator_codes: codes.length ? codes : S.unit.indicator_codes, sections: newSections() }));
      }
      await loadPlans();
    }
    const todo = S.plans.filter((p) => !planDone(p)); let ok = 0, fail = 0, lastErr = "";
    for (let i = 0; i < todo.length; i++) {
      toast(`AI กำลังร่างแผน ${i + 1}/${todo.length}...`);
      try { await aiDraftPlan(todo[i]); must(await sb.from("lesson_plans").update({ sections: todo[i].sections, updated_at: new Date().toISOString() }).eq("id", todo[i].id)); ok++; }
      catch (e) { fail++; lastErr = e.message; if (/NO_KEYS|ALL_KEYS_FAILED/.test(lastErr)) break; }
    }
    await loadPlans(); render4();
    toast(`ร่างสำเร็จ ${ok} แผน${fail ? ` ไม่สำเร็จ ${fail} (${lastErr}) กดปุ่มอีกครั้งเพื่อร่างที่เหลือ` : ""}`, fail ? "err" : "ok");
  }),
  "t4-ai-field": (b) => busy(b, async () => {
    collectPlan();
    const path = b.dataset.path, cur = path.split(".").reduce((o, k) => o?.[k], S.plan.sections) ?? "";
    const all = await courseIndicators(), c = S.course;
    const out = await callAI(promptField({ subject: subjName(c.subject_id), grade: c.grade, unit: S.unit, plan: S.plan, label: b.dataset.label, current: cur, indicators: all.filter((i) => S.plan.indicator_codes.includes(i.code)) }));
    { const tx = Array.isArray(out.text) ? out.text.join("\n") : String(out.text ?? ""); setPath(S.plan.sections, path, /^process/.test(path) ? tx : stripQA(tx)); }
    await savePlan(); renderPlanEditor(); toast("AI เขียนหัวข้อใหม่แล้ว", "ok");
  }),
  "t4-as-add": () => { collectPlan(); S.plan.sections.assessment.push({ item: "รายการใหม่", method: "", tool: "", criteria: "" }); renderPlanEditor(); },
  "t4-as-del": (b) => { collectPlan(); S.plan.sections.assessment.splice(Number(b.dataset.i), 1); renderPlanEditor(); },
  "t4-ws": (b) => busy(b, async () => {
    collectPlan(); const all = await courseIndicators(), c = S.course, p = S.plan;
    const count = Math.max(3, Math.min(10, num($("#wsN")?.value) || 7)), theme = $("#wsTheme")?.value || "blue";
    toast("AI กำลังออกแบบใบงาน... (รอสักครู่ ประมาณ 10-30 วินาที)");
    const ws = await callAI(promptWorksheet({ subject: subjName(c.subject_id), grade: c.grade, unit: S.unit, plan: p, indicators: all.filter((i) => p.indicator_codes.includes(i.code)), count, extra: $("#wsExtra")?.value, kObj: p.sections.objectives?.K, kAssess: p.sections.assessment?.[kIndex(p.sections)] }));
    if (!Array.isArray(ws.questions) || !ws.questions.length) throw new Error("AI ไม่ได้ส่งข้อคำถามมา ลองใหม่อีกครั้ง");
    wsNorm(ws);
    (p.sections.attachments ??= []).push({ title: String(ws.title || "ใบงาน " + p.title), body: wsToText(ws), ws, theme, sub: `${subjName(c.subject_id)} ป.${c.grade} · หน่วยที่ ${S.unit.seq} ${S.unit.name}`, images: [] });
    kRubricFromWs(p.sections, ws);
    await savePlan(); renderPlanEditor(); toast("สร้างใบงานแล้ว และเขียนเกณฑ์ประเมินข้อ K จากใบงานให้แล้ว (ดูข้อ 14)", "ok");
  }),
  "t4-ws-prep": (b) => busy(b, async () => {
    collectPlan(); const a = S.plan.sections.attachments[Number(b.dataset.i)], c = S.course, all = await courseIndicators();
    if (!String(a.body ?? "").trim()) throw new Error("ช่องเนื้อหาของใบงานนี้ว่างอยู่ ใส่เนื้อหาก่อน");
    toast("AI กำลังอ่านใบงานและเขียนเฉลย...");
    const ws = await callAI(promptWorksheetFromText({ subject: subjName(c.subject_id), grade: c.grade, title: a.title, body: a.body, indicators: all.filter((i) => S.plan.indicator_codes.includes(i.code)) }));
    if (!Array.isArray(ws.questions) || !ws.questions.length) throw new Error("AI อ่านข้อคำถามไม่ได้ ลองใหม่อีกครั้ง");
    wsNorm(ws); kRubricFromWs(S.plan.sections, ws);
    a.ws = ws; a.theme ??= "blue"; a.sub = `${subjName(c.subject_id)} ป.${c.grade} · หน่วยที่ ${S.unit.seq} ${S.unit.name}`;
    await savePlan(); renderPlanEditor(); toast("พร้อมแล้ว — เลื่อนดูกรอบ \"พร้อมใช้งาน\" ใต้ใบงาน", "ok");
  }),
  "open-chatgpt": async (b) => {
    const t = document.getElementById(b.dataset.t); if (!t) return; const txt = t.value;
    const enc = encodeURIComponent(txt); window.open(b.dataset.u || "https://chatgpt.com/" + (enc.length < 9000 ? "?q=" + enc : ""), "_blank");
    try { await navigator.clipboard.writeText(txt); } catch { t.select(); document.execCommand?.("copy"); }
    toast("คัดลอกคำสั่งแล้ว ถ้าช่องพิมพ์ว่างให้กดวาง", "ok");
  },
  "copy-text": async (b) => { const t = document.getElementById(b.dataset.t); if (!t) return; try { await navigator.clipboard.writeText(t.value); } catch { t.select(); document.execCommand?.("copy"); } toast("คัดลอกแล้ว", "ok"); },
  "cd-ai": (b) => busy(b, async () => {
    collectPlan(); const d = cdSync(), c = S.course, p = S.plan, all = await courseIndicators();
    if ((d.cards ?? []).length && !confirm("ร่างบัตรคำใหม่ บัตรและรูปเดิมจะถูกแทนที่ ดำเนินการต่อ?")) return;
    const count = d.sheets * 9; toast(`AI กำลังร่างบัตรคำ ${count} ใบ... (ประมาณ 20-60 วินาที)`);
    const out = await callAI(promptCards({ subject: subjName(c.subject_id), grade: c.grade, unit: S.unit, plan: p, head: d.head, count, indicators: all.filter((i) => p.indicator_codes.includes(i.code)), extra: $("#wsExtra")?.value }));
    const cs = (out.cards ?? []).filter((x) => x?.word).map((x) => ({ word: String(x.word).trim(), meaning: String(x.meaning ?? "").trim(), prompt: String(x.image_prompt ?? "").trim() }));
    if (!cs.length) throw new Error("AI ไม่ได้ส่งบัตรมา ลองใหม่"); d.cards = cs; d.head = d.head || String(out.head ?? "").trim();
    await savePlan(); renderPlanEditor(); toast(`ร่างบัตรคำ ${cs.length} ใบแล้ว ตรวจ/แก้ แล้วแนบรูป และกด "สร้างหน้า A4"`, "ok");
  }),
  "cd-copy-all": () => { collectPlan(); const d = cdSync(), t = (d.cards ?? []).map((c, i) => `${i + 1}. ${CARD_STYLE}${c.prompt || c.word}`).join("\n"); const ta = $("#cdAllP"); if (ta) { ta.hidden = false; ta.value = t; ta.select(); } try { navigator.clipboard.writeText(t); toast("คัดลอกคำสั่งสร้างรูปทั้งหมดแล้ว (ให้ ChatGPT/Gemini ทำทีละข้อ)", "ok"); } catch { toast("เลือกข้อความในช่องแล้วคัดลอกเอง", "ok"); } },
  "cd-gpt-all": (b) => busy(b, async () => {
    collectPlan(); const d = cdSync(), todo = (d.cards ?? []).map((c, i) => ({ c, i })).filter(({ c }) => !c.img?.data);
    if (!todo.length) return toast("ทุกใบมีรูปแล้ว", "ok"); if (!confirm(`ให้ ChatGPT วาดรูป ${todo.length} ใบ ใช้เครดิต OpenAI ${todo.length} รูป (ใบละประมาณ 1-2 นาที ห้ามปิดหน้าเว็บ) ดำเนินการต่อ?`)) return;
    let n = 0; try { for (const { c } of todo) { toast(`ChatGPT กำลังวาดรูป ${++n}/${todo.length}...`); const img = await callOpenAIImage(CARD_STYLE + (c.prompt || c.word)); c.img = await imgToData(new File([b64Blob(img)], "card.png", { type: "image/png" }), 700); await savePlan(); } } finally { renderPlanEditor(); }
    toast("วาดรูปครบแล้ว กด \"สร้างหน้า A4\"", "ok");
  }),
  "cd-make": (b) => busy(b, async () => {
    collectPlan(); const d = cdSync(), p = S.plan; if (!(d.cards ?? []).length) throw new Error("ยังไม่มีบัตร");
    const m = await import("./worksheet.js"), pages = await m.renderCards({ head: d.head, cards: d.cards }), title = `บัตรคำ ${d.head || p.title}`;
    const atts = p.sections.attachments ??= []; let a = atts.find((x) => x.cardsAtt); if (!a) { a = { title, body: "", images: [], cardsAtt: true }; atts.push(a); }
    a.title = title; a.images = pages; a.hidden = false; await savePlan(); renderPlanEditor(); toast(`สร้างหน้าบัตรคำ ${pages.length} แผ่น A4 แล้ว (ต่อท้าย Word ดูที่ข้อ 13)`, "ok");
  }),
  "t4-wk-suggest": (b) => busy(b, async () => {
    collectPlan(); const all = await courseIndicators(), c = S.course, p = S.plan;
    const out = await callAI(promptWorksheetKinds({ subject: subjName(c.subject_id), grade: c.grade, unit: S.unit, plan: p, indicators: all.filter((i) => p.indicator_codes.includes(i.code)), kObj: p.sections.objectives?.K }));
    const ks = (out.kinds ?? []).filter((x) => WS_KINDS[x.key] || x.key === "q");
    $("#wkSug").innerHTML = ks.length ? ks.map((x) => x.key === "q" ? `<div>• <b>ข้อคำถามปกติ</b> — ${esc(x.why ?? "")} (ใช้ปุ่ม ✨ สร้างใบงาน ด้านบน)</div>` : `<div>• <b>${esc(WS_KINDS[x.key].name)}</b> — ${esc(x.why ?? "")} <button type="button" class="btn small" data-act="t4-wk-pick" data-k="${x.key}">เลือก</button></div>`).join("") : "AI ไม่ได้เสนอรูปแบบ ลองใหม่";
  }),
  "t4-wk-pick": (b) => { const s = $("#wkKind"); if (s) s.value = b.dataset.k; toast(`เลือก "${WS_KINDS[b.dataset.k].name}" แล้ว กด ✨ สร้างใบงานรูปแบบนี้`, "ok"); },
  "t4-wk-make": (b) => busy(b, async () => {
    collectPlan(); const all = await courseIndicators(), c = S.course, p = S.plan, kind = $("#wkKind")?.value || "flash";
    toast("AI กำลังสร้างใบงาน... (ประมาณ 10-30 วินาที)");
    const out = await callAI(promptWorksheetKind({ subject: subjName(c.subject_id), grade: c.grade, unit: S.unit, plan: p, indicators: all.filter((i) => p.indicator_codes.includes(i.code)), kind, kObj: p.sections.objectives?.K, extra: $("#wsExtra")?.value }));
    const body = String(out.body ?? "").trim(); if (!body) throw new Error("AI ไม่ได้ส่งเนื้อหามา ลองใหม่");
    (p.sections.attachments ??= []).push({ title: String(out.title || `ใบงาน ${WS_KINDS[kind].name} ${p.title}`), body: (out.instructions ? `คำชี้แจง: ${out.instructions}\n` : "") + body, images: [] });
    await savePlan(); renderPlanEditor(); toast(`สร้างใบงาน${WS_KINDS[kind].name}แล้ว (ดูในข้อ 13 เอกสารแนบ ตรวจ/แก้ได้)`, "ok");
  }),
  "t4-ws-card": (b) => busy(b, async () => {
    collectPlan(); const a = S.plan.sections.attachments[Number(b.dataset.i)], m = await import("./worksheet.js");
    a.images = await m.renderWorksheet(a.ws, { theme: a.theme, meta: { sub: a.sub } }); a.body = "";
    await savePlan(); renderPlanEditor(); toast("วาดรูปใบงานแล้ว", "ok");
  }),
  "w-save": async () => { await saveWallet({ currency: $("#wCur").value, thb_rate: Math.max(1, Number($("#wRate").value) || 35), per_image_usd: Math.max(0.001, Number($("#wPer").value) || 0.063) }); render7(); toast("บันทึกแล้ว", "ok"); },
  "w-sync": async () => { const a = Number($("#wSync").value); if (!(a >= 0) || $("#wSync").value === "") return toast("ใส่ยอดคงเหลือก่อน", "err"); const w = S.wallet ?? WDEF, usd = $("#wSyncCur").value === "THB" ? a / w.thb_rate : a; await saveWallet({ topup_usd: usd, images: 0 }); render7(); toast(`ตั้งยอดคงเหลือ ${wMoney(usd)} แล้ว จากนี้ตัวนับจะหักตามรูปที่สร้าง`, "ok"); },
  "w-topup": async () => { const a = Number($("#wAmt").value); if (!(a > 0)) return toast("ใส่จำนวนเงินก่อน", "err"); const w = S.wallet ?? WDEF, usd = $("#wAmtCur").value === "THB" ? a / w.thb_rate : a; await saveWallet({ topup_usd: w.topup_usd + usd }); render7(); toast(`เติมเครดิต ${wMoney(usd)} แล้ว`, "ok"); },
  "w-reset": async () => { if (!confirm("รีเซ็ตเครดิตและจำนวนรูปเป็น 0?")) return; await saveWallet({ topup_usd: 0, images: 0 }); render7(); },
  "t4-mk-gpt": (b) => busy(b, async () => { collectPlan(); await mkGenerate(S.plan.sections, Number(b.dataset.i), true); }),
  "t4-mk-gpt-all": (b) => busy(b, async () => {
    collectPlan(); const sec = S.plan.sections, todo = (sec.media_kit ?? []).map((k, i) => ({ k, i })).filter(({ k }) => !mkAtt(sec, k));
    if (!todo.length) return toast("ทุกชิ้นมีรูปแล้ว", "ok");
    if (!confirm(`สร้างรูป ${todo.length} ชิ้น ด้วย ChatGPT API จะใช้เครดิต OpenAI ${todo.length + todo.filter(({ k }) => k.type === "ใบงาน").length} รูป (ใบงานแต่ละชิ้นสร้างเฉลยให้ด้วย ประมาณ ${Math.round((todo.length + todo.filter(({ k }) => k.type === "ใบงาน").length) * 1.5)} นาที) ห้ามปิดหน้าเว็บ ดำเนินการต่อ?`)) return;
    let ok = 0, fail = [];
    for (const { k, i } of todo) { try { toast(`กำลังสร้าง ${ok + fail.length + 1}/${todo.length}: ${k.name}`); await mkGenerate(sec, i, false); ok++; } catch (e) { fail.push(`${k.name}: ${e.message}`); } }
    renderPlanEditor(); toast(`เสร็จ ${ok}/${todo.length} ชิ้น${fail.length ? " — ไม่สำเร็จ: " + fail.join("; ") : ""}`, fail.length ? "err" : "ok");
  }),
  "t4-gpt-ping": (b) => busy(b, async () => {
    const { data: { session } } = await sb.auth.getSession();
    const res = await fetch(`${SUPABASE_URL}/functions/v1/openai-image`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}`, apikey: SUPABASE_KEY }, body: JSON.stringify({ ping: true }) });
    const o = await res.json().catch(() => ({}));
    if (/NO_KEY/.test(o.error ?? "")) throw new Error("ยังไม่ได้ตั้งคีย์ OPENAI_API_KEY ใน Supabase");
    if (!o.ok) throw new Error(`ใช้สร้างรูปไม่ได้ (${o.status ?? res.status}): ${o.error ?? ""}`);
    toast(`✓ คีย์ ChatGPT ใช้ได้ พร้อมสร้างรูป (โมเดลที่ใช้: ${o.model})`, "ok");
  }),
  "t4-ws-gpt": (b) => busy(b, async () => {
    collectPlan(); const list = S.plan.sections.attachments, idx = Number(b.dataset.i), a = list[idx];
    if (!confirm("สร้างรูป 2 รูป (ใบงาน + เฉลย) ด้วย ChatGPT API จะใช้เครดิต OpenAI ของคุณ ดำเนินการต่อ?")) return;
    toast("ChatGPT กำลังวาดใบงาน อาจใช้เวลา 30-90 วินาที...");
    const base = promptWorksheetImage(a.ws, { theme: wsThemeName(a), grade: S.course?.grade ?? "", sub: a.sub ?? "" });
    const w = await callOpenAIImage(base);
    a.images ??= []; a.images.push(await imgToData(new File([b64Blob(w)], "ws.png", { type: "image/png" }))); await savePlan(); renderPlanEditor();
    toast("ใบงานเสร็จแล้ว กำลังสร้างเฉลยให้เหมือนกัน... (อีก 30-90 วินาที)");
    const k = await callOpenAIImage(KEY_STYLE(wsKey(a.ws), wsTotal(a.ws)), w);
    const t = "เฉลย " + a.title; let ka = list.find((x) => x.title === t); if (!ka) { ka = { title: t, body: "", images: [] }; list.splice(idx + 1, 0, ka); }
    ka.images ??= []; ka.hidden = false; ka.images.push(await imgToData(new File([b64Blob(k)], "key.png", { type: "image/png" })));
    await savePlan(); renderPlanEditor(); toast("เสร็จแล้ว ได้ใบงาน + เฉลย ตรวจคำสะกดในรูปก่อนใช้", "ok");
  }),
  "t4-ws-gem": (b) => busy(b, async () => {
    collectPlan(); const a = S.plan.sections.attachments[Number(b.dataset.i)]; toast("Gemini กำลังวาดรูปใบงาน อาจใช้เวลา 20-60 วินาที...");
    const blob = await callImage(promptWorksheetImage(a.ws, { theme: wsThemeName(a), grade: S.course.grade, sub: a.sub }));
    a.images = [await imgToData(blob, 1800)]; a.body = "";
    await savePlan(); renderPlanEditor(); toast("ได้ใบงานแล้ว กำลังสร้างเฉลยให้เหมือนกัน...");
    const kb = await callImage(KEY_STYLE(wsKey(a.ws), wsTotal(a.ws)), { files: [{ mime: "image/jpeg", data: a.images[0].data.split(",")[1] }] });
    const list = S.plan.sections.attachments, t = "เฉลย " + a.title; let ka = list.find((x) => x.title === t); if (!ka) { ka = { title: t, body: "", images: [] }; list.splice(list.indexOf(a) + 1, 0, ka); }
    ka.hidden = false; ka.images = [await imgToData(kb, 1800)]; ka.body = "";
    await savePlan(); renderPlanEditor(); toast("เสร็จแล้ว ได้ใบงานลายเส้น + เฉลย ตรวจคำไทยในรูปก่อนใช้", "ok");
  }),
  "t4-ws-key": (b) => busy(b, async () => {
    collectPlan(); const a = S.plan.sections.attachments[Number(b.dataset.i)];
    S.plan.sections.attachments.push({ title: "เฉลย " + a.title, body: wsKey(a.ws) });
    await savePlan(); renderPlanEditor(); toast("เพิ่มเฉลยเป็นเอกสารแนบแล้ว", "ok");
  }),
  "t4-att-hide": async (b) => { collectPlan(); const a = S.plan.sections.attachments[Number(b.dataset.i)]; a.hidden = !a.hidden; await savePlan(); renderPlanEditor(); toast(a.hidden ? "ซ่อนเอกสารนี้จากไฟล์ Word แล้ว" : "เอากลับมาแล้ว", "ok"); },
  "t4-att-imgdel": async (b) => { collectPlan(); S.plan.sections.attachments[Number(b.dataset.i)].images.splice(Number(b.dataset.k), 1); await savePlan(); renderPlanEditor(); toast("ลบรูปแล้ว", "ok"); },
  "t4-att-del": (b) => { collectPlan(); S.plan.sections.attachments.splice(Number(b.dataset.i), 1); renderPlanEditor(); },
  "t4-att-ai": (b) => busy(b, async () => {
    collectPlan(); const all = await courseIndicators(), c = S.course;
    const out = await callAI(promptAttachments({ subject: subjName(c.subject_id), grade: c.grade, unit: S.unit, plan: S.plan, indicators: all.filter((i) => S.plan.indicator_codes.includes(i.code)) }));
    const add = (out.attachments ?? []).map((a) => ({ title: String(a.title ?? ""), body: Array.isArray(a.body) ? a.body.join("\n") : String(a.body ?? "") }));
    (S.plan.sections.attachments ??= []).push(...add); await savePlan(); renderPlanEditor(); toast("AI ร่างเอกสารแนบแล้ว", "ok");
  }),
  "t4-pick": (b) => { S.plan = S.plans.find((p) => p.id === b.dataset.id); go("t5"); },
  "t4-add": (b) => busy(b, async () => {
    const seq = (S.plans.at(-1)?.seq ?? 0) + 1;
    const row = must(await sb.from("lesson_plans").insert({ unit_id: S.unit.id, seq, title: "แผนใหม่", hours: 1, indicator_codes: S.unit.indicator_codes, sections: newSections() }).select().single());
    await loadPlans(); S.plan = S.plans.find((p) => p.id === row.id); render4();
  }),
  "t5-qa": (b) => { const t = document.querySelector(`[data-p="${b.dataset.path}"]`); if (!t) return; t.value = (t.value.replace(/\s+$/, "") + '\n- คำถาม: ""\n- ตัวอย่างคำตอบของนักเรียน: ""').replace(/^\n/, ""); t.focus(); },
  "t10-refresh": () => render10(),
  "t4-ind-rm": async (b, e) => { e?.preventDefault?.(); const p = S.plans.find((x) => x.id === b.dataset.id); if (!p) return;
    must(await sb.from("lesson_plans").update({ indicator_codes: p.indicator_codes.filter((c) => c !== b.dataset.code) }).eq("id", p.id)); await loadPlans(); render4(); },
  "t4-ind-edit": async (b) => { const p = S.plans.find((x) => x.id === b.dataset.id); if (!p) return;
    const all = await courseIndicators(), inU = new Set(S.unit.indicator_codes), list = [...all.filter((i) => inU.has(i.code)), ...all.filter((i) => !inU.has(i.code))];
    pickIndicators(list, p.indicator_codes, async (codes) => {
      must(await sb.from("lesson_plans").update({ indicator_codes: codes }).eq("id", p.id));
      const extra = codes.filter((c) => !inU.has(c));
      if (extra.length) { S.unit.indicator_codes = [...S.unit.indicator_codes, ...extra]; must(await sb.from("units").update({ indicator_codes: S.unit.indicator_codes }).eq("id", S.unit.id)); toast(`เพิ่ม ${extra.length} ตัวชี้วัดนอกหน่วยเข้าหน่วยด้วย`, "ok"); }
      await loadPlans(); render4(); }); },
  "t4-ind": async () => pickIndicators((await courseIndicators()).filter((i) => S.unit.indicator_codes.includes(i.code)), S.plan.indicator_codes, (codes) => { collectPlan(); S.plan.indicator_codes = codes; renderPlanEditor(); }),
  "t4-save": (b) => busy(b, async () => { collectPlan(); await savePlan(); toast("บันทึกแผนแล้ว", "ok"); render5(); }),
  "t4-del": async () => {
    if (!confirm("ลบแผนนี้?")) return;
    must(await sb.from("lesson_plans").delete().eq("id", S.plan.id)); S.plan = null; await loadPlans(); render5();
  },
  "t5-fill": (b) => busy(b, async () => {
    collectPlan(); const inp = await readIn("pl"); const style = $("#plStyle")?.value ?? "", web = $("#plWeb")?.checked; let webTxt = "";
    if (style) inp.text = `รูปแบบการสอนที่ครูต้องการ: ${style} (ให้ออกแบบกิจกรรมในขั้นสอนทั้ง 5 ขั้นตามรูปแบบนี้ พร้อมกติกา/อุปกรณ์/วิธีเล่นที่ชัดเจน)\n` + inp.text, inp.has = true;
    if (web) { webTxt = await webResearch(S.plan, S.course, style); if (webTxt) { inp.text += `\n--- ข้อมูลอ้างอิงจากอินเทอร์เน็ต (ใช้เป็นแนวทาง ห้ามคัดลอกยาว) ---\n` + webTxt; inp.has = true; } }
    const onlyEmpty = $("#plOnly")?.checked ?? true, p = S.plan, c = S.course;
    if (!inp.has && !onlyEmpty) throw new Error("ใส่ข้อมูลจากครูก่อน หรือติ๊กเติมเฉพาะช่องว่าง");
    const all = await courseIndicators(), prev = JSON.parse(JSON.stringify(p.sections ?? {}));
    const out = await callAI(promptPlanFill({ school: S.settings?.school_name, subject: subjName(c.subject_id), grade: c.grade, courseCode: c.course_code, unit: S.unit, plan: p, indicators: all.filter((i) => p.indicator_codes.includes(i.code)), current: prev, material: inp.text, books: bookGuide(c) }), { files: inp.files });
    const fresh = planFromOut(out, prev), merged = JSON.parse(JSON.stringify(prev)); let filled = 0;
    for (const path of PLAN_FIELDS) { const cur = pGet(merged, path), nv = pGet(fresh, path); if (pEmpty(nv)) continue; if (!onlyEmpty || pEmpty(cur)) { pSet(merged, path, /^process/.test(path) || typeof nv !== "string" ? nv : stripQA(nv)); if (pEmpty(cur) || String(cur) !== String(nv)) filled++; } }
    p.sections = { ...emptySections(), ...merged }; await savePlan(); renderPlanEditor();
    const gaps = PLAN_FIELDS.filter((f) => pEmpty(pGet(p.sections, f))), A = (out.assumptions ?? []).map(String), Q = (out.questions ?? []).map(String);
    openModal(`<h3>ผลวิเคราะห์ข้อมูลจากครู</h3><p class="small">เติม/ปรับ ${filled} ช่อง${onlyEmpty ? " (ไม่ทับที่เขียนไว้แล้ว)" : ""} · ยังว่าง ${gaps.length} ช่อง</p>
      ${webTxt ? `<b class="small">ข้อมูลที่ค้นจากภายนอก (ตรวจแหล่งที่มาก่อนใช้)</b><div class="small" style="white-space:pre-wrap;max-height:200px;overflow:auto">${esc(webTxt)}</div>` : ""}
      ${A.length ? `<b class="small">AI สันนิษฐานเอง (ให้ครูตรวจ)</b><ul class="small">${A.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
      ${Q.length ? `<b class="small">ควรขอข้อมูลเพิ่มจากครู</b><ul class="small">${Q.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
      ${gaps.length ? `<b class="small">ช่องที่ยังว่าง</b><div class="small muted">${gaps.map(esc).join(", ")}</div>` : ""}
      <div class="row" style="margin-top:12px"><button class="btn primary" id="mCancel">ปิด</button></div>`); $("#mCancel").onclick = closeModal;
  }),
  "t4-vid-find": (b) => busy(b, async () => {
    collectPlan(); const r = await findVideos(S.plan, S.course); S.vidFound = { pid: S.plan.id, list: r.list, dead: r.dead };
    toast(r.list.length ? `AI หาได้ ${r.list.length} คลิป` : "AI ไม่พบคลิปที่ใช้ได้ ลองกดเปิดค้นใน YouTube เอง", r.list.length ? "ok" : "");
    renderPlanEditor();
  }),
  "t4-vid-pick": async (b) => {
    collectPlan(); const v = S.vidFound?.list?.[Number(b.dataset.i)], vs = (S.plan.sections.videos ??= []); if (!v) return;
    if (vs.length >= 3) return toast("เลือกได้ไม่เกิน 3 คลิปต่อแผน ลบอันเดิมก่อน");
    if (!vs.some((x) => x.url === ytUrl(v.id))) vs.push({ id: v.id, url: ytUrl(v.id), title: v.title, channel: v.channel });
    await savePlan(); renderPlanEditor(); toast("เพิ่มคลิปแล้ว (มี QR Code ในแผน)", "ok");
  },
  "t4-vid-del": async (b) => { collectPlan(); S.plan.sections.videos.splice(Number(b.dataset.i), 1); await savePlan(); renderPlanEditor(); },
  "t4-vid-add": (b) => busy(b, async () => {
    collectPlan(); const id = ytId($("#vidUrl")?.value); if (!id) throw new Error("ลิงก์ไม่ใช่ลิงก์ YouTube (ต้องเป็น youtube.com/watch?v=… หรือ youtu.be/…)");
    const vs = (S.plan.sections.videos ??= []); if (vs.length >= 3) throw new Error("เลือกได้ไม่เกิน 3 คลิปต่อแผน");
    const c = await ytCheck(id); if (c.ok === false) throw new Error("ไม่พบคลิปนี้บน YouTube (อาจถูกลบหรือตั้งเป็นส่วนตัว)");
    if (!vs.some((x) => x.id === id)) vs.push({ id, url: ytUrl(id), title: c.title || "คลิปวิดีโอ", channel: c.channel || "" });
    await savePlan(); renderPlanEditor(); toast("เพิ่มคลิปแล้ว", "ok");
  }),
  "t4-ai": async () => { collectPlan(); await savePlan(); startDraftJob(S.plan.id); },
  "t4-export": (b) => busy(b, async () => { collectPlan(); await savePlan(); const m = await import("./export.js"); await m.exportPlans(await exportCtx(), [S.plan]); }),
  "t4-pdf": (b) => busy(b, async () => {
    collectPlan(); await savePlan(); const { planPreviewHtml } = await import("./preview.js"), ctx = await exportCtx();
    const css = await fetch("assets/app.css").then((r) => r.text()).catch(() => "");
    const html = await planPreviewHtml(ctx, S.plan);
    const fr = document.createElement("iframe"); fr.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
    fr.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(t8Name(S.plan))}</title><style>${css}
${PDF_CSS}</style></head><body><div class="pg">${html}</div></body></html>`;
    document.body.appendChild(fr);
    await new Promise((res) => { fr.onload = res; setTimeout(res, 1500); });
    try { await fr.contentDocument.fonts.load("16pt 'TH SarabunIT๙'", "กขค"), fr.contentDocument.fonts.load("bold 16pt 'TH SarabunIT๙'", "กขค"); await fr.contentDocument.fonts.ready; } catch {}
  await new Promise((r) => setTimeout(r, 400)); await printNamed(fr, t8Name(S.plan));
    setTimeout(() => fr.remove(), 60000); toast("เปิดหน้าต่างพิมพ์แล้ว เลือกบันทึกเป็น PDF", "ok");
  }),
  "t4-export-unit": (b) => busy(b, async () => { const m = await import("./export.js"); await m.exportPlans(await exportCtx(), S.plans); }),

  // ---- tab 5
  "bk-export": (b) => busy(b, async () => {
    const out = { app: "lesson-plan", version: 1, exported_at: new Date().toISOString() };
    for (const t of BK_TABLES) out[t] = must(await sb.from(t).select("*"));
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(out)], { type: "application/json" }));
    a.download = `lesson-plan-backup-${new Date().toISOString().slice(0, 10)}.json`; document.body.append(a); a.click(); a.remove(); toast("ดาวน์โหลดไฟล์สำรองแล้ว", "ok");
  }),
  "ut-ai": (b) => busy(b, async () => {
    collectPlan(); const c = S.course, u = S.unit, all = await courseIndicators();
    if (utDoc(u.id) && !confirm("สร้างข้อสอบใหม่แทนชุดเดิมของหน่วยนี้?")) return;
    toast("AI กำลังออกข้อสอบ 10 ข้อ... (ประมาณ 20-40 วินาที)");
    const inds = all.filter((i) => (u.indicator_codes ?? []).includes(i.code)), valid = inds.map((i) => i.code);
    const out = await callAI(promptUnitTest({ subject: subjName(c.subject_id), grade: c.grade, unit: u, plans: S.plans, indicators: inds }));
    const qs = (out.questions ?? []).filter((q) => q?.q && Array.isArray(q.options) && q.options.length >= 4).slice(0, 10).map((q) => ({ q: String(q.q).trim(), options: q.options.slice(0, 4).map((o) => String(o).replace(/^\s*[ก-ง][.)]\s*/, "").trim()), answer: Math.max(0, Math.min(3, Number.isInteger(Number(q.answer)) ? Number(q.answer) : UT_L.indexOf(String(q.answer).trim()[0]))), why: String(q.why ?? "").trim(), ind: utCodes(q.ind, valid), level: UT_LV.includes(q.level) ? q.level : "" }));
    if (qs.length < 10) throw new Error(`AI ออกข้อสอบได้ ${qs.length} ข้อ ไม่ครบ 10 ข้อ ลองใหม่`);
    await utSaveDoc(qs); await savePlan(); renderPlanEditor(); toast("สร้างข้อสอบแล้ว ตรวจ/แก้ แล้วกด เปิดแนบลงแผนนี้", "ok");
  }),
  "ut-tag": (b) => busy(b, async () => {
    collectPlan(); const qs = utFromDom(); if (!qs?.length) return; const c = S.course, u = S.unit, all = await courseIndicators(), inds = all.filter((i) => (u.indicator_codes ?? []).includes(i.code)), valid = inds.map((i) => i.code);
    toast("AI กำลังระบุตัวชี้วัดและระดับพุทธิพิสัย...");
    const out = await callAI(promptUnitTestTags({ grade: c.grade, questions: qs, indicators: inds })); let n = 0;
    (out.tags ?? []).forEach((t) => { const q = qs[Number(t.i) - 1]; if (!q) return; q.ind = utCodes(t.ind, valid); if (UT_LV.includes(t.level)) q.level = t.level; n++; });
    if (!n) throw new Error("AI ตอบไม่ตรง ลองใหม่"); await utSaveDoc(qs); await savePlan(); renderPlanEditor(); toast(`ระบุตัวชี้วัด/พุทธิพิสัยแล้ว ${n} ข้อ ตรวจก่อนใช้`, "ok");
  }),
  "ut-save": (b) => busy(b, async () => { collectPlan(); const qs = utFromDom(); if (!qs?.length) return; await utSaveDoc(qs); await savePlan(); renderPlanEditor(); toast("บันทึกข้อสอบแล้ว (แผนแรกและแผนสุดท้ายที่แนบไว้อัปเดตตาม)", "ok"); }),
  "ut-toggle": (b) => busy(b, async () => {
    collectPlan(); const qs = utFromDom(); if (qs?.length) await utSaveDoc(qs); const sec = S.plan.sections;
    if (sec.use_unit_test) { delete sec.use_unit_test; delete sec.unit_test_snap; } else { const sn = utSnap(S.plan); if (!sn) throw new Error("ยังไม่มีข้อสอบของหน่วย"); sec.use_unit_test = true; sec.unit_test_snap = sn; }
    await savePlan(); renderPlanEditor(); toast(sec.use_unit_test ? "แนบข้อสอบลงแผนนี้แล้ว (แผ่นข้อสอบ + แผ่นเฉลย)" : "เอาข้อสอบออกจากแผนนี้แล้ว", "ok");
  }),
  "pn-view": (b) => { PN.view = b.dataset.v; document.querySelectorAll("#t12 [data-pnpanel]").forEach((x) => { x.hidden = x.dataset.pnpanel !== PN.view; }); document.querySelectorAll("#t12 [data-act=pn-view]").forEach((x) => x.classList.toggle("primary", x.dataset.v === PN.view)); if (PN.view === "c") pnPaper(); if (PN.view === "d") pnDlCount(); },
  "pn-pv-step": (b) => { const sel = $("#pnPvSel"); if (!sel) return; const i = Math.max(0, Math.min(sel.options.length - 1, sel.selectedIndex + Number(b.dataset.d))); sel.selectedIndex = i; pnPaper(); },
  "pn-dl-all": (b) => { document.querySelectorAll("[data-pndl]").forEach((x) => { x.checked = b.dataset.v === "1"; }); pnDlCount(); },
  "pn-dl-word": (b) => busy(b, async () => { const list = pnChosen(); if (!list.length) throw new Error("ยังไม่ได้เลือกแผน"); const m = await import("./export.js"), ctx = await exportCtx(S.units.find((u) => u.id === list[0].unit_id)); const { blob, name } = await m.postNoteBlob(ctx, list); m.saveBlob(blob, name); toast(`ดาวน์โหลด Word บันทึกหลังแผน ${list.length} แผนแล้ว`, "ok"); }),
  "pn-dl-pdf": (b) => busy(b, async () => { const list = pnChosen(); if (!list.length) throw new Error("ยังไม่ได้เลือกแผน"); await printPlansPdf(list, `บันทึกหลังแผน_${S.course?.course_code || "แผน"}`, true); }),
  "pn-pv": (b) => {
    const box = document.querySelector(`[data-pnpv="${b.dataset.id}"]`), p = PN.plans.find((x) => x.id === b.dataset.id); if (!box || !p) return;
    if (!box.hidden) { box.hidden = true; return; }
    const items = p.sections?.post_note?.items ?? PN.items;
    box.innerHTML = `<div class="small muted" style="margin:4px 0">${p.sections?.post_note ? "ตัวอย่างข้อ 13 ที่จะออกใน Word (ตัวสีน้ำเงิน = AI เขียน)" : "ยังไม่ได้ใช้หัวข้อกับแผนนี้ — แสดงตัวอย่างจากหัวข้อปัจจุบัน"}</div>${pnPreviewHtml(items)}
      ${items.some((it, i) => (it.k === "l" || it.k === "d")) && p.sections?.post_note ? `<div style="margin-top:6px">${items.map((it, i) => (it.k === "l" || it.k === "d") ? `<label class="small">${esc(it.t || "(ช่องว่าง)")}<textarea rows="2" data-pv="${p.id}:${i}">${esc(it.v ?? "")}</textarea></label>` : "").join("")}<div class="row"><button class="btn small primary" data-act="pn-vsave">💾 บันทึกข้อความที่แก้</button></div></div>` : ""}`;
    box.hidden = false;
  },
  "pn-add": (b) => { pnSync(); PN.items.push({ k: b.dataset.k, t: "" }); render12(); },
  "pn-rm": (b) => { pnSync(); PN.items.splice(Number(b.dataset.i), 1); render12(); },
  "pn-mv": (b) => { pnSync(); const i = Number(b.dataset.i), j = i + Number(b.dataset.d); if (j < 0 || j >= PN.items.length) return; [PN.items[i], PN.items[j]] = [PN.items[j], PN.items[i]]; render12(); },
  "pn-reset": () => { if (!confirm("กลับไปใช้หัวข้อเริ่มต้นทั้งหมด?")) return; PN.items = PN_DEFAULT(); render12(); },
  "pn-crit-reset": () => { PN.criteria = PN_CRITERIA; pnSync(); PN.criteria = PN_CRITERIA; render12(); },
  "pn-all": (b) => { document.querySelectorAll("[data-pnplan]").forEach((x) => { x.checked = b.dataset.v === "1"; }); },
  "pn-save": (b) => busy(b, async () => {
    pnSync(); if (!PN.items.some((x) => x.k === "h")) throw new Error("ต้องมีอย่างน้อย 1 หัวข้อ");
    const sel = new Set([...document.querySelectorAll("[data-pnplan]:checked")].map((x) => x.dataset.pnplan));
    await pnSaveDoc(); await pnApply(PN.items, sel); render12(); toast(`บันทึกแล้ว · แสดงข้อ 13 ใน ${sel.size} แผน · ซ่อน ${PN.plans.length - sel.size} แผน`, "ok");
  }),
  "pn-ai": (b) => busy(b, async () => {
    pnSync(); if (!PN.items.some((x) => x.k === "l" || x.k === "d")) throw new Error("ยังไม่มีช่องให้เขียน เพิ่ม ＋ ช่องให้เขียน ก่อน");
    const sel = [...document.querySelectorAll("[data-pnplan]:checked")].map((x) => x.dataset.pnplan), c = S.course, inds = await courseIndicators(); if (!sel.length) throw new Error("ยังไม่ได้เลือกแผน");
    await pnSaveDoc(); await pnApply(PN.items, new Set(sel)); let n = 0;
    try { for (const id of sel) {
      const p = PN.plans.find((x) => x.id === id), u = (S.units ?? []).find((x) => x.id === p.unit_id); toast(`AI กำลังตรวจแผนที่ ${p.seq} (${++n}/${sel.length})...`); PN.running.add(id); { const st = document.getElementById("pnst-" + id); if (st) st.innerHTML = '<span class="pill warn">⏳ AI กำลังตรวจ</span>'; const rn = $("#pnRunN"); if (rn) rn.textContent = PN.running.size; }
      const out = await callAI(promptPostNote({ subject: subjName(c.subject_id), grade: c.grade, unit: u, plan: p, items: PN.items, criteria: PN.criteria, indicators: inds.filter((i) => (p.indicator_codes ?? []).includes(i.code)) }));
      const m = new Map((out.items ?? []).map((x) => [Number(x.i), String(x.text ?? "").trim()]));
      await pnApply(PN.items, new Set([id]), (pl, it, i) => (it.k === "l" || it.k === "d") ? (m.get(i) ?? "") : undefined); PN.running.delete(id);
    } } finally { PN.running.clear(); }
    render12(); toast(`AI เขียนบันทึกหลังแผนให้ ${sel.length} แผนแล้ว ตรวจ/แก้ที่ข้อ 4 ด้านล่าง`, "ok");
  }),
  "pn-vsave": (b) => busy(b, async () => {
    const by = new Map(); document.querySelectorAll("[data-pv]").forEach((t) => { const [id, i] = t.dataset.pv.split(":"); (by.get(id) ?? by.set(id, {}).get(id))[i] = t.value.trim(); });
    for (const [id, vals] of by) { const p = PN.plans.find((x) => x.id === id); if (!p?.sections?.post_note) continue;
      const items = p.sections.post_note.items.map((it, i) => ({ ...it, v: vals[i] ?? it.v })).map((it) => (it.v ? it : { k: it.k, t: it.t }));
      const sections = { ...p.sections, post_note: { items } }; must(await sb.from("lesson_plans").update({ sections, updated_at: new Date().toISOString() }).eq("id", id)); p.sections = sections; if (S.plan?.id === id) S.plan.sections = { ...S.plan.sections, post_note: sections.post_note }; }
    render12(); toast("บันทึกข้อความแล้ว", "ok");
  }),
  "cen-all": (b) => { document.querySelectorAll("[data-cenplan],[data-act=cen-unit]").forEach((x) => { x.checked = b.dataset.v === "1"; }); },
  "cen-unit": (b) => { document.querySelectorAll(`[data-cenplan][data-cu="${b.dataset.u}"]`).forEach((x) => { x.checked = b.checked; }); },
  "cen-del": (b) => { cenSync(); CEN.draft[Number(b.dataset.i)] = ""; render11(); },
  "cen-trait": () => { cenSync(); CEN.draft[3] = traitFormBody(TRAITS, cenHead(RUB_NAMES[3])); render11(); },
  "cen-ai": (b) => busy(b, async () => {
    cenSync(); const c = S.course, all = b.dataset.i === "all", which = all ? [0, 1, 2, 4, 5] : [Number(b.dataset.i)];
    toast("AI กำลังร่างเกณฑ์กลาง... (ประมาณ 20-60 วินาที)");
    const out = await callAI(promptCentralRubric({ subject: subjName(c.subject_id), grade: c.grade, which })); let n = 0;
    (out.rubrics ?? []).forEach((r) => { const k = Number(r.index); if (!which.includes(k)) return; const raw = Array.isArray(r.items) ? r.items.filter((x) => x && typeof x === "object" && x.item).slice(0, k === 0 ? 4 : 99) : [];
      const rn = (t, j) => `${k + 1}.${j + 1} ${String(t).replace(/^\s*\d+(\.\d+)*[.)]?\s*/, "")}`, four = false;
      const levels = raw.map((x, j) => ({ item: rn(stripQA(String(x.item)).trim(), j), l3: String(x.l3 ?? "").trim(), l2: String(x.l2 ?? "").trim(), l1: String(x.l1 ?? "").trim(), l0: String(x.l0 ?? "").trim() }));
      if (levels.length) { CEN.draft[k] = rubricFormBody({ title: cenHead(RUB_NAMES[k]), levels, rows: levels.map((l) => l.item), four, kind: k === 0 ? "K" : k === 1 ? "P" : "A" }); n++; } });
    if (all) CEN.draft[3] = CEN.draft[3] || traitFormBody(TRAITS, cenHead(RUB_NAMES[3]));
    if (!n) throw new Error("AI ตอบไม่ตรงรายการ ลองใหม่"); render11(); toast(`AI ร่างเกณฑ์กลาง ${n} รายการแล้ว ตรวจ/แก้ แล้วกดบันทึก`, "ok");
  }),
  "cen-save": (b) => busy(b, async () => {
    cenSync(); const c = S.course, rubrics = RUB_NAMES.map((_, i) => String(CEN.draft[i] ?? "").trim()), selIds = new Set([...document.querySelectorAll("[data-cenplan]:checked")].map((x) => x.dataset.cenplan));
    if (selIds.size && !rubrics.some(Boolean)) throw new Error("ยังไม่มีเกณฑ์กลางเลย เขียนหรือให้ AI ร่างก่อน");
    const { data: { user } } = await sb.auth.getUser(); await loadRefs(); const doc = cenDoc(), data = { course_id: c.id, rubrics, plans: [...selIds] };
    if (doc) must(await sb.from("reference_docs").update({ data, title: `เกณฑ์กลาง ${subjName(c.subject_id)} ป.${c.grade}` }).eq("id", doc.id));
    else must(await sb.from("reference_docs").insert({ owner_id: user.id, title: `เกณฑ์กลาง ${subjName(c.subject_id)} ป.${c.grade}`, kind: "central_rubric", source_name: "เกณฑ์กลาง", data }));
    await loadRefs(); let on = 0, off = 0; const ros = activeRoster();
    for (const p of CEN.plans) {
      const want = selIds.has(p.id), was = !!p.sections?.use_central; let sections = null;
      if (want) { sections = { ...(p.sections ?? {}), use_central: true, central_rubric: cenSnap(rubrics, p) }; on++; const full = { ...emptySections(), ...sections }; if (ros) { rosterAttach(full, ros, p.title, full.assessment.map((_, k) => k)); sections = { ...sections, attachments: full.attachments }; } }
      else if (was) { sections = { ...(p.sections ?? {}) }; delete sections.use_central; delete sections.central_rubric; off++; const full = { ...emptySections(), ...sections }; if (ros && (full.attachments ?? []).some((a) => a.title.startsWith(ROSTER_PREFIX))) { (full.attachments ?? []).filter((a) => a.title.startsWith(ROSTER_PREFIX)).forEach(() => {}); const idx = full.assessment.map((_, k) => k).filter((k) => full.attachments.some((a) => a.title === rosterTitle(full, k))); rosterAttach(full, ros, p.title, idx); sections = { ...sections, attachments: full.attachments }; } }
      if (sections) { must(await sb.from("lesson_plans").update({ sections, updated_at: new Date().toISOString() }).eq("id", p.id)); if (S.plan?.id === p.id) S.plan.sections = { ...S.plan.sections, ...sections }; if (!want && S.plan?.id === p.id) { delete S.plan.sections.use_central; delete S.plan.sections.central_rubric; } }
    }
    CEN.loaded = null; await loadPlans(); render11(); toast(`บันทึกเกณฑ์กลางแล้ว · ใช้กับ ${on} แผน${off ? ` · เลิกใช้ ${off} แผน` : ""}${ros ? " · ทำรายชื่อนักเรียนตามเกณฑ์กลางให้แล้ว" : " · ⚠ ยังไม่มีรายชื่อนักเรียน จึงยังไม่ได้ทำตารางรายชื่อ (อัปโหลดที่ตั้งค่า แล้วกดบันทึกเกณฑ์กลางอีกครั้ง)"}`, ros ? "ok" : "err");
  }),
  "t4-cen-off": (b) => busy(b, async () => { collectPlan(); const sec = S.plan.sections, ros = activeRoster(); delete sec.use_central; delete sec.central_rubric; if (ros) { const idx = sec.assessment.map((_, k) => k).filter((k) => (sec.attachments ?? []).some((a) => a.title === rosterTitle(sec, k))); if (idx.length) rosterAttach(sec, ros, S.plan.title, idx); } await savePlan(); renderPlanEditor(); toast("เลิกใช้เกณฑ์กลางของแผนนี้แล้ว กลับไปใช้เกณฑ์เดิมของแผน", "ok"); }),
  "ros-template": () => { const csv = "﻿เลขที่,ชื่อ-สกุล\n1,เด็กชายตัวอย่าง ใจดี\n2,เด็กหญิงตัวอย่าง รักเรียน\n3,\n"; return t8Download(new Blob([csv], { type: "text/csv;charset=utf-8" }), "แบบฟอร์มรายชื่อนักเรียน.csv"); },
  "ros-add": (b) => busy(b, async () => {
    const f = $("#rosFile").files[0], title = $("#rosTitle").value.trim() || "รายชื่อนักเรียน"; let text = $("#rosText").value;
    if (f) text = await f.text(); const students = parseRosterText(text);
    if (!students.length) return toast("ไม่พบรายชื่อ เลือกไฟล์หรือวางรายชื่อก่อน", "err");
    const { data: { user } } = await sb.auth.getUser(); await loadRefs(); const had = (S.refs ?? []).some((r) => r.kind === "roster" && r.data?.active);
    must(await sb.from("reference_docs").insert({ owner_id: user.id, title, kind: "roster", source_name: f?.name ?? "วางข้อความ", data: { room: title, students, active: !had } }));
    await loadRefs(); render7(); toast(`บันทึกรายชื่อ ${students.length} คนแล้ว`, "ok");
  }),
  "ros-use": (b) => busy(b, async () => { await loadRefs(); for (const r of S.refs.filter((x) => x.kind === "roster")) must(await sb.from("reference_docs").update({ data: { ...r.data, active: r.id === b.dataset.id } }).eq("id", r.id)); await loadRefs(); render7(); toast("เปลี่ยนห้องที่ใช้แล้ว (กดแนบใหม่ในแผนเพื่ออัปเดต Word)", "ok"); }),
  "t4-ros-att": (b) => busy(b, async () => {
    collectPlan(); const sec = S.plan.sections, r = activeRoster(); if (!r) throw new Error("ยังไม่มีรายชื่อนักเรียน อัปโหลดที่หน้าตั้งค่าก่อน");
    const which = b.dataset.i === "all" ? sec.assessment.map((_, k) => k) : [Number(b.dataset.i)];
    rosterAttach(sec, r, S.plan.title, which);
    await savePlan(); renderPlanEditor(); toast(`แนบรายชื่อต่อท้ายไฟล์ Word แล้ว (${which.length} รายการ)${sec.use_central ? " ตามเกณฑ์กลาง" : ""}`, "ok");
  }),
  "t4-ros-del": (b) => busy(b, async () => { collectPlan(); const sec = S.plan.sections, title = rosterTitle(sec, Number(b.dataset.i)); sec.attachments = (sec.attachments ?? []).filter((a) => a.title !== title); await savePlan(); renderPlanEditor(); }),
  "go-settings": () => document.querySelector('[data-tab="t7"]')?.click(),
  "ref-add": (b) => busy(b, async () => {
    const f = $("#refFile").files[0], title = $("#refTitle").value.trim(); if (!f) return toast("เลือกไฟล์ PDF ก่อน", "err"); if (!title) return toast("ใส่ชื่อเอกสารก่อน", "err");
    if (f.type !== "application/pdf") return toast("ใช้ได้เฉพาะไฟล์ PDF", "err");
    toast("AI กำลังอ่านเอกสาร ห้ามปิดหน้าเว็บ...");
    const data = await readCompetencyDoc(f, title, (m) => toast(m));
    const { data: { user } } = await sb.auth.getUser(); await loadRefs();
    const had = (S.refs ?? []).some((r) => r.kind === "competency" && r.data?.active);
    must(await sb.from("reference_docs").insert({ owner_id: user.id, title, kind: "competency", source_name: f.name, data: { ...data, active: !had } }));
    await loadRefs(); render7(); toast(`บันทึกแล้ว อ่านได้ ${data.competencies.length} สมรรถนะ ตรวจรายละเอียดก่อนใช้งาน`, "ok");
  }),
  "ref-use": (b) => busy(b, async () => { await loadRefs(); for (const r of S.refs.filter((x) => x.kind === "competency")) must(await sb.from("reference_docs").update({ data: { ...r.data, active: r.id === b.dataset.id } }).eq("id", r.id)); await loadRefs(); render7(); toast("เปลี่ยนเล่มที่ใช้แล้ว", "ok"); }),
  "ref-del": (b) => busy(b, async () => { if (!confirm("ลบเอกสารอ้างอิงนี้?")) return; must(await sb.from("reference_docs").delete().eq("id", b.dataset.id)); await loadRefs(); render7(); }),
  "s-save": (b) => busy(b, async () => {
    const row = { owner_id: S.user.id, school_name: $("#sSchool").value.trim(), teacher_name: $("#sTeacher").value.trim(), deputy_name: $("#sDeputy").value.trim(), director_name: $("#sDirector").value.trim(), teacher_title: $("#sTeacherT").value.trim(), deputy_title: $("#sDeputyT").value.trim(), director_title: $("#sDirectorT").value.trim(), show_deputy: $("#sShowDeputy").checked, show_director: $("#sShowDirector").checked, academic_year: $("#sYear").value.trim(), ai_model: $("#sModel").value.trim() || "gemini-2.5-flash", updated_at: new Date().toISOString() };
    S.settings = must(await sb.from("app_settings").upsert(row, { onConflict: "owner_id" }).select().single()); toast("บันทึกแล้ว", "ok");
  }),
  "s-models": (b) => busy(b, async () => { const n = await fetchModels(); toast(`พบ ${n} โมเดลที่คีย์ของคุณใช้ได้ เลือกจากรายการแล้วกดบันทึก`, "ok"); }),
  "k-add": (b) => busy(b, async () => {
    const label = $("#kLabel").value.trim() || `คีย์ ${S.keys.length + 1}`, key = $("#kVal").value.trim();
    if (!key) throw new Error("วาง API key ก่อน");
    must(await sb.from("api_keys").insert({ label, api_key: key, priority: (S.keys.at(-1)?.priority ?? 0) + 10 }));
    await reloadKeys(); toast("เพิ่มคีย์แล้ว กำลังดึงรายชื่อโมเดล...", "ok"); try { const n = await fetchModels(); toast(`เพิ่มคีย์แล้ว พบ ${n} โมเดลให้เลือก`, "ok"); } catch (e) { toast("เพิ่มคีย์แล้ว แต่ดึงรายชื่อโมเดลไม่สำเร็จ: " + e.message, "err"); }
  }),
  "k-del": async (b) => { if (!confirm("ลบคีย์นี้?")) return; must(await sb.from("api_keys").delete().eq("id", b.dataset.id)); await reloadKeys(); },
  "k-toggle": async (b) => { const k = S.keys.find((x) => x.id === b.dataset.id); must(await sb.from("api_keys").update({ enabled: !k.enabled }).eq("id", k.id)); await reloadKeys(); },
  "k-reset": async (b) => { must(await sb.from("api_keys").update({ exhausted_until: null, last_error: null, enabled: true }).eq("id", b.dataset.id)); await reloadKeys(); },
  "k-up": (b) => moveKey(b.dataset.id, -1),
  "k-down": (b) => moveKey(b.dataset.id, 1),
};
async function reloadKeys() {
  S.keys = must(await sb.from("api_keys").select(KEYCOLS).order("priority").order("created_at")); render7();
}
async function moveKey(id, d) {
  const i = S.keys.findIndex((k) => k.id === id), j = i + d; if (j < 0 || j >= S.keys.length) return;
  const order = [...S.keys]; [order[i], order[j]] = [order[j], order[i]];
  for (let n = 0; n < order.length; n++) must(await sb.from("api_keys").update({ priority: (n + 1) * 10 }).eq("id", order[n].id));
  await reloadKeys();
}

// plan editor <-> state
function setPath(obj, path, val) {
  const ks = path.split("."); let o = obj;
  ks.slice(0, -1).forEach((k) => (o = o[k] ??= (isNaN(Number(ks[ks.indexOf(k) + 1])) ? {} : [])));
  o[ks.at(-1)] = val;
}

const dsel = (i, k, map, v) => `<select data-dg="${i}" data-k="${k}">${Object.entries(map).map(([a, b]) => `<option value="${a}"${a === v ? " selected" : ""}>${b}</option>`).join("")}</select>`;
function stepImgBox(sec, i) {
  const a = sec.step_imgs?.[i] ?? [];
  const figs = sec.mfigs?.[i] ?? [], isMath = /คณิต/.test(subjName(S.course?.subject_id));
  const figHtml = figs.length || isMath ? `<div class="row" style="margin:-4px 0 6px;align-items:flex-start">${figs.map((f, k) => `<div style="position:relative;border:1px solid var(--line);border-radius:6px;padding:4px;background:#fff">${figSvg(f).svg.replace("<svg ", '<svg style="max-width:260px;height:auto" ')}<button type="button" class="btn small danger" data-act="t5-mfig-del" data-i="${i}" data-k="${k}" style="position:absolute;top:2px;right:2px;padding:0 6px">×</button></div>`).join("")}${isMath ? `<button type="button" class="btn small" data-act="t5-mfig-ai" data-i="${i}">🔢 ${figs.length ? "ให้ AI วาดรูปคณิตใหม่" : "ให้ AI วาดรูปคณิตขั้นนี้"}</button>` : ""}</div>` : "";
  return figHtml + `<div class="row" style="margin:-4px 0 10px;align-items:flex-start">${a.map((m, k) => `<div style="position:relative;max-width:150px"><img src="${m.data}" alt="" style="height:90px;border:1px solid var(--line);border-radius:6px"><button type="button" class="btn small danger" data-act="t5-simg-del" data-i="${i}" data-k="${k}" style="position:absolute;top:2px;right:2px;padding:0 6px">×</button><input data-simgcap="${i}.${k}" value="${esc(m.cap ?? "")}" placeholder="คำบรรยายใต้ภาพ" style="width:100%;font-size:12px"></div>`).join("")}<label class="btn small" style="cursor:pointer">📷 แนบภาพขั้นที่ ${i + 1}<input type="file" accept="image/*" multiple data-stepimg="${i}" style="display:none"></label>${stepBooks().length ? `<button type="button" class="btn small" data-act="t5-bookpic" data-i="${i}">📖 แนบภาพจากหนังสือ</button>${stepPages(sec.process?.[i]).map((n) => `<button type="button" class="btn small ghost" data-act="t5-bookpic" data-i="${i}" data-pg="${n}">หน้า ${n}</button>`).join("")}` : ""}</div>`;
}
function diagBox(sec, i) {
  const d = sec.diagrams?.[i];
  if (!d) return `<div class="row" style="margin:-4px 0 8px"><button type="button" class="btn small" data-act="t5-diag-add" data-i="${i}">🖼 เพิ่มรูปประกอบตอนที่ ${i + 1}</button><button type="button" class="btn small" data-act="t5-diag-ai" data-i="${i}">AI วาดรูปขั้นนี้</button></div>`;
  return `<div class="card" style="margin:-4px 0 10px;padding:8px"><div style="text-align:center">${diagramSvg(d).replace("<svg ", '<svg style="max-width:100%;height:auto" ')}<div><b>${diagCaption(i)}</b></div></div>
  <div class="row small">${dsel(i, "formation", FORMATIONS, d.formation)} ${dsel(i, "teacher", TEACHERS, d.teacher)} นร. <input type="number" min="2" max="40" value="${d.students}" data-dg="${i}" data-k="students" style="width:60px"> คน/แถว <input type="number" min="1" max="10" value="${d.perRow}" data-dg="${i}" data-k="perRow" style="width:55px"></div>
  <div class="row small">อุปกรณ์: ${Object.entries(EQUIP).map(([a, b]) => `<label><input type="checkbox" data-dgeq="${i}" value="${a}"${(d.equipment ?? []).some((e) => e.type === a) ? " checked" : ""}> ${b}</label>`).join(" ")} <input data-dg="${i}" data-k="note" value="${esc(d.note ?? "")}" placeholder="ข้อความสั้น เช่น แถวละ 5 คน" style="flex:1;min-width:120px"></div>
  <div class="row"><button type="button" class="btn small" data-act="t5-diag-ai" data-i="${i}">AI วาดใหม่</button><button type="button" class="btn small" data-act="t5-diag-del" data-i="${i}">ลบรูป</button></div></div>`;
}
async function drawDiagrams(which) {
  collectPlan(); const sec = S.plan.sections, c = S.course;
  const out = await callAI(promptDiagrams({ title: S.plan.title, process: sec.process ?? [], subject: subjName(c.subject_id) }));
  const arr = Array.isArray(out.diagrams) ? out.diagrams : []; let n = 0;
  sec.diagrams ??= [];
  which.forEach((i) => { const sp = cleanSpec(arr[i]); if (sp) { sec.diagrams[i] = sp; n++; } });
  if (!n) throw new Error("AI ตอบไม่ครบ ลองใหม่");
  await savePlan(); renderPlanEditor(); toast(`วาดรูปประกอบ ${n} ขั้นแล้ว ปรับได้ที่ใต้แต่ละขั้น`, "ok");
}
// ข้อพฤติกรรมที่ครูเลือกสังเกตจริง (ไม่เกิน 5) เฉพาะที่ยังอยู่ในคุณลักษณะที่เลือกในข้อ 5
const traitPick = (sec) => { const ok = new Set(traitBehaviors(sec.traits).map((b) => b.code)); return (sec.trait_pick ?? []).filter((c) => ok.has(c)); };
function traitPicker(sec) {
  const all = traitBehaviors(sec.traits), pk = new Set(traitPick(sec)); if (!all.length) return "";
  let g = "";
  return `<details class="card" style="padding:8px;background:var(--panel2)" ${pk.size ? "open" : ""}><summary><b class="small">🎯 เลือกเฉพาะข้อที่สังเกตจริงในคาบนี้ (ไม่เกิน 5 ข้อ)</b> <span class="pill ${pk.size ? "ok" : ""}" id="tpCount">${pk.size ? `เลือก ${pk.size} ข้อ` : "ยังไม่เลือก = ใช้ทุกข้อ"}</span></summary>
    <div class="muted small">ติ๊กไม่เกิน 5 ข้อ ใบเกณฑ์จะเหลือเท่าที่เลือก และใบรายชื่อเป็นตารางติ๊กรายข้อได้ (ไม่ติ๊กเลย = ใช้ทุกข้อตามเดิม) แบบประเมินด้านล่างจะสร้างใหม่ทุกครั้งที่เปลี่ยน แนบรายชื่อใหม่อีกครั้งหลังเลือก</div>
    ${all.map((b) => { const h = b.group !== g ? `<div class="small"><b>${esc(b.group)}</b></div>` : ""; g = b.group; return `${h}<label class="small" style="display:block"><input type="checkbox" data-tpick="${b.code}" ${pk.has(b.code) ? "checked" : ""}> ${b.code} ${esc(b.text)}</label>`; }).join("")}
    <div class="row"><button type="button" class="btn small" data-act="t4-tpick-clear">ล้างที่เลือก (ใช้ทุกข้อ)</button></div></details>`;
}
// แบบประเมินคุณลักษณะ (ข้อ 17) ต้องตามคุณลักษณะที่ติ๊กในข้อ 5 เสมอ — สร้าง/ปรับใหม่อัตโนมัติเมื่อรายการในข้อ 5 เปลี่ยน
function syncTraitRubric(sec) {
  const i = (sec.assessment ?? []).findIndex((_, k) => isTraitItem(sec, k)), tr = (sec.traits ?? []).filter((t) => TRAITS.includes(t));
  if (i < 0 || !tr.length) return -1;
  const pk = traitPick(sec), key = tr.join("|") + (pk.length ? "#" + pk.join(",") : ""); if (sec.rubric_traits === key && String(sec.rubric?.[i] ?? "").trim()) return -1;
  const body = traitFormBody(tr, rubHeading(sec, i), pk); if (!body) return -1;
  sec.rubric ??= []; sec.rubric[i] = body; sec.rubric_traits = key;
  const ex = (sec.attachments ?? []).find((a) => a.title === rubTitle(sec, i)); if (ex) { ex.body = body; ex.compact = true; }
  return i;
}
// ให้ AI เขียนเนื้อหาหัวข้อที่ครูเพิ่มเอง (ต่อจากที่ครูพิมพ์ไว้ ถ้ามี)
function promptCustom(plan, c, bl) {
  const x = plan.sections ?? {}, proc = (x.process ?? []).map((t, i) => `${PROCESS_STEPS[i]}: ${String(t || "-").replace(/\s+/g, " ").slice(0, 400)}`).join("\n");
  return `ช่วยเขียนเนื้อหาของหัวข้อ "${c.title}" ที่ครูเพิ่มเข้าในแผนการจัดการเรียนรู้ เรื่อง ${plan.title} (ชั้นประถม)
จุดประสงค์: K ${x.objectives?.K || "-"} | P ${x.objectives?.P || "-"} | A ${x.objectives?.A || "-"}
สาระการเรียนรู้: ${String(x.content || "-").slice(0, 400)}
กิจกรรมการเรียนรู้ (ย่อ):
${proc}
${String(bl?.v ?? "").trim() ? `ที่ครูพิมพ์ไว้แล้ว (ให้เขียนต่อ/ปรับปรุงให้สมบูรณ์ ห้ามขัดกับที่ครูเขียน):\n${bl.v}` : ""}

เขียนเป็นภาษาไทยสุภาพ กระชับ ใช้ได้จริงในห้องเรียนประถม ${bl?.k === "list" ? "หนึ่งบรรทัดต่อหนึ่งข้อ ไม่ต้องใส่เลขนำหน้า" : "หนึ่งบรรทัดต่อหนึ่งย่อหน้า"} ไม่เกิน 8 บรรทัด
ตอบ JSON: {"body":"เนื้อหาหลายบรรทัดคั่นด้วย \\n"}`;
}
// ให้ AI เขียน prompt สร้างรูปใบงาน/ใบความรู้ จากข้อความที่ครูแนบไว้ในหัวข้อเดียวกัน
function promptCustomImage(plan, c, bl) {
  const src = customBlocks(c).filter((x) => ["text", "list", "table"].includes(x.k)).map((x) => x.k === "table" ? [(x.cols ?? []).join(" | "), ...(x.rows ?? []).map((r) => r.join(" | "))].join("\n") : x.v).filter(Boolean).join("\n").slice(0, 3500);
  const grade = S.course?.grade ?? "", ws = bl.style !== "kn";
  return `เขียน "คำสั่งสร้างรูป" (prompt ภาษาอังกฤษ ที่มีข้อความภาษาไทยที่ต้องปรากฏในรูปเขียนเป็นภาษาไทยที่สะกดถูกต้องครบถ้วน) สำหรับวางใน ChatGPT เพื่อสร้าง${ws ? "ใบงาน" : "ใบความรู้"} 1 หน้า A4 แนวตั้ง จากเนื้อหาของครูด้านล่าง
เรื่อง: ${plan.title ?? ""} ${grade ? "(นักเรียนชั้นประถมศึกษาปีที่ " + grade + ")" : "(นักเรียนประถม)"} · หัวข้อ: ${c.title}
เนื้อหาที่ครูแนบ:
${src}

ข้อกำหนด:
${ws ? "- เป็นใบงานลายเส้นขาว-ดำ (coloring-book style) มีช่องชื่อ-ชั้น-เลขที่ ช่องคะแนนมุมล่าง \"คะแนน ..... / N\" และมีคะแนนกำกับแต่ละข้อ (N = ผลรวมทุกข้อ) สร้างข้อคำถาม/กิจกรรม 4-6 ข้อจากเนื้อหา ให้ช่องเว้นตอบ/เส้นประเพียงพอ ห้ามใส่เฉลยในรูป" : "- เป็นใบความรู้/อินโฟกราฟิกสีสันสดใสเหมาะเด็กประถม สรุปเนื้อหาเป็นหัวข้อสั้น ๆ พร้อมภาพประกอบน่ารัก ข้อความไม่แน่นเกินไป ตัวอักษรใหญ่อ่านง่าย"}
- ใช้ข้อความภาษาไทยตามเนื้อหาของครูให้มากที่สุด ห้ามแต่งข้อมูลผิดไปจากที่ครูเขียน และระบุข้อความไทยทุกบรรทัดที่ต้องปรากฏให้ชัดใน prompt
- ระบุ layout ชัดเจน: หัวกระดาษ ลำดับข้อ ตำแหน่งภาพประกอบ ขอบกระดาษ
ตอบ JSON: {"prompt":"คำสั่งสร้างรูปทั้งหมด"}`;
}
// ตรวจว่าคุณลักษณะ (ข้อ 5) / จุดเน้น 3Rs 8Cs (ข้อ 8) ที่ติ๊กไว้ ตรงกับกิจกรรมจริงของแผนไหม
function promptCheckSel(plan, kind) {
  const x = plan.sections ?? {}, proc = (x.process ?? []).map((t, i) => `${PROCESS_STEPS[i]}: ${String(t || "-").replace(/\s+/g, " ").slice(0, 600)}`).join("\n");
  const lists = kind === "traits" ? `คุณลักษณะอันพึงประสงค์ (เลือกจากรายการนี้เท่านั้น ใช้ข้อความตรงทุกตัวอักษร):\n${TRAITS.join("\n")}\nที่ครูติ๊กไว้ตอนนี้: ${(x.traits ?? []).join(", ") || "-"}`
    : `3Rs (ข้อความตรงทุกตัวอักษร):\n${R3.join("\n")}\n8Cs (ข้อความตรงทุกตัวอักษร):\n${C8.join("\n")}\nที่ครูติ๊กไว้ตอนนี้: ${[...(x.focus?.r3 ?? []), ...(x.focus?.c8 ?? [])].join(", ") || "-"}`;
  return `ตรวจสอบแผนการจัดการเรียนรู้ เรื่อง ${plan.title}
จุดประสงค์: K ${x.objectives?.K || "-"} | P ${x.objectives?.P || "-"} | A ${x.objectives?.A || "-"}
สาระการเรียนรู้: ${String(x.content || "-").slice(0, 600)}
กิจกรรมการเรียนรู้:
${proc}

${lists}

ให้เลือกเฉพาะรายการที่เห็นได้จริงจากกิจกรรม/จุดประสงค์ของแผนนี้ (ประเมินได้จริงในคาบ) ${kind === "traits" ? "2-4 ข้อ" : "3Rs 1-3 ข้อ และ 8Cs 2-4 ข้อ"} พร้อมเหตุผลสั้น ๆ ที่อ้างกิจกรรมในแผน
ตอบ JSON: {"selected":["ข้อความตรงตามรายการ"],"reasons":{"ข้อความตรงตามรายการ":"เหตุผลสั้น ๆ อ้างกิจกรรม"},"summary":"สรุป 1-2 ประโยค ว่าที่ครูติ๊กไว้ตรงกับแผนหรือไม่"}`;
}
function collectPlan() {
  const p = S.plan; if (!p || !$("#pTitle")) return;
  p.title = $("#pTitle").value.trim() || p.title; p.hours = Math.max(1, num($("#pHours").value)); p.status = $("#pStatus").value;
  $$("#t4edit [data-p]").forEach((el) => setPath(p.sections, el.dataset.p, el.value));
  $$("#t4edit [data-simgcap]").forEach((el) => { const [i, k] = el.dataset.simgcap.split(".").map(Number), m = p.sections.step_imgs?.[i]?.[k]; if (m) m.cap = el.value; });
  $$("#t4edit [data-dg]").forEach((el) => { const d = p.sections.diagrams?.[Number(el.dataset.dg)]; if (d) d[el.dataset.k] = el.type === "number" ? Number(el.value) : el.value; });
  $$("#t4edit [data-dgeq]").forEach((el) => { const d = p.sections.diagrams?.[Number(el.dataset.dgeq)]; if (!d) return; d.equipment = (d.equipment ?? []).filter((e) => e.type !== el.value); if (el.checked) d.equipment.push({ type: el.value, at: el.value === "line" ? "center" : "front" }); });
  if (p.sections.diagrams) p.sections.diagrams = p.sections.diagrams.map((d) => (d ? cleanSpec(d) : d));
  const groups = {};
  $$("#t4edit [data-pc]").forEach((el) => { (groups[el.dataset.pc] ??= []); if (el.checked) groups[el.dataset.pc].push(el.value); });
  Object.entries(groups).forEach(([path, v]) => setPath(p.sections, path, v));
  syncTraitRubric(p.sections);
}

const QA_PATHS = ["objectives.K", "objectives.P", "objectives.A", "objectives.S", "content", "key_idea", "media", "competencies.key", "sufficiency.moderation", "sufficiency.reason", "sufficiency.immunity", "sufficiency.knowledge", "sufficiency.morality", "resources.inside", "resources.outside", "resources.local"];
function cleanQA(sec) { let n = 0; const fix = (path) => { const v = pGet(sec, path); if (typeof v === "string" && /ครูถามว่า|^[\s\-•]*คำถาม\s*[:：]|ตัวอย่างคำตอบ/.test(v)) { pSet(sec, path, stripQA(v)); n++; } }; QA_PATHS.forEach(fix); (sec.assessment ?? []).forEach((a) => ["method", "tool", "criteria"].forEach((k) => { if (typeof a[k] === "string" && /ครูถามว่า|ตัวอย่างคำตอบ/.test(a[k])) { a[k] = stripQA(a[k]); n++; } })); return n; }
// split a process answer that came back as one blob / one array item into 5 steps by "ขั้นที่ N" markers
function splitProcess(v) {
  let arr = Array.isArray(v) ? v.map((x) => String(x ?? "")) : [String(v ?? "")];
  const mk = /(?:^|\n)\s*(?:#+\s*|\*+\s*)?ขั้น(?:ที่)?\s*([1-5๑-๕])\b/g;
  const blob = arr.filter((x) => (x.match(mk) ?? []).length >= 2);
  if (!blob.length && arr.length >= 5) return arr.slice(0, 5);
  if (!blob.length && arr.filter((x) => x.trim()).length > 1) return Array.from({ length: 5 }, (_, i) => arr[i] ?? "");
  const text = arr.join("\n"), out = ["", "", "", "", ""], idx = [...text.matchAll(/(?:^|\n)\s*(?:#+\s*|\*+\s*)?ขั้น(?:ที่)?\s*([1-5๑-๕])\b/g)];
  if (idx.length < 2) return Array.from({ length: 5 }, (_, i) => arr[i] ?? "");
  idx.forEach((m, j) => { const n = "๑๒๓๔๕".includes(m[1]) ? "๑๒๓๔๕".indexOf(m[1]) : Number(m[1]) - 1, st = m.index + (text[m.index] === "\n" ? 1 : 0), en = j + 1 < idx.length ? idx[j + 1].index : text.length; out[n] = (out[n] ? out[n] + "\n" : "") + text.slice(st, en).trim(); });
  return out;
}
function planFromOut(out, prev) {
  const base = emptySections(), lines = (v) => Array.isArray(v) ? v.join("\n") : String(v ?? "");
  const r = planFromOut0(out, prev, base, lines); cleanQA(r);
  if (out.extra && typeof out.extra === "object") for (const c of r.custom ?? []) { const t = out.extra[c.title]; if (!t) continue; const bl = customBlocks(c), tb = bl.find((x) => x.k === "text"); if (tb && !String(tb.v ?? "").trim()) tb.v = Array.isArray(t) ? t.join("\n") : String(t); else if (!tb) bl.unshift({ k: "text", v: String(t) }); }
  delete r.extra; return r;
}
function planFromOut0(out, prev, base, lines) {
  return {
    ...base, ...out,
    objectives: { ...base.objectives, ...out.objectives },
    competencies: { ...base.competencies, ...out.competencies },
    sufficiency: { ...base.sufficiency, ...out.sufficiency },
    resources: { inside: lines(out.resources?.inside), outside: lines(out.resources?.outside) || "-", local: lines(out.resources?.local) || "-" },
    focus: prev.focus ?? base.focus, order: prev.order, custom: prev.custom ?? [], hide: prev.hide,
    attachments: prev.attachments ?? [], videos: prev.videos ?? [], media_kit: prev.media_kit ?? [], cards: prev.cards, rubric: prev.rubric ?? [],
    process: splitProcess(out.process),
    mfigs: Array.isArray(out.figures) ? Array.from({ length: 5 }, (_, i) => cleanFigs(Array.isArray(out.figures[i]) ? out.figures[i] : [])) : (prev.mfigs ?? []),
    diagrams: Array.isArray(out.diagrams) ? Array.from({ length: 5 }, (_, i) => cleanSpec(out.diagrams[i])) : (prev.diagrams ?? []),
    content: lines(out.content), media: lines(out.media), traits: (out.traits ?? []).filter((t) => TRAITS.includes(t)),
    assessment: base.assessment.map((a, i) => ({ ...a, ...(out.assessment?.[i] ?? {}), item: a.item })),
  };
}
async function aiDraftCompute(plan, keyOffset) {
  const all = await courseIndicators(), c = S.course;
  const out = await callAI(promptPlan({
    school: S.settings?.school_name, subject: subjName(c.subject_id), grade: c.grade, courseCode: c.course_code, unit: S.unit,
    plan, indicators: all.filter((i) => plan.indicator_codes.includes(i.code)),
    siblings: S.plans.filter((x) => x.unit_id === plan.unit_id).map((x) => ({ id: x.id, title: x.title })), brief: plan.sections?.brief ?? "",
    extra: tplExtra(), renamed: tplRenamed(), books: bookGuide(c),
  }), { keyOffset });
  const draft = { out, focus: null }, f = plan.sections?.focus;
  // ข้อ 8: ให้ AI เลือก 3Rs 8Cs ให้เอง (เฉพาะเมื่อครูยังไม่ได้ติ๊ก; ถ้าพลาดก็ข้าม)
  if (!(f?.r3?.length || f?.c8?.length)) {
    try {
      const tmp = { ...plan, sections: planFromOut(out, plan.sections ?? {}) };
      const o = await callAI(promptCheckSel(tmp, "focus"), { keyOffset }), sel = (Array.isArray(o.selected) ? o.selected : []).map(String);
      const r3 = sel.filter((t) => R3.includes(t)), c8 = sel.filter((t) => C8.includes(t));
      if (r3.length || c8.length) draft.focus = { r3, c8 };
    } catch (e) { console.warn("focus auto-fill skipped", e); }
  }
  return draft;
}
function aiDraftApply(plan, d) {
  plan.sections = planFromOut(d.out, plan.sections ?? {});
  const f = plan.sections.focus;
  if (d.focus && !(f?.r3?.length || f?.c8?.length)) plan.sections.focus = { ...(f ?? {}), ...d.focus };
}
async function aiDraftPlan(plan) { aiDraftApply(plan, await aiDraftCompute(plan)); }

// ---------- ร่างแผนเบื้องหลังหลายแผนพร้อมกัน (แต่ละงานเริ่มที่ API key คนละตัว) ----------
S.jobs = new Map(); let jobSeq = 0;
function jobMarks() {
  const ids = new Set(S.jobs.keys());
  document.querySelectorAll("select option").forEach((o) => { const run = ids.has(o.value); if (run && !o.textContent.startsWith("⏳ ")) o.textContent = "⏳ " + o.textContent; else if (!run && o.textContent.startsWith("⏳ ")) o.textContent = o.textContent.slice(2); });
  document.querySelectorAll('[data-act="t4-ai"]').forEach((b) => { const run = S.jobs.has(S.plan?.id), t = run ? "⏳ AI กำลังร่างแผนนี้..." : "ให้ AI ร่างแผนนี้"; if (b.disabled !== run) b.disabled = run; if (b.textContent !== t) b.textContent = t; });
  let bar = $("#jobbar"); if (!bar) { bar = document.createElement("div"); bar.id = "jobbar"; bar.style.cssText = "position:fixed;left:12px;bottom:12px;z-index:50;background:#1f2937;color:#fff;padding:8px 12px;border-radius:10px;font-size:14px;box-shadow:0 2px 8px #0004;max-width:80vw"; document.body.appendChild(bar); }
  const h = S.jobs.size ? `<span class="spin"></span> AI กำลังร่าง ${S.jobs.size} แผน (เบื้องหลัง): ${[...S.jobs.values()].map((j) => "แผนที่ " + j.seq).join(", ")} — ไปทำอย่างอื่นหรือกดร่างแผนอื่นต่อได้` : "";
  bar.hidden = !S.jobs.size; if (bar.innerHTML !== h) bar.innerHTML = h;
}
let jmT = 0; new MutationObserver(() => { if (!jmT) jmT = requestAnimationFrame(() => { jmT = 0; if (S.jobs?.size || document.querySelector("select option")) jobMarks(); }); }).observe(document.body, { childList: true, subtree: true });
async function startDraftJob(planId) {
  if (S.jobs.has(planId)) return;
  const snap = JSON.parse(JSON.stringify(S.plans.find((x) => x.id === planId) ?? S.plan)), off = jobSeq++;
  S.jobs.set(planId, { seq: snap.seq, title: snap.title }); jobMarks();
  toast(`เริ่มให้ AI ร่างแผนที่ ${snap.seq} แล้ว (ทำงานเบื้องหลัง · สลับใช้คีย์คนละตัวกับแผนอื่น) เลือกแผนอื่นแล้วกดร่างต่อได้เลย`, "ok");
  try {
    const d = await aiDraftCompute(snap, off);
    const fresh = must(await sb.from("lesson_plans").select("*").eq("id", planId).single()), tmp = { ...fresh, sections: fresh.sections ?? {} };
    aiDraftApply(tmp, d);
    await updatePlanRow(planId, { sections: tmp.sections });
    const cur = S.plan?.id === planId; await loadPlans();
    if (cur && S.plan) { S.plan = S.plans.find((x) => x.id === planId) ?? S.plan; if ($("#t4edit")) renderPlanEditor(); }
    toast(`✔ AI ร่างแผนที่ ${snap.seq} เสร็จแล้ว (ตรวจก่อนใช้จริง)`, "ok");
  } catch (e) { console.error(e); toast(`แผนที่ ${snap.seq}: ${e.message ?? e}`, "err"); }
  finally { S.jobs.delete(planId); jobMarks(); }
}
const PLAN_FIELDS = ["objectives.K", "objectives.P", "objectives.A", "objectives.S", "content", "key_idea", "media", "competencies.key", "sufficiency.moderation", "sufficiency.reason", "sufficiency.immunity", "sufficiency.knowledge", "sufficiency.morality", "resources.inside", "process.0", "process.1", "process.2", "process.3", "process.4", "traits", ...[0, 1, 2, 3].flatMap((i) => ["method", "tool", "criteria"].map((k) => `assessment.${i}.${k}`))];
const pGet = (o, path) => path.split(".").reduce((x, k) => x?.[k], o);
const pSet = (o, path, v) => { const ks = path.split("."), last = ks.pop(); ks.reduce((x, k) => (x[k] ??= {}), o)[last] = v; };
const pEmpty = (v) => v == null || (Array.isArray(v) ? !v.length : !String(v).trim() || String(v).trim() === "-");
async function updatePlanRow(id, patch) {
  must(await sb.from("lesson_plans").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id));
}
async function swapSeq(a, b) {
  const T = 100000 + Math.floor(Math.random() * 1000);
  await updatePlanRow(a.id, { seq: T }); await updatePlanRow(b.id, { seq: a.seq }); await updatePlanRow(a.id, { seq: b.seq });
}
async function checkCourse() {
  const ids = S.units.map((u) => u.id);
  const plans = must(await sb.from("lesson_plans").select("unit_id,title,hours,indicator_codes,sections,status").in("unit_id", ids));
  const probs = [];
  const courseCodes = new Set(S.rows.flatMap((r) => r.indicator_codes ?? []));
  const usedInUnits = new Set(S.units.flatMap((u) => u.indicator_codes ?? []));
  const lostCodes = [...courseCodes].filter((c) => !usedInUnits.has(c));
  if (lostCodes.length) probs.push(`ตัวชี้วัดในโครงสร้างรายวิชาที่ไม่มีหน่วยรองรับ: ${lostCodes.join(", ")}`);
  let draftCount = 0, total = 0;
  S.units.forEach((u) => {
    const ps = plans.filter((p) => p.unit_id === u.id), h = sum(ps.map((p) => num(p.hours)));
    const tag = `หน่วยที่ ${u.seq} ${u.name}`;
    if (!ps.length) probs.push(`${tag}: ยังไม่มีแผน`);
    else if (h !== num(u.hours)) probs.push(`${tag}: ชั่วโมงแผนรวม ${h} ไม่เท่ากับ ${u.hours}`);
    const covered = new Set(ps.flatMap((p) => p.indicator_codes ?? []));
    const miss = (u.indicator_codes ?? []).filter((c) => !covered.has(c));
    if (ps.length && miss.length) probs.push(`${tag}: ตัวชี้วัดที่ไม่มีแผนรองรับ: ${miss.join(", ")}`);
    ps.forEach((p) => { total++; if (!String(p.sections?.key_idea ?? "").trim()) draftCount++; if (!(p.indicator_codes ?? []).length) probs.push(`${tag} · "${p.title}": ยังไม่เลือกตัวชี้วัด`); });
  });
  if (draftCount) probs.push(`แผนที่ยังไม่มีเนื้อหา: ${draftCount} จาก ${total} แผน`);
  openModal(`<h3>ตรวจความครบถ้วนทั้งรายวิชา</h3>${probs.length ? `<ul>${probs.map((x) => `<li>⚠ ${esc(x)}</li>`).join("")}</ul>` : "<p>✅ ครบถ้วน ไม่พบปัญหา</p>"}<div class="row"><button class="btn" data-act="close-modal">ปิด</button></div>`);
}
async function savePlan() {
  const p = S.plan;
  if (p.sections?.use_unit_test && S.unit && p.unit_id === S.unit.id) { const sn = utSnap(p); if (sn) p.sections.unit_test_snap = sn; }
  if (p.sections?.use_central) { const d = cenDoc(); if (d) p.sections.central_rubric = cenSnap(d.data.rubrics ?? [], p); }
  must(await sb.from("lesson_plans").update({ title: p.title, hours: p.hours, status: p.status, indicator_codes: p.indicator_codes, sections: p.sections, updated_at: new Date().toISOString() }).eq("id", p.id));
  await loadPlans();
}
async function exportCtx(unit = S.unit) {
  const c = S.course, cs = csOfCourse(c), inds = await courseIndicators();
  const stds = cs?.content?.standards ?? (await loadStds(c.curriculum_id, c.subject_id));
  return { school: S.settings?.school_name ?? "", teacher: S.settings?.teacher_name ?? "", deputy: S.settings?.deputy_name ?? "", director: S.settings?.director_name ?? "", teacherTitle: S.settings?.teacher_title || "ครูผู้สอน", deputyTitle: S.settings?.deputy_title || "รองผู้อำนวยการ", directorTitle: S.settings?.director_title || "ผู้อำนวยการ", showDeputy: S.settings?.show_deputy !== false, showDirector: S.settings?.show_director !== false, year: S.settings?.academic_year ?? "", course: c, unit, subject: subjName(c.subject_id), indicators: inds, standards: stds, thNum };
}

// indicator picker modal
function pickIndicators(all, current, onOk) {
  openModal(`<h3>เลือกตัวชี้วัด</h3><div class="list" style="max-height:55vh;overflow:auto">${all.map((i) => `<label style="flex-direction:row;gap:10px;align-items:flex-start;color:var(--text);background:var(--panel2);padding:8px;border-radius:8px"><input type="checkbox" value="${esc(i.code)}" ${current.includes(i.code) ? "checked" : ""}><span><b>${esc(i.code)}</b> ${esc(i.description)}</span></label>`).join("") || '<div class="muted">ไม่มีตัวชี้วัดให้เลือก (ต้องเลือกตัวชี้วัดในระดับก่อนหน้าก่อน)</div>'}</div>
  <div class="row" style="margin-top:12px"><button class="btn primary" id="mOk">ตกลง</button><button class="btn" id="mCancel">ยกเลิก</button></div>`);
  $("#mCancel").onclick = closeModal;
  $("#mOk").onclick = () => { const codes = $$("#modalBody input:checked").map((x) => x.value); closeModal(); onOk(codes); };
}

Object.assign(actions, {
  "t8-all": () => { (T8.plans ?? []).forEach((p) => T8.sel.add(p.id)); render8(); },
  "t8-none": () => { T8.sel.clear(); render8(); },
  "t8-prev": (b) => busy(b, async () => {
    const box = document.getElementById("t8pv-" + b.dataset.id); if (!box) return;
    if (!box.classList.contains("hidden")) { box.classList.add("hidden"); box.innerHTML = ""; return; }
    const p = T8.plans.find((x) => x.id === b.dataset.id), u = S.units.find((x) => x.id === p.unit_id), { planPreviewHtml } = await import("./preview.js");
    const ctx = await exportCtx(u); box.innerHTML = `<div class="small muted">พรีวิว — กด 👁 อีกครั้งเพื่อปิด</div>` + planPreviewHtml(ctx, { ...p, indicator_codes: p.indicator_codes ?? [], sections: p.sections ?? {} }); box.classList.remove("hidden");
  }),
  "t8-pdf1": (b) => busy(b, async () => { const p = T8.plans.find((x) => x.id === b.dataset.id); await printPlansPdf([p], T8.names[p.id] || t8Name(p)); }),
  "t8-pdf": (b) => busy(b, async () => { const l = t8Chosen(); if (!l.length) return toast("ยังไม่ได้เลือกแผน", "err"); await printPlansPdf(l, l.length === 1 ? (T8.names[l[0].id] || t8Name(l[0])) : `${S.course?.course_code || "แผน"}_${l.length}แผน`); }),
  "t8-one": (b) => busy(b, async () => { const p = T8.plans.find((x) => x.id === b.dataset.id); const [f] = await t8Files([p]); await t8Download(f.blob, f.name); }),
  "t8-unit": (b) => busy(b, async () => { const u = S.units.find((x) => x.id === b.dataset.id); const m = await import("./export.js"); const { blob, name } = await m.planBlob(await exportCtx(u), T8.plans.filter((p) => p.unit_id === u.id)); await t8Download(blob, name); }),
  "t8-each": (b) => busy(b, async () => { const l = t8Chosen(); if (!l.length) return toast("ยังไม่ได้เลือกแผน", "err"); for (const f of await t8Files(l)) { await t8Download(f.blob, f.name); await new Promise((r) => setTimeout(r, 600)); } }),
  "t8-zip": (b) => busy(b, async () => {
    const l = t8Chosen(); if (!l.length) return toast("ยังไม่ได้เลือกแผน", "err");
    const JSZip = (await import("https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm")).default;
    const z = new JSZip(); for (const f of await t8Files(l)) z.file(f.name, f.blob);
    await t8Download(await z.generateAsync({ type: "blob" }), `${safeName(S.course.course_code || "แผน")}_แผนรายคาบ.zip`);
  }),
  "t8-csv": (b) => busy(b, async () => {
    const inds = await courseIndicators(); const q = (x) => `"${String(x ?? "").replace(/"/g, '""')}"`;
    const csv = "\ufeffรหัส,ตัวชี้วัด\n" + inds.map((i) => `${q(i.code)},${q(i.description)}`).join("\n");
    await t8Download(new Blob([csv], { type: "text/csv;charset=utf-8" }), `${safeName(S.course.course_code || "course")}_ตัวชี้วัด.csv`);
  }),
  "t8-json": (b) => busy(b, async () => {
    const data = { course: S.course, units: S.units, plans: T8.plans ?? [], indicators: await courseIndicators() };
    await t8Download(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }), `${safeName(S.course.course_code || "course")}_ข้อมูล.json`);
  }),
});

Object.assign(actions, {
  "t9-cur": (b) => busy(b, async () => { const cx = await t9Ctx(b.dataset.id); if (!cx.doc?.course_description) await t9Draft(cx); await t9Save(await (await import("./curdoc.js")).buildCurriculumDoc(cx), `หลักสูตร_${cx.courseCode || cx.courseName}`); render9(); }),
  "t9-sch": (b) => busy(b, async () => { const cx = await t9Ctx(b.dataset.id); await t9Save(await (await import("./curdoc.js")).buildScheduleDoc(cx), `โครงสร้างกำหนดการสอน_${cx.courseCode || cx.courseName}`); }),
  "t9-units": (b) => busy(b, async () => { const cx = await t9Ctx(b.dataset.id); await t9Save(await (await import("./partdoc.js")).buildUnitsDoc(cx), `หน่วยการเรียนรู้_${cx.courseCode || cx.courseName}`); }),
  "t9-planlist": (b) => busy(b, async () => {
    const cx = await t9Ctx(b.dataset.id), ids = cx.units.map((u) => u.id);
    const plans = ids.length ? must(await sb.from("lesson_plans").select("id,unit_id,seq,title,hours,indicator_codes,status,planned_date").in("unit_id", ids)) : [];
    if (!plans.length) throw new Error("รายวิชานี้ยังไม่มีแผนการสอน");
    await t9Save(await (await import("./partdoc.js")).buildPlanListDoc(cx, plans), `รายการแผนการสอน_${cx.courseCode || cx.courseName}`);
  }),
  "t9-schstruct": (b) => busy(b, async () => {
    const c = S.courses.find((x) => x.id === b.dataset.id), r = must(await sb.from("school_structures").select("data").eq("curriculum_id", c.curriculum_id).maybeSingle());
    if (!r?.data?.time) throw new Error("ยังไม่ได้สร้างโครงสร้างหลักสูตรสถานศึกษาในแถบ 0 (กดบันทึกก่อน)");
    await t9Save(await (await import("./partdoc.js")).buildSchoolStructDoc({ data: r.data, subjects: S.subjects, school: S.settings?.school_name ?? "", curriculumName: S.curricula.find((x) => x.id === c.curriculum_id)?.name ?? c.curriculum_id, thNum }), `โครงสร้างหลักสูตรสถานศึกษา_${c.curriculum_id}`);
  }),
  "t9-hour": (b) => busy(b, async () => {
    const cx = await t9Ctx(b.dataset.id), cur = await import("./curdoc.js");
    const ids = cx.units.map((u) => u.id);
    cx.plans = ids.length ? must(await sb.from("lesson_plans").select("id,unit_id,seq,title,hours,indicator_codes,planned_date").in("unit_id", ids).order("seq")).map((x) => ({ ...x, indicator_codes: x.indicator_codes ?? [] })) : [];
    cx.model = cur.hourlyModel(cx); HOURLY = cx;
    if (!cx.model.issues.length) return t9HourSave();
    openModal(`<h3>ตรวจความสอดคล้องก่อนสร้างกำหนดการรายชั่วโมง</h3><p class="muted small">พบ ${cx.model.issues.length} จุดที่ไม่ตรงกัน แก้ที่แถบ 3-5 แล้วกดใหม่ หรือจะดาวน์โหลดทั้งอย่างนี้ก็ได้</p>
      <div class="list" style="max-height:50vh;overflow:auto">${cx.model.issues.map((i) => `<div class="item small">⚠ ${esc(i)}</div>`).join("")}</div>
      <div class="row" style="margin-top:10px"><button class="btn primary" data-act="t9-hour-go">ดาวน์โหลดต่อ</button><button class="btn" data-act="close-modal">ยกเลิก</button></div>`);
  }),
  "t9-hour-go": (b) => busy(b, async () => { closeModal(); await t9HourSave(); }),
  "t9-aidoc": (b) => busy(b, async () => { const cx = await t9Ctx(b.dataset.id); await t9Draft(cx); toast("AI ร่างเนื้อหาหลักสูตรแล้ว กด 'หลักสูตรสถานศึกษา (Word)' เพื่อโหลด", "ok"); render9(); }),
  "t9-all": (b) => busy(b, async () => {
    const code = $("#t9code").value.trim(), name = $("#t9name").value.trim(), total = num($("#t9hours").value), sem = Number($("#t9sem").value);
    if (!name || !total) throw new Error("กรอกชื่อรายวิชาและชั่วโมงทั้งปี");
    t9Msg("1/5 ดึงมาตรฐานและตัวชี้วัด...");
    const inds = await loadInds(T9.curriculum, T9.subject, T9.grade), stds = await loadStds(T9.curriculum, T9.subject);
    if (!inds.length) throw new Error("ยังไม่มีตัวชี้วัดของวิชา/ชั้น/หลักสูตรนี้ในระบบ ไปแถบ 0 → 'นำเข้าตัวชี้วัดเอง' ก่อน");
    const subj0 = subjName(T9.subject), src = await readIn("t9x"); let material = "", srcUnits = 0;
    if (src.has) {
      t9Msg("1/5 AI ตรวจโครงสร้างหลักสูตรที่แนบ...");
      const chk = await callAI(`เอกสารที่แนบคือโครงสร้างหลักสูตรหรือกำหนดการสอนของโรงเรียน ให้ตรวจว่ามีข้อมูลของวิชา "${subj0}" ชั้นประถมศึกษาปีที่ ${T9.grade} หรือไม่ ถ้ามี ให้ถอดรายการหน่วยการเรียนรู้ของวิชานี้ ชั้นนี้เท่านั้น (ไม่รวมชั้นอื่น) ห้ามเดาหรือเพิ่มเอง ถ้าไม่มีให้ found=false และบอกชั้น/วิชาที่พบจริงในไฟล์\nตอบ JSON: {"found":true,"grades_in_file":["ป.1"],"subjects_in_file":["..."],"units":[{"semester":1,"name":"...","hours":0,"topics":"..."}]}${withMaterial(src.text)}`, { files: src.files });
      const us = Array.isArray(chk?.units) ? chk.units.filter((u) => u?.name) : [];
      if (!chk?.found || !us.length) {
        const seen = [(chk?.grades_in_file ?? []).join(", "), (chk?.subjects_in_file ?? []).join(", ")].filter(Boolean).join(" / ");
        if (!confirm(`ไฟล์ที่แนบ ไม่พบโครงสร้างของ ${subj0} ป.${T9.grade}${seen ? ` (ในไฟล์พบ: ${seen})` : ""}\n\nให้ AI ร่างหน่วยเองจากตัวชี้วัดและชั่วโมงต่อไหม? (กดยกเลิกเพื่อหยุดและเปลี่ยนไฟล์)`)) { t9Msg("ยกเลิก: ไฟล์ที่แนบไม่มีโครงสร้างของวิชา/ชั้นนี้"); return; }
      } else { srcUnits = us.length; material = `โครงสร้างหน่วยการเรียนรู้ของโรงเรียน (ต้องใช้ตามนี้ ใช้ชื่อหน่วยตามนี้ ห้ามเพิ่มหรือตัดหน่วยเอง):\n${us.map((u, i) => `${i + 1}. ภาค ${u.semester ?? "-"} ${u.name}${u.hours ? ` (${u.hours} ชม.)` : ""}${u.topics ? ` — ${u.topics}` : ""}`).join("\n")}`; }
    } else toast("ไม่ได้แนบโครงสร้างหลักสูตรของโรงเรียน AI จะร่างหน่วยจากตัวชี้วัดและชั่วโมงอย่างเดียว");
    const school = S.settings?.school_name ?? "";
    const content = { school_name: school, standards: stds.filter((x) => inds.some((i) => i.standard_code === x.standard_code)), indicators: inds, time: { total_hours: total } };
    const cs = must(await sb.from("curriculum_structures").insert({ subject_id: T9.subject, curriculum_id: T9.curriculum, grade: T9.grade, school_name: school, title: `${name} ป.${T9.grade}`, content }).select().single());
    S.curStructs.unshift(cs);
    const course = must(await sb.from("course_structures").insert({ curriculum_structure_id: cs.id, subject_id: cs.subject_id, curriculum_id: cs.curriculum_id, grade: cs.grade, course_code: code || null, course_name: name, total_hours: total, semester_count: sem }).select().single());
    S.courses.unshift(course); S.course = course; S.cs = cs; S.indCache = {}; saveSel();
    const subj = subjName(T9.subject), curName = S.curricula.find((x) => x.id === T9.curriculum)?.name ?? T9.curriculum;
    t9Msg("2/5 AI ร่างเนื้อหาหลักสูตร...");
    await t9Draft({ cs, subject: subj, grade: T9.grade, curriculumName: curName, school, indicators: inds, standards: content.standards });
    t9Msg("3/5 AI ร่างหน่วยการเรียนรู้ ชั่วโมง คะแนน...");
    const out = await callAI(promptStructure({ subject: subj, grade: T9.grade, curriculum: T9.curriculum, totalHours: total, semesters: sem, indicators: inds, material }));
    const valid = new Set(inds.map((i) => i.code));
    const rows = pickRows(out).map((r, i) => ({ id: uid(), course_structure_id: course.id, seq: i + 1, kind: r.kind === "exam" ? "exam" : "unit", semester: num(r.semester) || 1, name: String(r.name ?? ""), indicator_codes: r.kind === "exam" ? [] : (r.indicator_codes ?? []).filter((x) => valid.has(x)), hours: Math.round(num(r.hours)), score_weight: num(r.score_weight) }));
    if (!rows.length) { must(await sb.from("course_structures").delete().eq("id", course.id)); must(await sb.from("curriculum_structures").delete().eq("id", cs.id)); S.courses = S.courses.filter((x) => x.id !== course.id); S.curStructs = S.curStructs.filter((x) => x.id !== cs.id); S.course = null; S.cs = null; throw new Error(`AI ไม่ได้ส่งหน่วยกลับมา (ได้: ${Array.isArray(out) ? "รายการว่าง" : Object.keys(out ?? {}).join(", ") || "ข้อมูลว่าง"}) (ล้างรายวิชาที่สร้างค้างไว้แล้ว) ลองกดใหม่`); }
    t9Msg("4/5 บันทึกโครงสร้าง..."); must(await sb.from("course_structure_rows").insert(rows));
    t9Msg("5/5 สร้างหน่วยการเรียนรู้...");
    must(await sb.from("units").insert(rows.filter((r) => r.kind === "unit").map((r, i) => ({ course_structure_id: course.id, source_row_id: r.id, seq: i + 1, semester: r.semester, name: r.name, indicator_codes: r.indicator_codes, hours: Math.max(1, r.hours), score_weight: r.score_weight }))));
    await loadRows(); await loadUnits(); t9Msg("");
    toast(srcUnits ? `สร้างเสร็จ ใช้หน่วยจากไฟล์ที่แนบ ${srcUnits} หน่วย` : src.has ? "สร้างเสร็จ (ไฟล์ที่แนบไม่มีวิชา/ชั้นนี้ AI ร่างหน่วยเอง ตรวจแถบ 3 ก่อนใช้)" : "สร้างเสร็จ (ไม่ได้แนบโครงสร้างโรงเรียน AI ร่างจากตัวชี้วัดอย่างเดียว ตรวจแถบ 3 ก่อนใช้)", "ok"); render9();
  }),
});

Object.assign(actions, {
  "bk-new": (b) => busy(b, async () => {
    const c = { stds: await loadStds(BK.curriculum, BK.subject) };
    let nInd = 0; for (let g = 1; g <= 6; g++) nInd += (await loadInds(BK.curriculum, BK.subject, g)).length;
    if (!c.stds.length || !nInd) throw new Error(`ยังไม่มีมาตรฐาน/ตัวชี้วัดของ ${subjName(BK.subject)} (${BK.curriculum}) ในระบบ ไปแถบ 0 → "นำเข้าตัวชี้วัดเอง" วางจากเอกสารหลักสูตรก่อน`); const ab = c.stds[0]?.standard_code?.split(" ")[0] ?? "";
    const grades = {}; for (let g = 1; g <= 6; g++) grades[g] = { hours: DEF_HOURS[BK.subject]?.[g - 1] ?? 80, code: `${ab}1${g}101`, name: subjName(BK.subject), desc: "", structure: [], core: {} };
    const row = must(await sb.from("curriculum_books").insert({ subject_id: BK.subject, curriculum_id: BK.curriculum, title: `เล่มหลักสูตร ${subjName(BK.subject)}`, data: { texts: {}, grades } }).select().single());
    BK.books.unshift(row); BK.book = row; render0();
  }),
  "bk-open": (b) => { BK.book = BK.books.find((x) => x.id === b.dataset.id); render0(); },
  "bk-del": async (b) => { if (!confirm("ลบเล่มนี้?")) return; must(await sb.from("curriculum_books").delete().eq("id", b.dataset.id)); if (BK.book?.id === b.dataset.id) BK.book = null; await bkLoad(); render0(); },
  "bk-ai-text": (b) => busy(b, async () => { const c = await bkCtx(), x = await readIn("bk_" + b.dataset.k); await bkAiText(b.dataset.k, c, x); bkSave(); renderBook(); }),
  "bk-ai-core": (b) => busy(b, async () => { const c = await bkCtx(); await bkRun([[`ป.${b.dataset.g} สาระที่ ${b.dataset.n}`, () => bkAiCore(Number(b.dataset.g), b.dataset.n, c)]]); }),
  "bk-ai-struct": (b) => busy(b, async () => { const c = await bkCtx(); await bkRun([[`โครงสร้างรายวิชา ป.${b.dataset.g}`, () => bkAiStruct(Number(b.dataset.g), c)]]); }),
  "bk-ai-desc": (b) => busy(b, async () => { const c = await bkCtx(); await bkRun([[`คำอธิบายรายวิชา ป.${b.dataset.g}`, () => bkAiDesc(Number(b.dataset.g), c)]]); }),
  "bk-use-course": (b) => busy(b, async () => {
    const g = Number(b.dataset.g), bk = BK.book, own = S.courses.find((x) => x.subject_id === bk.subject_id && x.curriculum_id === bk.curriculum_id && x.grade === g);
    if (!own) throw new Error(`ยังไม่มีรายวิชา ป.${g} ในแถบ 3`);
    const rows = must(await sb.from("course_structure_rows").select("*").eq("course_structure_id", own.id).order("seq"));
    const gd = (bk.data.grades[g] ??= {}); gd.hours = own.total_hours; if (own.course_code) gd.code = own.course_code; gd.name = own.course_name;
    gd.structure = rows.map((r) => ({ kind: r.kind, name: r.name, indicator_codes: r.indicator_codes ?? [], hours: r.hours, score_weight: r.score_weight, content: r.kind === "exam" ? "" : (r.indicator_codes ?? []).map((cd) => gd.core?.[cd.replace(/\./g, "‧")]).filter(Boolean).join(", ") }));
    bkSave(); renderBook();
  }),
  "bk-doc": (b) => busy(b, bkDoc),
  "read-run": (b) => busy(b, async () => {
    const fs = [...($("#readFiles")?.files ?? [])]; if (!fs.length) throw new Error("เลือกไฟล์ก่อน"); if (fs.length > 10) throw new Error("ไม่เกิน 10 ไฟล์");
    const withPlans = $("#readPlans")?.checked ?? true, c = S.course, inds = await courseIndicators();
    if (!inds.length) throw new Error("ยังไม่มีตัวชี้วัดของวิชา/ชั้นนี้ในระบบ นำเข้าที่แถบ 0 ก่อน");
    const docs = fs.filter((f) => /\.docx$/i.test(f.name)), media = fs.filter((f) => !/\.docx$/i.test(f.name));
    let parsed = null, docText = "", notFound = false;
    for (const f of docs) { const blocks = await docxBody(f); const r = parseSchedule(blocks, c); if (r?.notFound) { notFound = true; continue; } if (r) { if (parsed) { parsed.rows.push(...r.rows); parsed.warn.push(...r.warn); } else parsed = r; } else docText += `\n--- ไฟล์ ${f.name} ---\n` + bodyText(blocks); }
    if (notFound && !parsed && !media.length && !docText) throw new Error(`ไม่พบโครงสร้าง ป.${c.grade} ในไฟล์ (ไฟล์นี้มีชั้นอื่น) ระบบไม่ได้แตะข้อมูลใด ๆ`);
    if (parsed && !media.length && !docText) { READ = { ...resolveSchedule(parsed, inds), withPlans: true, notes: "อ่านจากตารางในไฟล์ Word โดยตรง (ไม่ใช้ AI)", course: {} }; }
    else {
      toast("กำลังให้ AI อ่าน อาจใช้เวลา 30–90 วินาที");
      const files = []; for (const f of media) files.push(await fileToPart(f));
      const out = await callAI(promptReadStructure({ subject: subjName(c.subject_id), grade: c.grade, curriculum: c.curriculum_id, totalHours: c.total_hours, semesters: c.semester_count, indicators: inds, withPlans, docText }), { files: files.length ? files : undefined });
      const rows = (out.rows ?? []).map((x) => { const kind = x.kind === "exam" ? "exam" : "unit";
        const plans = withPlans && kind === "unit" ? (x.plans ?? []).map((p) => ({ title: String(p.title ?? ""), hours: Math.max(1, Math.round(num(p.hours)) || 1), codes: p.indicator_codes ?? x.indicator_codes ?? [] })).filter((p) => p.title) : [];
        return { kind, semester: num(x.semester) || 1, name: String(x.name ?? ""), indicator_codes: [], codes_raw: x.indicator_codes ?? [], hours: Math.round(num(x.hours)), score_weight: num(x.score_weight), plans }; });
      if (!rows.length) throw new Error(`ไม่พบโครงสร้าง ป.${c.grade} ในไฟล์ ลองไฟล์ที่ชัดขึ้น หรือตรวจว่าเลือกชั้นถูกต้อง`);
      rows.forEach((r) => { if (r.kind === "unit" && !r.plans.length) r.plans = []; });
      const res = resolveSchedule({ rows, warn: parsed?.warn ?? [] }, inds);
      res.rows.forEach((r) => { if (r.kind === "unit") { const m = matchCodes(r.codes_raw, inds); r.indicator_codes = [...new Set([...r.indicator_codes, ...m.ok])]; r.bad = [...new Set([...(r.bad ?? []), ...m.bad])]; } });
      READ = { ...res, withPlans, notes: String(out.notes ?? ""), course: out.course ?? {} };
    }
    { const pick = $("#readSem")?.value ?? "auto", sems = [...new Set(READ.rows.map((r) => num(r.semester) || 1))];
      READ.sem = pick === "1" || pick === "2" ? Number(pick) : pick === "all" ? 0 : sems.length === 1 && (c.semester_count ?? 2) > 1 && sems[0] === 2 ? 2 : 0;
      if (pick === "1" || pick === "2") READ.rows.forEach((r) => { r.semester = Number(pick); });
      else if (pick === "auto" && sems.length === 1 && (c.semester_count ?? 2) > 1 && !docs.length && sems[0] === 1) READ.sem = 0; }
    READ.checks = scheduleChecks(READ, c, inds); renderT2Edit();
  }),
  "read-sethours": (b) => busy(b, async () => {
    const H = READ.rows.reduce((a, r) => a + num(r.hours), 0); if (!confirm(`เปลี่ยนชั่วโมงทั้งปีของรายวิชาจาก ${S.course.total_hours} เป็น ${H}?`)) return;
    must(await sb.from("course_structures").update({ total_hours: H }).eq("id", S.course.id)); S.course.total_hours = H; READ.checks = scheduleChecks(READ, S.course, await courseIndicators()); renderT2Edit();
  }),
  "read-fill": (b) => busy(b, async () => {
    const inds = await courseIndicators(), used = new Set(READ.rows.filter((r) => r.kind === "unit").flatMap((r) => r.indicator_codes)), miss = inds.filter((i) => !used.has(i.code));
    if (!miss.length) return;
    const units = READ.rows.filter((r) => r.kind === "unit");
    const out = await callAI(promptFillMissing({ subject: subjName(S.course.subject_id), grade: S.course.grade, units: units.map((u) => u.name), missing: miss }));
    let n = 0; (out.plans ?? []).forEach((p) => { const m = matchCodes([p.indicator_code, ...(p.indicator_codes ?? [])], miss); if (!m.ok.length || !p.title) return; const ui = Math.min(Math.max(0, num(p.unit_index) - 1), units.length - 1), u = units[ui];
      u.plans.push({ title: String(p.title), hours: 1, codes: m.ok, indicator_codes: m.ok, extra: true }); u.hours += 1; u.indicator_codes = [...new Set([...u.indicator_codes, ...m.ok])]; n++; });
    READ.checks = scheduleChecks(READ, S.course, inds); toast(n ? `เพิ่มแผนเสริม ${n} แผน (เพิ่มชั่วโมงหน่วยละ 1 ปรับได้ภายหลัง)` : "AI ไม่ได้เสนอแผนเสริม", n ? "ok" : "err"); renderT2Edit();
  }),
  "read-balance": (b) => busy(b, async () => {
    const rs = READ.rows.filter((r) => num(r.hours) > 0), H = rs.reduce((a, r) => a + num(r.hours), 0); if (!H) throw new Error("ไม่มีชั่วโมงให้คำนวณ");
    let left = 100; rs.forEach((r) => { r.score_weight = Math.floor((100 * num(r.hours)) / H); left -= r.score_weight; });
    [...rs].sort((a, c) => num(c.hours) - num(a.hours)).forEach((r, i) => { if (i < left) r.score_weight += 1; });
    READ.checks = scheduleChecks(READ, S.course, await courseIndicators()); toast("เกลี่ยคะแนนตามสัดส่วนชั่วโมงแล้ว รวม 100 (ปรับได้ภายหลัง)", "ok"); renderT2Edit();
  }),
  "read-addexam": (b) => busy(b, async () => {
    const n = S.course.semester_count ?? 2; let add = 0;
    for (let m = 1; m <= n; m++) if (!READ.rows.some((r) => r.kind === "exam" && num(r.semester) === m)) { READ.rows.push({ kind: "exam", semester: m, name: `สอบปลายภาคเรียนที่ ${m}`, indicator_codes: [], hours: 1, score_weight: 0, plans: [] }); add++; }
    READ.rows.sort((a, c) => num(a.semester) - num(c.semester) || (a.kind === "exam") - (c.kind === "exam"));
    READ.checks = scheduleChecks(READ, S.course, await courseIndicators()); toast(add ? `เพิ่มแถวสอบ ${add} แถว (1 ชั่วโมง คะแนน 0 กดเกลี่ยคะแนนหรือแก้เอง)` : "มีแถวสอบครบแล้ว", "ok"); renderT2Edit();
  }),
  "read-fillhours": (b) => busy(b, async () => {
    const need = num(S.course.total_hours) - READ.rows.reduce((a, r) => a + num(r.hours), 0), units = READ.rows.filter((r) => r.kind === "unit"); if (need <= 0 || !units.length) return;
    let added = 0; const put = (ui, title) => { const u = units[Math.min(Math.max(0, ui), units.length - 1)]; u.plans = u.plans ?? []; u.plans.push({ title, hours: 1, codes: u.indicator_codes, indicator_codes: u.indicator_codes, extra: true }); u.hours = num(u.hours) + 1; added++; };
    try {
      const out = await callAI(`วิชา ${subjName(S.course.subject_id)} ชั้นประถมศึกษาปีที่ ${S.course.grade} ยังขาดอีก ${need} ชั่วโมง ให้เสนอหัวข้อแผนการสอนเพิ่มอย่างละ 1 ชั่วโมง ไม่เกิน ${need} หัวข้อ เป็นเรื่องที่ต่อยอดหรือฝึกเพิ่มในหน่วยเดิม ห้ามปนเรื่องอื่นนอกวิชานี้\nหน่วย:\n${units.map((u, i) => `${i + 1}. ${u.name} (ภาค ${u.semester ?? "-"})`).join("\n")}\nตอบ JSON: {"plans":[{"unit_index":1,"title":"..."}]}`);
      (out.plans ?? []).slice(0, need).forEach((x) => { if (x.title) put(num(x.unit_index) - 1, String(x.title)); });
    } catch (e) { console.warn("AI fill-hours failed", e); }
    for (let i = 0; added < need; i++) { const ui = i % units.length; put(ui, `ทบทวนและฝึกเพิ่ม: ${units[ui].name}`); }
    READ.checks = scheduleChecks(READ, S.course, await courseIndicators()); toast(`เติม ${added} ชั่วโมงเป็นแผนเสริม (AI เสนอหัวข้อ ถ้าไม่ได้ใช้ทบทวนแทน)`, "ok"); renderT2Edit();
  }),
  "read-clear": () => { READ = null; renderT2Edit(); },
  "read-apply": (b) => busy(b, async () => {
    if (!READ) return; const sem = READ.sem || 0;
    if (sem ? !confirm(`แทนที่โครงสร้าง หน่วย และแผนของ "ภาคเรียนที่ ${sem}" ด้วยที่อ่านมา? (ภาคเรียนอื่นคงเดิม ย้อนกลับไม่ได้)`) : S.rows.length && !confirm("แทนที่แถวโครงสร้างเดิมทั้งหมดด้วยที่อ่านจากภาพ?")) return;
    const c = S.course, rows = READ.rows.map((x, i) => ({ id: uid(), course_structure_id: c.id, seq: (sem ? 200000 : 0) + i + 1, kind: x.kind, semester: x.semester, name: x.name, indicator_codes: x.indicator_codes, hours: Math.round(x.kind === 'unit' && x.plans?.length ? x.plans.reduce((a, p) => a + num(p.hours), 0) : x.hours), score_weight: x.score_weight }));
    { let dq = sb.from("course_structure_rows").delete().eq("course_structure_id", c.id); if (sem) dq = dq.eq("semester", sem); must(await dq); }
    if (rows.length) must(await sb.from("course_structure_rows").insert(rows));
    if (sem) await renumber("course_structure_rows", c.id);
    if (READ.course?.code && !c.course_code) { must(await sb.from("course_structures").update({ course_code: READ.course.code }).eq("id", c.id)); c.course_code = READ.course.code; }
    await loadRows(); let msg = "บันทึกโครงสร้างแล้ว";
    if (READ.withPlans) {
      await loadUnits();
      if (sem) {
        const old = S.units.filter((u) => num(u.semester) === sem);
        if (old.length) { must(await sb.from("lesson_plans").delete().in("unit_id", old.map((u) => u.id))); must(await sb.from("units").delete().in("id", old.map((u) => u.id))); }
      }
      if (!sem && S.units.length) msg += " (รายวิชานี้มีหน่วยอยู่แล้ว จึงไม่สร้างหน่วย/แผนซ้ำ ถ้าต้องการให้ลบหน่วยเดิมที่แถบ 4 ก่อน)";
      else {
        const urows = rows.filter((r) => r.kind === "unit"); let np = 0;
        for (let i = 0; i < urows.length; i++) {
          const r = urows[i], src = READ.rows[READ.rows.indexOf(READ.rows.filter((x) => x.kind === "unit")[i])];
          const u = must(await sb.from("units").insert({ course_structure_id: c.id, source_row_id: r.id, seq: (sem ? 200000 : 0) + i + 1, semester: r.semester, name: r.name, indicator_codes: r.indicator_codes, hours: Math.max(1, r.hours), score_weight: r.score_weight }).select().single());
          const ps = (src?.plans ?? []).map((p, k) => ({ unit_id: u.id, seq: k + 1, title: p.title, hours: p.hours, indicator_codes: (p.indicator_codes ?? []).length ? p.indicator_codes : r.indicator_codes, sections: newSections() }));
          if (ps.length) { must(await sb.from("lesson_plans").insert(ps)); np += ps.length; }
        }
        if (sem) await renumber("units", c.id);
        await loadUnits(); msg += ` · สร้าง ${urows.length} หน่วย ${np} หัวข้อแผน ไปเขียนแผนที่แถบ 6 ได้เลย`;
      }
    }
    READ = null; toast(msg, "ok"); renderT2Edit();
  }),
  "bk-tt-add": () => { BK.book.data.time_table.push({ name: "แถวใหม่", h: [0, 0, 0, 0, 0, 0] }); bkSave(); renderBook(); },
  "bk-tt-del": (b) => { BK.book.data.time_table.splice(Number(b.dataset.i), 1); bkSave(); renderBook(); },
  "bk-tt-reset": () => { if (!confirm("คืนค่าตารางเวลาเรียนเป็นค่าเริ่มต้น?")) return; BK.book.data.time_table = DEF_TT(); bkSave(); renderBook(); },
  "bk-ex-add": () => { const ab = (BK.stds?.[0]?.standard_code ?? "").split(" ")[0]; BK.book.data.extra.push({ grade: 1, code: `${ab}1120${BK.book.data.extra.length + 1}`, name: "", hours: 40, note: "", desc: "" }); bkSave(); renderBook(); },
  "bk-ex-del": (b) => { if (!confirm("ลบรายวิชาเพิ่มเติมนี้?")) return; BK.book.data.extra.splice(Number(b.dataset.i), 1); bkSave(); renderBook(); },
  "bk-ai-extra": (b) => busy(b, async () => { const x = BK.book.data.extra[Number(b.dataset.i)]; if (!x.name) throw new Error("ใส่ชื่อรายวิชาก่อน"); await bkRun([[`รายวิชาเพิ่มเติม ${x.name}`, async () => { const o = await bkRetry(() => callAI(promptExtraDesc({ subject: bkSub(), grade: x.grade, name: x.name, hours: x.hours, note: x.note }))); x.desc = String(o.text ?? ""); }]]); }),
  "bk-next": () => go("t2"),
});
// =====================================================================
// แท็บ 13 — แผนตัวอย่าง / แม่แบบหัวข้อแผนของโรงเรียน (เก็บใน reference_docs kind="plan_template" ต่อชุด)
// =====================================================================
const BOOKS = { rows: [] };
// หนังสือกลาง (ตาราง textbooks ใช้ร่วมทุกชุด แยกตามวิชา+ชั้น หลายเล่มต่อวิชาได้)
const bookRow = (t) => ({ id: t.id, title: t.short, data: { subject_id: t.subject_id, grade: t.grade, short: t.short, items: t.items ?? [], files: t.files ?? [], offset: t.page_offset ?? 0 } });
const bookUpdate = async (r) => must(await sb.from("textbooks").update({ short: r.data.short || r.title, items: r.data.items ?? [], files: r.data.files ?? [], page_offset: Number(r.data.offset) || 0, updated_at: new Date().toISOString() }).eq("id", r.id));
const bookGuide = (c) => { const bs = BOOKS.rows.filter((r) => r.data?.subject_id === c?.subject_id && Number(r.data?.grade) === Number(c?.grade)); if (!bs.length) return ""; const per = Math.floor(9000 / bs.length);
  return bs.map((r) => { let t = `[${r.data.short || r.title}]`; for (const x of r.data.items ?? []) { const ln = `\n- ${x.unit ? x.unit + " · " : ""}${x.topic} (${x.kind || ""} หน้า ${x.from}${x.to && x.to !== x.from ? "–" + x.to : ""})${x.note ? " : " + x.note : ""}`; if (t.length + ln.length > per) break; t += ln; } return t; }).join("\n\n"); };
const TPL = { row: null, items: null, header: null, v: "" };
const TPL_HID = [3, 4, 5, 6, 7, 8, 9, 10, 11];
const T13 = { items: null, header: null, src: "" };
const tplDefault = () => SEC_DEFAULT.map((label, i) => ({ n: i + 1, label }));
async function loadTpl() {
  try {
    const rows = must(await sb.from("reference_docs").select("id,title,kind,source_name,data,created_at").eq("kind", "plan_template")).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    TPL.row = rows[0] ?? null; TPL.items = TPL.row?.data?.items ?? null; TPL.header = TPL.row?.data?.header ?? null; TPL.v = TPL.row?.data?.ver ?? "";
  } catch { TPL.row = null; TPL.items = null; TPL.header = null; TPL.v = ""; }
  setPlanHeader(TPL.header);
  try { BOOKS.rows = must(await sb.from("textbooks").select("*")).sort((a, b) => a.subject_id - b.subject_id || a.grade - b.grade || String(a.created_at).localeCompare(String(b.created_at))).map(bookRow); } catch { BOOKS.rows = []; }
  setSecTitles(Object.fromEntries((TPL.items ?? []).filter((x) => !x.x).map((x) => [x.n, x.label])));
}
const tplExtra = () => (TPL.items ?? []).filter((x) => x.x).map((x) => x.label);
const tplRenamed = () => (TPL.items ?? []).filter((x) => !x.x && x.label && x.label !== SEC_DEFAULT[x.n - 1]).map((x) => ({ std: SEC_DEFAULT[x.n - 1], label: x.label }));
// ใช้แม่แบบกับ sections ของแผน (ลำดับ/ซ่อน/หัวข้อเพิ่ม) ไม่แตะเนื้อหาที่เขียนไว้
function tplApplySec(sec, items = TPL.items, ver = TPL.v) {
  if (!items) return sec;
  const s = { ...sec }; s.custom = [...(s.custom ?? [])]; let id = Math.max(0, ...s.custom.map((c) => c.id ?? 0)); const idOf = {};
  for (const it of items) if (it.x) { let c = s.custom.find((x) => x.title === it.label); if (!c) { c = { id: ++id, title: it.label, blocks: [{ k: "text", v: "" }] }; s.custom.push(c); } idOf[it.label] = c.id; }
  s.order = items.map((it) => (it.x ? "c" + idOf[it.label] : it.n));
  s.hide = { ...(s.hide ?? {}) }; for (const it of items) if (!it.x && TPL_HID.includes(it.n)) s.hide[it.n] = !!it.hide;
  s._tpl = ver; return s;
}
const newSections = () => tplApplySec(emptySections());
async function tplBulk(items, ver) {
  const cids = S.courses.map((c) => c.id); if (!cids.length) return 0;
  const uids = must(await sb.from("units").select("id").in("course_structure_id", cids)).map((u) => u.id); if (!uids.length) return 0;
  let n = 0;
  if (!DEMO) {
    try {
      const rows = must(await sb.from("lesson_plans").select("id,lo:sections->order,lh:sections->hide,lc:sections->custom").in("unit_id", uids));
      for (const r of rows) { const o = tplApplySec({ order: r.lo ?? undefined, hide: r.lh ?? {}, custom: r.lc ?? [] }, items, ver); must(await sb.rpc("plan_set_layout", { p_id: r.id, p_order: o.order, p_hide: o.hide, p_custom: o.custom, p_ver: ver })); n++; }
      return n;
    } catch (e) { console.warn("light apply failed, falling back", e); n = 0; }
  }
  for (const r of must(await sb.from("lesson_plans").select("id").in("unit_id", uids))) {
    const full = must(await sb.from("lesson_plans").select("id,sections").eq("id", r.id).single());
    must(await sb.from("lesson_plans").update({ sections: tplApplySec(full.sections ?? {}, items, ver) }).eq("id", r.id)); n++;
  }
  return n;
}
function t13Collect() {
  if (T13.header && $("#t13ht")) { T13.header.title = $("#t13ht").value.trim(); T13.header.dots = $("#t13hd").checked; $$("[data-hl]").forEach((el) => { const x = T13.header.lines[Number(el.dataset.hl)]; if (x) x.l = el.value; }); $$("[data-hr]").forEach((el) => { const x = T13.header.lines[Number(el.dataset.hr)]; if (x) x.r = el.value; }); }
  if (!T13.items) return;
  $$("[data-ti]").forEach((el) => { const it = T13.items[Number(el.dataset.ti)]; if (it) it.label = el.value.trim() || (it.n ? SEC_DEFAULT[it.n - 1] : it.label); });
  $$("[data-th]").forEach((el) => { const it = T13.items[Number(el.dataset.th)]; if (it) it.hide = el.checked; });
}
function render13() {
  const el = $("#t13"); T13.items ??= JSON.parse(JSON.stringify(TPL.items ?? tplDefault())); T13.header ??= JSON.parse(JSON.stringify(TPL.header ?? HEADER_DEFAULT));
  const sample = planHeader({ subject: "สุขศึกษาและพลศึกษา", course: { course_code: "พ15101", grade: 5 }, unit: { seq: 7, name: "ปลอดภัยจากสารเสพติด", hours: 7, semester: 1 }, school: "โรงเรียนตัวอย่าง" }, { title: "การรู้เท่าทันสื่อ", hours: 1, seq: 3 }, T13.header);
  const others = WSP.list.filter((w) => w.id !== WSP.id);
  const hdRows = T13.header.lines.map((x, i) => `<tr><td>${i + 1}</td><td><input data-hl="${i}" value="${esc(x.l)}" style="min-width:300px"></td><td><input data-hr="${i}" value="${esc(x.r)}" style="min-width:200px"></td><td style="white-space:nowrap"><button class="btn small" data-act="t13h-up" data-i="${i}" ${i === 0 ? "disabled" : ""}>↑</button> <button class="btn small" data-act="t13h-down" data-i="${i}" ${i === T13.header.lines.length - 1 ? "disabled" : ""}>↓</button> <button class="btn small danger" data-act="t13h-del" data-i="${i}">ลบ</button></td></tr>`).join("");
  const rows = T13.items.map((it, i) => `<tr><td>${i + 1}</td><td class="small">${it.x ? "หัวข้อเพิ่ม (ไม่มีในมาตรฐาน)" : `${it.n}. ${esc(SEC_DEFAULT[it.n - 1])}`}</td>
    <td><input data-ti="${i}" value="${esc(it.label)}" style="min-width:260px"></td>
    <td style="text-align:center"><input type="checkbox" data-th="${i}" ${it.hide ? "checked" : ""} ${it.x || !TPL_HID.includes(it.n) ? "disabled" : ""}></td>
    <td style="white-space:nowrap"><button class="btn small" data-act="t13-up" data-i="${i}" ${i === 0 ? "disabled" : ""}>↑</button> <button class="btn small" data-act="t13-down" data-i="${i}" ${i === T13.items.length - 1 ? "disabled" : ""}>↓</button> ${it.x ? `<button class="btn small danger" data-act="t13-del" data-i="${i}">ลบ</button>` : ""}</td></tr>`).join("");
  el.innerHTML = `<div class="card accent"><h2>แผนตัวอย่าง <span class="muted small">— แต่ละโรงเรียนมีหัวข้อแผนไม่เหมือนกัน แนบตัวอย่างแล้วระบบจะจัดหัวข้อตาม</span></h2>
    <p class="muted small">ใช้เฉพาะชุดนี้ (${esc(WSP.list.find((w) => w.id === WSP.id)?.name ?? "ชุดหลัก")}) ชุดอื่นไม่เปลี่ยน · ${TPL.items ? `ตอนนี้ใช้แม่แบบ: ${esc(TPL.row?.source_name || "ที่บันทึกไว้")}` : "ตอนนี้ใช้รูปแบบมาตรฐาน 12 หัวข้อ"}</p>
    <label>ไฟล์แผนตัวอย่าง (PDF / รูป / Word / ข้อความ)<input type="file" id="tplF" accept="image/*,application/pdf,.docx,.txt"></label>
    <div class="row" style="margin-top:8px"><button class="btn accent" data-act="t13-read">✨ ให้ AI ถอดหัวข้อจากตัวอย่าง</button></div></div>
  <div class="card"><h3>หัวแผน <span class="muted small">(บรรทัดบนสุดก่อนเส้นประ — ตั้งเองหรือให้ AI ถอดจากตัวอย่าง)</span></h3>
    <label>ชื่อแผน (หัวกระดาษ)<input id="t13ht" value="${esc(T13.header.title)}"></label>
    <div class="tablewrap"><table><tr><th>#</th><th>ข้อความชิดซ้าย</th><th>ข้อความชิดขวา</th><th></th></tr>${hdRows}</table></div>
    <div class="row"><button class="btn small" data-act="t13h-add">+ เพิ่มบรรทัด</button><label class="small"><input type="checkbox" id="t13hd" ${T13.header.dots !== false ? "checked" : ""}> มีเส้นประใต้หัวแผน</label></div>
    <p class="muted small">ตัวแปรที่ใส่ได้: ${HEADER_TOKENS.map((t) => `{${t}}`).join(" ")} ระบบแทนค่าให้เอง</p>
    <div class="paper" style="padding:10px 14px;margin-top:6px"><div style="text-align:center"><b><u>${esc(sample.title)}</u></b></div>${sample.lines.map((x) => `<div class="hd3"><span class="mid">${esc(x.l)}</span><span class="r">${esc(x.r)}</span></div>`).join("")}${sample.dots ? '<div class="dots"></div>' : ""}<div class="muted small">ตัวอย่างที่ใช้ค่าสมมติ</div></div>
    ${others.length ? `<div class="row" style="margin-top:8px"><select id="t13cp">${others.map((w) => `<option value="${w.id}">${esc(w.name)}</option>`).join("")}</select><button class="btn small" data-act="t13-copy">คัดลอกแม่แบบ (หัวแผน+หัวข้อ) จากชุดนี้มาแก้</button></div>` : ""}</div>
  <div class="card"><h3>หัวข้อแผนของโรงเรียนนี้ <span class="muted small">(ตรวจและแก้ได้ก่อนกดใช้)</span></h3>
    <div class="tablewrap"><table><tr><th>#</th><th>จับคู่กับหัวข้อมาตรฐาน</th><th>ชื่อที่โรงเรียนใช้</th><th>ซ่อน</th><th></th></tr>${rows}</table></div>
    <p class="muted small">หัวข้อ 1, 2 และ 12 (ตัวชี้วัด จุดประสงค์ การวัดผล) ซ่อนไม่ได้ · หัวข้อเพิ่มเป็นช่องข้อความ ไม่มีระบบให้คะแนนเหมือนหัวข้อหลัก AI จะเขียนเนื้อหาให้เมื่อร่างแผน</p>
    <div class="row"><button class="btn small" data-act="t13-add">+ เพิ่มหัวข้อ</button><button class="btn primary" data-act="t13-save">💾 บันทึกแม่แบบ และใช้กับทุกแผนในชุดนี้</button><button class="btn danger" data-act="t13-reset">กลับเป็นแบบมาตรฐาน</button></div>
    <p class="muted small">การใช้กับทุกแผนจะเปลี่ยนลำดับ การซ่อน และเพิ่มหัวข้อ ไม่ลบเนื้อหาที่เขียนไว้ หัวข้อที่ซ่อนเองรายแผนไว้จะถูกตั้งตามแม่แบบ</p></div>`;
  el.insertAdjacentHTML("beforeend", bookCard());
}
const BKSPLIT = { parts: [], names: new Set(), totals: {} };
const loadPdfLib = async () => (await import("https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/+esm")).PDFDocument;
// ตัด PDF ใหญ่เป็นส่วนๆ (ไม่เกิน ~10MB / 50 หน้า) ในเครื่อง เพื่อให้ AI อ่านทีละส่วน
async function bookSplit() {
  BKSPLIT.parts = []; BKSPLIT.names = new Set(); BKSPLIT.totals = {};
  const big = [...($("#bkmF")?.files ?? [])].filter((f) => f.type === "application/pdf" && f.size > 12e6);
  if (!big.length) { renderBkParts(); return 0; }
  const PDFDocument = await loadPdfLib();
  for (const f of big) {
    toast(`กำลังตัดแบ่ง ${f.name} ...`);
    const src = await PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: true }), n = src.getPageCount();
    const build = async (a, z) => { const d = await PDFDocument.create(); (await d.copyPages(src, Array.from({ length: z - a + 1 }, (_, i) => a - 1 + i))).forEach((pg) => d.addPage(pg)); return await d.save(); };
    const put = async (a, z) => { const bytes = await build(a, z); if (bytes.length > 10e6 && z > a) { const m = Math.floor((a + z) / 2); await put(a, m); await put(m + 1, z); return; } BKSPLIT.parts.push({ name: f.name, from: a, to: z, size: bytes.length, file: new File([bytes], `${f.name.replace(/\.pdf$/i, "")}_${a}-${z}.pdf`, { type: "application/pdf" }) }); };
    const step = Math.max(1, Math.min(50, Math.floor(n * 8e6 / f.size)));
    for (let a = 1; a <= n; a += step) await put(a, Math.min(n, a + step - 1));
    BKSPLIT.names.add(f.name); BKSPLIT.totals[f.name] = n;
  }
  renderBkParts(); return BKSPLIT.parts.length;
}
function renderBkParts() {
  const el = $("#bkParts"); if (!el) return;
  el.innerHTML = BKSPLIT.parts.length ? `<div class="small"><b>ตัดแบ่งแล้ว ${BKSPLIT.parts.length} ส่วน</b> (AI จะอ่านทีละส่วนแล้วรวมเป็นแผนที่เล่มเดียว): ${BKSPLIT.parts.map((q) => `หน้า ${q.from}–${q.to} (${(q.size / 1e6).toFixed(1)}MB)`).join(" · ")}</div>` : "";
}
// ---------- เก็บไฟล์หนังสือใน Storage + ดึงภาพหน้ามาแนบขั้นสอน ----------
const BKMEM = new Map(), BKDOC = new Map();
async function bkFilePut(path, file) { if (DEMO || !sbRaw.storage) { BKMEM.set(path, file); return; } const r = await sbRaw.storage.from("books").upload(path, file, { contentType: "application/pdf", upsert: true }); if (r.error) throw new Error(r.error.message); }
async function bkFileGet(path) { if (BKMEM.has(path)) return await BKMEM.get(path).arrayBuffer(); const r = await sbRaw.storage.from("books").download(path); if (r.error) throw new Error(r.error.message); return await r.data.arrayBuffer(); }
async function bkFileRm(paths) { try { paths.forEach((x) => BKMEM.delete(x)); if (!DEMO && sbRaw.storage && paths.length) await sbRaw.storage.from("books").remove(paths); } catch { /* best effort */ } }
// อัปโหลดไฟล์ PDF ของเล่ม (ตัดชิ้นแล้วถ้าใหญ่) -> [{path, from, to}] เลขหน้าต่อเนื่องตามลำดับไฟล์
async function bookStoreFilesBig(files) {
  const big = files.filter((f) => f.type === "application/pdf" && f.size > 12e6); if (big.length) { const PDFDocument = await loadPdfLib(); for (const f of big) { toast(`กำลังตัดแบ่ง ${f.name} ...`); const src = await PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: true }), n = src.getPageCount(), step = Math.max(1, Math.min(50, Math.floor(n * 8e6 / f.size))); const put = async (a, z) => { const d = await PDFDocument.create(); (await d.copyPages(src, Array.from({ length: z - a + 1 }, (_, i) => a - 1 + i))).forEach((pg) => d.addPage(pg)); const bytes = await d.save(); if (bytes.length > 10e6 && z > a) { const m = Math.floor((a + z) / 2); await put(a, m); await put(m + 1, z); return; } BKSPLIT.parts.push({ name: f.name, from: a, to: z, size: bytes.length, file: new File([bytes], "p.pdf", { type: "application/pdf" }) }); }; for (let a = 1; a <= n; a += step) await put(a, Math.min(n, a + step - 1)); BKSPLIT.totals[f.name] = n; } }
  return await bookStoreFiles(files);
}
async function bookStoreFiles(files) {
  const user = S.user ?? (await sb.auth.getUser()).data.user, base = `${user.id}/shared/${Date.now()}`, out = []; let off = 0, k = 0;
  const PDFDocument = await loadPdfLib();
  for (const f of files.filter((x) => x.type === "application/pdf")) {
    const parts = BKSPLIT.parts.filter((q) => q.name === f.name);
    if (parts.length) { for (const q of parts) { const path = `${base}_${++k}.pdf`; await bkFilePut(path, q.file); out.push({ path, from: off + q.from, to: off + q.to }); } off += BKSPLIT.totals[f.name] ?? parts.at(-1).to; continue; }
    const n = (await PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: true })).getPageCount(), path = `${base}_${++k}.pdf`;
    await bkFilePut(path, f); out.push({ path, from: off + 1, to: off + n }); off += n;
  }
  return out;
}
let PDFJS = null;
async function loadPdfJs() {
  if (PDFJS) return PDFJS;
  const V = "3.11.174", B = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${V}/build/`;
  await new Promise((ok, no) => { const sc = document.createElement("script"); sc.src = B + "pdf.min.js"; sc.onload = ok; sc.onerror = () => no(new Error("โหลดตัวอ่าน PDF ไม่ได้ (ต้องออนไลน์)")); document.head.appendChild(sc); });
  const wb = await (await fetch(B + "pdf.worker.min.js")).blob();
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(wb); PDFJS = window.pdfjsLib; return PDFJS;
}
const thaiDigits = (t) => String(t).replace(/[๐-๙]/g, (d) => "๐๑๒๓๔๕๖๗๘๙".indexOf(d));
const stepBooks = () => BOOKS.rows.filter((r) => r.data?.subject_id === S.course?.subject_id && Number(r.data?.grade) === Number(S.course?.grade) && (r.data?.files ?? []).length);
const stepPages = (txt) => [...new Set([...thaiDigits(txt ?? "").matchAll(/หน้า\s*(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?/g)].flatMap((m) => (m[2] ? [Number(m[1]), Number(m[2])] : [Number(m[1])])))].slice(0, 6);
async function openBookPicker(stepIdx, page0) {
  const books = stepBooks(); if (!books.length) return toast("ยังไม่มีไฟล์หนังสือเก็บไว้ ไปที่แท็บ 📄 แผนตัวอย่าง > หนังสือเรียน แล้วแนบไฟล์", "err");
  const st = { book: books[0], page: page0 || (books[0].data.items?.[0]?.from ?? 1), doc: null, canvas: null, sel: null };
  const ov = document.createElement("div"); ov.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:12px";
  ov.innerHTML = `<div style="background:#fffdf8;border-radius:12px;max-width:980px;width:100%;max-height:96vh;overflow:auto;padding:10px;display:flex;flex-direction:column;gap:6px">
    <div class="row" style="align-items:center"><b>📖 เลือกภาพจากหนังสือ</b><span class="muted small" id="bpMsg" style="flex:1"></span><button class="btn small" id="bpClose">ปิด</button></div>
    <div class="row small" style="align-items:flex-end">${books.length > 1 ? `<label>เล่ม<select id="bpBook">${books.map((b, i) => `<option value="${i}">${esc(b.data.short || b.title)}</option>`).join("")}</select></label>` : `<b>${esc(books[0].data.short || books[0].title)}</b>`}
      <button class="btn small" id="bpPrev">◀</button><label>หน้า (เลขที่พิมพ์)<input id="bpPage" type="number" min="1" style="width:80px" value="${st.page}"></label><button class="btn small" id="bpNext">▶</button>
      <button class="btn small" id="bpOff" style="display:none"></button></div>
    <div class="muted small">ลากนิ้วเป็นกรอบบนภาพเพื่อเลือกเฉพาะรูปที่ต้องการ หรือใช้ทั้งหน้า</div>
    <div class="row"><button class="btn primary" id="bpCrop" disabled>✂️ แนบเฉพาะกรอบที่ลาก</button><button class="btn" id="bpFull">แนบทั้งหน้า</button></div>
    <div id="bpBox" style="position:relative;display:inline-block;align-self:center;touch-action:none;max-width:100%"><canvas id="bpCv" style="width:auto;height:auto;max-width:100%;max-height:calc(96vh - 230px);border:1px solid var(--line);display:block"></canvas><div id="bpSel" style="position:absolute;border:2px dashed #e8590c;background:rgba(232,89,12,.12);display:none;pointer-events:none"></div></div>
</div>`;
  document.body.appendChild(ov);
  const $o = (q) => ov.querySelector(q), msg = (t) => ($o("#bpMsg").textContent = t);
  const close = () => ov.remove(); $o("#bpClose").onclick = close;
  const filePage = () => st.page + Number(st.book.data.offset ?? 0);
  async function show() {
    try {
      msg("กำลังโหลดหน้า..."); const fp = filePage(), part = st.book.data.files.find((f) => fp >= f.from && fp <= f.to);
      if (!part) return msg(`หน้า ${st.page} (หน้าไฟล์ ${fp}) อยู่นอกไฟล์ที่เก็บไว้ (หน้า ${st.book.data.files[0].from}–${st.book.data.files.at(-1).to})`);
      const lib = await loadPdfJs(); let doc = BKDOC.get(part.path); if (!doc) { doc = await lib.getDocument({ data: new Uint8Array(await bkFileGet(part.path)) }).promise; BKDOC.set(part.path, doc); }
      const pg = await doc.getPage(fp - part.from + 1), v0 = pg.getViewport({ scale: 1 }), sc = Math.min(2.2, 1100 / v0.width), v = pg.getViewport({ scale: sc }), cv = $o("#bpCv");
      cv.width = Math.round(v.width); cv.height = Math.round(v.height); const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
      await pg.render({ canvasContext: g, viewport: v }).promise; st.canvas = cv; st.sel = null; $o("#bpSel").style.display = "none"; $o("#bpCrop").disabled = true;
      msg(`หน้า ${st.page} (หน้าไฟล์ ${fp})`);
      const sug = st.suggest; const ob = $o("#bpOff"); if (sug && sug !== st.page) { ob.style.display = ""; ob.textContent = `เลขหน้าตรงกับหนังสือ? ตั้งชดเชย ${fp - sug >= 0 ? "+" : ""}${fp - sug}`; ob.onclick = async () => { st.book.data.offset = fp - sug; await bookUpdate(st.book); st.page = sug; st.suggest = null; ob.style.display = "none"; $o("#bpPage").value = sug; toast("บันทึกชดเชยเลขหน้าของเล่มนี้แล้ว", "ok"); show(); }; } else ob.style.display = "none";
    } catch (e) { msg("ผิดพลาด: " + (e.message ?? e)); }
  }
  st.suggest = st.page; const go2 = (n) => { st.page = Math.max(1, n); $o("#bpPage").value = st.page; show(); };
  $o("#bpPrev").onclick = () => go2(st.page - 1); $o("#bpNext").onclick = () => go2(st.page + 1); $o("#bpPage").onchange = (e) => go2(Number(e.target.value) || 1);
  if ($o("#bpBook")) $o("#bpBook").onchange = (e) => { st.book = books[Number(e.target.value)]; show(); };
  const box = $o("#bpBox"); let drag = null;
  const pt = (e) => { const r = $o("#bpCv").getBoundingClientRect(); return { x: Math.min(r.width, Math.max(0, e.clientX - r.left)), y: Math.min(r.height, Math.max(0, e.clientY - r.top)), r }; };
  box.addEventListener("pointerdown", (e) => { drag = pt(e); box.setPointerCapture(e.pointerId); });
  box.addEventListener("pointermove", (e) => { if (!drag) return; const q = pt(e), x = Math.min(drag.x, q.x), y = Math.min(drag.y, q.y), w = Math.abs(q.x - drag.x), h = Math.abs(q.y - drag.y), el = $o("#bpSel"); el.style.display = ""; Object.assign(el.style, { left: x + "px", top: y + "px", width: w + "px", height: h + "px" }); st.sel = { x, y, w, h, k: $o("#bpCv").width / q.r.width }; });
  box.addEventListener("pointerup", () => { drag = null; $o("#bpCrop").disabled = !(st.sel && st.sel.w > 12 && st.sel.h > 12); });
  async function attach(crop) {
    const src = st.canvas; let c = src;
    if (crop) { const q = st.sel; c = document.createElement("canvas"); c.width = Math.round(q.w * q.k); c.height = Math.round(q.h * q.k); c.getContext("2d").drawImage(src, Math.round(q.x * q.k), Math.round(q.y * q.k), c.width, c.height, 0, 0, c.width, c.height); }
    const k = Math.min(1, 1400 / Math.max(c.width, c.height)), o = document.createElement("canvas"); o.width = Math.round(c.width * k); o.height = Math.round(c.height * k); o.getContext("2d").drawImage(c, 0, 0, o.width, o.height);
    collectPlan(); const arr = ((S.plan.sections.step_imgs ??= [])[stepIdx] ??= []);
    arr.push({ name: `หน้า${st.page}.jpg`, data: o.toDataURL("image/jpeg", 0.85), w: o.width, h: o.height, cap: `ภาพจาก${st.book.data.short || st.book.title} หน้า ${st.page}` });
    await savePlan(); close(); renderPlanEditor(); toast(`แนบภาพหน้า ${st.page} ที่ขั้นที่ ${stepIdx + 1} แล้ว`, "ok");
  }
  $o("#bpCrop").onclick = () => attach(true); $o("#bpFull").onclick = () => attach(false);
  show();
}
function bookCard() {
  const subs = S.subjects ?? [];
  const list = BOOKS.rows.map((r) => { const d = r.data ?? {}, its = d.items ?? [];
    return `<details class="item" style="display:block"><summary style="cursor:pointer"><b>${esc(d.short || r.title)}</b> <span class="muted small">${esc(subjName(d.subject_id))} ป.${esc(d.grade)} · ${its.length} รายการ</span></summary>
      <label class="small">ชื่อที่ใช้เขียนในแผน<input data-bkshort="${r.id}" value="${esc(d.short || "")}"></label>
      <div class="row small" style="align-items:flex-end">${(d.files ?? []).length ? `<span class="pill ok">📎 เก็บไฟล์ไว้แล้ว ดึงภาพได้ (หน้า ${d.files[0].from}–${d.files.at(-1).to})</span><label>เลขหน้าไฟล์ = เลขหน้าพิมพ์ + <input type="number" data-bkoff="${r.id}" value="${Number(d.offset ?? 0)}" style="width:70px"></label>` : `<span class="muted">ยังไม่ได้เก็บไฟล์ (ดึงภาพจากหนังสือไม่ได้)</span>`}<label>${(d.files ?? []).length ? "เปลี่ยนไฟล์" : "แนบไฟล์เล่มนี้"}<input type="file" accept="application/pdf" multiple id="bkfile_${r.id}"></label><button class="btn small" data-act="tb-files" data-id="${r.id}">เก็บไฟล์</button></div>
      <div class="tablewrap"><table><tr><th>หน่วย/บท</th><th>เรื่อง</th><th>ประเภท</th><th>หน้า</th></tr>${its.map((x) => `<tr><td>${esc(x.unit ?? "")}</td><td>${esc(x.topic ?? "")}${x.note ? `<div class="muted small">${esc(x.note)}</div>` : ""}</td><td>${esc(x.kind ?? "")}</td><td>${esc(x.from ?? "")}${x.to && x.to !== x.from ? "–" + esc(x.to) : ""}</td></tr>`).join("")}</table></div>
      <div class="row"><button class="btn small danger" data-act="tb-del" data-id="${r.id}">ลบเล่มนี้</button></div></details>`; }).join("");
  return `<div class="card"><h3>📚 หนังสือกลาง (ใช้ร่วมกันทุกชุด) <span class="muted small">แยกตามวิชา/ชั้น มีหลายเล่มต่อวิชาได้ — AI อ้างเลขหน้าในแผน เก็บเฉพาะแผนที่หน้า</span></h3>
    <div class="list">${list || '<p class="muted small">ยังไม่มีหนังสือ</p>'}</div>
    <div class="row" style="margin-top:8px"><label class="small">วิชา<select id="bkmS">${subs.map((x) => `<option value="${x.id}" ${S.course?.subject_id === x.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>
      <label class="small">ชั้น ป.<select id="bkmG">${[1, 2, 3, 4, 5, 6].map((g) => `<option ${Number(S.course?.grade) === g ? "selected" : ""}>${g}</option>`).join("")}</select></label></div>
    ${inBox("bkm", "แนบ PDF หนังสือเรียนหรือแบบฝึกหัดทีละเล่ม (หรือพิมพ์สารบัญ/หน้าที่ต้องการ) แล้วบอกเพิ่มได้ เช่น เล่ม 1 ภาคเรียนที่ 1")}
    <div class="row"><button class="btn" data-act="tb-split">✂️ ตัดแบ่ง PDF ใหญ่ (เกิน 12MB)</button><button class="btn primary" data-act="tb-read">✨ ให้ AI ทำแผนที่หน้าหนังสือ</button></div><div id="bkParts"></div>
    <p class="muted small">ตอนร่างแผน ถ้าวิชา/ชั้นตรงกัน AI จะเลือกหน้าที่ตรงเรื่อง ใส่ในขั้นสอน สื่อการเรียนรู้ และการวัดผล ไม่ได้ดึงรูปจากหนังสือ รูปแนบเองได้ที่ข้อ 9 ของแผน</p></div>`;
}
Object.assign(actions, {
  "tb-split": (b) => busy(b, async () => { const n = await bookSplit(); if (!n) toast("ไม่มี PDF ใหญ่ที่ต้องตัดแบ่ง (ไฟล์ไม่เกิน 12MB ส่งให้ AI อ่านได้เลย)", "ok"); else toast(`ตัดแบ่งเป็น ${n} ส่วนแล้ว กด "ให้ AI ทำแผนที่" ได้เลย`, "ok"); }),
  "tb-read": (b) => busy(b, async () => {
    const sid = Number($("#bkmS").value), g = Number($("#bkmG").value), userText = ($("#bkmT")?.value ?? "").trim();
    if (!BKSPLIT.parts.length) await bookSplit();
    const units = []; let extra = userText;
    for (const f of [...($("#bkmF")?.files ?? [])]) {
      if (BKSPLIT.names.has(f.name)) continue;
      if (/\.docx$/i.test(f.name)) extra += `\n--- ${f.name} ---\n` + bodyText(await docxBody(f));
      else if (/\.txt$/i.test(f.name) || f.type === "text/plain") extra += `\n--- ${f.name} ---\n` + (await f.text());
      else units.push({ file: f, hint: "" });
    }
    for (const q of BKSPLIT.parts) units.push({ file: q.file, hint: `ไฟล์นี้เป็นเพียงบางส่วนของหนังสือ คือหน้า ${q.from}–${q.to} ของไฟล์ต้นฉบับ (${q.name}) ให้ทำแผนที่เฉพาะส่วนนี้ ใช้เลขหน้าที่พิมพ์ในหนังสือ ถ้าไม่เห็นเลขหน้าพิมพ์ให้ใช้เลขหน้าตามไฟล์ต้นฉบับ (หน้าแรกของไฟล์นี้ = หน้า ${q.from})`, from: q.from, to: q.to });
    if (!units.length && !extra.trim()) throw new Error("แนบไฟล์หนังสือหรือพิมพ์สารบัญก่อน");
    const items = [], failed = []; let short = "";
    const runs = units.length ? units : [{ text: true }];
    for (let i = 0; i < runs.length; i++) {
      const u = runs[i]; if (runs.length > 1) toast(`AI กำลังอ่านส่วนที่ ${i + 1}/${runs.length}${u.from ? ` (หน้า ${u.from}–${u.to})` : ""}...`);
      try {
        const files = u.file ? [await fileToPart(u.file)] : undefined, hint = [extra.slice(0, 3000), u.hint].filter(Boolean).join("\n");
        const out = await callAI(promptBookMap({ subject: subjName(sid), grade: g, hint }) + (files ? "" : `\n\nสารบัญ/ข้อมูลที่ครูให้:\n${extra}`), { files });
        short ||= String(out.short ?? "").trim();
        for (const x of Array.isArray(out.items) ? out.items : []) items.push({ unit: String(x.unit ?? "").trim(), topic: String(x.topic ?? "").trim(), from: Number(x.from) || null, to: Number(x.to) || null, kind: String(x.kind ?? "").trim(), note: String(x.note ?? "").trim() });
      } catch (e) { failed.push(u.from ? `หน้า ${u.from}–${u.to}` : "ไฟล์"); console.warn("book part failed", e); }
    }
    const seen = new Set(), all = items.filter((x) => x.topic && x.from && !seen.has(x.unit + "|" + x.topic + "|" + x.from) && seen.add(x.unit + "|" + x.topic + "|" + x.from)).sort((p, q) => p.from - q.from);
    if (!all.length) throw new Error("AI ไม่พบหน้าหนังสือในไฟล์นี้ (ลองแนบไฟล์ที่เห็นเลขหน้า หรือพิมพ์สารบัญ)");
    short ||= `หนังสือเรียน${subjName(sid)} ป.${g}`; const user = S.user ?? (await sb.auth.getUser()).data.user;
    let stored = []; try { toast("กำลังเก็บไฟล์หนังสือไว้ดึงภาพ..."); stored = await bookStoreFiles([...($("#bkmF")?.files ?? [])]); } catch (e) { console.warn("book store failed", e); toast("เก็บไฟล์หนังสือไม่สำเร็จ (ยังใช้แผนที่หน้าได้ แต่ดึงภาพไม่ได้)", "err"); }
    must(await sb.from("textbooks").insert({ owner_id: user.id, subject_id: sid, grade: g, short, items: all, files: stored, page_offset: 0 }));
    BKSPLIT.parts = []; BKSPLIT.names = new Set(); BKSPLIT.totals = {}; await loadTpl(); render13();
    toast(`ทำแผนที่หน้าแล้ว ${all.length} รายการ${failed.length ? ` (อ่านไม่สำเร็จ: ${failed.join(", ")} — แนบส่วนนั้นซ้ำได้)` : ""}`, failed.length ? "err" : "ok");
  }),
  "tb-files": (b) => busy(b, async () => {
    const r = BOOKS.rows.find((x) => x.id === b.dataset.id), fl = [...($("#bkfile_" + b.dataset.id)?.files ?? [])]; if (!r || !fl.length) throw new Error("เลือกไฟล์ PDF ก่อน");
    BKSPLIT.parts = []; BKSPLIT.names = new Set(); BKSPLIT.totals = {};
    const files = await bookStoreFilesBig(fl); await bkFileRm((r.data.files ?? []).map((f) => f.path)); r.data = { ...r.data, files, offset: r.data.offset ?? 0 };
    await bookUpdate(r); render13(); toast("เก็บไฟล์หนังสือแล้ว ดึงภาพในขั้นสอนได้", "ok");
  }),
  "tb-del": (b) => busy(b, async () => { if (!confirm("ลบหนังสือเล่มนี้? (ทุกชุดจะไม่เห็นอีก แผนที่เขียนไปแล้วไม่เปลี่ยน)")) return; const r = BOOKS.rows.find((x) => x.id === b.dataset.id); await bkFileRm((r?.data?.files ?? []).map((f) => f.path)); must(await sb.from("textbooks").delete().eq("id", b.dataset.id)); await loadTpl(); render13(); }),
  "t13-up": (b) => { t13Collect(); const i = Number(b.dataset.i), a = T13.items; if (i > 0) [a[i - 1], a[i]] = [a[i], a[i - 1]]; render13(); },
  "t13-down": (b) => { t13Collect(); const i = Number(b.dataset.i), a = T13.items; if (i < a.length - 1) [a[i + 1], a[i]] = [a[i], a[i + 1]]; render13(); },
  "t13-del": (b) => { t13Collect(); T13.items.splice(Number(b.dataset.i), 1); render13(); },
  "t13h-up": (b) => { t13Collect(); const i = Number(b.dataset.i), a = T13.header.lines; if (i > 0) [a[i - 1], a[i]] = [a[i], a[i - 1]]; render13(); },
  "t13h-down": (b) => { t13Collect(); const i = Number(b.dataset.i), a = T13.header.lines; if (i < a.length - 1) [a[i + 1], a[i]] = [a[i], a[i + 1]]; render13(); },
  "t13h-del": (b) => { t13Collect(); T13.header.lines.splice(Number(b.dataset.i), 1); render13(); },
  "t13h-add": () => { t13Collect(); T13.header.lines.push({ l: "", r: "" }); render13(); },
  "t13-copy": (b) => busy(b, async () => {
    const id = $("#t13cp")?.value; if (!id) return;
    const rows = must(await sbRaw.from("reference_docs").select("data,created_at").eq("kind", "plan_template").eq("workspace_id", id)).sort((a, c) => String(c.created_at).localeCompare(String(a.created_at)));
    if (!rows[0]) throw new Error("ชุดนั้นยังไม่ได้ตั้งแม่แบบแผน");
    T13.items = JSON.parse(JSON.stringify(rows[0].data.items ?? tplDefault())); T13.header = JSON.parse(JSON.stringify(rows[0].data.header ?? HEADER_DEFAULT)); T13.src = "คัดลอกจากชุดอื่น";
    toast("คัดลอกมาแล้ว ตรวจ/แก้ แล้วกดบันทึก", "ok"); render13();
  }),
  "t13-add": () => { t13Collect(); const t = prompt("ชื่อหัวข้อที่เพิ่ม"); if (t?.trim()) { T13.items.push({ x: true, label: t.trim() }); render13(); } },
  "t13-read": (b) => busy(b, async () => {
    const f = $("#tplF")?.files?.[0]; if (!f) throw new Error("เลือกไฟล์แผนตัวอย่างก่อน");
    let text = "", files;
    if (/\.docx$/i.test(f.name)) text = bodyText(await docxBody(f)); else if (/\.txt$/i.test(f.name)) text = await f.text(); else files = [await fileToPart(f)];
    toast("กำลังให้ AI อ่านแผนตัวอย่าง อาจใช้เวลา 20–60 วินาที");
    const out = await callAI(`เอกสารที่แนบคือ "แผนการจัดการเรียนรู้ตัวอย่าง" ของโรงเรียน ให้ถอดรายการหัวข้อใหญ่ของแผน ตามลำดับที่ปรากฏในเอกสารจริง (ไม่รวมหัวข้อย่อยภายใน เช่น ขั้นนำ ขั้นสอน ไม่รวมชื่อโรงเรียนหรือหัวกระดาษ)\nระบบมีหัวข้อมาตรฐาน 12 หัวข้อ:\n${SEC_DEFAULT.map((t, i) => `${i + 1}. ${t}`).join("\n")}\nจับคู่หัวข้อของโรงเรียนแต่ละข้อกับหัวข้อมาตรฐานที่ความหมายตรงกัน (match = เลข 1-12) ถ้าไม่มีข้อไหนตรงจริงให้ match = null ห้ามเดา หัวข้อมาตรฐานแต่ละข้อจับคู่ได้ครั้งเดียว\n${text ? `ข้อความจากไฟล์:\n${text.slice(0, 30000)}\n` : ""}\nนอกจากนี้ ให้ถอด "หัวแผน" คือบรรทัดบนสุดก่อนหัวข้อที่ 1 (ชื่อแผนที่กึ่งกลาง และบรรทัดข้อมูล เช่น รายวิชา รหัสวิชา ชั้น หน่วยการเรียนรู้ เรื่อง เวลา) แต่ละบรรทัดแยกเป็นข้อความชิดซ้าย (l) และชิดขวา (r) โดยแทนค่าจริงด้วยตัวแปร ${HEADER_TOKENS.map((t) => `{${t}}`).join(" ")} ให้เหมาะกับความหมาย (เช่น ชื่อวิชา→{วิชา} รหัส→{รหัส} ชั้น→{ชั้น} เลขหน่วย→{หน่วยที่} ชื่อหน่วย→{ชื่อหน่วย} ชื่อเรื่องของแผน→{ชื่อแผน} เวลา/ชั่วโมงของหน่วย→{เวลาหน่วย} ของแผน→{เวลาแผน}) ข้อความป้ายกำกับคงไว้ตามเอกสารจริง ห้ามคัดลอกเนื้อหาแผนส่วนอื่น\nตอบ JSON: {"items":[{"label":"ชื่อหัวข้อตามเอกสาร","match":3}],"header":{"title":"ชื่อแผนตรงกลาง","dots":true,"lines":[{"l":"...","r":"..."}]}}`, { files });
    const used = new Set(), items = [];
    for (const x of out.items ?? []) { const label = String(x.label ?? "").trim(); if (!label) continue; const m = Number(x.match); if (m >= 1 && m <= 12 && !used.has(m)) { used.add(m); items.push({ n: m, label }); } else items.push({ x: true, label }); }
    if (!items.length) throw new Error("AI อ่านไม่พบหัวข้อของแผน ลองไฟล์ที่ชัดขึ้น");
    SEC_DEFAULT.forEach((label, i) => { const n = i + 1; if (!used.has(n)) items.push({ n, label, hide: TPL_HID.includes(n) }); });
    if (out.header?.lines?.length) T13.header = { title: String(out.header.title ?? "").trim() || "แผนการจัดการเรียนรู้", dots: out.header.dots !== false, lines: out.header.lines.filter((x) => x && (x.l || x.r)).map((x) => ({ l: String(x.l ?? ""), r: String(x.r ?? "") })) };
    T13.items = items; T13.src = f.name; toast(`พบ ${items.filter((x) => !x.hide).length} หัวข้อ ตรวจตารางจับคู่แล้วกดบันทึก (หัวข้อมาตรฐานที่ไม่พบในตัวอย่างถูกตั้งเป็นซ่อน)`, "ok"); render13();
  }),
  "t13-save": (b) => busy(b, async () => {
    t13Collect(); const items = T13.items; if (!items.length) throw new Error("ไม่มีหัวข้อ");
    const labels = items.filter((x) => !x.x).map((x) => x.label.trim()).concat(items.filter((x) => x.x).map((x) => x.label.trim()));
    if (new Set(labels).size !== labels.length) throw new Error("มีชื่อหัวข้อซ้ำกัน แก้ให้ต่างกันก่อน");
    if (!confirm("บันทึกแม่แบบและใช้กับทุกแผนในชุดนี้? (เปลี่ยนลำดับ/การซ่อน/หัวข้อเพิ่ม ไม่ลบเนื้อหาที่เขียนไว้)")) return;
    const hd = T13.header?.lines?.length ? { ...T13.header, lines: T13.header.lines.filter((x) => x.l.trim() || x.r.trim()) } : null, ver = String(Date.now()), data = { items, header: hd, ver }, user = S.user ?? (await sb.auth.getUser()).data.user;
    if (TPL.row) must(await sb.from("reference_docs").update({ data, source_name: T13.src || TPL.row.source_name }).eq("id", TPL.row.id));
    else must(await sb.from("reference_docs").insert({ owner_id: user.id, title: "แม่แบบแผนของโรงเรียน", kind: "plan_template", source_name: T13.src || "แม่แบบที่ปรับเอง", data }));
    await loadTpl(); const n = await tplBulk(items, ver); S.plans = []; if (S.unit) await loadPlans(); S.plan = S.plans.find((p) => p.id === S.plan?.id) ?? S.plans[0] ?? null;
    toast(`บันทึกแล้ว ใช้กับ ${n} แผน`, "ok"); render13();
  }),
  "t13-reset": (b) => busy(b, async () => {
    if (!TPL.row) { T13.items = tplDefault(); T13.header = JSON.parse(JSON.stringify(HEADER_DEFAULT)); return render13(); }
    if (!confirm("กลับเป็นรูปแบบมาตรฐาน 12 หัวข้อ? (ลำดับและการซ่อนทุกแผนในชุดนี้กลับเป็นมาตรฐาน หัวข้อเพิ่มที่เขียนไว้ยังอยู่)")) return;
    const ver = String(Date.now()), def = tplDefault(); const n = await tplBulk(def, ver);
    must(await sb.from("reference_docs").delete().eq("id", TPL.row.id)); await loadTpl(); T13.items = null; T13.header = null; S.plans = []; if (S.unit) await loadPlans(); S.plan = S.plans[0] ?? null; toast(`กลับเป็นแบบมาตรฐานแล้ว (${n} แผน)`, "ok"); render13();
  }),
});

// global listeners
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]"); if (!b) return;
  const fn = actions[b.dataset.act]; if (fn) { if (b.tagName === "A" || b.closest("summary")) e.preventDefault(); fn(b, e); }
});
document.addEventListener("input", (e) => {
  const t = e.target;
  const rb = t.closest?.("[data-rubbox]"); if (rb && S.plan) { (S.plan.sections.rubric ??= [])[Number(rb.dataset.rubbox)] = rubFromDom(rb); }
  if (t.dataset.row !== undefined && t.dataset.f) { const r = S.rows[Number(t.dataset.row)]; r[t.dataset.f] = t.type === "number" ? num(t.value) : t.value; if (t.dataset.f === "hours" || t.dataset.f === "score_weight") debounceCheck(); }
  if (t.dataset.u !== undefined && t.dataset.f) { const u = S.units[Number(t.dataset.u)]; u[t.dataset.f] = t.type === "number" ? num(t.value) : t.value; }
});
document.addEventListener("change", async (e) => {
  const t = e.target;
  if (t.id === "bkFile" && t.files?.[0]) { try { await restoreBackup(t.files[0]); } catch (err) { toast(err.message, "err"); } t.value = ""; return; }
  if (t.dataset.pid && t.dataset.pf) {
    const f = t.dataset.pf; let v = t.value;
    if (f === "hours") v = Math.max(1, num(v)); if (f === "planned_date" && !v) v = null;
    try { await updatePlanRow(t.dataset.pid, { [f]: v }); const p = S.plans.find((x) => x.id === t.dataset.pid); if (p) p[f] = v; if (p && S.plan?.id === p.id) { const m = { title: "#pTitle", hours: "#pHours", status: "#pStatus" }[f]; if (m && $(m)) $(m).value = v; } if (f === "hours" || f === "status") render4(); toast("บันทึกแล้ว", "ok"); }
    catch (err) { toast(err.message, "err"); await loadPlans(); render4(); }
    return;
  }
   if (t.dataset.row !== undefined && t.dataset.f === "kind") { S.rows[Number(t.dataset.row)].kind = t.value; renderT2Edit(); } });
// live totals while typing (no re-render, so focus is kept)
const BK_TABLES = ["app_settings", "curriculum_structures", "course_structures", "course_structure_rows", "units", "lesson_plans"];
async function restoreBackup(file) {
  const j = JSON.parse(await file.text());
  if (j.app !== "lesson-plan") throw new Error("ไม่ใช่ไฟล์สำรองของระบบนี้");
  if (!confirm("กู้คืนข้อมูลจากไฟล์นี้? (ข้อมูลที่มี id เดียวกันจะถูกเขียนทับ)")) return;
  for (const t of BK_TABLES) {
    const rows = (j[t] ?? []).map((r) => ({ ...r, owner_id: S.user.id }));
    if (rows.length) must(await sb.from(t).upsert(rows));
  }
  await loadAll(); toast("กู้คืนข้อมูลแล้ว", "ok");
}
function debounceCheck() {
  const total = S.course.total_hours, uh = sum(S.rows.map((r) => num(r.hours))), uw = sum(S.rows.map((r) => num(r.score_weight)));
  const set = (id, val, ok) => { const el = $("#" + id); if (!el) return; el.className = "stat " + (ok ? "ok" : "bad"); el.querySelector("b").textContent = val; };
  set("stH", `${uh}/${total}`, uh === total); set("stW", `${uw}/100`, uw === 100);
}

boot();

// ---------- keep <details> open/closed state across re-renders ----------
{
  const st = new Map(), key = (d) => (d.closest(".tab")?.id ?? "") + "|" + (d.dataset.dk ?? d.dataset.dk2 ?? (d.querySelector(":scope>summary")?.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 50));
  document.addEventListener("toggle", (e) => { const d = e.target; if (d?.tagName === "DETAILS") st.set(key(d), d.open); }, true);
  const restore = (root) => root.querySelectorAll?.("details").forEach((d) => { const v = st.get(key(d)); if (v !== undefined && d.open !== v) d.open = v; });
  if (globalThis.MutationObserver) new globalThis.MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { if (n.nodeType === 1) { if (n.tagName === "DETAILS") { const v = st.get(key(n)); if (v !== undefined) n.open = v; } restore(n); } })))
    .observe(document.querySelector("main"), { childList: true, subtree: true });
}

// attach images to a worksheet (resized JPEG data URL stored in the plan)
document.addEventListener("change", async (e) => {
  if (e.target.id === "bkmF") { BKSPLIT.parts = []; BKSPLIT.names = new Set(); renderBkParts(); return; }
  const bo = e.target.closest?.("[data-bkoff]");
  if (bo) { try { const r = BOOKS.rows.find((x) => x.id === bo.dataset.bkoff); if (r) { r.data = { ...r.data, offset: Number(bo.value) || 0 }; await bookUpdate(r); toast("บันทึกชดเชยเลขหน้าแล้ว", "ok"); } } catch (err) { toast(err.message ?? String(err), "err"); } return; }
  const bs = e.target.closest?.("[data-bkshort]");
  if (bs) { try { const r = BOOKS.rows.find((x) => x.id === bs.dataset.bkshort); if (r) { r.data = { ...r.data, short: bs.value.trim() }; await bookUpdate(r); toast("บันทึกชื่อแล้ว", "ok"); } } catch (err) { toast(err.message ?? String(err), "err"); } return; }
  const si = e.target.closest?.("[data-stepimg]");
  if (si && S.plan && si.files.length) { try { collectPlan(); const i = Number(si.dataset.stepimg), arr = ((S.plan.sections.step_imgs ??= [])[i] ??= []); for (const f of [...si.files]) arr.push({ ...(await imgToData(f, 1400)), cap: "" }); await savePlan(); renderPlanEditor(); toast(`แนบภาพขั้นที่ ${i + 1} แล้ว`, "ok"); } catch (err) { toast(err.message ?? String(err), "err"); } return; }
  const inp = e.target.closest?.("[data-mkimg]"); if (!inp || !S.plan || !inp.files.length) return;
  try {
    collectPlan(); const k = S.plan.sections.media_kit[Number(inp.dataset.mkimg)], atts = S.plan.sections.attachments;
    let a = atts.find((x) => x.title === k.name && (x.images ?? []).length); if (!a) { a = { title: k.name, body: "", images: [] }; atts.push(a); }
    for (const f of [...inp.files]) a.images.push(await imgToData(f, 1800));
    await savePlan(); renderPlanEditor(); toast(`แนบรูปเป็นเอกสารแนบท้ายแผนแล้ว ${inp.files.length} รูป (ดูที่ข้อ 13 และพรีวิว)`, "ok");
  } catch (err) { toast(err.message ?? String(err), "err"); }
});
async function imgToData(file, max = 1500) {
  const bmp = await createImageBitmap(file); const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  return { name: file.name, data: c.toDataURL("image/jpeg", 0.82), w: c.width, h: c.height };
}
document.addEventListener("change", async (e) => {
  const inp = e.target.closest?.("[data-keyimg]"); if (!inp || !S.plan) return;
  try {
    collectPlan(); const list = S.plan.sections.attachments, a = list[Number(inp.dataset.keyimg)], t = "เฉลย " + a.title;
    let k = list.find((x) => x.title === t); if (!k) { k = { title: t, body: "", images: [] }; list.splice(Number(inp.dataset.keyimg) + 1, 0, k); }
    k.images ??= []; k.hidden = false;
    for (const f of [...inp.files]) k.images.push(await imgToData(f));
    await savePlan(); renderPlanEditor(); toast(`แนบรูปเฉลยแล้ว ${inp.files.length} รูป (หน้าเฉลยแยก)`, "ok");
  } catch (err) { toast(err.message ?? String(err), "err"); }
});
document.addEventListener("change", async (e) => {
  const inp = e.target.closest?.("[data-attimg]"); if (!inp || !S.plan) return;
  try {
    collectPlan(); const a = S.plan.sections.attachments[Number(inp.dataset.attimg)]; a.images ??= [];
    for (const f of [...inp.files]) a.images.push(await imgToData(f));
    await savePlan(); renderPlanEditor(); toast(`แนบรูปแล้ว ${inp.files.length} รูป`, "ok");
  } catch (err) { toast(err.message ?? String(err), "err"); }
});

document.addEventListener("change", async (e) => {
  const hb = e.target.closest?.("[data-cshide]"); if (hb && S.plan) {
    try { collectPlan(); const [ci, bj] = hb.dataset.cshide.split(".").map(Number), c = S.plan.sections.custom[ci]; customBlocks(c)[bj].hide = hb.checked; S.ptab = { id: S.plan.id, n: 200 + c.id }; await savePlan(); renderPlanEditor(); } catch (err) { toast(err.message ?? String(err), "err"); }
    return;
  }
  const inp = e.target.closest?.("[data-csimg]"); if (!inp || !S.plan) return;
  try {
    collectPlan(); const [ci, bj] = inp.dataset.csimg.split(".").map(Number), c = S.plan.sections.custom[ci], bl = customBlocks(c)[bj]; bl.images ??= [];
    for (const f of [...inp.files]) bl.images.push(await imgToData(f));
    S.ptab = { id: S.plan.id, n: 200 + c.id }; await savePlan(); renderPlanEditor(); toast(`แนบรูปแล้ว ${inp.files.length} รูป`, "ok");
  } catch (err) { toast(err.message ?? String(err), "err"); }
});
document.addEventListener("change", async (e) => {
  const el = e.target; if (!el.matches?.("[data-dg],[data-dgeq]") || !S.plan) return;
  collectPlan(); await savePlan(); renderPlanEditor();
});

// หลังลบแผนจากแถบ 9/11: เคลียร์ตัวเลือกที่ค้าง โหลดแผนใหม่ แล้ววาดหน้าปัจจุบันใหม่
async function plClear(deleted, expected) {
  S.plan = null; T8.sel.clear(); T8.plans = []; PN.plans = []; if (S.unit) await loadPlans();
  if (S.tab === "t8") await render8(); else if (S.tab === "t12") await render12();
  toast(`ล้างแล้ว ${deleted} แผน${deleted < expected ? ` (ลบไม่ครบ ${expected - deleted} แผน ตรวจสิทธิ์ฐานข้อมูล)` : ""}`, deleted < expected ? "err" : "ok");
}
async function tpickApply() {
  const sec = S.plan.sections, i = (sec.assessment ?? []).findIndex((_, k) => isTraitItem(sec, k)); if (i < 0) return;
  sec.rubric_traits = null; syncTraitRubric(sec); await savePlan(); renderPlanEditor();
  const n = traitPick(sec).length; toast(n ? `เลือก ${n} ข้อแล้ว แบบประเมินปรับตามแล้ว (แนบรายชื่อใหม่ถ้าแนบไว้เดิม)` : "ใช้ทุกข้อตามเดิม", "ok");
}
document.addEventListener("change", async (e) => {
  const tp = e.target; if (tp?.dataset?.tpick && S.plan) {
    collectPlan(); const sec = S.plan.sections, cur = new Set(traitPick(sec));
    if (tp.checked) { if (cur.size >= 5) { tp.checked = false; toast("เลือกได้ไม่เกิน 5 ข้อ", "err"); return; } cur.add(tp.dataset.tpick); } else cur.delete(tp.dataset.tpick);
    sec.trait_pick = traitBehaviors(sec.traits).map((b) => b.code).filter((c) => cur.has(c)); await tpickApply(); return;
  }
  const el = e.target; if (el?.dataset?.pc !== "traits" || !S.plan) return;
  const sec = S.plan.sections, before = sec.rubric_traits; collectPlan();
  if (sec.rubric_traits !== before) {
    const i = (sec.assessment ?? []).findIndex((_, k) => isTraitItem(sec, k)), box = document.getElementById("rubTbl" + i);
    if (box) box.innerHTML = rubTable(sec.rubric[i]);
    try { await savePlan(); } catch {}
    toast("ปรับแบบประเมินคุณลักษณะ (ข้อ 17) ตามข้อ 5 แล้ว", "ok");
  }
});
