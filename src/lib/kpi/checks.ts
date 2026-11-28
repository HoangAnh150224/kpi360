import type { Assignment, Config, Db, RoleKey } from "./types";
import { LEGAL, bandOf, better, isCounted, type Ix } from "./calc";
import { capStats, rankViolations, yearAvg } from "./actions";
import { RANK, roleName, unitName } from "./roles";

/** Kết quả rà soát: "loi" là vi phạm quy định bắt buộc hoặc dữ liệu sai; "canh_bao" là điểm cần xem lại. */
export interface Issue { level: "loi" | "canh_bao"; group: string; text: string }

/** Các nhiệm vụ nghi giao trùng: cùng cán bộ, cùng mục trong danh mục, cùng tháng và cùng hạn hoàn thành. */
export function findDuplicates(list: Assignment[]): Assignment[][] {
  const map = new Map<string, Assignment[]>();
  for (const x of list) {
    if (!isCounted(x)) continue;
    const k = `${x.staffId}|${x.tplId}|${x.month}|${x.due}`;
    map.set(k, [...(map.get(k) ?? []), x]);
  }
  return [...map.values()].filter((g) => g.length > 1);
}

const near = (a: number, b: number) => Math.abs(a - b) < 0.01;
const FORBIDDEN: [RoleKey, string[]][] = [
  ["qt_he_thong", ["confirm", "evaluate", "decide", "publish", "org_recognize"]],
  ["tccb", ["decide"]], ["giam_sat", ["assign", "confirm", "evaluate", "decide", "publish", "synthesize"]],
  ["qt_don_vi", ["confirm", "evaluate", "decide"]], ["can_bo", ["confirm", "evaluate", "decide", "synthesize"]],
];

/** Rà soát cấu hình: phát hiện giá trị trái quy định bắt buộc và trọng số của đơn vị không hợp lệ. */
export function configIssues(cfg: Config): Issue[] {
  const out: Issue[] = [];
  const sum = (l: number[]) => l.reduce((s, x) => s + x, 0);
  for (const k of ["vc", "vc_ql"] as const) {
    const w = cfg.weights[k]; const name = k === "vc" ? "viên chức" : "viên chức quản lý";
    if (w.some((x) => x < 0)) out.push({ level: "loi", group: "Trọng số", text: `Trọng số ${name} có giá trị âm` });
    if (!near(sum(w), 100)) out.push({ level: "loi", group: "Trọng số", text: `Tổng trọng số ${name} là ${Math.round(sum(w) * 100) / 100}%, phải bằng 100%. Hệ thống tự chuẩn hóa để điểm không vượt 70.` });
    if (k === "vc" && w.slice(3).some((x) => x > 0)) out.push({ level: "canh_bao", group: "Trọng số", text: "Viên chức không giữ chức vụ quản lý chỉ tính số lượng, chất lượng, tiến độ: trọng số tiêu chí quản lý bị bỏ qua" });
  }
  for (const k of ["cc", "cc_ql"] as const) {
    if (cfg.weights[k].some((x, i) => !near(x, LEGAL.weights[k][i] ?? 0))) out.push({ level: "canh_bao", group: "Trọng số", text: `Trọng số ${k === "cc" ? "công chức" : "công chức lãnh đạo, quản lý"} trong cấu hình khác công thức của Điều 16 NĐ 335: hệ thống bỏ qua và dùng công thức của nghị định` });
  }
  for (const d of ["335", "233"] as const) {
    const s = sum(cfg.criteria[d].map((c) => c.max));
    if (!near(s, LEGAL.general)) out.push({ level: "loi", group: "Giới hạn điểm", text: `Tổng điểm tối đa các tiêu chí chung (NĐ ${d}) là ${s}, phải bằng 30` });
  }
  if (!cfg.penalty.cc || cfg.penaltyRate !== LEGAL.ccPenalty) out.push({ level: "canh_bao", group: "Trừ điểm", text: "Cấu hình trừ điểm khác mức 25% của NĐ 335: công chức vẫn bị trừ 25% mỗi lần; giá trị cấu hình chỉ áp dụng cho viên chức" });
  if (cfg.rateNormal > LEGAL.rateNormal || cfg.rateSpecial > LEGAL.rateSpecial) out.push({ level: "loi", group: "Tỷ lệ xuất sắc", text: `Tỷ lệ xuất sắc cấu hình ${cfg.rateNormal}% / ${cfg.rateSpecial}% vượt trần 20% / 25%: hệ thống chỉ áp dụng đến mức trần` });
  if (LEGAL.bands.some((b) => cfg.bands.find((x) => x.key === b.key)?.min !== b.min)) out.push({ level: "canh_bao", group: "Giới hạn điểm", text: "Khung điểm xếp loại trong cấu hình khác 90 / 70 / 50: hệ thống bỏ qua và dùng khung điểm của nghị định" });
  if (cfg.complexity.length > LEGAL.maxComplexity) out.push({ level: "loi", group: "Quy đổi", text: `Có ${cfg.complexity.length} nhóm mức độ phức tạp, vượt tối đa 05 nhóm theo Điều 13 NĐ 335` });
  if (cfg.complexity.some((c) => !(c.weight > 0))) out.push({ level: "loi", group: "Quy đổi", text: "Hệ số quy đổi theo mức độ phức tạp phải lớn hơn 0" });
  for (const [role, acts] of FORBIDDEN) {
    const bad = cfg.perms[role].filter((a) => acts.includes(a));
    if (bad.length) out.push({ level: "loi", group: "Thẩm quyền", text: `Vai trò “${roleName(role)}” đang được cấp quyền không đúng thẩm quyền (${bad.length} quyền về điểm hoặc xếp loại)` });
  }
  return out;
}

/** Rà soát dữ liệu đang có: tính trùng, vượt giới hạn điểm, sai thẩm quyền, sai điều kiện xếp loại. */
export function dataIssues(db: Db, ix: Ix): Issue[] {
  const out: Issue[] = [];
  const name = (id: string) => db.staff.find((s) => s.id === id)?.name ?? id;
  const ids = new Set<string>(); let dupId = 0;
  for (const a of db.assignments) { if (ids.has(a.id)) dupId++; ids.add(a.id); }
  if (dupId) out.push({ level: "loi", group: "Trùng nhiệm vụ", text: `${dupId} bản ghi nhiệm vụ trùng mã – chỉ được tính một lần` });
  for (const g of findDuplicates(db.assignments)) { const x = g[0]; if (x) out.push({ level: "canh_bao", group: "Trùng nhiệm vụ", text: `${name(x.staffId)} – tháng ${x.month}: “${x.name}” được giao ${g.length} lần cùng hạn hoàn thành, cần rà soát loại trùng` }); }
  let bad = 0, moved = 0;
  for (const a of db.assignments) {
    if (!isCounted(a)) continue;
    if (!(a.w > 0) || !(a.qty > 0) || a.accepted > a.qty || a.quality > a.accepted || a.onTime > a.accepted || a.fails < 0 || a.lates < 0) bad++;
    if (a.status === "chuyen_giao" && a.accepted > 0) moved++;
  }
  if (bad) out.push({ level: "loi", group: "Quy đổi", text: `${bad} nhiệm vụ có số liệu không hợp lệ (hệ số hoặc khối lượng không dương; công nhận vượt giao; đạt chất lượng/đúng tiến độ vượt số công nhận)` });
  if (moved) out.push({ level: "canh_bao", group: "Phát sinh", text: `${moved} nhiệm vụ đã chuyển giao vẫn ghi khối lượng công nhận – hệ thống không tính kết quả cho người chuyển` });
  let over = 0, mg = 0, frz = 0;
  for (const e of db.evals) {
    const s = db.staff.find((x) => x.id === e.staffId); if (!s) continue;
    const crits = db.config.criteria[s.kind === "cc" ? "335" : "233"];
    for (const arr of [e.self, e.mgr]) if (arr?.some((v, i) => v < 0 || v > (crits[i]?.max ?? 0))) over++;
    if (s.kind === "cc" && s.isManager && [e.mgmt.d, e.mgmt.e, e.mgmt.f].some((v) => v !== 100 && v !== 50)) mg++;
    const f = e.frozen;
    if (f && (f.general > LEGAL.general || f.task > LEGAL.task || f.total > 100 || !near(f.total, f.general + f.task))) frz++;
  }
  if (over) out.push({ level: "loi", group: "Giới hạn điểm", text: `${over} phiếu có điểm tiêu chí chung âm hoặc vượt điểm tối đa của tiêu chí – hệ thống cắt về giới hạn khi tính` });
  if (mg) out.push({ level: "loi", group: "Công thức", text: `${mg} phiếu công chức quản lý có tiêu chí d, đ, e khác 100% hoặc 50%` });
  if (frz) out.push({ level: "loi", group: "Giới hạn điểm", text: `${frz} kết quả đã khóa vượt 30 / 70 / 100 điểm hoặc tổng điểm không bằng điểm chung cộng điểm nhiệm vụ` });
  const self = db.staff.filter((s) => s.managerId === s.id).length;
  if (self) out.push({ level: "loi", group: "Thẩm quyền", text: `${self} cán bộ được gán tự đánh giá chính mình (người quản lý trực tiếp trùng với bản thân)` });
  for (const r of db.ranks) {
    if (!r.final) continue;
    const s = db.staff.find((x) => x.id === r.staffId); if (!s) continue;
    const v = rankViolations(db, ix, s, r.final);
    if (v.length) out.push({ level: r.status === "da_qd" || r.status === "da_cb" ? "loi" : "canh_bao", group: "Trường hợp đặc biệt", text: `${s.name}: ${v.join("; ")}` });
  }
  for (const r of db.ranks) {
    if (r.final || !r.pHr) continue;
    const s = db.staff.find((x) => x.id === r.staffId); const v = yearAvg(ix, r.staffId);
    if (s && v != null && better(r.pHr, bandOf(v))) out.push({ level: "canh_bao", group: "Giới hạn điểm", text: `${s.name}: mức đề xuất ${RANK[r.pHr].short} cao hơn mức tương ứng với điểm năm (${v})` });
  }
  for (const c of capStats(db, ix)) if (c.over > 0) out.push({ level: "canh_bao", group: "Tỷ lệ xuất sắc", text: `${unitName(db, c.orgId)} – ${c.group}: ${c.nXs} xuất sắc trên ${c.nGood} người đạt hoàn thành tốt trở lên, hạn mức ${c.cap} (${c.rate}%)` });
  return out;
}
