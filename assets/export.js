// Word (.docx) export that follows the school's original plan layout:
// A4, margins L3.17 R1.75 T2.30 B1.50 cm, TH SarabunIT๙ 16 pt, 12 numbered sections, 4-column assessment table.
import { diagramSvg, svgToPng, diagCaption, DIAG_SIZE } from "./diagram.js";
import { qrPng } from "./qr.js";
import { figPng } from "./mathfig.js";
import { fixMath, planHeader, lineKind, parseAttachment, attachmentSheets, orderAtts, compNames, secOrder, secLayout, customBlocks, SECTIONS, PROCESS_STEPS, SUFFICIENCY, R3, C8 } from "./template.js";

const DOCX_CDN = "https://cdn.jsdelivr.net/npm/docx@9.16.1/+esm";
const FONT = "TH SarabunIT๙";
const cm = (v) => Math.round(v * 567); // cm -> twips
const SZ = 32;   // 16 pt (half-points)
const SZ_S = 32; // 16 pt

async function getDocx() {
  return globalThis.__docx ?? (await import(DOCX_CDN));
}
export const HIDEABLE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13];
export const hiddenSecs = (sec) => new Set(HIDEABLE.filter((n) => sec?.hide?.[n]));
const lines = (s) => String(s ?? "").split(/\r?\n/).map((x) => x.replace(/\s+$/, "")).filter((x) => x.trim() !== "");
const stripNum = (s) => s.replace(/^\s*(\d+[.)]|[-•])\s*/, "");

export async function buildDoc(ctx, plans) {
  const D = await getDocx();
  const { ImageRun, TableLayoutType, TabStopType, LeaderType, LineRuleType, Document, Paragraph, TextRun, Table, TableRow, TableCell, VerticalMergeType, HeightRule, WidthType, AlignmentType, BorderStyle, HeadingLevel, TableOfContents, Footer, PageNumber, PageBreak, VerticalAlign } = D;
  const th = ctx.thNum;
  const qpng = new Map();
  for (const pl of plans ?? []) for (const v of pl.sections?.videos ?? []) if (v?.url && !qpng.has(v.url)) { try { qpng.set(v.url, await qrPng(v.url)); } catch { /* no canvas */ } }
  const dpng = new Map(), fpng = new Map();
  for (const pl of plans ?? []) for (const f of (pl.sections?.mfigs ?? []).flat()) if (f && !fpng.has(f)) { try { fpng.set(f, await figPng(f)); } catch { /* no canvas */ } }
  for (const pl of plans ?? []) for (const sp of pl.sections?.diagrams ?? []) if (sp && !dpng.has(sp)) { try { dpng.set(sp, await svgToPng(diagramSvg(sp))); } catch { /* no canvas: skip picture */ } }

  // Thai has no spaces: add zero-width spaces between dictionary words so Word wraps between words (never mid-word) in narrow table cells
  const segTh = typeof Intl !== "undefined" && Intl.Segmenter ? new Intl.Segmenter("th", { granularity: "word" }) : null;
  const seg = (t) => { t = String(t ?? ""); if (!segTh || !/[\u0E00-\u0E7F]/.test(t) || /https?:\/\//.test(t)) return t; let o = ""; for (const { segment } of segTh.segment(t)) o += (/[\u0E00-\u0E7F]$/.test(o) && /^[\u0E00-\u0E7F]/.test(segment) ? "\u200B" : "") + segment; return o; };
const noColon = (t) => { t = String(t ?? ""); return /https?:/.test(t) ? t : t.replace(/\s*[:：]\s*/g, (m, o) => (/\d/.test(t[o - 1] ?? "") && /\d/.test(t[o + m.length] ?? "") ? m : " ")).replace(/ {2,}/g, " "); };
  const run = (text, o = {}) => new TextRun({ text: th(seg(noColon(text))), font: FONT, size: o.size ?? SZ, bold: o.bold, italics: o.italics, color: o.color, underline: o.underline ? {} : undefined, ...o.extra });
  const para = (children, o = {}) => new Paragraph({
    children: typeof children === "string" ? [run(children, o)] : children,
    alignment: o.align ?? AlignmentType.LEFT,
    indent: o.indent, spacing: { line: o.line ?? 250, lineRule: o.rule ?? LineRuleType.AUTO, before: o.before ?? 0, after: o.after ?? 0 },
    heading: o.heading, keepNext: o.keepNext, pageBreakBefore: o.pageBreakBefore,
  });
  let dn = (n) => n;
  const head = (n, title, o = {}) => { const h = para(`${dn(n)}. ${title}`, { bold: true, before: 80, keepNext: true, ...o }); h._secN = n; return h; };
  const sub = (text) => para(text, { bold: true, indent: { left: cm(1.27) }, keepNext: true });
  // list items (1. / 1) / - ) get a hanging indent so wrapped lines align with the text; plain paragraphs: first-line indent at the top level, flush inside indented blocks
  const body = (text, o = {}) => {
    const left = o.left ?? 0, m = String(text).match(/^(\(?[0-9๐-๙]+(?:\.[0-9๐-๙]+)*[.)]?|[-•])\s+/), hang = m ? cm(/^[-•]/.test(m[1]) ? 0.5 : 0.8) : 0;
    const indent = m ? { left: left + hang, hanging: hang } : left > 0 ? { left } : { firstLine: cm(1.27) };
    return para(text, { ...o, align: AlignmentType.LEFT, indent });
  };
  const bullets = (txt, prefix) => lines(txt).map((l, i) => body(prefix === "num" ? `${i + 1}. ${stripNum(l)}` : prefix === "dash" ? `- ${stripNum(l)}` : l, { left: cm(0.6) }));

  const noBorder = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
  const line = { style: BorderStyle.SINGLE, size: 4, color: "000000" };
  const cell = (children, w, o = {}) => new TableCell({
    children, width: { size: cm(w), type: WidthType.DXA }, verticalAlign: o.narrow ? VerticalAlign.CENTER : VerticalAlign.TOP,
    margins: o.narrow ? { top: 30, bottom: 30, left: 25, right: 25 } : o.tight ? { top: 30, bottom: 30, left: 100, right: 100 } : { top: 60, bottom: 60, left: 100, right: 100 },
    borders: { top: line, bottom: line, left: line, right: line }, shading: o.fill ? { fill: o.fill } : undefined,
  });

  const blocks = (plan, idx) => {
    const sec = plan.sections ?? {};
    const out = [], starts = {}, hid = ctx.pnOnly ? new Set() : hiddenSecs(plan.sections);
    const ord = ctx.pnOnly ? [] : secOrder(plan.sections).filter((x) => !(typeof x === "number" ? hid.has(x) : (plan.sections.custom ?? []).some((c) => "c" + c.id === x && c.off))), nCus = ord.filter((x) => typeof x === "string").length;
    dn = (n) => (n >= 13 || ctx.pnOnly) ? n - [...hid].filter((h) => h < n).length + nCus : ord.indexOf(n) + 1;
    const _push = out.push.bind(out); out.push = (...it) => { it.forEach((x) => { if (x && x._secN) starts[x._secN] = out.length; _push(x); }); return out.length; };
    const c = ctx.course, u = ctx.unit;
    const codes = plan.indicator_codes ?? [];
    const inds = ctx.indicators.filter((i) => codes.includes(i.code));
    const stdCodes = [...new Set(inds.map((i) => i.standard_code))];
    const stdOf = (sc) => ctx.standards.find((s) => s.standard_code === sc);

    out.push(para(planHeader(ctx, plan).title || "แผนการจัดการเรียนรู้", { bold: true, underline: true, align: AlignmentType.CENTER, heading: ctx.multi ? HeadingLevel.HEADING_1 : undefined, pageBreakBefore: ctx.multi && idx > 0, line: 240 }));
    // หัวแผน: ข้อความชิดซ้าย + เวลา/ชั้น ชิดขวาสุดด้วยแท็บขวา (ตามแบบของครู)
    const hrow = (l, r) => new Paragraph({ children: [run(l), run("\t"), run(r)], indent: { left: cm(0.4), hanging: cm(0.4) }, tabStops: [{ type: TabStopType.RIGHT, position: cm(17.5) }], spacing: { line: 250, lineRule: LineRuleType.AUTO, before: 0, after: 0 } });
    const hd = planHeader(ctx, plan);
    hd.lines.forEach((x) => out.push(hrow(x.l, x.r)));
    if (hd.dots) out.push(new Paragraph({ children: [run("\t")], tabStops: [{ type: TabStopType.RIGHT, position: cm(17.5), leader: LeaderType.DOT }], spacing: { line: 250, lineRule: LineRuleType.AUTO } }));

    // 1
    out.push(head(1, SECTIONS[0].title));
    stdCodes.forEach((sc) => out.push(body(`มาตรฐาน ${th(sc)}  ${stdOf(sc)?.description ?? ""}`, { left: cm(1.2) })));
    out.push(para("ตัวชี้วัด/ผลการเรียนรู้", { bold: true, indent: { firstLine: cm(1.27) } }));
    inds.forEach((i) => out.push(body(`ตัวชี้วัด : ${th(i.code.replace(/^\S+\s\d\.\d\s*/, ""))} ${i.description}${i.kind ? ` (ตัวชี้วัด${i.kind})` : ""}`, { left: cm(1.2) })));

    // 2
    out.push(head(2, SECTIONS[1].title));
    [[`${dn(2)}.1 ด้านความรู้ ความเข้าใจ (K)`, "K"], [`${dn(2)}.2 ด้านทักษะกระบวนการ (P)`, "P"], [`${dn(2)}.3 ด้านคุณลักษณะ (A)`, "A"]].forEach(([t, k]) => {
      out.push(para(t, { indent: { left: cm(1.2) }, keepNext: true }));
      lines(sec.objectives?.[k]).forEach((l) => out.push(body(l, { left: cm(1.8) })));
    });


    // 3
    out.push(head(3, SECTIONS[2].title));
    out.push(para("สาระการเรียนรู้", { bold: true, indent: { left: cm(1.2) } }));
    lines(sec.content).forEach((l) => out.push(body(`- ${stripNum(l)}`, { left: cm(1.3) })));

    // 4
    out.push(head(4, SECTIONS[3].title));
    lines(sec.key_idea).forEach((l) => out.push(body(l)));

    // 5
    out.push(head(5, SECTIONS[4].title));
    (sec.traits ?? []).forEach((t, i) => out.push(para(`${i + 1}. ${t}`, { indent: { left: cm(1.2) } })));

    // 6
    out.push(head(6, SECTIONS[5].title));
    compNames(sec).forEach((l, i) => out.push(body(`${i + 1}. ${l}`, { left: cm(0.6) }))); // แสดงเฉพาะชื่อสมรรถนะ ไม่แสดงคำอธิบายต่อท้าย

    // 7
    out.push(head(7, SECTIONS[6].title));
    SUFFICIENCY.forEach(([k, label]) => { if (sec.sufficiency?.[k]) out.push(para([run(`${label}  `, { bold: true }), run(sec.sufficiency[k])], { indent: { left: cm(0.6) } })); }); // 3 ห่วง 2 เงื่อนไข: หัวข้อตัวหนา

    // 8
    out.push(head(8, SECTIONS[7].title));
    const box = (on) => run(on ? "☑ " : "☐ ", { extra: { font: "Segoe UI Symbol" } });
    out.push(para("3Rs คือ", { bold: true, indent: { left: cm(1.2) }, keepNext: true }));
    R3.forEach((t) => out.push(para([box((sec.focus?.r3 ?? []).includes(t)), run(t)], { indent: { left: cm(2.4), hanging: cm(0.6) } })));
    out.push(para("8Cs คือ", { bold: true, indent: { left: cm(1.2) }, keepNext: true }));
    C8.forEach((t) => out.push(para([box((sec.focus?.c8 ?? []).includes(t)), run(t)], { indent: { left: cm(2.4), hanging: cm(0.6) } })));

    // 9
    out.push(head(9, SECTIONS[8].title));
    PROCESS_STEPS.forEach((st, i) => {
      out.push(para(st, { bold: true, underline: true, keepNext: true }));
      lines(fixMath(String(sec.process?.[i] ?? "")).replace(/ครูถามว่า\s*([:：])/g, "คำถาม$1")).filter((l, k) => !(k === 0 && /^ขั้นที่\s*[0-9๐-๙]/.test(String(l).trim()))).forEach((l) => out.push(lineKind(l) === "ans" ? body(l, { left: cm(1.4), italics: true, color: "D6336C" }) : lineKind(l) === "qst" ? body(l, { left: cm(1.4), color: "1F5FBF" }) : body(l, { left: cm(0.6) })));
      (sec.mfigs?.[i] ?? []).forEach((f) => {
        const r = fpng.get(f); if (!r) return;
        const wpx = Math.min(Math.round(cm(12) / 15), Math.round(r.w * 0.9)), hpx = Math.round(wpx * r.h / r.w);
        out.push(new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 100 }, children: [new ImageRun({ type: "png", data: r.bytes, transformation: { width: wpx, height: hpx } })] }));
      });
      (sec.step_imgs?.[i] ?? []).forEach((m) => {
        const bin = atob(String(m.data).split(",")[1] ?? ""), u8 = Uint8Array.from(bin, (c) => c.charCodeAt(0)), k = Math.min(Math.round(cm(12) / 15) / m.w, Math.round(cm(9) / 15) / m.h, 1.5);
        out.push(new Paragraph({ alignment: AlignmentType.CENTER, keepNext: !!m.cap, spacing: { before: 100 }, children: [new ImageRun({ type: "jpg", data: u8, transformation: { width: Math.round(m.w * k), height: Math.round(m.h * k) } })] }));
        if (m.cap) out.push(para(m.cap, { align: AlignmentType.CENTER, bold: true, size: 26 }));
      });
      const dg = sec.diagrams?.[i], png = dg && dpng.get(dg);
      if (png) {
        const wpx = Math.round(cm(11) / 15), hpx = Math.round(wpx * DIAG_SIZE.h / DIAG_SIZE.w);
        out.push(new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 100 }, children: [new ImageRun({ type: "png", data: png, transformation: { width: wpx, height: hpx } })] }));
        out.push(para(diagCaption(i), { align: AlignmentType.CENTER, bold: true, size: 26 }));
      }
    });

    // 10
    out.push(head(10, SECTIONS[9].title));
    lines(sec.media).forEach((l, i) => out.push(body(`${i + 1}. ${stripNum(l)}`, { left: cm(0.6) })));
    const vids = (sec.videos ?? []).filter((v) => v?.url);
    if (vids.length) {
      out.push(para("คลิปประกอบการสอน (สแกน QR Code เพื่อดูวิดีโอ)", { bold: true, indent: { left: cm(0.6) }, keepNext: true, before: 60 }));
      const bd = { style: BorderStyle.SINGLE, size: 4, color: "BBBBBB" }, bds = { top: bd, bottom: bd, left: bd, right: bd };
      const rowsV = vids.map((v) => new TableRow({ cantSplit: true, children: [
        new TableCell({ width: { size: cm(2.8), type: WidthType.DXA }, borders: bds, verticalAlign: VerticalAlign.CENTER, children: [new Paragraph({ alignment: AlignmentType.CENTER, children: qpng.get(v.url) ? [new ImageRun({ type: "png", data: qpng.get(v.url), transformation: { width: 72, height: 72 } })] : [run("(QR)")] })] }),
        new TableCell({ width: { size: cm(14.2), type: WidthType.DXA }, borders: bds, verticalAlign: VerticalAlign.CENTER, children: [para(v.title || "คลิปวิดีโอ", { bold: true }), para([v.channel ? `ช่อง ${v.channel}` : "", v.url].filter(Boolean).join("  ·  "))] }),
      ] }));
      out.push(new Table({ width: { size: cm(17), type: WidthType.DXA }, columnWidths: [cm(2.8), cm(14.2)], rows: rowsV, layout: TableLayoutType.FIXED, indent: { size: cm(0.6), type: WidthType.DXA } }));
    }

    // 11
    out.push(head(11, SECTIONS[10].title));
    [[`${dn(11)}.1 แหล่งเรียนรู้ภายในโรงเรียน`, "inside"], [`${dn(11)}.2 แหล่งเรียนรู้ภายนอกห้องเรียน`, "outside"], [`${dn(11)}.3 ภูมิปัญญาท้องถิ่น`, "local"]].forEach(([t, k]) => {
      out.push(para(t, { indent: { left: cm(1.2) }, keepNext: true }));
      const ls = lines(sec.resources?.[k]);
      (ls.length ? ls : ["-"]).forEach((l, i) => out.push(para(ls.length > 1 ? `${i + 1}) ${stripNum(l)}` : stripNum(l), { indent: { left: cm(1.8) } })));
    });

    // 12
    out.push(head(12, SECTIONS[11].title));
    const W = [6.4, 3.6, 3.4, 4.1];
    const hdr = new TableRow({ tableHeader: true, children: ["รายการประเมิน", "วิธีการวัด", "เครื่องมือวัด", "เกณฑ์การประเมินผล"].map((t, i) => cell([para(t, { bold: true, align: AlignmentType.CENTER })], W[i], { fill: "F2F2F2" })) });
    const rows = (sec.assessment ?? []).map((a) => {
      const k = /\(K\)/.test(a.item) ? "K" : /\(P\)/.test(a.item) ? "P" : /\(A\)/.test(a.item) ? "A" : /\(S\)/.test(a.item) ? "S" : null;
      const isC = /สมรรถนะ/.test(a.item);
      const itemParas = [para(a.item, { bold: true }), ...(k ? lines(sec.objectives?.[k]).map((l) => para(`- ${stripNum(l)}`)) : []), ...(isC ? compNames(sec).map((l) => para(`- ${l}`)) : [])];
      const toParas = (t) => (lines(t).length ? lines(t) : [""]).map((l) => para(l ? `- ${stripNum(l)}` : ""));
      return new TableRow({ cantSplit: true, children: [cell(itemParas, W[0]), cell(toParas(a.method), W[1]), cell(toParas(a.tool), W[2]), cell(toParas(a.criteria).map((p) => p), W[3])] });
    });
    out.push(new Table({ width: { size: cm(W.reduce((x, y) => x + y)), type: WidthType.DXA }, columnWidths: W.map(cm), rows: [hdr, ...rows], layout: TableLayoutType.FIXED }));
    // 13 - post-teaching record
    const dl = (label = "", left = 0) => new Paragraph({ children: [run(label), run("\t")], indent: { left: cm(left) }, tabStops: [{ type: TabStopType.RIGHT, position: cm(17.5), leader: LeaderType.DOT }], spacing: { line: 250, lineRule: LineRuleType.AUTO } });
    const dots = "...............";
    const sign = (role, name, extra) => {
      out.push(para(`ลงชื่อ .........................................${role ? ` (${role})` : ""}`, { indent: { left: cm(7.6) }, before: 160 }));
      out.push(para(`(${name || "........................................"})`, { indent: { left: cm(9.2) } }));
      if (extra) out.push(para(extra, { indent: { left: cm(9.2) } }));
      out.push(para("........../............../..........", { indent: { left: cm(9.2) } }));
    };
    out.push(head(13, "บันทึกหลังการสอน", { pageBreakBefore: !ctx.pnOnly }));
    if (sec.post_note?.items?.length) {
      let hn = 0;
      sec.post_note.items.forEach((it) => {
        const t = String(it.t ?? ""), v = String(it.v ?? "").trim();
        if (it.k === "h") { hn++; out.push(para(`${dn(13)}.${hn} ${t}`, { bold: true, indent: { left: cm(0.6) }, before: hn > 1 ? 80 : 0 })); }
        else if (it.k === "p" || it.k === "p2") out.push(para(t, { indent: { left: cm(it.k === "p" ? 1.2 : 1.8) } }));
        else if (it.k === "d") { if (v) v.split("\n").forEach((x) => out.push(para(x, { indent: { left: cm(1.2) } }))); else { out.push(dl()); out.push(dl()); } }
        else out.push(v ? para([run(`${t}  `, { bold: true }), run(v)], { indent: { left: cm(1.2) } }) : dl(t, 1.2));
      });
    } else {
    out.push(para(`${dn(13)}.1 ผลการเรียนรู้`, { bold: true, indent: { left: cm(0.6) } }));
    out.push(para(`1) นักเรียนที่ผ่านตัวชี้วัด  มีจำนวน ${dots} คน  คิดเป็นร้อยละ ${dots}`, { indent: { left: cm(1.2) } }));
    out.push(para(`2) นักเรียนที่ไม่ผ่านตัวชี้วัด มีจำนวน ${dots} คน  คิดเป็นร้อยละ ${dots}`, { indent: { left: cm(1.2) } }));
    out.push(para(`1. ${dots}${dots}${dots} สาเหตุ ${dots}${dots}${dots}`, { indent: { left: cm(1.8) } }));
    out.push(para(`2. ${dots}${dots}${dots} สาเหตุ ${dots}${dots}${dots}`, { indent: { left: cm(1.8) } }));
    out.push(dl("แนวทางแก้ปัญหา", 1.8));
    out.push(dl("3) นักเรียนที่มีความสามารถพิเศษได้แก่", 1.2)); out.push(dl("แนวทางการพัฒนา / ส่งเสริม", 1.8));
    out.push(dl("4) นักเรียนได้รับความรู้ (K)", 1.2));
    out.push(dl("5) นักเรียนเกิดทักษะกระบวนการ (P)", 1.2));
    out.push(dl("6) นักเรียนมีคุณธรรม จริยธรรม ค่านิยม (A)", 1.2));
    out.push(para(`${dn(13)}.2 ทักษะในศตวรรษที่ 21 ที่เน้นในแผนการจัดการเรียนรู้`, { bold: true, indent: { left: cm(0.6) }, before: 80 }));
    [...R3, ...C8].forEach((t) => out.push(dl(t, 1.2)));
    out.push(para(`${dn(13)}.3 ปัญหา/อุปสรรค (ถ้ามี)`, { bold: true, indent: { left: cm(0.6) }, before: 80 })); out.push(dl()); out.push(dl());
    out.push(para(`${dn(13)}.4 แนวทางแก้ไข (ถ้ามี)`, { bold: true, indent: { left: cm(0.6) }, before: 80 })); out.push(dl()); out.push(dl());
    }
    sign(ctx.teacherTitle || "ครูผู้สอน", ctx.teacher);
    if (ctx.showDeputy === false && ctx.showDirector === false) { const m14 = para("", { line: 20, rule: LineRuleType.EXACT, size: 2 }); m14._secN = 14; out.push(m14); }
    else out.push(head(14, "ความเห็นผู้บริหาร/ผู้ที่ได้รับมอบหมาย", { before: 240 }));
    const sch = ctx.school ?? "";
    const dT = ctx.deputyTitle || "รองผู้อำนวยการ", rT = ctx.directorTitle || "ผู้อำนวยการ", cmt = (t, base) => (t === base ? `ความเห็นของ${t}โรงเรียน` : `ความเห็นของ${t}`);
    if (ctx.showDeputy !== false) { out.push(para(cmt(dT, "รองผู้อำนวยการ"), { bold: true, indent: { left: cm(0.6) } })); out.push(dl()); out.push(dl());
    sign("", ctx.deputy, `${dT}${sch}`); }
    if (ctx.showDirector !== false) { out.push(para(cmt(rT, "ผู้อำนวยการ"), { bold: true, indent: { left: cm(0.6) }, before: 160 })); out.push(dl()); out.push(dl());
    sign("", ctx.director, `${rT}${sch}`); }
    const cusOut = (c) => customBlocks(c).filter((b) => !b.hide).flatMap((b) => {
        if (b.k === "text") return lines(b.v).map((l) => body(l, { left: cm(0.6) }));
        if (b.k === "list") return lines(b.v).map((l, n) => body(`${n + 1}. ${stripNum(l)}`, { left: cm(0.6) }));
        if (b.k === "dots") return [...(b.label ? [para(b.label, { indent: { left: cm(0.6) } })] : []), ...Array.from({ length: Math.max(1, Number(b.n) || 3) }, () => dl("", 0.6))];
        if (b.k === "table") { const nc = Math.max(1, (b.cols ?? []).length), w = 16.4 / nc, hs = (b.cols ?? []).some((x) => String(x).trim());
          return [new Table({ width: { size: cm(16.4), type: WidthType.DXA }, columnWidths: Array(nc).fill(cm(w)), layout: TableLayoutType.FIXED, indent: { size: cm(0.6), type: WidthType.DXA }, rows: [
            ...(hs ? [new TableRow({ tableHeader: true, children: (b.cols ?? []).map((t) => cell([para(String(t ?? ""), { bold: true, align: AlignmentType.CENTER })], w, { fill: "F2F2F2" })) })] : []),
            ...(b.rows ?? []).map((r) => new TableRow({ cantSplit: true, children: Array.from({ length: nc }, (_, k) => cell([para(String(r?.[k] ?? ""))], w)) }))] }), para("")]; }
        if (b.k === "img") return (b.images ?? []).map((m) => {
          const bin = atob(String(m.data).split(",")[1] ?? ""), u8 = Uint8Array.from(bin, (c) => c.charCodeAt(0)), k = Math.min(Math.round(cm(16) / 15) / m.w, Math.round(cm(20) / 15) / m.h, 1.5);
          return new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 60, after: 60 }, children: [new ImageRun({ type: "jpg", data: u8, transformation: { width: Math.round(m.w * k), height: Math.round(m.h * k) } })] });
        });
        return [];
      });
    if (!ctx.pnOnly && starts[1] != null && starts[13] != null) { // เรียงหัวข้อ 1–12 + หัวข้อที่ครูเพิ่มตามลำดับที่ลากไว้ (ข้ามหัวข้อที่ซ่อน)
      const cus = Object.fromEntries((plan.sections?.custom ?? []).map((c) => ["c" + c.id, c]));
      const mid = ord.flatMap((id) => typeof id === "number" ? out.slice(starts[id], starts[id + 1]) : [para(`${ord.indexOf(id) + 1}. ${cus[id]?.title ?? ""}`, { bold: true, before: 80, keepNext: true }), ...cusOut(cus[id] ?? {})]);
      out.splice(0, out.length, ...out.slice(0, starts[1]), ...mid, ...out.slice(hid.has(13) && starts[14] != null ? starts[14] : starts[13]));
    }
    if (ctx.pnOnly) { out.splice(0, starts[13] ?? 0); out.unshift(para(`${plan._un ? "หน่วยที่ " + plan._un + "  " : ""}แผนที่ ${plan.seq} ${plan.title ?? ""}`, { bold: true, pageBreakBefore: idx > 0, after: 60 })); }
    // attachments (worksheets / rubric)
    (ctx.pnOnly ? [] : attachmentSheets(orderAtts(sec))).forEach((a, ai) => {
      const nl = String(a.body ?? "").split("\n").length, zs = a.small ? 26 : undefined;
      if ((a.images ?? []).length) {
        const MAXW = Math.round((11906 - 2 * cm(1)) / 15), MAXH = Math.round((16838 - 2 * cm(1)) / 15 * 0.97);
        out.push({ __img: a.images.map((m) => {
          const bin = atob(String(m.data).split(",")[1] ?? ""), u8 = Uint8Array.from(bin, (c) => c.charCodeAt(0)), k = Math.min(MAXW / m.w, MAXH / m.h);
          return new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 0, after: 0, line: 240 }, children: [new ImageRun({ type: "jpg", data: u8, transformation: { width: Math.round(m.w * k), height: Math.round(m.h * k) } })] });
        }) });
        return;
      }
      out.push(para("", { pageBreakBefore: true, line: 20, rule: LineRuleType.EXACT, size: 2 }));
      if (a.exam) { // แบบทดสอบ: หัวกระชับ + ข้อสอบ 2 คอลัมน์
        const ex = a.exam, W = 17.3, none = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
        const hc = (ps) => new TableCell({ children: ps, width: { size: cm(W), type: WidthType.DXA }, margins: { top: 40, bottom: 40, left: 120, right: 120 }, borders: { top: line, bottom: line, left: line, right: line } });
        out.push(new Table({ width: { size: cm(W), type: WidthType.DXA }, columnWidths: [cm(W)], layout: TableLayoutType.FIXED, rows: [
          new TableRow({ children: [hc([para(`${ex.title}  ${ex.unit}`, { bold: true, align: AlignmentType.CENTER, size: 30, line: 220 }), ...(ex.subject ? [para(ex.subject, { align: AlignmentType.CENTER, size: 26, line: 220 })] : []), para("ชื่อ-สกุล ........................................ ชั้น ........ เลขที่ ........ คะแนน ........ / 10", { align: AlignmentType.CENTER, before: 20, size: 26, line: 220 })])] }),
          new TableRow({ children: [hc([para(`ข้อสอบชุดนี้มี 1 ตอน  แบบเลือกตอบ  จำนวน ${ex.count} ข้อ`, { bold: true, size: 26, line: 220 }), para("คำสั่ง  ให้เขียนเครื่องหมาย (X) ทับข้อที่ถูกต้องที่สุดเพียงข้อเดียว", { bold: true, size: 26, line: 220 })])] }),
        ] }));
        const half = Math.ceil(ex.questions.length / 2), SZQ = 22, col = (qs) => qs.flatMap((q) => [
          para(`${q.n}. ${q.text}`, { size: SZQ, indent: { left: cm(0.7), hanging: cm(0.7) }, before: 10, line: 200 }),
          ...(q.options.every((o) => o.length <= 22) && q.options.length === 4 ? [`${q.options[0]}      ${q.options[1]}`, `${q.options[2]}      ${q.options[3]}`] : q.options).map((o) => para(o, { size: SZQ, indent: { left: cm(1.2), hanging: cm(0.5) }, line: 200 })),
        ]);
        const qc = (qs) => new TableCell({ children: col(qs), width: { size: cm(W / 2), type: WidthType.DXA }, verticalAlign: VerticalAlign.TOP, margins: { top: 30, bottom: 30, left: 140, right: 140 }, borders: { top: line, bottom: line, left: line, right: line } });
        out.push(new Table({ width: { size: cm(W), type: WidthType.DXA }, columnWidths: [cm(W / 2), cm(W / 2)], layout: TableLayoutType.FIXED, rows: [new TableRow({ children: [qc(ex.questions.slice(0, half)), qc(ex.questions.slice(half))] })] }));
        if (ctx.teacher) out.push(para(`${ctx.teacher}  :  ผู้ออกข้อสอบ`, { align: AlignmentType.CENTER, size: 26, before: 60, line: 220 }));
        return;
      }
      ((a.images ?? []).length ? [] : parseAttachment(a.body)).forEach((b, bi, arr) => {
        if (b.t === "dots") return out.push(dl());
        if (b.t === "h") return out.push(para(b.text, { bold: true, align: AlignmentType.CENTER, size: zs, after: 40 }));
        if (b.t === "p") return out.push(para(b.text, { indent: { left: cm(0.6) }, size: zs, line: a.compact ? 230 : undefined, keepNext: arr[bi + 1]?.t === "tbl" }));
        const isRos = b.head[0] === "เลขที่", maxNm = isRos ? Math.max(...b.rows.map((r) => String(r[1] ?? "").length), 0) : 0, nmW = isRos ? Math.min(5.8, Math.max(b.w[1], maxNm * 0.19 + 0.35)) : 0;
        if (isRos && nmW > b.w[1]) b.w = b.w.map((x, i) => (i === 1 ? nmW : x));
        const wsum = b.w.reduce((x, y) => x + y, 0), BW = b.w.map((x) => (x * 17.3) / wsum), nmFs = isRos && maxNm * 0.19 + 0.35 > BW[1] ? (maxNm * 0.15 + 0.35 > BW[1] ? 20 : 22) : 0;
        let hdrs;
        if (b.sub) { // หัวตาราง 2 ชั้น: รายการ (รวม 3 คอลัมน์) / ระดับ 3-2-1
          const n = b.head.length, LV = b.span || 3, hp = (t, w, o2 = {}) => { const c = cell([para(t, { bold: true, align: AlignmentType.CENTER, size: zs })], w, { fill: "F2F2F2", tight: true }); return o2.span || o2.rows ? new TableCell({ ...c.options, columnSpan: o2.span, rowSpan: o2.rows }) : c; };
          const r1 = [], r2 = [];
          for (let i = 0; i < n; i++) {
            if (i < 2 || i >= n - 3) { r1.push(new TableCell({ children: [para(b.head[i], { bold: true, align: AlignmentType.CENTER, size: 26 })], width: { size: cm(BW[i]), type: WidthType.DXA }, verticalMerge: VerticalMergeType.RESTART, verticalAlign: VerticalAlign.CENTER, margins: { top: 30, bottom: 30, left: 60, right: 60 }, borders: { top: line, bottom: line, left: line, right: line }, shading: { fill: "F2F2F2" } })); }
            else if ((i - 2) % LV === 0) { r1.push(new TableCell({ children: [para(b.head[i], { bold: true, align: AlignmentType.CENTER, size: 26 })], width: { size: cm(BW.slice(i, i + LV).reduce((x, y) => x + y, 0)), type: WidthType.DXA }, columnSpan: LV, margins: { top: 30, bottom: 30, left: 40, right: 40 }, borders: { top: line, bottom: line, left: line, right: line }, shading: { fill: "F2F2F2" } })); }
            if (i < 2 || i >= n - 3) r2.push(new TableCell({ children: [para("", { size: 26 })], width: { size: cm(BW[i]), type: WidthType.DXA }, verticalMerge: VerticalMergeType.CONTINUE, borders: { top: line, bottom: line, left: line, right: line }, shading: { fill: "F2F2F2" } }));
            if (i >= 2 && i < n - 3) r2.push(new TableCell({ children: [para(b.sub[i], { bold: true, align: AlignmentType.CENTER, size: 26 })], width: { size: cm(BW[i]), type: WidthType.DXA }, margins: { top: 20, bottom: 20, left: 20, right: 20 }, borders: { top: line, bottom: line, left: line, right: line }, shading: { fill: "F2F2F2" } }));
          }
          hdrs = [new TableRow({ tableHeader: true, children: r1 }), new TableRow({ tableHeader: true, children: r2 })];
        } else hdrs = [new TableRow({ tableHeader: true, children: b.head.map((t, i) => cell([para(t, { bold: true, align: AlignmentType.CENTER, size: b.head[0] === "เลขที่" ? 26 : zs })], BW[i], { fill: "F2F2F2", ...(b.head[0] === "เลขที่" ? { narrow: true } : {}) })) })];
        const ros = b.head[0] === "เลขที่";
        // รายชื่อ: ≤30 คน = 1 หน้า, 31 คนขึ้นไป = หน้าแรก 20 คน หน้าถัดไปหน้าละไม่เกิน 30 คน
        const pages = []; if (ros && b.rows.length > 30) { pages.push(b.rows.slice(0, 20)); for (let k = 20; k < b.rows.length; k += 30) pages.push(b.rows.slice(k, k + 30)); } else pages.push(b.rows);
        pages.forEach((prow, pi) => {
          const rn = prow.length, rh = ros ? Math.max(300, Math.min(380, Math.floor(10000 / Math.max(1, rn)))) : 0, rz = b.sub || ros ? (rn > 30 ? 24 : 26) : zs;
          const rws = prow.map((r) => new TableRow({ cantSplit: true, ...(ros ? { height: { value: rh, rule: nmFs ? HeightRule.AT_LEAST : HeightRule.EXACT } } : {}), children: r.map((t0, i) => { const t = ros && !String(t0).trim() ? " " : t0; return cell([para(t, { ...((i === 0 && b.head.length === 3) || (b.sub && i >= 2) ? { align: AlignmentType.CENTER } : {}), size: i === 1 && nmFs ? nmFs : b.sub && b.span > 3 ? Math.min(rz, 22) : rz, line: a.compact ? 230 : undefined })], BW[i], ros ? { narrow: true } : a.compact ? { tight: true } : {}); }) }));
          if (pi > 0) out.push(para("", { pageBreakBefore: true, line: 20, rule: LineRuleType.EXACT, size: 2 }));
          out.push(new Table({ width: { size: cm(17.3), type: WidthType.DXA }, columnWidths: BW.map(cm), rows: [...hdrs, ...rws], layout: TableLayoutType.FIXED }));
          out.push(ros ? para("", { line: 20, rule: LineRuleType.EXACT, size: 2 }) : para(""));
        });
      });
      (a.images ?? []).forEach((m) => {
        const bin = atob(String(m.data).split(",")[1] ?? ""), u8 = Uint8Array.from(bin, (c) => c.charCodeAt(0));
        const wpx = Math.round(cm(16) / 15), hpx = Math.round(wpx * (m.h / m.w)), maxH = Math.round(cm(22) / 15), k = Math.min(1, maxH / hpx);
        out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120 }, children: [new ImageRun({ type: "jpg", data: u8, transformation: { width: Math.round(wpx * k), height: Math.round(hpx * k) } })] }));
      });
    });
    if (!ctx.pnOnly) secLayout(sec).tail.forEach((id) => { const c = (sec.custom ?? []).find((x) => "c" + x.id === id); if (!c || c.off) return; out.push(para(c.title ?? "", { bold: true, align: AlignmentType.CENTER, pageBreakBefore: true, after: 80 })); out.push(...cusOut(c)); });
    return out;
  };

  const children = [];
  if (ctx.multi) {
    children.push(para(ctx.school || "", { bold: true, align: AlignmentType.CENTER, before: 2400, size: 40 }));
    children.push(para("แผนการจัดการเรียนรู้", { bold: true, align: AlignmentType.CENTER, size: 40, before: 240 }));
    children.push(para(`รายวิชา${ctx.subject} รหัสวิชา ${ctx.course.course_code ?? ""}`, { align: AlignmentType.CENTER, size: 36, before: 240 }));
    children.push(para(`ชั้นประถมศึกษาปีที่ ${ctx.course.grade}${ctx.year ? ` ปีการศึกษา ${ctx.year}` : ""}`, { align: AlignmentType.CENTER, size: 36 }));
    children.push(para(`หน่วยการเรียนรู้ที่ ${ctx.unit.seq} ${ctx.unit.name}`, { align: AlignmentType.CENTER, size: 36, before: 240 }));
    if (ctx.teacher) children.push(para(`โดย ${ctx.teacher}`, { align: AlignmentType.CENTER, size: 32, before: 480 }));
    children.push(new Paragraph({ children: [new PageBreak()] }));
    children.push(para("สารบัญ", { bold: true, align: AlignmentType.CENTER }));
    children.push(new TableOfContents("สารบัญ", { hyperlink: true, headingStyleRange: "1-1" }));
    children.push(new Paragraph({ children: [new PageBreak()] }));
  }
  plans.forEach((p, i) => children.push(...blocks(p, i)));

  const secs = [], mainSec = (ch) => ({
    properties: { page: { size: { width: 11906, height: 16838 }, margin: { left: cm(1.75), right: cm(1.75), top: cm(2.2), bottom: cm(2.2) } } },
    footers: ctx.multi ? { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: SZ })] })] }) } : undefined,
    children: ch,
  });
  let cur = [];
  for (const ch of children) {
    if (ch && ch.__img) { if (cur.length) secs.push(mainSec(cur)); cur = []; secs.push({ properties: { page: { size: { width: 11906, height: 16838 }, margin: { left: cm(1), right: cm(1), top: cm(1), bottom: cm(1), header: 0, footer: 0 } } }, children: ch.__img }); }
    else cur.push(ch);
  }
  if (cur.length || !secs.length) secs.push(mainSec(cur.length ? cur : [new Paragraph("")]));
  return new Document({
    creator: ctx.teacher || "ระบบสร้างแผนการสอน",
    title: "แผนการจัดการเรียนรู้",
    features: ctx.multi ? { updateFields: true } : undefined,
    styles: {
      default: { document: { run: { font: FONT, size: SZ } } },
      paragraphStyles: [{ id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: SZ, bold: true, color: "000000" }, paragraph: { spacing: { before: 0, after: 0 } } }],
    },
    sections: secs,
  });
}

export function fileName(ctx, plans) {
  const code = ctx.course.course_code || "แผน";
  const base = plans.length === 1 ? `${code}_หน่วย${ctx.unit.seq}_แผน${plans[0].seq}` : `${code}_หน่วย${ctx.unit.seq}_ทั้งหน่วย`;
  return base.replace(/[\\/:*?"<>|]/g, "_") + ".docx";
}

export async function planBlob(ctx, plans) {
  const D = await getDocx();
  const c = { ...ctx, multi: plans.length > 1 };
  const doc = await buildDoc(c, plans);
  return { blob: await D.Packer.toBlob(doc), name: fileName(c, plans) };
}

export async function postNoteBlob(ctx, plans) {
  const D = await getDocx(), c = { ...ctx, pnOnly: true, multi: false };
  return { blob: await D.Packer.toBlob(await buildDoc(c, plans)), name: `บันทึกหลังแผน_${ctx.course?.course_code || "แผน"}.docx`.replace(/[\\/:*?"<>|]/g, "_") };
}

export function saveBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export async function exportPlans(ctx, plans) {
  if (!plans?.length) throw new Error("ไม่มีแผนให้ส่งออก");
  const { blob, name } = await planBlob(ctx, plans);
  saveBlob(blob, name);
}
