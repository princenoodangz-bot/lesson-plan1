// "คลังไฟล์อ้างอิง (ลิงก์ Google Drive)" + "สิ่งที่ครูต้องระบุก่อนเขียนแผน" — only in the Apps Script edition
import { createClient } from "./gas.js";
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
const kindName = (k) => (KINDS.find((x) => x[0] === k) || KINDS[6])[1];
function cardInner() {
  const refs = state.refs;
  return `<h3>📎 คลังไฟล์อ้างอิง (ลิงก์ Google Drive)</h3>
  <p class="muted small">ไม่ต้องอัปโหลดไฟล์เข้าระบบ แค่วางลิงก์ไฟล์หรือโฟลเดอร์ใน Google Drive ของคุณครู (PDF, รูป หรือ Google Docs) ตอนเขียนแผน ระบบจะไปดึงไฟล์นั้นมาให้ AI อ่านเอง ไฟล์ต้องเป็นของบัญชีนี้ หรือแชร์ให้บัญชีนี้เปิดได้ ไฟล์ Word (.docx) ให้เปลี่ยนเป็น Google Docs หรือ PDF ก่อน ติ๊ก "ให้ AI ใช้" ได้ไม่เกิน 3 รายการ เพราะยิ่งแนบมากยิ่งช้าและกินโควตา</p>
  <div class="grid"><label>ประเภทเอกสาร<select id="drvKind">${KINDS.map((k) => `<option value="${k[0]}">${k[1]}</option>`).join("")}</select></label>
  <label>ชื่อเรียก<input id="drvTitle" placeholder="เช่น ตัวชี้วัดสุขศึกษา ป.3"></label>
  <label>ลิงก์ Google Drive<input id="drvUrl" placeholder="https://drive.google.com/file/d/..."></label></div>
  <div class="row" style="margin:8px 0"><button class="btn accent" data-act="drv-add">+ เพิ่มลิงก์</button></div>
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
    } else if (act === "drv-check") {
      const r = state.refs.find((x) => x.id === b.dataset.id); toast("กำลังตรวจ...");
      const out = await gsr("edge", "drive-check", { url: r.url, file_id: r.file_id });
      toast(out.status === 200 ? "เปิดได้ " + out.body.name + (out.body.folder ? " (โฟลเดอร์ " + out.body.count + " ไฟล์)" : "") : out.body.error);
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
