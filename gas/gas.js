// Client shim: replaces supabase-js with Google Apps Script (google.script.run) so the original app runs unchanged.
import SEED from "../assets/demo-data.json";
import fR from "../assets/fonts/THSarabunNew-webfont.woff";
import fB from "../assets/fonts/THSarabunNew_bold-webfont.woff";
import fI from "../assets/fonts/THSarabunNew_italic-webfont.woff";
import fBI from "../assets/fonts/THSarabunNew_bolditalic-webfont.woff";

window.APP_CONFIG = { SUPABASE_URL: "https://gas.local", SUPABASE_KEY: "gas", AUTO_EMAIL: "", AUTO_PASS: "" };
window.__noWS = true; // ชุด (workspace) ใช้เฉพาะเว็บส่วนตัว
window.__F = { r: fR, b: fB, i: fI, bi: fBI };

export const gsr = (fn, ...a) => new Promise((ok, no) => {
  let done = false;
  const t = setTimeout(() => { if (!done) { done = true; no(new Error("เกินเวลารอ (5 นาที) ลองใหม่อีกครั้ง หรือลดจำนวนไฟล์ที่ติ๊ก \"ให้ AI ใช้\"")); } }, 300000);
  const fin = (f) => (v) => { if (done) return; done = true; clearTimeout(t); f(v); };
  const r = google.script.run.withSuccessHandler(fin(ok)).withFailureHandler(fin((e) => no(new Error((e && e.message) || String(e)))));
  r[fn](...a);
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// งานยาว (อ่านไฟล์ Drive): ให้เซิร์ฟเวอร์ทำเสร็จแล้วเก็บผลลงชีต ถ้าสัญญาณหลุด (iPad/แท็บพื้นหลัง) จะวนมาอ่านผลจากชีตแทน
export async function edgeJob(name, body, onTick) {
  const id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)), t0 = Date.now();
  let direct = null;
  gsr("edge", name, { ...body, job_id: id }).then((r) => { direct = r; }).catch(() => {});
  while (Date.now() - t0 < 8 * 60000) {
    for (let i = 0; i < 6 && !direct; i++) await sleep(1000);
    if (direct) return direct;
    onTick?.(Math.round((Date.now() - t0) / 1000));
    try {
      const j = await gsr("jobstatus", id);
      if (j && j.status === "done" && j.result) return j.result;
      if (j && j.status === "running" && Date.now() - new Date(j.at).getTime() > 8 * 60000) break;
    } catch {}
  }
  return { status: 504, body: { error: "รอนานเกินไป ลองใหม่อีกครั้ง (ผลที่เสร็จแล้วจะอยู่ในชีต)" } };
}
const SEED_TABLES = ["subjects", "curricula", "standards", "indicators"];
const SESSION = { user: { id: "me", email: "me@gas.local" }, access_token: "gas" };

function q(table) {
  const st = { table, op: "select", payload: null, filters: [], ins: [], nots: [], orders: [], single: false, maybe: false, ret: false, cols: "*", onConflict: "id", limit: 0 };
  const api = {
    select(c) { if (st.op !== "select") st.ret = true; else st.cols = c || "*"; return api; },
    insert(p) { st.op = "insert"; st.payload = p; return api; },
    upsert(p, o) { st.op = "upsert"; st.payload = p; if (o && o.onConflict) st.onConflict = o.onConflict; return api; },
    update(p) { st.op = "update"; st.payload = p; return api; },
    delete() { st.op = "delete"; return api; },
    eq(k, v) { st.filters.push([k, v]); return api; },
    in(k, vs) { st.ins.push([k, vs]); return api; },
    not(k, op, v) { st.nots.push([k, String(v).replace(/[()]/g, "").split(",")]); return api; },
    order(c, o) { st.orders.push([c, !(o && o.ascending === false)]); return api; },
    limit(n) { st.limit = n; return api; },
    single() { st.single = true; return api; },
    maybeSingle() { st.maybe = true; return api; },
    then(res, rej) { exec(st).then(res, rej); },
  };
  return api;
}
const same = (a, b) => a === b || (a != null && b != null && String(a) === String(b));
function seedRun(st) {
  const rows = SEED[st.table] || [];
  let r = rows.filter((x) => st.filters.every(([k, v]) => same(x[k], v)) && st.ins.every(([k, vs]) => vs.some((v) => same(x[k], v))) && st.nots.every(([k, ids]) => !ids.some((v) => same(x[k], v))));
  for (const [c, asc] of [...st.orders].reverse()) r = [...r].sort((a, b) => (a[c] > b[c] ? 1 : a[c] < b[c] ? -1 : 0) * (asc ? 1 : -1));
  if (st.single || st.maybe) return { data: r[0] ?? null, error: null };
  return { data: r, error: null };
}
async function exec(st) {
  try {
    if (SEED_TABLES.includes(st.table) && st.op === "select") return seedRun(st);
    const out = await gsr("db", JSON.parse(JSON.stringify(st)));
    return out;
  } catch (e) { return { data: null, error: { message: e.message } }; }
}
export function createClient() {
  return {
    from: q,
    auth: {
      getSession: async () => ({ data: { session: SESSION }, error: null }),
      getUser: async () => ({ data: { user: SESSION.user }, error: null }),
      onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; },
      signInWithPassword: async () => ({ data: { session: SESSION }, error: null }),
      signUp: async () => ({ data: { session: SESSION }, error: null }),
      signInWithOAuth: async () => ({ error: null }),
      signOut: async () => ({}),
    },
  };
}

// route the old edge-function URLs and local asset reads
const realFetch = window.fetch.bind(window);
window.fetch = async (url, opt) => {
  const u = typeof url === "string" ? url : url.url;
  const m = /\/functions\/v1\/([\w-]+)/.exec(u);
  if (u.startsWith("https://gas.local") && m) {
    let body = {}; try { body = JSON.parse(opt.body); } catch {}
    if (m[1] === "curriculum-fetch" && /คัดลอกข้อความจากเอกสาร/.test(body.system || "") && (window.__driveActive || []).length) body.drive_ids = window.__driveActive;
    if (m[1] === "ai-generate" && body.prompt && !body.image && !body.grounding && (window.__driveActive || []).length) body.drive_ids = window.__driveActive;
    try {
      const r = (body.drive_ids || []).length ? await edgeJob(m[1], body) : await gsr("edge", m[1], body);
      return new Response(JSON.stringify(r.body), { status: r.status || 200, headers: { "Content-Type": "application/json" } });
    } catch (e) {
      return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: { "Content-Type": "application/json" } });
    }
  }
  if (/(^|\/)assets\/app\.css/.test(u)) return new Response(document.getElementById("appcss")?.textContent || "", { status: 200 });
  return realFetch(url, opt);
};
