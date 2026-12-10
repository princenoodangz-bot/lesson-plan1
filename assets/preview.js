// Paper-style preview of one lesson plan, laid out like the school's original template (12 sections).
import { diagramSvg, diagCaption } from "./diagram.js";
import { hiddenSecs } from "./export.js";
import { qrSvg } from "./qr.js";
import { figSvg } from "./mathfig.js";
import { fixMath, planHeader, lineKind, parseAttachment, attachmentSheets, orderAtts, compNames, secOrder, secLayout, customBlocks, SECTIONS, PROCESS_STEPS, SUFFICIENCY, R3, C8 } from "./template.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const lines = (v) => (Array.isArray(v) ? v : String(v ?? "").split(/\r?\n/)).map((l) => String(l).trim()).filter(Boolean);
const stripNum = (l) => l.replace(/^\s*(\d+[.)]|[-•–])\s*/, "");
const nl = (t) => esc(t);

export function planPreviewHtml(ctx, plan) {
  const th = ctx.thNum, sec = plan.sections ?? {}, c = ctx.course, u = ctx.unit;
  const codes = plan.indicator_codes ?? [];
  const inds = ctx.indicators.filter((i) => codes.includes(i.code));
  const stdCodes = [...new Set(inds.map((i) => i.standard_code))];
  const stdOf = (sc) => ctx.standards.find((s) => s.standard_code === sc);
  let dn = (n) => n;
  const H = (n, t) => `<!--S${n}--><h4>${dn(n)}. ${esc(t)}</h4>`;
  const P = (t, cls = "") => `<p class="${cls}">${nl(t)}</p>`;
  const L = (txt, fmt) => lines(txt).map((l, i) => P(fmt ? fmt(l, i) : l, "ind2")).join("");
  const out = [], hid = ctx.pnOnly ? new Set() : hiddenSecs(plan.sections);
  const ord = ctx.pnOnly ? [] : secOrder(sec).filter((x) => !(typeof x === "number" ? hid.has(x) : (sec.custom ?? []).some((c) => "c" + c.id === x && c.off))), nCus = ord.filter((x) => typeof x === "string").length;
  dn = (n) => (n >= 13 || ctx.pnOnly) ? n - [...hid].filter((h) => h < n).length + nCus : ord.indexOf(n) + 1;
  const hd = planHeader(ctx, plan);
  out.push(`<h3 class="c"><u>${esc(hd.title || "แผนการจัดการเรียนรู้")}</u></h3>`);
  hd.lines.forEach((x) => out.push(`<div class="hd3"><span class="mid">${esc(x.l)}</span><span class="r">${esc(x.r)}</span></div>`));
  if (hd.dots) out.push(`<div class="dots"></div>`);

  out.push(H(1, SECTIONS[0].title));
  stdCodes.forEach((sc) => out.push(P(`มาตรฐาน ${th(sc)}  ${stdOf(sc)?.description ?? ""}`, "ind1")));
  out.push(`<p class="b ind0">ตัวชี้วัด/ผลการเรียนรู้</p>`);
  inds.forEach((i) => out.push(P(`ตัวชี้วัด : ${th(i.code.replace(/^\S+\s\d\.\d\s*/, ""))} ${i.description}${i.kind ? ` (ตัวชี้วัด${i.kind})` : ""}`, "ind1")));
  if (!inds.length) out.push(`<p class="ph ind1">(ยังไม่ได้เลือกตัวชี้วัด)</p>`);

  out.push(H(2, SECTIONS[1].title));
  [[`${dn(2)}.1 ด้านความรู้ ความเข้าใจ (K)`, "K"], [`${dn(2)}.2 ด้านทักษะกระบวนการ (P)`, "P"], [`${dn(2)}.3 ด้านคุณลักษณะ (A)`, "A"]].forEach(([t, k]) => {
    out.push(P(t, "ind1")); out.push(L(sec.objectives?.[k]) || `<p class="ph ind2">(ว่าง)</p>`);
  });

  out.push(H(3, SECTIONS[2].title)); out.push(`<p class="b ind1">สาระการเรียนรู้</p>`);
  out.push(L(sec.content, (l) => `- ${stripNum(l)}`) || `<p class="ph ind2">(ว่าง)</p>`);

  out.push(H(4, SECTIONS[3].title)); out.push(lines(sec.key_idea).map((l) => P(l, "first")).join("") || `<p class="ph">(ว่าง)</p>`);

  out.push(H(5, SECTIONS[4].title)); out.push((sec.traits ?? []).map((t, i) => P(`${i + 1}. ${t}`, "ind1")).join("") || `<p class="ph ind1">(ว่าง)</p>`);

  out.push(H(6, SECTIONS[5].title));
  out.push(compNames(sec).map((l, i) => P(`${i + 1}. ${l}`, "ind1")).join("") || `<p class="ph ind1">(ว่าง)</p>`);

  out.push(H(7, SECTIONS[6].title));
  const suf = SUFFICIENCY.filter(([k]) => sec.sufficiency?.[k]).map(([k, label]) => `<p class="ind0"><b>${esc(label)}</b> ${nl(sec.sufficiency[k])}</p>`).join("");
  out.push(suf || `<p class="ph ind0">(ว่าง)</p>`);

  out.push(H(8, SECTIONS[7].title));
  out.push(`<p class="b ind1">3Rs คือ</p>`); R3.forEach((t) => out.push(P(`${(sec.focus?.r3 ?? []).includes(t) ? "☑" : "☐"} ${t}`, "ind2")));
  out.push(`<p class="b ind1">8Cs คือ</p>`); C8.forEach((t) => out.push(P(`${(sec.focus?.c8 ?? []).includes(t) ? "☑" : "☐"} ${t}`, "ind2")));

  out.push(H(9, SECTIONS[8].title));
  PROCESS_STEPS.forEach((st, i) => { out.push(`<p class="b"><u>${esc(st)}</u></p>`); out.push(lines(fixMath(String(sec.process?.[i] ?? "")).replace(/ครูถามว่า\s*([:：])/g, "คำถาม$1")).filter((l, k) => !(k === 0 && /^ขั้นที่\s*[0-9๐-๙]/.test(String(l).trim()))).map((l) => P(l, ({ ans: "ind2 ans", qst: "ind2 qst" })[lineKind(l)] ?? "ind0")).join("") || `<p class="ph ind0">(ว่าง)</p>`);  (sec.mfigs?.[i] ?? []).forEach((f) => { const r = figSvg(f); out.push(`<div style="text-align:center;margin:6px 0">${r.svg.replace("<svg ", `<svg style="width:${Math.min(75, Math.round(r.w / 6))}%;height:auto" `)}</div>`); }); (sec.step_imgs?.[i] ?? []).forEach((m) => out.push(`<div style="text-align:center;margin:6px 0"><img src="${m.data}" alt="" style="max-width:75%;height:auto">${m.cap ? `<p class="b" style="text-align:center">${esc(m.cap)}</p>` : ""}</div>`)); const dg = sec.diagrams?.[i]; if (dg) out.push(`<div style="text-align:center;margin:6px 0">${diagramSvg(dg).replace("<svg ", `<svg style="max-width:70%;height:auto" `)}<p class="b" style="text-align:center">${diagCaption(i)}</p></div>`); });

  out.push(H(10, SECTIONS[9].title)); out.push(L(sec.media, (l, i) => `${i + 1}. ${stripNum(l)}`) || `<p class="ph ind1">(ว่าง)</p>`);
  const vidsP = (sec.videos ?? []).filter((v) => v?.url);
  if (vidsP.length) { out.push(`<p class="b ind1">คลิปประกอบการสอน (สแกน QR Code เพื่อดูวิดีโอ)</p>`); vidsP.forEach((v) => out.push(`<div class="ind1" style="display:flex;gap:10px;align-items:center;margin:4px 0">${qrSvg(v.url, 76)}<div><b>${esc(v.title || "คลิปวิดีโอ")}</b><br><span class="small">${esc([v.channel ? "ช่อง " + v.channel : "", v.url].filter(Boolean).join(" · "))}</span></div></div>`)); }

  out.push(H(11, SECTIONS[10].title));
  [[`${dn(11)}.1 แหล่งเรียนรู้ภายในโรงเรียน`, "inside"], [`${dn(11)}.2 แหล่งเรียนรู้ภายนอกห้องเรียน`, "outside"], [`${dn(11)}.3 ภูมิปัญญาท้องถิ่น`, "local"]].forEach(([t, k]) => {
    const ls = lines(sec.resources?.[k]); out.push(P(t, "ind1"));
    (ls.length ? ls : ["-"]).forEach((l, i) => out.push(P(ls.length > 1 ? `${i + 1}) ${stripNum(l)}` : stripNum(l), "ind2")));
  });

  out.push(H(12, SECTIONS[11].title));
  const toCell = (t) => (lines(t).length ? lines(t) : [""]).map((l) => `<div>${l ? "- " + esc(stripNum(l)) : "&nbsp;"}</div>`).join("");
  out.push(`<table class="pt"><tr><th>รายการประเมิน</th><th>วิธีการวัด</th><th>เครื่องมือวัด</th><th>เกณฑ์การประเมินผล</th></tr>${(sec.assessment ?? []).map((a) => {
    const k = /\(K\)/.test(a.item) ? "K" : /\(P\)/.test(a.item) ? "P" : /\(A\)/.test(a.item) ? "A" : /\(S\)/.test(a.item) ? "S" : null;
    return `<tr><td><b>${esc(a.item)}</b>${k ? lines(sec.objectives?.[k]).map((l) => `<div>- ${esc(stripNum(l))}</div>`).join("") : ""}${/สมรรถนะ/.test(a.item) ? compNames(sec).map((l) => `<div>- ${esc(l)}</div>`).join("") : ""}</td><td>${toCell(a.method)}</td><td>${toCell(a.tool)}</td><td>${toCell(a.criteria)}</td></tr>`;
  }).join("")}</table>`);

  const dl = (t = "") => `<div class="dl"><span>${esc(t)}</span></div>`;
  const dots = "...............";
  const sign = (role, name, extra) => `<div class="sg"><p>ลงชื่อ .........................................${role ? ` (${esc(role)})` : ""}</p><p>(${esc(name || "........................................")})</p>${extra ? `<p>${esc(extra)}</p>` : ""}<p>........../............../..........</p></div>`;
  out.push(H(13, "บันทึกหลังการสอน").replace("<h4>", (ctx.pnOnly ? "" : '<div class="pgbreak"></div>') + "<h4>"));
  if (sec.post_note?.items?.length) {
    let hn = 0;
    sec.post_note.items.forEach((it) => {
      const t = String(it.t ?? ""), v = String(it.v ?? "").trim();
      if (it.k === "h") { hn++; out.push(`<p class="b ind0">${dn(13)}.${hn} ${esc(t)}</p>`); }
      else if (it.k === "p" || it.k === "p2") out.push(P(t, it.k === "p" ? "ind1" : "ind2"));
      else if (it.k === "d") { if (v) v.split("\n").forEach((x) => out.push(P(x, "ind1"))); else out.push(dl(), dl()); }
      else out.push(v ? `<p class="ind1"><b>${esc(t)}</b>  ${nl(v)}</p>` : dl(t));
    });
  } else {
  out.push(`<p class="b ind0">${dn(13)}.1 ผลการเรียนรู้</p>`);
  out.push(P(`1) นักเรียนที่ผ่านตัวชี้วัด  มีจำนวน ${dots} คน  คิดเป็นร้อยละ ${dots}`, "ind1"));
  out.push(P(`2) นักเรียนที่ไม่ผ่านตัวชี้วัด มีจำนวน ${dots} คน  คิดเป็นร้อยละ ${dots}`, "ind1"));
  out.push(P(`1. ${dots}${dots} สาเหตุ ${dots}${dots}`, "ind2")); out.push(P(`2. ${dots}${dots} สาเหตุ ${dots}${dots}`, "ind2"));
  out.push(dl("แนวทางแก้ปัญหา")); out.push(dl("3) นักเรียนที่มีความสามารถพิเศษได้แก่")); out.push(dl("แนวทางการพัฒนา / ส่งเสริม"));
  out.push(dl("4) นักเรียนได้รับความรู้ (K)")); out.push(dl("5) นักเรียนเกิดทักษะกระบวนการ (P)")); out.push(dl("6) นักเรียนมีคุณธรรม จริยธรรม ค่านิยม (A)"));
  out.push(`<p class="b ind0">${dn(13)}.2 ทักษะในศตวรรษที่ 21 ที่เน้นในแผนการจัดการเรียนรู้</p>`);
  [...R3, ...C8].forEach((t) => out.push(dl(t)));
  out.push(`<p class="b ind0">${dn(13)}.3 ปัญหา/อุปสรรค (ถ้ามี)</p>`, dl(), dl(), `<p class="b ind0">${dn(13)}.4 แนวทางแก้ไข (ถ้ามี)</p>`, dl(), dl());
  }
  out.push(sign(ctx.teacherTitle || "ครูผู้สอน", ctx.teacher));
  out.push(ctx.showDeputy === false && ctx.showDirector === false ? "<!--S14-->" : H(14, "ความเห็นผู้บริหาร/ผู้ที่ได้รับมอบหมาย"));
  const dT = ctx.deputyTitle || "รองผู้อำนวยการ", rT = ctx.directorTitle || "ผู้อำนวยการ", cmt = (t, base) => (t === base ? `ความเห็นของ${t}โรงเรียน` : `ความเห็นของ${t}`);
  if (ctx.showDeputy !== false) out.push(`<p class="b ind0">${esc(cmt(dT, "รองผู้อำนวยการ"))}</p>`, dl(), dl(), sign("", ctx.deputy, `${dT}${ctx.school ?? ""}`));
  if (ctx.showDirector !== false) out.push(`<p class="b ind0">${esc(cmt(rT, "ผู้อำนวยการ"))}</p>`, dl(), dl(), sign("", ctx.director, `${rT}${ctx.school ?? ""}`));

  const cusOut = (c) => customBlocks(c).filter((b) => !b.hide).flatMap((b) => b.k === "text" ? lines(b.v).map((l) => P(l, "ind1")) : b.k === "list" ? lines(b.v).map((l, n) => P(`${n + 1}. ${stripNum(l)}`, "ind1"))
        : b.k === "dots" ? [...(b.label ? [P(b.label, "ind1")] : []), ...Array.from({ length: Math.max(1, Number(b.n) || 3) }, () => dl())]
        : b.k === "table" ? [`<table class="pt">${(b.cols ?? []).some((x) => String(x).trim()) ? `<tr>${(b.cols ?? []).map((t) => `<th>${esc(t)}</th>`).join("")}</tr>` : ""}${(b.rows ?? []).map((r) => `<tr>${(b.cols ?? []).map((_, k) => `<td>${esc(r?.[k] ?? "") || "&nbsp;"}</td>`).join("")}</tr>`).join("")}</table>`]
        : b.k === "img" ? (b.images ?? []).map((m) => `<img class="att" src="${m.data}" alt="">`) : []);
  if (ctx.onlyCustom != null) { // พรีวิวเฉพาะหัวข้อเพิ่มเอง 1 หัวข้อ (ปุ่ม 👁 ในแท็บหัวข้อ)
    const c = (sec.custom ?? []).find((x) => x.id === ctx.onlyCustom), k = ord.indexOf("c" + ctx.onlyCustom);
    out.splice(0, out.length, `<h4>${k >= 0 ? k + 1 + ". " : ""}${esc(c?.title ?? "")}</h4>`, ...(c ? cusOut(c) : []));
  } else if (!ctx.pnOnly) { // เรียงหัวข้อ 1–12 + หัวข้อที่ครูเพิ่มตามลำดับที่ลากไว้ (ข้ามหัวข้อที่ซ่อน)
    const ix = (n) => out.findIndex((x) => String(x).startsWith(`<!--S${n}-->`)), cus = Object.fromEntries((sec.custom ?? []).map((c) => ["c" + c.id, c]));
    if (ix(1) >= 0 && ix(13) > 0) {
      const mid = ord.flatMap((id) => typeof id === "number" ? out.slice(ix(id), ix(id + 1)) : [`<h4>${ord.indexOf(id) + 1}. ${esc(cus[id]?.title ?? "")}</h4>`, ...cusOut(cus[id] ?? {})]);
      out.splice(0, out.length, ...out.slice(0, ix(1)), ...mid, ...out.slice(hid.has(13) && ix(14) > 0 ? ix(14) : ix(13)));
    }
  }
  if (ctx.pnOnly) { const a = out.findIndex((x) => String(x).startsWith("<!--S13-->")), b = out.findIndex((x) => String(x).startsWith("<!--S14-->")); if (a > 0) out.splice(0, a); out.unshift(`<p class="b">${plan._un ? "หน่วยที่ " + esc(plan._un) + "  " : ""}แผนที่ ${esc(plan.seq)} ${esc(plan.title ?? "")}</p>`); }
  (ctx.pnOnly || ctx.onlyCustom != null ? [] : attachmentSheets(orderAtts(sec))).forEach((a, i) => {
    if (a.exam) { const ex = a.exam, half = Math.ceil(ex.questions.length / 2), col = (qs) => qs.map((q) => `<p class="b" style="margin:6px 0 0;font-weight:400">${esc(q.n + ". " + q.text)}</p>` + q.options.map((o) => `<p style="margin:0 0 0 22px">${esc(o)}</p>`).join("")).join("");
      out.push(`<hr><div style="border:1px solid #000;padding:6px 10px;text-align:center"><b style="font-size:1.1em">${esc(ex.title + "  " + ex.unit)}</b>${ex.subject ? "<br>" + esc(ex.subject) : ""}<br>ชื่อ-สกุล ........................................ ชั้น ........ เลขที่ ........ คะแนน ........ / 10</div><div style="border:1px solid #000;border-top:0;padding:4px 10px"><b>ข้อสอบชุดนี้มี 1 ตอน  แบบเลือกตอบ  จำนวน ${ex.count} ข้อ</b><br><b>คำสั่ง  ให้เขียนเครื่องหมาย (X) ทับข้อที่ถูกต้องที่สุดเพียงข้อเดียว</b></div><div style="display:grid;grid-template-columns:1fr 1fr;border:1px solid #000;border-top:0;font-size:.9em"><div style="padding:4px 10px;border-right:1px solid #000">${col(ex.questions.slice(0, half))}</div><div style="padding:4px 10px">${col(ex.questions.slice(half))}</div></div>${ctx.teacher ? `<p style="text-align:center;margin:6px 0 0">${esc(ctx.teacher)}  :  ผู้ออกข้อสอบ</p>` : ""}`); return; }
    out.push(`<hr>${(a.images ?? []).length ? "" : parseAttachment(a.body).map((b) => b.t === "tbl" && b.sub ? `<table class="pt"><tr>${b.head.map((h, i) => { const n = b.head.length; return i < 2 || i >= n - 3 ? `<th rowspan="2">${esc(h)}</th>` : (i - 2) % (b.span || 3) === 0 ? `<th colspan="${b.span || 3}">${esc(h)}</th>` : ""; }).join("")}</tr><tr>${b.sub.map((h, i) => i >= 2 && i < b.head.length - 3 ? `<th>${esc(h)}</th>` : "").join("")}</tr>${b.rows.map((r) => `<tr>${r.map((c, k) => `<td${k >= 2 ? ' class="c"' : ""}>${esc(c)}</td>`).join("")}</tr>`).join("")}</table>` : b.t === "tbl" ? `<table class="pt"><tr>${b.head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr>${b.rows.map((r) => `<tr>${r.map((c, k) => `<td${k === 0 && b.head.length === 3 ? ' class="c"' : ""}>${esc(c)}</td>`).join("")}</tr>`).join("")}</table>` : b.t === "dots" ? `<div class="dots"></div>` : b.t === "h" ? `<p class="b" style="text-align:center;font-size:1.1em">${esc(b.text)}</p>` : P(b.text, "ind0")).join("")}${(a.images ?? []).map((m) => `<img class="att" src="${m.data}" alt="">`).join("")}`);
  });
  if (!ctx.pnOnly && ctx.onlyCustom == null) secLayout(sec).tail.forEach((id) => { const c = (sec.custom ?? []).find((x) => "c" + x.id === id); if (c && !c.off) out.push(`<hr><p class="b" style="text-align:center;font-size:1.1em">${esc(c.title)}</p>`, ...cusOut(c)); });
  const noColon = (t) => { t = String(t ?? ""); return /https?:/.test(t) ? t : t.replace(/\s*[:：]\s*/g, (m, o) => (/\d/.test(t[o - 1] ?? "") && /\d/.test(t[o + m.length] ?? "") ? m : " ")).replace(/ {2,}/g, " "); };
  const html = out.join("").replace(/>([^<]*)</g, (m, t) => ">" + th(noColon(t)) + "<");
  return `<div class="paper">${html}</div>`;
}
