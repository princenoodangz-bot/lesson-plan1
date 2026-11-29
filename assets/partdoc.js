// Word files (tables) for individual parts: units, lesson-plan list, school curriculum structure
import { kit, page } from "./curdoc.js";

const nz = (v) => (v === "" || v == null || isNaN(Number(v)) ? 0 : Number(v));
const thDate = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ""); return m ? `${Number(m[3])}/${Number(m[2])}/${Number(m[1]) + 543}` : ""; };
const head = (p, c, title) => [
  p(`${title}${c.school ? ` ${c.school}` : ""}`, { bold: true, size: 40, align: 2 }),
  p(`รายวิชา${c.courseName}${c.courseCode ? ` รหัสวิชา ${c.courseCode}` : ""} ชั้นประถมศึกษาปีที่ ${c.grade}`, { bold: true, size: 36, align: 2 }),
  p(`กลุ่มสาระการเรียนรู้${c.subject} · เวลาเรียน ${c.totalHours} ชั่วโมง/ปี${c.year ? ` · ปีการศึกษา ${c.year}` : ""}`, { align: 2, before: 60 }),
];
const CENTER = 2; // AlignmentType.CENTER fallback replaced below via kit

// หน่วยการเรียนรู้: หน่วย | สาระสำคัญ | ตัวชี้วัด | สาระการเรียนรู้ | ชม. | คะแนน
export async function buildUnitsDoc(c) {
  const { D, p, table, AlignmentType } = await kit(c.thNum), C = AlignmentType.CENTER;
  const desc = Object.fromEntries((c.indicators ?? []).map((i) => [i.code, i.description]));
  const kids = head((t, o = {}) => p(t, { ...o, align: C }), c, "หน่วยการเรียนรู้");
  let sh = 0, ss = 0;
  const rows = (c.units ?? []).map((u) => {
    sh += nz(u.hours); ss += nz(u.score_weight);
    const codes = (u.indicator_codes ?? []).map((k) => `${k}${desc[k] ? ` ${desc[k]}` : ""}`).join("\n");
    const content = Array.isArray(u.content) ? u.content.join("\n") : String(u.content ?? "");
    return [u.seq, `${u.name}`, u.key_concept ?? "", codes, content, nz(u.hours), nz(u.score_weight)];
  });
  rows.push(["", "รวม", "", "", "", sh, ss]);
  kids.push(table([1.3, 3.6, 4.0, 6.2, 4.3, 1.3, 1.4], ["หน่วยที่", "ชื่อหน่วยการเรียนรู้", "สาระสำคัญ", "ตัวชี้วัด", "สาระการเรียนรู้", "ชม.", "คะแนน"], rows));
  return new D.Document({ sections: [{ properties: page(true), children: kids }] });
}

// รายการแผนการสอน: แผนทุกหน่วย (plans: lesson_plans + unit seq/name)
export async function buildPlanListDoc(c, plans) {
  const { D, p, table, AlignmentType } = await kit(c.thNum), C = AlignmentType.CENTER;
  const kids = head((t, o = {}) => p(t, { ...o, align: C }), c, "รายการแผนการจัดการเรียนรู้");
  const rows = []; let n = 0, sh = 0;
  (c.units ?? []).forEach((u) => (plans ?? []).filter((x) => x.unit_id === u.id).sort((a, b) => a.seq - b.seq).forEach((x, i) => {
    n++; sh += nz(x.hours);
    rows.push([n, i === 0 ? `หน่วยที่ ${u.seq} ${u.name}` : "", `แผนที่ ${x.seq} ${x.title ?? ""}`, (x.indicator_codes ?? []).join("\n"), nz(x.hours), thDate(x.planned_date), x.status === "reviewed" ? "ตรวจแล้ว" : "ฉบับร่าง"]);
  }));
  rows.push(["", "", "รวม", "", sh, "", ""]);
  kids.push(table([1.1, 4.8, 6.0, 4.4, 1.4, 2.2, 2.2], ["ที่", "หน่วยการเรียนรู้", "แผน/เรื่อง", "ตัวชี้วัด", "ชม.", "วันที่สอน", "สถานะ"], rows));
  return new D.Document({ sections: [{ properties: page(true), children: kids }] });
}

// โครงสร้างหลักสูตรสถานศึกษา: เวลาเรียนกลุ่มสาระ × ชั้น + กิจกรรมพัฒนาผู้เรียน + รายวิชา
export async function buildSchoolStructDoc({ data, subjects, school, curriculumName, thNum }) {
  const { D, p, table, AlignmentType } = await kit(thNum), C = AlignmentType.CENTER;
  const sum = (arr, g) => arr.reduce((a, h) => a + nz(h[g]), 0);
  const kids = [p(`โครงสร้างหลักสูตรสถานศึกษา${school ? ` ${school}` : ""}`, { bold: true, size: 40, align: C }), p(`หลักสูตร ${curriculumName ?? ""}`, { align: C, before: 60 })];
  const subjRows = (subjects ?? []).filter((s) => data.time?.[s.id]).map((s) => [s.name, ...[0, 1, 2, 3, 4, 5].map((g) => nz(data.time[s.id][g]))]);
  const times = subjRows.map((r) => r.slice(1));
  const subTot = [0, 1, 2, 3, 4, 5].map((g) => times.reduce((a, r) => a + r[g], 0));
  const acts = data.acts ?? [], actTot = [0, 1, 2, 3, 4, 5].map((g) => sum(acts.map((a) => a.h ?? []), g));
  const rows = [
    ...subjRows,
    ["รวมเวลาเรียนกลุ่มสาระ", ...subTot],
    ...acts.map((a) => [a.name, ...[0, 1, 2, 3, 4, 5].map((g) => nz((a.h ?? [])[g]))]),
    ["รวมกิจกรรมพัฒนาผู้เรียน", ...actTot],
    ["รวมเวลาเรียนทั้งหมด (ชั่วโมง/ปี)", ...[0, 1, 2, 3, 4, 5].map((g) => subTot[g] + actTot[g])],
  ];
  kids.push(table([6.0, 1.6, 1.6, 1.6, 1.6, 1.6, 1.6], ["กลุ่มสาระการเรียนรู้/กิจกรรม", "ป.1", "ป.2", "ป.3", "ป.4", "ป.5", "ป.6"], rows));
  if ((data.courses ?? []).length) {
    kids.push(p("รายวิชาของสถานศึกษา", { bold: true, before: 200, keepNext: true }));
    kids.push(table([2.6, 8.0, 2.0, 3.4], ["ชั้น", "รหัส / ชื่อรายวิชา", "ชม./ปี", "หมายเหตุ"], data.courses.map((x) => [x.grade ? `ป.${x.grade}` : "", `${x.code ?? ""} ${x.name ?? ""}`.trim(), nz(x.hours), x.note ?? ""])));
  }
  return new D.Document({ sections: [{ properties: page(false), children: kids }] });
}
