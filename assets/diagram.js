// Teaching-step diagrams (formations) for PE lesson plans: AI gives a small spec, we draw SVG deterministically.
export const FORMATIONS = { rows: "แถวหน้ากระดาน", columns: "แถวตอน", circle: "วงกลม", semicircle: "ครึ่งวงกลม", pairs: "คู่", groups: "กลุ่มย่อย", scatter: "กระจายทั่วพื้นที่", line: "แถวเดียว/ซิกแซก" };
export const TEACHERS = { front: "หน้าแถว", center: "กลางวง", side: "ข้างแถว", none: "ไม่แสดงครู" };
export const EQUIP = { cone: "กรวย", ball: "ลูกบอล", hoop: "ห่วง", mat: "เบาะ", line: "เส้น" };
const EPOS = { front: "หน้าแถว", center: "กลาง", left: "ซ้าย", right: "ขวา", corners: "มุมสนาม", far: "ปลายสนาม" };
export const EPOS_LABEL = EPOS;

const clamp = (v, a, b, d) => { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d; };
export function cleanSpec(s) {
  if (!s || typeof s !== "object") return null;
  const f = FORMATIONS[s.formation] ? s.formation : "rows";
  return {
    formation: f, students: clamp(s.students, 2, 40, 10), perRow: clamp(s.perRow, 1, 10, 5),
    teacher: TEACHERS[s.teacher] ? s.teacher : "front",
    equipment: (Array.isArray(s.equipment) ? s.equipment : []).filter((e) => EQUIP[e?.type]).slice(0, 4).map((e) => ({ type: e.type, at: EPOS[e.at] ? e.at : "front" })),
    note: String(s.note ?? "").slice(0, 60),
  };
}
const W = 600, H = 280, esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const person = (x, y, k, col) => `<g stroke="${col}" stroke-width="${2 * k}" stroke-linecap="round" fill="none"><circle cx="${x}" cy="${y - 13 * k}" r="${5 * k}" fill="${col}"/><path d="M${x} ${y - 8 * k}V${y + 6 * k}M${x - 6 * k} ${y - 3 * k}L${x} ${y - 6 * k}L${x + 6 * k} ${y - 3 * k}M${x} ${y + 6 * k}L${x - 5 * k} ${y + 15 * k}M${x} ${y + 6 * k}L${x + 5 * k} ${y + 15 * k}"/></g>`;
const equip = (t, x, y) => ({
  cone: `<path d="M${x} ${y - 9}L${x + 7} ${y + 6}H${x - 7}Z" fill="#f08c00"/>`,
  ball: `<circle cx="${x}" cy="${y}" r="7" fill="#fff" stroke="#333" stroke-width="2"/>`,
  hoop: `<ellipse cx="${x}" cy="${y}" rx="13" ry="7" fill="none" stroke="#7048e8" stroke-width="3"/>`,
  mat: `<rect x="${x - 16}" y="${y - 6}" width="32" height="12" fill="#a5d8ff" stroke="#1971c2"/>`,
  line: `<path d="M${x - 40} ${y}H${x + 40}" stroke="#555" stroke-width="2" stroke-dasharray="6 4"/>`,
})[t];

export function diagramSvg(spec) {
  const s = cleanSpec(spec); if (!s) return "";
  const n = s.students, pts = []; let tx = W / 2, ty = H - 28, ex = { front: [W / 2, H - 70], center: [W / 2 + 45, H / 2 + 35], left: [60, H / 2], right: [W - 60, H / 2], corners: null, far: [W / 2, 16] };
  const top = 40, bot = H - 95;
  if (s.formation === "rows" || s.formation === "columns") {
    const cols = s.formation === "rows" ? s.perRow : Math.ceil(n / s.perRow), rws = Math.ceil(n / cols);
    const gx = Math.min(70, 480 / cols), gy = Math.min(60, (bot - top) / Math.max(1, rws - 1 || 1));
    for (let i = 0; i < n; i++) { const r = Math.floor(i / cols), c = i % cols, inRow = Math.min(cols, n - r * cols); pts.push([W / 2 + (c - (inRow - 1) / 2) * gx, bot - r * gy]); }
  } else if (s.formation === "circle" || s.formation === "semicircle") {
    const R = 100, cx = W / 2, cy = s.formation === "circle" ? H / 2 : H - 90, a0 = s.formation === "circle" ? 0 : Math.PI, span = s.formation === "circle" ? 2 * Math.PI : Math.PI;
    for (let i = 0; i < n; i++) { const a = a0 + (span * i) / (s.formation === "circle" ? n : Math.max(1, n - 1)); pts.push([cx + R * 1.6 * Math.cos(a), cy + (s.formation === "circle" ? R : -R * 0.95) * Math.sin(a) * (s.formation === "circle" ? 1 : -1) * (s.formation === "circle" ? 1 : 1)]); }
    if (s.teacher === "center" || s.teacher === "front") { tx = cx; ty = s.formation === "circle" ? cy + 8 : H - 28; }
  } else if (s.formation === "pairs") {
    const k = Math.ceil(n / 2), per = Math.min(k, 5), rws = Math.ceil(k / per);
    for (let i = 0; i < k; i++) { const r = Math.floor(i / per), c = i % per, cx = 70 + (c + 0.5) * ((W - 140) / per), y = bot - r * 70; pts.push([cx - 14, y]); if (i * 2 + 1 < n) pts.push([cx + 14, y]); }
  } else if (s.formation === "groups") {
    const g = Math.min(4, Math.max(2, Math.ceil(n / 5))), per = Math.ceil(n / g);
    for (let i = 0; i < n; i++) { const gi = Math.floor(i / per), j = i % per, cx = ((gi + 0.5) * W) / g, a = (2 * Math.PI * j) / per; pts.push([cx + 36 * Math.cos(a), H / 2 - 20 + 36 * Math.sin(a)]); }
  } else if (s.formation === "line") {
    for (let i = 0; i < n; i++) pts.push([40 + (i * (W - 80)) / Math.max(1, n - 1), 110 + (i % 2) * 40]);
  } else {
    for (let i = 0; i < n; i++) pts.push([60 + ((i * 97) % 480), 40 + ((i * 53) % (bot - top))]);
  }
  const k = n > 24 ? 0.8 : 1;
  let g = `<rect width="${W}" height="${H}" fill="#f4fbf2" stroke="#999" rx="6"/>`;
  (s.equipment ?? []).forEach((e) => { const p = e.at === "corners" ? [[30, 30], [W - 30, 30], [30, H - 50], [W - 30, H - 50]] : [ex[e.at]]; p.forEach(([x, y]) => (g += equip(e.type, x, y))); });
  pts.forEach(([x, y]) => (g += person(Math.round(x), Math.round(y), k, "#1971c2")));
  if (s.teacher !== "none") {
    if (s.teacher === "side") { tx = 40; ty = H / 2 + 30; }
    g += person(tx, ty, 1.15, "#d6336c") + `<text x="${tx + 14}" y="${ty + 18}" font-size="15" fill="#d6336c" font-family="TH Sarabun New,Tahoma,sans-serif">ครู</text>`;
  }
  g += `<g font-size="14" font-family="TH Sarabun New,Tahoma,sans-serif"><circle cx="18" cy="${H - 14}" r="5" fill="#1971c2"/><text x="28" y="${H - 9}" fill="#333">นักเรียน ${n} คน</text>${s.note ? `<text x="${W - 10}" y="${H - 9}" text-anchor="end" fill="#555">${esc(s.note)}</text>` : ""}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${g}</svg>`;
}
export const DIAG_SIZE = { w: W, h: H };

// browser only: SVG -> PNG bytes (for Word)
export async function svgToPng(svg, scale = 2) {
  const img = new Image(); img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  await new Promise((r, j) => { img.onload = r; img.onerror = j; });
  const cv = document.createElement("canvas"); cv.width = W * scale; cv.height = H * scale;
  const cx = cv.getContext("2d"); cx.drawImage(img, 0, 0, cv.width, cv.height);
  const blob = await new Promise((r) => cv.toBlob(r, "image/png"));
  return new Uint8Array(await blob.arrayBuffer());
}
export const diagCaption = (i) => `รูปประกอบการสอนตอนที่ ${i + 1}`;

export function promptDiagrams({ title, process, subject }) {
  return `ออกแบบ "รูปประกอบการสอน" (แผนผังการจัดแถว/ตำแหน่งครูและนักเรียน) สำหรับแผน ${subject} เรื่อง ${title}
อ่านขั้นตอนการสอนแต่ละขั้นต่อไปนี้ แล้วเลือกการจัดรูปแบบที่ตรงกับกิจกรรมจริงของขั้นนั้น (ห้ามแต่งกิจกรรมใหม่)
${process.map((t, i) => `ขั้นที่ ${i + 1}: ${String(t || "-").slice(0, 700)}`).join("\n")}

formation ใช้ได้เฉพาะ: ${Object.keys(FORMATIONS).join(" / ")}  (rows=แถวหน้ากระดาน, columns=แถวตอน)
teacher: ${Object.keys(TEACHERS).join(" / ")}   students: จำนวนนักเรียนที่วาด (6-30 พอให้เห็นรูปแบบ)   perRow: จำนวนคนต่อแถว (เช่น 5)
equipment (ถ้ามีอุปกรณ์ในขั้นนั้น): [{"type":"${Object.keys(EQUIP).join("|")}","at":"${Object.keys(EPOS).join("|")}"}]
note: ข้อความสั้นมาก ≤40 ตัวอักษร เช่น "แถวละ 5 คน" (ถ้าไม่จำเป็นให้เว้นว่าง)
ถ้าขั้นนั้นเป็นการนั่งฟัง/ทำใบงานในห้อง ให้ใช้ rows หรือ groups ตามจริง
ตอบ JSON เท่านั้น: {"diagrams":[{"formation":"rows","students":10,"perRow":5,"teacher":"front","equipment":[],"note":""}, ...ครบ 5 รายการ ตามลำดับขั้นที่ 1-5]}`;
}
