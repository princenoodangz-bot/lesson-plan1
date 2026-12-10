// รูปประกอบคณิตศาสตร์ที่วาดด้วยโค้ด (จำนวนถูกต้องเสมอ): AI ให้แค่ spec เล็กๆ ระบบวาด SVG เอง
const FONT = "TH Sarabun New,Tahoma,sans-serif";
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const int = (v, lo, hi, d = lo) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
export const FIG_TYPES = { base10: "บล็อกร้อย สิบ หนึ่ง", fractions: "แถบ/วงกลมเศษส่วน", numberline: "เส้นจำนวน", array: "แถว×หลัก (จุด)" };

export function cleanFig(f) {
  if (!f || typeof f !== "object") return null;
  const t = String(f.type ?? "");
  const label = String(f.label ?? "").slice(0, 40);
  if (t === "base10") return { type: t, h: int(f.h, 0, 9), t: int(f.t, 0, 9), o: int(f.o, 0, 9), label };
  if (t === "fractions") {
    const items = (Array.isArray(f.items) ? f.items : []).slice(0, 4).map((x) => { const d = int(x?.d, 1, 12, 2); return { n: int(x?.n, 0, d, 1), d }; });
    if (!items.length) return null;
    const seps = (Array.isArray(f.seps) ? f.seps : []).slice(0, 3).map((s) => (["+", "−", "=", "<", ">", "×", "÷"].includes(String(s)) ? String(s) : "+"));
    return { type: t, items, seps, shape: f.shape === "circle" ? "circle" : "bar", label };
  }
  if (t === "numberline") {
    let a = Number(f.from), b = Number(f.to), st = Number(f.step);
    if (![a, b, st].every(Number.isFinite) || st <= 0 || b <= a) return null;
    if ((b - a) / st > 20) st = (b - a) / 20;
    return { type: t, from: a, to: b, step: st, marks: (Array.isArray(f.marks) ? f.marks : []).map(Number).filter(Number.isFinite).slice(0, 6), label };
  }
  if (t === "array") return { type: t, rows: int(f.rows, 1, 10, 2), cols: int(f.cols, 1, 12, 3), label };
  return null;
}
export const cleanFigs = (a) => (Array.isArray(a) ? a.map(cleanFig).filter(Boolean).slice(0, 3) : []);

const fracTxt = (x, y, n, d, size = 22) => `<g font-family="${FONT}" font-size="${size}" text-anchor="middle" fill="#222"><text x="${x}" y="${y - 4}">${esc(n)}</text><line x1="${x - size * 0.6}" x2="${x + size * 0.6}" y1="${y}" y2="${y}" stroke="#222" stroke-width="1.5"/><text x="${x}" y="${y + size}">${esc(d)}</text></g>`;

export function figSvg(f) {
  let w = 600, h = 160, g = "";
  if (f.type === "base10") {
    const u = f.h > 5 ? 5 : 7, gap = 14, groups = [];
    const hw = 10 * u, tw = u, rowsO = Math.min(3, f.o || 1);
    let x = 10; const top = 10, maxH = 10 * u;
    const cube = (cx, cy, sz, fill) => `<rect x="${cx}" y="${cy}" width="${sz}" height="${sz}" fill="${fill}" stroke="#8a6d00" stroke-width="0.8"/>`;
    for (let i = 0; i < f.h; i++) { let c = ""; for (let r = 0; r < 10; r++) for (let k = 0; k < 10; k++) c += cube(x + k * u, top + r * u, u, "#f6c744"); g += `<g>${c}</g><rect x="${x}" y="${top}" width="${hw}" height="${hw}" fill="none" stroke="#5c4500" stroke-width="1.4"/>`; x += hw + 8; }
    if (f.h) x += gap;
    for (let i = 0; i < f.t; i++) { let c = ""; for (let r = 0; r < 10; r++) c += cube(x, top + r * u, u, "#f6c744"); g += `<g>${c}</g><rect x="${x}" y="${top}" width="${tw}" height="${maxH}" fill="none" stroke="#5c4500" stroke-width="1.2"/>`; x += tw + 6; }
    if (f.t) x += gap;
    const cols = Math.ceil(f.o / rowsO);
    for (let i = 0; i < f.o; i++) { const cx = x + Math.floor(i / rowsO) * (u + 6), cy = top + maxH - (u + 4) * rowsO + (i % rowsO) * (u + 4); g += cube(cx, cy, u + 2, "#f6c744"); }
    if (f.o) x += cols * (u + 6);
    w = Math.max(120, x + 10); h = top + maxH + 14 + (f.label ? 22 : 0);
    if (f.label) g += `<text x="${w / 2}" y="${h - 6}" text-anchor="middle" font-family="${FONT}" font-size="20" fill="#222">${esc(f.label)}</text>`;
  } else if (f.type === "fractions") {
    const n = f.items.length, bw = f.shape === "circle" ? 110 : 190, bh = f.shape === "circle" ? 110 : 44, sp = 46; let x = 14; const top = 10;
    f.items.forEach((it, k) => {
      const cx = x + bw / 2;
      if (f.shape === "circle") {
        const r = bw / 2 - 4, cy = top + r + 4;
        for (let i = 0; i < it.d; i++) { const a0 = (i / it.d) * 2 * Math.PI - Math.PI / 2, a1 = ((i + 1) / it.d) * 2 * Math.PI - Math.PI / 2; const p = (a) => `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`; g += it.d === 1 ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${i < it.n ? "#74a9e8" : "#fff"}" stroke="#1c4f8c" stroke-width="1.5"/>` : `<path d="M${cx},${cy} L${p(a0)} A${r},${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${p(a1)} Z" fill="${i < it.n ? "#74a9e8" : "#fff"}" stroke="#1c4f8c" stroke-width="1.5"/>`; }
      } else {
        const pw = bw / it.d; for (let i = 0; i < it.d; i++) g += `<rect x="${(x + i * pw).toFixed(1)}" y="${top}" width="${pw.toFixed(1)}" height="${bh}" fill="${i < it.n ? "#74a9e8" : "#fff"}" stroke="#1c4f8c" stroke-width="1.5"/>`;
      }
      g += fracTxt(cx, top + bh + 30, it.n, it.d);
      x += bw;
      if (k < n - 1) { g += `<text x="${x + sp / 2}" y="${top + bh / 2 + 10}" text-anchor="middle" font-family="${FONT}" font-size="30" fill="#222">${esc(f.seps[k] ?? "+")}</text>`; x += sp; }
    });
    w = x + 14; h = top + bh + 30 + 30 + (f.label ? 22 : 0);
    if (f.label) g += `<text x="${w / 2}" y="${h - 6}" text-anchor="middle" font-family="${FONT}" font-size="20" fill="#222">${esc(f.label)}</text>`;
  } else if (f.type === "numberline") {
    w = 620; const x0 = 30, x1 = w - 30, y = 56, sx = (v) => x0 + ((v - f.from) / (f.to - f.from)) * (x1 - x0);
    g += `<line x1="${x0 - 10}" x2="${x1 + 10}" y1="${y}" y2="${y}" stroke="#222" stroke-width="2"/>`;
    const cnt = Math.round((f.to - f.from) / f.step);
    for (let i = 0; i <= cnt; i++) { const v = f.from + i * f.step, X = sx(v); g += `<line x1="${X}" x2="${X}" y1="${y - 8}" y2="${y + 8}" stroke="#222" stroke-width="1.5"/><text x="${X}" y="${y + 28}" text-anchor="middle" font-family="${FONT}" font-size="18" fill="#222">${esc(+v.toFixed(4))}</text>`; }
    f.marks.filter((m) => m >= f.from && m <= f.to).forEach((m) => { const X = sx(m); g += `<circle cx="${X}" cy="${y}" r="7" fill="#e8590c"/><text x="${X}" y="${y - 16}" text-anchor="middle" font-family="${FONT}" font-size="18" font-weight="bold" fill="#e8590c">${esc(+m.toFixed(4))}</text>`; });
    h = y + 40 + (f.label ? 22 : 0); if (f.label) g += `<text x="${w / 2}" y="${h - 6}" text-anchor="middle" font-family="${FONT}" font-size="20" fill="#222">${esc(f.label)}</text>`;
  } else if (f.type === "array") {
    const d = 26; w = Math.max(160, f.cols * d + 40); h = f.rows * d + 20 + (f.label ? 24 : 0);
    for (let r = 0; r < f.rows; r++) for (let c = 0; c < f.cols; c++) g += `<circle cx="${20 + c * d + d / 2}" cy="${10 + r * d + d / 2}" r="9" fill="#74a9e8" stroke="#1c4f8c" stroke-width="1.2"/>`;
    if (f.label) g += `<text x="${w / 2}" y="${h - 6}" text-anchor="middle" font-family="${FONT}" font-size="20" fill="#222">${esc(f.label)}</text>`;
  }
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${g}</svg>`, w, h };
}

// browser only: -> PNG bytes สำหรับ Word
export async function figPng(f, scale = 2) {
  const { svg, w, h } = figSvg(f), img = new Image(); img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  await new Promise((r, j) => { img.onload = r; img.onerror = j; });
  const cv = document.createElement("canvas"); cv.width = w * scale; cv.height = h * scale;
  const cx = cv.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(img, 0, 0, cv.width, cv.height);
  return { bytes: new Uint8Array(await (await new Promise((r) => cv.toBlob(r, "image/png"))).arrayBuffer()), w, h };
}

export const FIG_RULES = `รูปประกอบคณิตศาสตร์ (figures): ให้ใส่เฉพาะขั้นที่ครูต้องให้นักเรียนดูภาพ เช่น อ่านจำนวนจากบล็อก เปรียบเทียบเศษส่วน หาตำแหน่งบนเส้นจำนวน หรือนับแถว ระบบจะวาดภาพให้เอง จำนวนในภาพต้องตรงกับตัวเลขในกิจกรรมเป๊ะ
ชนิดที่ใช้ได้ (spec ต่อรูป):
- {"type":"base10","h":7,"t":5,"o":6,"label":""}  บล็อกร้อย(h) สิบ(t) หนึ่ง(o) ตัวละ 0-9 ห้ามใส่ label ถ้าให้นักเรียนอ่านจำนวนเอง
- {"type":"fractions","shape":"bar","items":[{"n":3,"d":4},{"n":1,"d":2}],"seps":["+"],"label":""}  แถบเศษส่วน (shape: bar|circle) n=ส่วนที่แรเงา d=จำนวนส่วนทั้งหมด seps ใช้ + − = < > × ÷ ระหว่างรูป ไม่เกิน 4 รูป
- {"type":"numberline","from":0,"to":10,"step":1,"marks":[3,7],"label":""}  เส้นจำนวน
- {"type":"array","rows":3,"cols":4,"label":""}  จุดเรียงเป็นแถว×หลัก (การคูณ)
ห้ามเขียนสูตรแบบ LaTeX ($ \\frac ...) ในข้อความใดๆ ให้เขียนเศษส่วนเป็น 3/4 หรือ ¾`;

export function promptMathFigs({ title, steps }) {
  return `เลือกรูปประกอบคณิตศาสตร์ให้ขั้นสอนของแผน เรื่อง ${title}
${steps.map((t, i) => `ขั้นที่ ${i + 1}: ${String(t || "-").replace(/\s+/g, " ").slice(0, 700)}`).join("\n")}

${FIG_RULES}
ถ้าเรื่องของแผนเกี่ยวกับจำนวน ค่าประจำหลัก เศษส่วน การคูณ หรือการเปรียบเทียบจำนวน ให้ใส่รูปอย่างน้อย 1 รูปในขั้นที่ 1-3 ตามกิจกรรมที่ครูให้ดูภาพ และใส่ตัวเลขในรูปให้ตรงกับตัวเลขที่กิจกรรมใช้
ตอบ JSON เท่านั้น: {"figures":[[...],[...],[...],[...],[...]]}  (5 รายการ ตามขั้นที่ 1-5 แต่ละรายการเป็นอาร์เรย์ 0-2 รูป ขั้นที่ไม่ต้องใช้รูปให้เป็น [])`;
}
