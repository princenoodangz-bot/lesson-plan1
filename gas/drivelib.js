// "คลังไฟล์อ้างอิง (ลิงก์ Google Drive)" + "สิ่งที่ครูต้องระบุก่อนเขียนแผน" — only in the Apps Script edition
import { createClient, edgeJob } from "./gas.js";
const sb = createClient();
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const KINDS = [
  ["school", "หลักสูตรสถานศึกษา", "เล่มหลักสูตรของโรงเรียน"],
  ["indicator", "มาตรฐานและตัวชี้วัด", "ของวิชาและชั้นที่สอน"],
  ["desc", "คำอธิบายรายวิชา", ""],
  ["structure", "โครงสร้างรายวิชา/กำหนดการสอน", "ถ้าโรงเรียนทำไว้แล้ว"],
  ["competency", "คู่มือสมรรถนะ/เกณฑ์ประเมิน", "ถ้ามี"],
  ["sample", "ตัวอย่างแผนของโรงเรียน", "ให้ AI เขียนตามรูปแบบเดียวกัน"],
  ["other", "เอกสารอื่น ๆ", ""],
];
const state = { refs: null, busy: false };
const gsr = (fn, ...a) => new Promise((ok, no) => { const r = google.script.run.withSuccessHandler(ok).withFailureHandler((e) => no(new Error(e?.message || String(e)))); r[fn](...a); });
const toast = (m) => { const t = document.getElementById("toast"); if (!t) return; t.textContent = m; t.className = "toast"; clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add("hidden"), 3500); };
const fileId = (u) => { const m = /\/(?:d|folders)\/([\w-]{15,})/.exec(u) || /[?&]id=([\w-]{15,})/.exec(u); return m ? m[1] : /^[\w-]{25,}$/.test(u.trim()) ? u.trim() : ""; };

async function load() {
  const { data } = await sb.from("drive_refs").select("*").order("created_at");
  state.refs = data ?? [];
  window.__driveActive = state.refs.filter((r) => r.active).slice(0, 3).map((r) => r.id);
}
function drawNow() {
  const el = document.getElementById("drvCard"); if (el) el.innerHTML = cardInner();
  const nd = document.getElementById("needCard"); if (nd) nd.innerHTML = needInner();
}
const subjOpts = () => { const S = window.__S || {}, cur = S.course?.subject_id; return (S.subjects || []).map((x) => `<option value="${x.id}" ${x.id === cur ? "selected" : ""}>${esc(x.name)}</option>`).join(""); };
const curGrade = () => Number(window.__S?.course?.grade) || 1;
const kindName = (k) => (KINDS.find((x) => x[0] === k) || KINDS[6])[1];
function cardInner() {
  const refs = state.refs;
  return `<h3>📎 คลังไฟล์อ้างอิง (ลิงก์ Google Drive)</h3>
  <p class="muted small">ไม่ต้องอัปโหลดไฟล์เข้าระบบ แค่วางลิงก์ไฟล์หรือโฟลเดอร์ใน Google Drive ของคุณครู (PDF, รูป หรือ Google Docs) ตอนเขียนแผน ระบบจะไปดึงไฟล์นั้นมาให้ AI อ่านเอง ไฟล์ต้องเป็นของบัญชีนี้ หรือแชร์ให้บัญชีนี้เปิดได้ ไฟล์ Word (.docx) ให้เปลี่ยนเป็น Google Docs หรือ PDF ก่อน ติ๊ก "ให้ AI ใช้" ได้ไม่เกิน 3 รายการ เพราะยิ่งแนบมากยิ่งช้าและกินโควตา</p>
  <div class="grid"><label>ประเภทเอกสาร<select id="drvKind">${KINDS.map((k) => `<option value="${k[0]}">${k[1]}</option>`).join("")}</select></label>
  <label>ชื่อเรียก<input id="drvTitle" placeholder="เช่น ตัวชี้วัดสุขศึกษา ป.3"></label>
  <label>ลิงก์ Google Drive<input id="drvUrl" placeholder="https://drive.google.com/file/d/..."></label></div>
  <div class="row" style="margin:8px 0"><button class="btn accent" data-act="drv-add">+ เพิ่มลิงก์</button></div>
  <div class="row" style="margin:6px 0"><label style="flex-direction:row;align-items:center;gap:6px">วิชา <select id="drvSubj">${subjOpts()}</select></label><label style="flex-direction:row;align-items:center;gap:6px">ชั้น <select id="drvGrade">${[1,2,3,4,5,6].map((g) => `<option value="${g}" ${g === curGrade() ? "selected" : ""}>ป.${g}</option>`).join("")}</select></label><button class="btn" data-act="drv-scan">🔍 ให้ AI ตรวจเอกสารที่ติ๊ก "ให้ AI ใช้" แล้วทำเช็กลิสต์</button><button class="btn accent" data-act="drv-extract">📥 ให้ AI ดึงหลักสูตรของวิชา/ชั้นนี้เก็บลงชีต (ตัวชี้วัด หน่วย จำนวนแผน เรื่องที่สอน)</button></div>
  <div id="drvScan">${state.scan || ""}</div>
  <div class="list">${refs ? refs.map((r) => `<div class="item"><div><div class="t">${esc(r.title)} <span class="pill">${esc(kindName(r.kind))}</span>${r.active ? ' <span class="pill ok">AI ใช้อยู่</span>' : ""}</div><div class="muted small" style="word-break:break-all">${esc(r.url)}</div></div>
  <div class="row"><label style="flex-direction:row;align-items:center;gap:6px"><input type="checkbox" data-act="drv-use" data-id="${r.id}" ${r.active ? "checked" : ""} style="width:auto"> ให้ AI ใช้</label><button class="btn small" data-act="drv-check" data-id="${r.id}">ตรวจลิงก์</button><a class="btn small" href="${esc(r.url)}" target="_blank" rel="noopener">เปิด</a><button class="btn small" data-act="drv-del" data-id="${r.id}">ลบ</button></div></div>`).join("") || '<div class="muted">ยังไม่มีลิงก์</div>' : '<div class="muted">กำลังโหลด...</div>'}</div>`;
}
function needInner() {
  const S = window.__S || {}, st = S.settings || {}, refs = state.refs || [];
  const has = (k) => refs.some((r) => r.kind === k);
  const prof = [["ชื่อโรงเรียน", st.school_name], ["ชื่อครูผู้สอน", st.teacher_name], ["ชื่อผู้อำนวยการ", st.director_name], ["ปีการศึกษา", st.academic_year], ["Gemini API Key อย่างน้อย 1 ตัว", (S.keys || []).length > 0]];
  const row = (t, ok, note) => `<div class="item"><div><div class="t">${ok ? "✅" : "⬜"} ${esc(t)}</div>${note ? `<div class="muted small">${esc(note)}</div>` : ""}</div></div>`;
  return `<h3>✅ สิ่งที่คุณครูต้องระบุก่อนเขียนแผน</h3>
  <p class="muted small">กรอกด้านล่างครั้งเดียว ระบบจะนำไปใส่ในแผนทุกฉบับและให้ AI ใช้ประกอบการเขียนแผน ส่วนเอกสารให้วางลิงก์ Google Drive ในการ์ด "คลังไฟล์อ้างอิง" ด้านล่าง</p>
  <h4 style="margin:8px 0 4px">ข้อมูลในหน้านี้</h4><div class="list">${prof.map((p) => row(p[0], !!p[1])).join("")}</div>
  <h4 style="margin:12px 0 4px">เอกสารที่ควรแนบเป็นลิงก์</h4><div class="list">${KINDS.slice(0, 6).map((k) => row(k[1], has(k[0]), k[2])).join("")}</div>`;
}
window.__needCard = () => { if (!state.refs) load().then(drawNow); return `<div class="card" id="needCard">${needInner()}</div>`; };
window.__driveCard = () => { if (!state.refs) load().then(drawNow); return `<div class="card" id="drvCard">${cardInner()}</div>`; };
load();

// ให้ AI อ่านหลักสูตรสถานศึกษาใน Drive ของวิชา/ชั้นนี้ แล้วเก็บตัวชี้วัด/หน่วย/คำอธิบายลงชีต (ใช้ทั้งจากปุ่มในตั้งค่าและตอนกด "ดึงมาตรฐานและตัวชี้วัด")
window.__extractCurr = async (subjectId, grade, curriculum) => {
  if (!state.refs) await load();
  const ids = (window.__driveActive || []);
  if (!ids.length) return null;
  const S = window.__S || {}, sname = (S.subjects || []).find((x) => String(x.id) === String(subjectId))?.name || "";
  toast("AI กำลังอ่านหลักสูตรสถานศึกษาแล้วเก็บลงชีต ใช้เวลา 1-4 นาที ไม่ต้องปิดหน้านี้");
  const res = await edgeJob("extract-curriculum", { subject_id: subjectId, subject_name: sname, grade, curriculum_id: curriculum, drive_ids: ids }, (s) => { const el = document.getElementById("drvExtractMsg"); if (el) el.textContent = `กำลังอ่านหลักสูตร... ${s} วินาที`; });
  if (res.status !== 200) throw new Error(res.body?.error || "ดึงหลักสูตรไม่สำเร็จ");
  const b = res.body;
  if (!b.indicators?.length) return null;
  toast(`เก็บลงชีตแล้ว: ตัวชี้วัด ${b.indicators.length} ข้อ หน่วย ${b.units?.length || 0} หน่วย`);
  return { standards: b.standards, indicators: b.indicators, extract: b };
};

document.addEventListener("click", async (e) => {
  const b = e.target.closest?.("[data-act^='drv-']"); if (!b) return;
  const act = b.dataset.act;
  if (act === "drv-use") return; // handled on change
  try {
    if (act === "drv-add") {
      const url = document.getElementById("drvUrl").value.trim(), title = document.getElementById("drvTitle").value.trim();
      if (!fileId(url)) return toast("วางลิงก์ Google Drive ให้ถูกต้องก่อน");
      if (!title) return toast("ใส่ชื่อเรียกก่อน");
      b.disabled = true; toast("กำลังตรวจลิงก์...");
      const r = await gsr("edge", "drive-check", { url, file_id: fileId(url) });
      if (r.status !== 200) throw new Error(r.body.error);
      const { error } = await sb.from("drive_refs").insert({ title, url, file_id: fileId(url), kind: document.getElementById("drvKind").value, mime: r.body.mime, active: false });
      if (error) throw new Error(error.message);
      await load(); drawNow(); toast("เพิ่มลิงก์แล้ว (" + r.body.name + ")");
    } else if (act === "drv-scan") {
      if (!(state.refs || []).some((r) => r.active)) return toast("ติ๊ก \"ให้ AI ใช้\" ที่หลักสูตรสถานศึกษาก่อน");
      const S = window.__S, sid = document.getElementById("drvSubj").value, grade = document.getElementById("drvGrade").value;
      const sname = (S.subjects || []).find((x) => String(x.id) === sid)?.name || "";
      b.disabled = true; document.getElementById("drvScan").innerHTML = '<p class="muted">AI กำลังอ่านเอกสาร อาจใช้เวลา 1-2 นาที...</p>';
      const prompt = `อ่านเอกสารหลักสูตรสถานศึกษาที่แนบ แล้วตรวจว่ามีข้อมูลของกลุ่มสาระ "${sname}" ชั้นประถมศึกษาปีที่ ${grade} ครบหรือไม่ ตรวจรายการต่อไปนี้ทีละข้อ ห้ามเดา ถ้าไม่พบให้ตอบ found เป็น false\nรายการ 1 มาตรฐานการเรียนรู้ 2 ตัวชี้วัด (นับจำนวนที่พบ) 3 คำอธิบายรายวิชา 4 โครงสร้างรายวิชา 5 เวลาเรียนรวมต่อปีหรือต่อภาคเรียน 6 หน่วยการเรียนรู้ 7 เกณฑ์การวัดและประเมินผล 8 สมรรถนะสำคัญหรือคุณลักษณะอันพึงประสงค์\nตอบเป็น JSON {"items":[{"name":"ชื่อรายการ","found":true,"detail":"สรุปสั้น ๆ ว่าพบอะไร อยู่หน้าไหนถ้าทราบ"}],"note":"ข้อสังเกตสั้น ๆ"}`;
      const res = await fetch("https://gas.local/functions/v1/ai-generate", { method: "POST", body: JSON.stringify({ prompt, json: true }) });
      const out = await res.json();
      if (!res.ok) throw new Error(out.error || "AI ตรวจไม่สำเร็จ");
      let j; try { j = JSON.parse(String(out.text).replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim()); } catch { throw new Error("AI ตอบไม่เป็น JSON ลองกดอีกครั้ง"); }
      state.scan = `<div class="list">${(j.items || []).map((i) => `<div class="item"><div><div class="t">${i.found ? "✅" : "⬜"} ${esc(i.name)}</div><div class="muted small">${esc(i.detail || "")}</div></div></div>`).join("")}</div>${j.note ? `<p class="muted small">${esc(j.note)}</p>` : ""}`;
      drawNow();
    } else if (act === "drv-extract") {
      if (!(state.refs || []).some((r) => r.active)) return toast("ติ๊ก \"ให้ AI ใช้\" ที่หลักสูตรสถานศึกษาก่อน");
      const sid = document.getElementById("drvSubj").value, grade = Number(document.getElementById("drvGrade").value), cur = document.getElementById("t1c")?.value || window.__S?.course?.curriculum_id || "2551r60";
      b.disabled = true; document.getElementById("drvScan").innerHTML = '<p class="muted" id="drvExtractMsg">AI กำลังอ่านหลักสูตร... (ไม่ต้องปิดหน้านี้)</p>';
      const x = await window.__extractCurr(isNaN(Number(sid)) ? sid : Number(sid), grade, cur);
      if (!x) throw new Error("ไม่พบข้อมูลของวิชา/ชั้นนี้ในไฟล์ที่ติ๊กไว้");
      const e = x.extract, u = e.units || [];
      document.getElementById("drvScan").innerHTML = `<p>✅ เก็บลงชีตแล้ว (แท็บ "ตัวชี้วัด", "หน่วยการเรียนรู้", "คำอธิบายรายวิชา") ตัวชี้วัด ${x.indicators.length} ข้อ · ${u.length} หน่วย</p><div class="list">${u.map((a) => `<div class="item"><div><div class="t">หน่วยที่ ${esc(a.no)} ${esc(a.name)}</div><div class="muted small">${a.hours ? esc(a.hours) + " ชม. · " : ""}${a.plans != null ? esc(a.plans) + " แผน" : "จำนวนแผน: เอกสารไม่ระบุ"} · ${(a.topics || []).length} เรื่อง</div></div></div>`).join("")}</div>`;
    } else if (act === "drv-check") {
      const r = state.refs.find((x) => x.id === b.dataset.id); toast("กำลังตรวจ...");
      const out = await gsr("edge", "drive-check", { url: r.url, file_id: r.file_id });
      toast(out.status === 200 ? "เปิดได้ " + out.body.name + (out.body.folder ? " (โฟลเดอร์ " + out.body.count + " ไฟล์)" : out.body.chars ? " · ดึงข้อความเก็บในชีตแล้ว " + out.body.chars.toLocaleString() + " ตัวอักษร" : " · จะส่งทั้งไฟล์ให้ AI (ถ้าเปลี่ยนไฟล์เป็น Google Docs จะเร็วขึ้นมาก)") : out.body.error);
    } else if (act === "drv-del") {
      if (!confirm("ลบลิงก์นี้ออกจากรายการ? (ไฟล์ใน Drive ไม่ถูกลบ)")) return;
      await sb.from("drive_refs").delete().eq("id", b.dataset.id); await load(); drawNow();
    }
  } catch (err) { toast(err.message); } finally { b.disabled = false; }
}, true);
document.addEventListener("change", async (e) => {
  const b = e.target.closest?.("[data-act='drv-use']"); if (!b) return;
  if (b.checked && (state.refs || []).filter((r) => r.active).length >= 3) { b.checked = false; return toast("ให้ AI ใช้ได้ไม่เกิน 3 รายการ"); }
  await sb.from("drive_refs").update({ active: b.checked }).eq("id", b.dataset.id); await load(); drawNow();
});

// ---- คีย์ OpenAI (สร้างรูปใบงาน) เก็บฝั่งเซิร์ฟเวอร์ ไม่ส่งกลับมาที่หน้าเว็บ ----
const oa = { has: null, tail: "" };
const oaInner = () => oa.has === null ? '<h3>คีย์ OpenAI (สร้างรูปใบงาน)</h3><p class="muted small">กำลังตรวจ...</p>'
  : `<h3>คีย์ OpenAI (สร้างรูปใบงาน)</h3><p class="muted small">ใช้เมื่อกดให้ ChatGPT สร้างรูปในแผน ไม่ใส่ก็ใช้ระบบอื่นได้ (คัดลอกคำสั่งไปวางเอง) · เก็บไว้ในโปรเจกต์ของคุณเท่านั้น</p>
  ${oa.has ? `<p>✅ ตั้งคีย์แล้ว (ลงท้าย ${esc(oa.tail)})</p><div class="row"><button type="button" class="btn small danger" data-act="oa-clear">ลบคีย์</button></div>`
  : '<div class="row"><input id="oaKey" type="password" placeholder="sk-..." autocomplete="off" style="flex:1"><button type="button" class="btn small primary" data-act="oa-save">บันทึกคีย์</button></div>'}`;
const oaDraw = () => { const el = document.getElementById("oaCard"); if (el) el.innerHTML = oaInner(); };
window.__oaCard = () => { if (oa.has === null) gsr("oaStatus").then((r) => { oa.has = r.has; oa.tail = r.tail; oaDraw(); }).catch(() => { oa.has = false; oaDraw(); }); return `<div class="card" id="oaCard">${oaInner()}</div>`; };
document.addEventListener("click", async (e) => {
  const b = e.target.closest?.("[data-act='oa-save'],[data-act='oa-clear']"); if (!b) return;
  try { b.disabled = true;
    const r = b.dataset.act === "oa-save" ? await gsr("oaSave", document.getElementById("oaKey").value) : await gsr("oaClear");
    oa.has = r.has; oa.tail = r.tail; oaDraw(); toast(r.has ? "บันทึกคีย์ OpenAI แล้ว" : "ลบคีย์แล้ว");
  } catch (err) { b.disabled = false; toast(err.message); }
});
