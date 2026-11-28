import type { Db, Staff } from "./types";
import { type Ix, bandOf, isCounted } from "./calc";
import type { DocSpec } from "./export";
import { fmt, fmtDate } from "./format";
import { A_STATUS, RANK, SOURCE, decreeName, unitName } from "./roles";
import { monthName } from "./actions";

export function titleName(db: Db, s: Staff): string { return db.titles.find((t) => t.id === s.titleId)?.name ?? ""; }
export function parentOrg(db: Db, orgId: string): string {
  const u = db.units.find((x) => x.id === orgId);
  return u?.parentId ? unitName(db, u.parentId) : "";
}
export function decreeOf(s: Staff): "335" | "233" { return s.kind === "cc" ? "335" : "233"; }

/** Phiếu theo dõi, đánh giá theo mẫu phụ lục của nghị định tương ứng. */
export function evalDoc(db: Db, ix: Ix, s: Staff, month: number): DocSpec {
  const e = ix.evals.get(`${s.id}-${month}`);
  const m = ix.metrics.get(`${s.id}-${month}`);
  const crits = db.config.criteria[decreeOf(s)];
  const list = (ix.byStaffMonth.get(`${s.id}-${month}`) ?? []).filter(isCounted);
  const body: (string | number | null)[][] = [];
  let g = "";
  crits.forEach((c, i) => {
    if (c.group !== g) { g = c.group; const grp = crits.filter((x) => x.group === g); body.push([g, c.groupName, grp.reduce((a, x) => a + x.max, 0), e?.self ? grp.reduce((a, x) => a + (e.self?.[crits.indexOf(x)] ?? 0), 0) : null, e?.mgr ? grp.reduce((a, x) => a + (e.mgr?.[crits.indexOf(x)] ?? 0), 0) : null]); }
    body.push([String(crits.filter((x) => x.group === g).indexOf(c) + 1), c.name, c.max, e?.self?.[i] ?? null, e?.mgr?.[i] ?? null]);
  });
  body.push(["", "Tổng cộng", 30, e?.self ? e.self.reduce((a, b) => a + b, 0) : null, e?.mgr ? e.mgr.reduce((a, b) => a + b, 0) : null]);
  return {
    org: unitName(db, s.orgId), parent: parentOrg(db, s.orgId),
    title: s.kind === "cc" ? "Phiếu theo dõi, đánh giá công chức" : "Phiếu theo dõi, đánh giá viên chức",
    subtitle: `(Kỳ theo dõi, đánh giá: ${monthName(month)}) – Căn cứ ${decreeName(decreeOf(s))}`,
    meta: [["Họ và tên", s.name], ["Mã cán bộ", s.code], ["Chức vụ, chức danh", titleName(db, s)], ["Đơn vị công tác", unitName(db, s.unitId)]],
    sections: [
      { heading: "I. KẾT QUẢ THEO DÕI, ĐÁNH GIÁ THEO TIÊU CHÍ CHUNG", table: { head: ["TT", "Tiêu chí chấm điểm", "Điểm tối đa", "Điểm do cá nhân tự chấm", "Điểm do cấp có thẩm quyền chấm"], body } },
      { heading: "II. KẾT QUẢ THỰC HIỆN NHIỆM VỤ", table: { head: ["TT", "Nhiệm vụ / sản phẩm", "Nguồn", "ĐVT", "Giao", "Công nhận", "Đạt chất lượng", "Đúng tiến độ", "Hệ số quy đổi", "Trạng thái"], body: list.map((a, i) => [i + 1, a.name, SOURCE[a.source] ?? "", a.unit, a.qty, a.accepted, a.quality, a.onTime, a.w, A_STATUS[a.status]?.name ?? ""]) }, text: [`Tỷ lệ số lượng: ${fmt((m?.a ?? 0) * 100)}% · Tỷ lệ chất lượng: ${fmt((m?.b ?? 0) * 100)}% · Tỷ lệ tiến độ: ${fmt((m?.c ?? 0) * 100)}%`] },
      { heading: "III. TỔNG HỢP KẾT QUẢ THEO DÕI, ĐÁNH GIÁ", text: [
        `1. Điểm tiêu chí chung: ${fmt(m?.general, 2)} / 30`, `2. Điểm tiêu chí kết quả thực hiện nhiệm vụ: ${fmt(m?.task, 2)} / 70`,
        `3. Tổng điểm theo dõi, đánh giá: ${fmt(m?.total, 2)} / 100 (mức tương ứng theo điểm: ${m && !m.provisional ? RANK[bandOf(m.total, db.config)].name : "chưa xác định"})`,
        `4. Ưu điểm: ${e?.strengths || "................................................"}`, `5. Hạn chế, khuyết điểm: ${e?.weaknesses || "................................................"}`,
        `6. Nhận xét của người có thẩm quyền đánh giá: ${e?.mgrNote || "................................................"}`,
      ] },
    ],
    signs: ["Người được đánh giá", "Người có thẩm quyền đánh giá"],
  };
}
export function historyRows(db: Db, ix: Ix, s: Staff): (string | number | null)[][] {
  const out: (string | number | null)[][] = [];
  for (let m = 1; m <= 12; m++) { const x = ix.metrics.get(`${s.id}-${m}`); if (!x?.has) continue; out.push([monthName(m), x.n, x.nDone, fmt(x.a * 100), fmt(x.b * 100), fmt(x.c * 100), x.general, x.task, x.provisional ? null : x.total, x.provisional ? "Chưa có kết quả" : RANK[bandOf(x.total, db.config)].short]); }
  return out;
}
export const fmtD = fmtDate;

export function critCode(crits: { group: string }[], i: number): string {
  const g = crits[i]?.group ?? "";
  return `${g}.${crits.slice(0, i + 1).filter((c) => c.group === g).length}`;
}
