// QR code helpers (preview = SVG string, Word export = PNG bytes)
import qrcode from "./qrlib.js";

function make(text) { const q = qrcode(0, "M"); q.addData(String(text)); q.make(); return q; }

export function qrSvg(text, px = 96) {
  const q = make(text), n = q.getModuleCount(), m = 4, t = n + m * 2; let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${t} ${t}" shape-rendering="crispEdges"><rect width="${t}" height="${t}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

export async function qrPng(text, px = 480) {
  const q = make(text), n = q.getModuleCount(), m = 4, t = n + m * 2, k = Math.max(1, Math.floor(px / t));
  const cv = document.createElement("canvas"); cv.width = cv.height = t * k;
  const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = "#000";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) g.fillRect((c + m) * k, (r + m) * k, k, k);
  const blob = await new Promise((res) => cv.toBlob(res, "image/png"));
  return new Uint8Array(await blob.arrayBuffer());
}
