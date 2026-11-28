import type { Assignment, Config, Db, Evaluation, FKey, Kind, Staff } from "./types";
import { buildIx, capRate, computeScore, excellentCap, meanScores, orgExcellentCap, orgRank, orgScore, rankByRules, ratios, taskScore, bandOf } from "./calc";
import { configIssues, findDuplicates } from "./checks";
import { rankViolations, yearAvg } from "./actions";
import { RANK, canEvaluate } from "./roles";
import type { RuleType } from "./legal";

/** Nhiệm vụ mẫu: 10 sản phẩm hệ số 1, đã hoàn thành đủ, đạt chất lượng và đúng tiến độ. */
export function mkTask(p: Partial<Assignment>, i = 0): Assignment {
  return { id: `t${i + 1}`, staffId: "s", tplId: `T${i + 1}`, name: `Nhiệm vụ ${i + 1}`, unit: "sản phẩm", month: 1, source: "chung", w: 1, qty: 10, done: 10, accepted: 10, quality: 10, onTime: 10, fails: 0, lates: 0, objective: false, status: "hoan_thanh", reg: null, assignedAt: "", start: "", due: `2026-01-${10 + i}`, doneAt: null, assignerId: "", note: "", result: "", evidence: [], log: [], ...p };
}
export interface SimLoad { fkey: FKey; general?: number; mgmt?: { d: number; e: number; f: number }; rows: Partial<Assignment>[] }
export interface Case {
  id: string; group: string; name: string; basis: string; type: RuleType;
  expected: string | number; actual: (db: Db) => string | number; load?: SimLoad;
}

const kindOf = (k: FKey): Kind => (k === "cc" || k === "cc_ql" ? "cc" : "vc");
const pct = (x: number) => Math.round(x * 10000) / 100;
const R = (rows: Partial<Assignment>[], kind: Kind, cfg: Config) => ratios(rows.map(mkTask), kind, cfg);
const person = (db: Db, k: FKey): Staff => ({ ...(db.staff[0] as Staff), id: "s", kind: kindOf(k), isManager: k.endsWith("_ql"), managerId: "m" });
const ev = (self: number[], mgmt = { d: 100, e: 100, f: 100 }): Evaluation => ({ id: "e", staffId: "s", month: 1, self, mgr: null, mgmt, status: "da_dg", strengths: "", weaknesses: "", explain: "", plan: "", mgrNote: "", adjustReason: "", frozen: null, log: [] });
const maxSelf = (db: Db, k: FKey) => db.config.criteria[kindOf(k) === "cc" ? "335" : "233"].map((c) => c.max);
const with_ = (cfg: Config, p: Partial<Config>): Config => ({ ...cfg, ...p });
const found = (n: number) => (n > 0 ? "Phát hiện" : "Không phát hiện");

const BASE8: Partial<Assignment> = { accepted: 8, quality: 8, onTime: 8 };
const EXTRA_DONE: Partial<Assignment> = { source: "dot_xuat", qty: 2, accepted: 2, quality: 2, onTime: 2 };
const EXTRA_OPEN: Partial<Assignment> = { source: "dot_xuat", qty: 5, accepted: 0, quality: 0, onTime: 0, status: "dang_thuc_hien" };
const MOVED: Partial<Assignment> = { status: "chuyen_giao", accepted: 10, quality: 10, onTime: 10 };
const HEAVY: Partial<Assignment> = { w: 8, qty: 1, accepted: 0, quality: 0, onTime: 0, status: "dang_thuc_hien" };

/**
 * Bộ dữ liệu kiểm thử bộ máy tính điểm. Mỗi tình huống có giá trị mong đợi lấy từ nghị định hoặc quy chế minh họa;
 * dùng chung cho kiểm thử tự động và màn hình "Bộ dữ liệu kiểm thử".
 */
export const CASES: Case[] = [
  { id: "CT-01", group: "Công thức", name: "Công chức: (a + b + c) / 3 × 70 với 100% – 90% – 80%", basis: "NĐ 335 – khoản 1 Điều 16", type: "bat_buoc", expected: 63, actual: (db) => taskScore([1, 0.9, 0.8], "cc", db.config) },
  { id: "CT-02", group: "Công thức", name: "Công chức quản lý: sáu thành phần chia 6, tiêu chí e đạt 50%", basis: "NĐ 335 – khoản 2 Điều 16", type: "bat_buoc", expected: 64.17, actual: (db) => taskScore([1, 1, 1, 1, 1, 0.5], "cc_ql", db.config) },
  { id: "CT-03", group: "Công thức", name: "Viên chức: trọng số 30 – 50 – 20 với 100% – 90% – 80%", basis: "Quy chế đơn vị (minh họa)", type: "don_vi", expected: 63.7, actual: (db) => taskScore([1, 0.9, 0.8], "vc", db.config) },
  { id: "CT-04", group: "Công thức", name: "Viên chức quản lý: trọng số 15 – 25 – 10 – 25 – 15 – 10, tiêu chí d đạt 50%", basis: "Quy chế đơn vị (minh họa)", type: "don_vi", expected: 61.25, actual: (db) => taskScore([1, 1, 1, 0.5, 1, 1], "vc_ql", db.config) },
  { id: "CT-05", group: "Công thức", name: "Tổng điểm tháng = điểm tiêu chí chung + điểm nhiệm vụ (đủ điểm thì bằng 100)", basis: "NĐ 335 – khoản 1 Điều 17", type: "bat_buoc", expected: 100, actual: (db) => computeScore([mkTask({})], ev(maxSelf(db, "cc")), person(db, "cc"), db.config).total, load: { fkey: "cc", general: 30, rows: [{}] } },
  { id: "CT-06", group: "Công thức", name: "Công chức quản lý: tiêu chí d nhập 80% được tính là 50% (chỉ có 100% hoặc 50%)", basis: "NĐ 335 – khoản 3 Điều 15", type: "bat_buoc", expected: 50, actual: (db) => computeScore([mkTask({})], ev(maxSelf(db, "cc"), { d: 80, e: 100, f: 100 }), person(db, "cc_ql"), db.config).d * 100 },

  { id: "QD-01", group: "Quy đổi", name: "10 sản phẩm hệ số 1 đã xong, 1 sản phẩm hệ số 8 chưa xong: a = 10/18", basis: "NĐ 335 – điểm a khoản 2 Điều 14", type: "bat_buoc", expected: 55.56, actual: (db) => pct(R([{}, HEAVY], "cc", db.config).a), load: { fkey: "cc", rows: [{}, HEAVY] } },
  { id: "QD-02", group: "Quy đổi", name: "Công nhận 12 trên 10 sản phẩm giao khi bật giới hạn: a = 100%", basis: "Quy chế đơn vị", type: "don_vi", expected: 100, actual: (db) => pct(R([{ accepted: 12, quality: 12, onTime: 12 }], "cc", db.config).a), load: { fkey: "cc", rows: [{ accepted: 12, quality: 12, onTime: 12 }] } },
  { id: "QD-03", group: "Quy đổi", name: "Công nhận 6 nhưng ghi đạt chất lượng 10: chất lượng chỉ tính 6/10", basis: "NĐ 335 – điểm b khoản 2 Điều 14", type: "bat_buoc", expected: 60, actual: (db) => pct(R([{ accepted: 6, quality: 10, onTime: 6 }], "cc", db.config).b), load: { fkey: "cc", rows: [{ accepted: 6, quality: 10, onTime: 6 }] } },

  { id: "PS-01", group: "Phát sinh", name: "Giao 10 xong 8, thêm việc đột xuất 2 đã xong: a = (8 + 2) / 10", basis: "NĐ 335 – điểm d khoản 1 Điều 18", type: "bat_buoc", expected: 100, actual: (db) => pct(R([BASE8, EXTRA_DONE], "cc", db.config).a), load: { fkey: "cc", rows: [BASE8, EXTRA_DONE] } },
  { id: "PS-02", group: "Phát sinh", name: "Việc đột xuất chưa xong không làm giảm điểm của nhiệm vụ giao ban đầu", basis: "NĐ 335 – điểm d khoản 1 Điều 18", type: "bat_buoc", expected: 100, actual: (db) => pct(R([{}, EXTRA_OPEN], "cc", db.config).a), load: { fkey: "cc", rows: [{}, EXTRA_OPEN] } },
  { id: "PS-03", group: "Phát sinh", name: "Nhiệm vụ đã chuyển giao: vẫn nằm trong tổng giao, không tính kết quả dù có ghi khối lượng", basis: "NĐ 335 – điểm d khoản 1 Điều 18", type: "bat_buoc", expected: 50, actual: (db) => pct(R([{}, MOVED], "cc", db.config).a), load: { fkey: "cc", rows: [{}, MOVED] } },
  { id: "PS-04", group: "Phát sinh", name: "Nhiệm vụ đã hủy hoặc còn chờ duyệt không tính vào tổng giao", basis: "Quy trình giao nhiệm vụ", type: "don_vi", expected: 10, actual: (db) => R([{}, { status: "huy_bo" }, { status: "cho_duyet" }], "cc", db.config).base, load: { fkey: "cc", rows: [{}, { status: "huy_bo" }, { status: "cho_duyet" }] } },
  { id: "PS-05", group: "Phát sinh", name: "Viên chức, quy chế tắt tính ngoài: việc đột xuất chưa xong vào tổng giao, a = 10/15", basis: "Quy chế đơn vị", type: "don_vi", expected: 66.67, actual: (db) => pct(R([{}, EXTRA_OPEN], "vc", with_(db.config, { extraOutside: { cc: true, vc: false } })).a) },

  { id: "TD-01", group: "Trừ điểm", name: "Công chức: 1 lần chưa đạt trừ 25% chất lượng, 2 lần chậm trừ 50% tiến độ", basis: "NĐ 335 – điểm b, c khoản 2 Điều 14", type: "bat_buoc", expected: "75 / 50", actual: (db) => { const r = R([{ fails: 1, lates: 2 }], "cc", db.config); return `${pct(r.b)} / ${pct(r.c)}`; }, load: { fkey: "cc", rows: [{ fails: 1, lates: 2 }] } },
  { id: "TD-02", group: "Trừ điểm", name: "Nguyên nhân khách quan được xác nhận: không trừ", basis: "NĐ 335 – điểm b, c khoản 2 Điều 14", type: "bat_buoc", expected: 100, actual: (db) => pct(R([{ fails: 2, objective: true }], "cc", db.config).b), load: { fkey: "cc", rows: [{ fails: 2, objective: true }] } },
  { id: "TD-03", group: "Trừ điểm", name: "5 lần chưa đạt: điểm chất lượng của sản phẩm về 0, không âm", basis: "NĐ 335 – điểm b khoản 2 Điều 14", type: "bat_buoc", expected: 0, actual: (db) => pct(R([{ fails: 5 }], "cc", db.config).b), load: { fkey: "cc", rows: [{ fails: 5 }] } },
  { id: "TD-04", group: "Trừ điểm", name: "Chỉ trừ trên sản phẩm bị đánh giá chưa đạt, sản phẩm khác giữ nguyên", basis: "NĐ 335 – điểm b khoản 2 Điều 14", type: "bat_buoc", expected: 87.5, actual: (db) => pct(R([{ fails: 1 }, {}], "cc", db.config).b), load: { fkey: "cc", rows: [{ fails: 1 }, {}] } },
  { id: "TD-05", group: "Trừ điểm", name: "Viên chức: không trừ khi quy chế đơn vị chưa bật; bật thì trừ theo mức quy chế", basis: "Quy chế đơn vị", type: "don_vi", expected: "100 / 75", actual: (db) => `${pct(R([{ fails: 1 }], "vc", db.config).b)} / ${pct(R([{ fails: 1 }], "vc", with_(db.config, { penalty: { cc: true, vc: true } })).b)}` },
  { id: "TD-06", group: "Trừ điểm", name: "Cấu hình tắt trừ điểm hoặc đổi mức thành 10%: công chức vẫn bị trừ 25%", basis: "NĐ 335 – khoản 2 Điều 14", type: "bat_buoc", expected: 75, actual: (db) => pct(R([{ fails: 1 }], "cc", with_(db.config, { penalty: { cc: false, vc: false }, penaltyRate: 10 })).b) },

  { id: "TS-01", group: "Trọng số", name: "Sửa trọng số công chức trong cấu hình thành 80 – 10 – 10: công thức không đổi", basis: "NĐ 335 – khoản 1 Điều 16", type: "bat_buoc", expected: 63, actual: (db) => taskScore([1, 0.9, 0.8], "cc", with_(db.config, { weights: { ...db.config.weights, cc: [80, 10, 10, 0, 0, 0] } })) },
  { id: "TS-02", group: "Trọng số", name: "Trọng số viên chức tổng 120%: điểm nhiệm vụ không vượt 70", basis: "NĐ 233 – khoản 1 Điều 11", type: "bat_buoc", expected: 70, actual: (db) => taskScore([1, 1, 1], "vc", with_(db.config, { weights: { ...db.config.weights, vc: [40, 60, 20, 0, 0, 0] } })) },
  { id: "TS-03", group: "Trọng số", name: "Trọng số viên chức tổng 120%: bộ rà soát cấu hình báo lỗi", basis: "Quy chế đơn vị", type: "don_vi", expected: "Phát hiện", actual: (db) => found(configIssues(with_(db.config, { weights: { ...db.config.weights, vc: [40, 60, 20, 0, 0, 0] } })).filter((x) => x.group === "Trọng số").length) },
  { id: "TS-04", group: "Trọng số", name: "Cấu hình minh họa mặc định không có lỗi", basis: "Quy chế đơn vị", type: "don_vi", expected: "Không phát hiện", actual: (db) => found(configIssues(db.config).length) },

  { id: "GH-01", group: "Giới hạn điểm", name: "Chấm mỗi tiêu chí chung vượt mức tối đa 5 điểm: tổng vẫn là 30", basis: "NĐ 335 – khoản 2 Điều 12", type: "bat_buoc", expected: 30, actual: (db) => computeScore([mkTask({})], ev(maxSelf(db, "cc").map((x) => x + 5)), person(db, "cc"), db.config).general },
  { id: "GH-02", group: "Giới hạn điểm", name: "Điểm tiêu chí chung âm được tính là 0", basis: "NĐ 335 – khoản 2 Điều 12", type: "bat_buoc", expected: 0, actual: (db) => computeScore([mkTask({})], ev(maxSelf(db, "cc").map(() => -3)), person(db, "cc"), db.config).general },
  { id: "GH-03", group: "Giới hạn điểm", name: "Tắt giới hạn, hoàn thành 150% cộng việc đột xuất: điểm nhiệm vụ dừng ở 70, tổng ở 100", basis: "NĐ 335 – khoản 3 Điều 12", type: "bat_buoc", expected: "70 / 100", actual: (db) => { const s = computeScore([mkTask({ accepted: 15, quality: 15, onTime: 15 }), mkTask(EXTRA_DONE, 1)], ev(maxSelf(db, "cc")), person(db, "cc"), with_(db.config, { capRatio: false })); return `${s.task} / ${s.total}`; } },
  { id: "GH-04", group: "Giới hạn điểm", name: "Khung điểm: 89,99 là hoàn thành tốt; 90 mới tương ứng xuất sắc; 49,99 là không hoàn thành", basis: "NĐ 335 – Điều 20 · NĐ 233 – Điều 12", type: "bat_buoc", expected: "tot / xs / kht", actual: () => `${bandOf(89.99)} / ${bandOf(90)} / ${bandOf(49.99)}` },

  { id: "TR-01", group: "Trùng nhiệm vụ", name: "Một bản ghi nhiệm vụ xuất hiện hai lần trong danh sách: chỉ tính một lần", basis: "NĐ 335 – điểm a khoản 1 Điều 13", type: "bat_buoc", expected: 10, actual: (db) => { const t = mkTask({}); return ratios([t, t], "cc", db.config).base; } },
  { id: "TR-02", group: "Trùng nhiệm vụ", name: "Cùng cán bộ, cùng mục danh mục, cùng tháng, cùng hạn: báo nghi giao trùng", basis: "NĐ 335 – điểm a khoản 1 Điều 13", type: "bat_buoc", expected: 1, actual: () => findDuplicates([mkTask({ id: "a", tplId: "X", due: "2026-01-20" }), mkTask({ id: "b", tplId: "X", due: "2026-01-20" }), mkTask({ id: "c", tplId: "X", due: "2026-01-25" })]).length },
  { id: "TR-03", group: "Trùng nhiệm vụ", name: "Quý là trung bình 3 tháng (80, 90, 85), không cộng dồn điểm tháng", basis: "NĐ 335 – khoản 3 Điều 17", type: "bat_buoc", expected: 85, actual: () => meanScores([80, 90, 85]) ?? 0 },

  { id: "TH-01", group: "Tổng hợp kỳ", name: "Điểm năm là trung bình cộng 12 tháng", basis: "NĐ 335 – khoản 3 Điều 17", type: "bat_buoc", expected: 87.5, actual: () => meanScores([90, 85, 90, 85, 90, 85, 90, 85, 90, 85, 90, 85]) ?? 0 },
  { id: "TH-02", group: "Tổng hợp kỳ", name: "Nghỉ thai sản 4 tháng: trung bình của 8 tháng làm việc thực tế", basis: "NĐ 335 – khoản 2 Điều 11", type: "bat_buoc", expected: 88, actual: () => meanScores([88, 90, 86, 88, 90, 86, 88, 88]) ?? 0 },
  { id: "TH-03", group: "Tổng hợp kỳ", name: "Tháng đã khóa giữ nguyên điểm đã chốt khi quy chế thay đổi sau đó", basis: "Quy chế đơn vị", type: "don_vi", expected: "Giữ nguyên", actual: (db) => { const e = db.evals.find((x) => x.frozen && db.staff.find((s) => s.id === x.staffId)?.kind === "vc"); if (!e) return "Không có dữ liệu"; const k = `${e.staffId}-${e.month}`; const before = buildIx(db).metrics.get(k)?.total; const after = buildIx({ ...db, config: with_(db.config, { weights: { ...db.config.weights, vc: [60, 20, 20, 0, 0, 0], vc_ql: [60, 20, 20, 0, 0, 0] } }) }).metrics.get(k)?.total; return before === after ? "Giữ nguyên" : "Bị thay đổi"; } },

  { id: "DB-01", group: "Trường hợp đặc biệt", name: "Công tác 4 tháng trong năm: không xếp loại dù đạt 95 điểm", basis: "NĐ 335 – khoản 1 Điều 11 · NĐ 233 – khoản 1 Điều 14", type: "bat_buoc", expected: "Không xếp loại", actual: () => rankName(rankByRules({ avg: 95, monthsWorked: 4, leave: false, discipline: false, isHead: false, orgRank: null }).rank) },
  { id: "DB-02", group: "Trường hợp đặc biệt", name: "Nghỉ thai sản, làm việc thực tế 5 tháng, đạt 82 điểm: xếp loại theo thời gian thực tế", basis: "NĐ 335 – khoản 2 Điều 11 · NĐ 233 – khoản 2 Điều 14", type: "bat_buoc", expected: "Hoàn thành tốt", actual: () => rankName(rankByRules({ avg: 82, monthsWorked: 5, leave: true, discipline: false, isHead: false, orgRank: null }).rank) },
  { id: "DB-03", group: "Trường hợp đặc biệt", name: "Bị kỷ luật trong năm: không hoàn thành nhiệm vụ dù đạt 95 điểm", basis: "NĐ 335 – khoản 3 Điều 11 · NĐ 233 – khoản 3 Điều 14", type: "bat_buoc", expected: "Không hoàn thành", actual: () => rankName(rankByRules({ avg: 95, monthsWorked: 12, leave: false, discipline: true, isHead: false, orgRank: null }).rank) },
  { id: "DB-04", group: "Trường hợp đặc biệt", name: "Người đứng đầu đạt 93 điểm, tổ chức xếp loại hoàn thành tốt: không cao hơn tổ chức", basis: "NĐ 335 – khoản 6 Điều 20 · NĐ 233 – khoản 7 Điều 12", type: "bat_buoc", expected: "Hoàn thành tốt", actual: () => rankName(rankByRules({ avg: 93, monthsWorked: 12, leave: false, discipline: false, isHead: true, orgRank: "tot" }).rank) },

  { id: "XS-01", group: "Tỷ lệ xuất sắc", name: "14 người đạt hoàn thành tốt trở lên × 20%: tối đa 2 xuất sắc (làm tròn xuống)", basis: "NĐ 335 – điểm a khoản 5 Điều 20", type: "bat_buoc", expected: 2, actual: () => excellentCap(14, 20) },
  { id: "XS-02", group: "Tỷ lệ xuất sắc", name: "Nhóm 4 người × 20%: chưa đủ để có suất xuất sắc", basis: "NĐ 335 – điểm a khoản 5 Điều 20", type: "bat_buoc", expected: 0, actual: () => excellentCap(4, 20) },
  { id: "XS-03", group: "Tỷ lệ xuất sắc", name: "Cấu hình tỷ lệ 40% / 60%: hệ thống chỉ áp dụng 20% / 25%", basis: "NĐ 335 – khoản 5 Điều 20", type: "bat_buoc", expected: "20 / 25", actual: (db) => { const c = with_(db.config, { rateNormal: 40, rateSpecial: 60 }); return `${capRate(c, "335", false, null)} / ${capRate(c, "335", true, null)}`; } },
  { id: "XS-04", group: "Tỷ lệ xuất sắc", name: "Viên chức: 25% chỉ khi đơn vị được công nhận xuất sắc (đơn vị hoàn thành tốt thì vẫn 20%)", basis: "NĐ 233 – điểm b khoản 6 Điều 12", type: "bat_buoc", expected: "20 / 25", actual: (db) => `${capRate(db.config, "233", true, "tot")} / ${capRate(db.config, "233", true, "xs")}` },
  { id: "XS-05", group: "Tỷ lệ xuất sắc", name: "Đơn vị có dưới 05 đơn vị sự nghiệp trực thuộc: tối đa 01 đơn vị xuất sắc", basis: "NĐ 233 – điểm c khoản 7 Điều 7", type: "bat_buoc", expected: 1, actual: () => orgExcellentCap(3, 4, "233", 20) },

  { id: "TC-01", group: "Tổ chức", name: "Điểm tổ chức: tiêu chí chung nhập 35 chỉ tính 30, nhiệm vụ nhập 75 chỉ tính 70", basis: "NĐ 335 – Điều 6, 7 · NĐ 233 – Điều 5, 6", type: "bat_buoc", expected: 100, actual: () => orgScore([15, 10, 10], [40, 35]).total },
  { id: "TC-02", group: "Tổ chức", name: "Tổ chức 92 điểm nhưng chỉ 20% nhiệm vụ vượt mức: chưa đủ điều kiện xuất sắc", basis: "NĐ 335 – khoản 1 Điều 8 · NĐ 233 – khoản 1, 5 Điều 7", type: "bat_buoc", expected: "Hoàn thành tốt", actual: () => rankName(orgRank({ total: 92, donePct: 100, latePct: 0, overPct: 20, subFail: false, fixed: true, misconduct: false }).rank) },
  { id: "TC-03", group: "Tổ chức", name: "Tổ chức 75 điểm nhưng chỉ hoàn thành 65% nhiệm vụ kế hoạch: không hoàn thành nhiệm vụ", basis: "NĐ 335 – điểm b khoản 4 Điều 8 · NĐ 233 – điểm b khoản 4 Điều 7", type: "bat_buoc", expected: "Không hoàn thành", actual: () => rankName(orgRank({ total: 75, donePct: 65, latePct: 0, overPct: 0, subFail: false, fixed: true, misconduct: false }).rank) },

  { id: "TQ-01", group: "Thẩm quyền", name: "Quản trị hệ thống không có quyền xác nhận, đánh giá, quyết định, công bố", basis: "NĐ 335 – Điều 10 · NĐ 233 – Điều 13", type: "bat_buoc", expected: 0, actual: (db) => db.config.perms.qt_he_thong.filter((a) => ["confirm", "evaluate", "decide", "publish"].includes(a)).length },
  { id: "TQ-02", group: "Thẩm quyền", name: "Bộ phận tổ chức cán bộ chỉ đề xuất, không có quyền quyết định mức xếp loại", basis: "NĐ 335 – khoản 2 Điều 10 · NĐ 233 – khoản 3 Điều 13", type: "bat_buoc", expected: "Đề xuất: có / Quyết định: không", actual: (db) => `Đề xuất: ${db.config.perms.tccb.includes("propose") ? "có" : "không"} / Quyết định: ${db.config.perms.tccb.includes("decide") ? "có" : "không"}` },
  { id: "TQ-03", group: "Thẩm quyền", name: "Cấp nhầm quyền quyết định xếp loại cho quản trị hệ thống: bộ rà soát báo lỗi", basis: "NĐ 335 – Điều 10", type: "bat_buoc", expected: "Phát hiện", actual: (db) => found(configIssues(with_(db.config, { perms: { ...db.config.perms, qt_he_thong: [...db.config.perms.qt_he_thong, "decide"] } })).filter((x) => x.group === "Thẩm quyền").length) },
  { id: "TQ-04", group: "Thẩm quyền", name: "Chỉ người quản lý trực tiếp được đánh giá; không tự đánh giá; người khác không được đánh giá", basis: "NĐ 335 – khoản 1 Điều 10 · NĐ 233 – khoản 2 Điều 13", type: "bat_buoc", expected: "có / không / không", actual: (db) => { const s = db.staff.find((x) => x.managerId && x.managerId !== x.id); if (!s) return "Không có dữ liệu"; const other = db.staff.find((x) => x.id !== s.id && x.id !== s.managerId); const t = (b: boolean) => (b ? "có" : "không"); return `${t(canEvaluate(db, s.managerId ?? "", s))} / ${t(canEvaluate(db, s.id, s))} / ${t(canEvaluate(db, other?.id, s))}`; } },
  { id: "TQ-05", group: "Thẩm quyền", name: "Quyết định mức xuất sắc cho người có điểm năm dưới 90: bị từ chối", basis: "NĐ 335 – khoản 1 Điều 20 · NĐ 233 – khoản 1 Điều 12", type: "bat_buoc", expected: "Từ chối", actual: (db) => { const ix = buildIx(db); const s = db.staff.find((x) => { const v = yearAvg(ix, x.id); return v != null && v < 90 && x.monthsWorked >= 6 && !x.discipline; }); return s && rankViolations(db, ix, s, "xs").length ? "Từ chối" : "Cho phép"; } },
];

function rankName(r: ReturnType<typeof rankByRules>["rank"]): string { return r ? RANK[r].short : "Không xếp loại"; }
const same = (a: string | number, b: string | number) => (typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < 0.005 : a === b);
export function runCase(c: Case, db: Db): { actual: string | number; ok: boolean } {
  try { const actual = c.actual(db); return { actual, ok: same(actual, c.expected) }; }
  catch (e) { return { actual: e instanceof Error ? `Lỗi: ${e.message}` : "Lỗi", ok: false }; }
}
