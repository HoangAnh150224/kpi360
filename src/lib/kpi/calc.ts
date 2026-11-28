import type { Assignment, AStatus, Config, Criterion, Db, Decree, EvalStatus, Evaluation, FKey, Kind, RankKey, Score, Staff } from "./types";
import { DEMO_TODAY, round2 } from "./format";

/** Trạng thái nhiệm vụ được tính vào khối lượng giao của kỳ. */
export const COUNTED: AStatus[] = ["da_giao", "dang_thuc_hien", "cho_xac_nhan", "yeu_cau_bo_sung", "hoan_thanh", "chuyen_giao"];
export const ACTIVE: AStatus[] = ["da_giao", "dang_thuc_hien", "yeu_cau_bo_sung"];

export function isCounted(x: Assignment): boolean { return COUNTED.includes(x.status); }
export function isOverdue(x: Assignment, today = DEMO_TODAY): boolean {
  if (ACTIVE.includes(x.status)) return x.due < today;
  if ((x.status === "hoan_thanh" || x.status === "cho_xac_nhan") && x.doneAt) return x.doneAt.slice(0, 10) > x.due;
  return false;
}
export function isDueSoon(x: Assignment, today = DEMO_TODAY): boolean {
  if (!ACTIVE.includes(x.status)) return false;
  const d = (Date.parse(x.due) - Date.parse(today)) / 86400000;
  return d >= 0 && d <= 5;
}

/**
 * Giá trị bắt buộc theo NĐ 335/2025/NĐ-CP và NĐ 233/2026/NĐ-CP.
 * Bộ máy tính điểm luôn dùng các giá trị này, không lấy từ cấu hình của đơn vị.
 */
export const LEGAL = {
  general: 30, task: 70, minMonths: 6,
  bands: [{ key: "xs", min: 90 }, { key: "tot", min: 70 }, { key: "ht", min: 50 }, { key: "kht", min: 0 }] as { key: RankKey; min: number }[],
  ccPenalty: 25, rateNormal: 20, rateSpecial: 25, maxComplexity: 5,
  weights: { cc: [100 / 3, 100 / 3, 100 / 3, 0, 0, 0], cc_ql: [100 / 6, 100 / 6, 100 / 6, 100 / 6, 100 / 6, 100 / 6] } as Record<"cc" | "cc_ql", number[]>,
};

const RANK_ORDER: RankKey[] = ["xs", "tot", "ht", "kht"];
/** Mức thấp hơn trong hai mức xếp loại. */
export const worse = (a: RankKey, b: RankKey): RankKey => (RANK_ORDER.indexOf(a) > RANK_ORDER.indexOf(b) ? a : b);
/** a cao hơn b. */
export const better = (a: RankKey, b: RankKey): boolean => RANK_ORDER.indexOf(a) < RANK_ORDER.indexOf(b);

/** Nhiệm vụ đột xuất, phát sinh ngoài kế hoạch hoặc nhận thêm từ người khác. */
export function isExtra(x: Assignment): boolean { return x.source === "dot_xuat"; }
/** Nhiệm vụ đột xuất tính ngoài tổng giao ban đầu: bắt buộc với công chức (điểm d khoản 1 Điều 18 NĐ 335), viên chức theo quy chế đơn vị. */
export function extraOutside(kind: Kind, cfg: Config): boolean { return kind === "cc" || cfg.extraOutside?.vc !== false; }
/** Cơ chế trừ điểm mỗi lần chưa đạt/chậm: bắt buộc 25% với công chức (khoản 2 Điều 14 NĐ 335), viên chức theo quy chế đơn vị. */
export function penaltyOf(kind: Kind, cfg: Config): { on: boolean; rate: number } {
  return kind === "cc" ? { on: true, rate: LEGAL.ccPenalty } : { on: cfg.penalty.vc, rate: Math.max(0, Math.min(100, cfg.penaltyRate)) };
}

export interface Row {
  counted: boolean; extra: boolean; moved: boolean;
  /** Khối lượng giao đã quy đổi; den là phần tính vào tổng giao ban đầu (mẫu số). */
  given: number; den: number; acc: number; ql: number; ot: number;
  penQ: number; penT: number; notes: string[];
}
const pos = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

/** Quy đổi một nhiệm vụ về đơn vị sản phẩm/công việc chuẩn và áp dụng quy tắc trừ điểm của riêng sản phẩm đó. */
export function rowCalc(x: Assignment, kind: Kind, cfg: Config): Row {
  if (!isCounted(x)) return { counted: false, extra: false, moved: false, given: 0, den: 0, acc: 0, ql: 0, ot: 0, penQ: 0, penT: 0, notes: ["Không tính: nhiệm vụ chưa được giao chính thức, tạm dừng hoặc đã hủy"] };
  const notes: string[] = [];
  const w = pos(x.w), qty = pos(x.qty);
  const given = qty * w;
  const extra = isExtra(x) && extraOutside(kind, cfg);
  const moved = x.status === "chuyen_giao";
  if (extra) notes.push("Đột xuất, phát sinh: tính ngoài tổng giao ban đầu, kết quả được cộng thêm");
  if (moved) notes.push("Đã chuyển giao: vẫn tính trong tổng giao, không tính kết quả hoàn thành");
  let accQ = moved ? 0 : pos(x.accepted);
  if (cfg.capRatio && accQ > qty) { accQ = qty; notes.push("Khối lượng công nhận vượt khối lượng giao: chỉ tính bằng khối lượng giao"); }
  const qlQ = moved ? 0 : Math.min(pos(x.quality), accQ);
  const otQ = moved ? 0 : Math.min(pos(x.onTime), accQ);
  if (!moved && (pos(x.quality) > accQ || pos(x.onTime) > accQ)) notes.push("Số đạt chất lượng/đúng tiến độ không được lớn hơn số được công nhận");
  const p = penaltyOf(kind, cfg);
  const fails = pos(x.fails), lates = pos(x.lates);
  let penQ = 0, penT = 0;
  if (fails + lates > 0) {
    if (x.objective) notes.push("Nguyên nhân khách quan được xác nhận: không trừ điểm");
    else if (!p.on) notes.push("Quy chế đơn vị không áp dụng cơ chế trừ điểm");
    else {
      penQ = Math.min(1, (p.rate / 100) * fails); penT = Math.min(1, (p.rate / 100) * lates);
      if (fails) notes.push(`${fails} lần chưa đạt: trừ ${Math.round(penQ * 100)}% điểm chất lượng của sản phẩm này`);
      if (lates) notes.push(`${lates} lần chậm: trừ ${Math.round(penT * 100)}% điểm tiến độ của sản phẩm này`);
    }
  }
  return { counted: true, extra, moved, given, den: extra ? 0 : given, acc: accQ * w, ql: qlQ * w * (1 - penQ), ot: otQ * w * (1 - penT), penQ, penT, notes };
}

/** q: toàn bộ khối lượng giao đã quy đổi (kể cả đột xuất); base: tổng giao ban đầu dùng làm mẫu số. */
export interface Ratios { a: number; b: number; c: number; q: number; doneQ: number; base: number; extraQ: number }

/**
 * Tỷ lệ số lượng (a), chất lượng (b), tiến độ (c) trên khối lượng giao ban đầu đã quy đổi.
 * Một bản ghi nhiệm vụ chỉ được tính một lần dù xuất hiện lặp trong danh sách.
 */
export function ratios(list: Assignment[], kind: Kind, cfg: Config): Ratios {
  let q = 0, base = 0, extraQ = 0, acc = 0, ql = 0, ot = 0;
  const seen = new Set<string>();
  for (const x of list) {
    if (seen.has(x.id)) continue;
    seen.add(x.id);
    const r = rowCalc(x, kind, cfg);
    if (!r.counted) continue;
    q += r.given; base += r.den; if (r.extra) extraQ += r.given;
    acc += r.acc; ql += r.ql; ot += r.ot;
  }
  // Kỳ chỉ có nhiệm vụ đột xuất: lấy chính khối lượng đột xuất làm tổng giao (quy ước của đơn vị).
  const den = base > 0 ? base : extraQ;
  if (den === 0) return { a: 0, b: 0, c: 0, q: 0, doneQ: 0, base: 0, extraQ: 0 };
  const lim = (v: number) => (cfg.capRatio ? Math.min(1, v) : v);
  return { a: lim(acc / den), b: lim(ql / den), c: lim(ot / den), q, doneQ: acc, base: den, extraQ };
}

export function formulaKey(kind: Kind, isManager: boolean): FKey {
  return kind === "cc" ? (isManager ? "cc_ql" : "cc") : isManager ? "vc_ql" : "vc";
}
/** Trọng số áp dụng: công chức cố định theo Điều 16 NĐ 335; viên chức theo quy chế đơn vị, tự chuẩn hóa về tổng 100%. */
export function weightsOf(key: FKey, cfg: Config): number[] {
  if (key === "cc" || key === "cc_ql") return LEGAL.weights[key];
  const n = key === "vc" ? 3 : 6;
  const w = cfg.weights[key].map((x, i) => (i < n ? pos(x) : 0));
  const s = w.reduce((a, b) => a + b, 0);
  return s > 0 ? w.map((x) => (x * 100) / s) : w;
}
/** Tỷ lệ tiêu chí quản lý: công chức chỉ nhận 100% hoặc 50% (khoản 3 Điều 15 NĐ 335); viên chức theo quy chế đơn vị. */
export function mgmtRatio(pct: number, kind: Kind): number {
  if (kind === "cc") return pct >= 100 ? 1 : 0.5;
  return Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0)) / 100;
}

/** Điểm kết quả nhiệm vụ = 70 × Σ(trọng số% × tỷ lệ), không vượt 70 và không âm. */
export function taskScore(v: number[], key: FKey, cfg: Config): number {
  const w = weightsOf(key, cfg);
  let s = 0;
  for (let i = 0; i < w.length; i++) s += (w[i] ?? 0) * pos(v[i] ?? 0);
  return Math.min(LEGAL.task, round2((LEGAL.task * s) / 100));
}

/** Mức tương ứng theo điểm: 90 / 70 / 50, cố định theo nghị định (không lấy từ cấu hình). */
export function bandOf(total: number, _cfg?: Config): RankKey {
  for (const b of LEGAL.bands) if (total >= b.min) return b.key;
  return "kht";
}

/** Tỷ lệ xuất sắc áp dụng: không quá 20%; tối đa 25% khi được cấp có thẩm quyền cho phép (viên chức: đơn vị phải được công nhận xuất sắc). */
export function capRate(cfg: Config, decree: Decree, special: boolean, orgRank: RankKey | null): number {
  const normal = Math.min(pos(cfg.rateNormal), LEGAL.rateNormal);
  if (!special || (decree === "233" && orgRank !== "xs")) return normal;
  return Math.max(normal, Math.min(pos(cfg.rateSpecial), LEGAL.rateSpecial));
}
/** Số lượng tối đa được xếp loại xuất sắc trên số người đạt mức hoàn thành tốt trở lên. */
export function excellentCap(nGood: number, ratePct: number): number {
  return Math.floor((pos(nGood) * Math.min(pos(ratePct), LEGAL.rateSpecial)) / 100);
}
/** Hạn mức xuất sắc của tổ chức cùng cấp; đơn vị sự nghiệp có dưới 05 đơn vị trực thuộc thì tối đa 01 (điểm c khoản 7 Điều 7 NĐ 233). */
export function orgExcellentCap(nGood: number, nSiblings: number, decree: Decree, ratePct: number): number {
  return decree === "233" && nSiblings < 5 ? 1 : excellentCap(nGood, ratePct);
}

/** Điểm tổ chức: tiêu chí chung tối đa 30, kết quả nhiệm vụ tối đa 70; không lấy từ trung bình điểm cá nhân. */
export function orgScore(general: number[], task: number[]): { general: number; task: number; total: number } {
  const g = Math.min(LEGAL.general, round2(general.reduce((s, x) => s + pos(x), 0)));
  const t = Math.min(LEGAL.task, round2(task.reduce((s, x) => s + pos(x), 0)));
  return { general: g, task: t, total: round2(g + t) };
}
export interface OrgCase { total: number; donePct: number; latePct: number; overPct: number; subFail: boolean; fixed: boolean; misconduct: boolean }
/** Mức xếp loại tổ chức theo điểm và điều kiện kèm theo (Điều 8 NĐ 335, Điều 7 NĐ 233). rank = null: cấp có thẩm quyền xem xét quyết định. */
export function orgRank(c: OrgCase): { band: RankKey; rank: RankKey | null; notes: string[] } {
  const band = bandOf(c.total);
  const notes: string[] = [];
  if (c.misconduct) return { band, rank: "kht", notes: ["Bị kết luận có sai phạm trong công tác cán bộ, mất đoàn kết nội bộ: không hoàn thành nhiệm vụ"] };
  if (c.donePct < 70) return { band, rank: "kht", notes: ["Hoàn thành dưới 70% nhiệm vụ theo chương trình, kế hoạch: không hoàn thành nhiệm vụ (trừ lý do bất khả kháng do cấp có thẩm quyền xem xét)"] };
  if (band === "kht") return { band, rank: "kht", notes: ["Tổng điểm dưới 50"] };
  const full = c.donePct >= 100;
  const ok: Record<RankKey, boolean> = {
    xs: full && c.latePct <= 0 && c.overPct >= 30 && !c.subFail && c.fixed,
    tot: full && c.latePct <= 0, ht: full && c.latePct <= 20, kht: true,
  };
  if (ok[band]) return { band, rank: band, notes: ["Đạt đồng thời khung điểm và các điều kiện của mức xếp loại"] };
  if (band === "xs") {
    if (c.overPct < 30) notes.push("Chưa đủ 30% nhiệm vụ hoàn thành vượt mức yêu cầu");
    if (c.subFail) notes.push("Có đơn vị cấp dưới trực tiếp/đơn vị cấu thành không hoàn thành nhiệm vụ");
    if (!c.fixed) notes.push("Chưa khắc phục toàn bộ hạn chế, khuyết điểm đã được chỉ ra");
  }
  if (!full) notes.push("Chưa hoàn thành 100% nhiệm vụ được giao");
  if (c.latePct > 0) notes.push(`Có ${c.latePct}% nhiệm vụ chưa bảo đảm tiến độ`);
  const lower = RANK_ORDER.slice(RANK_ORDER.indexOf(band) + 1).find((k) => k !== "kht" && ok[k]) ?? null;
  notes.push(lower ? "Đạt khung điểm nhưng không đủ điều kiện: gợi ý mức thấp hơn liền kề đủ điều kiện" : "Đạt khung điểm nhưng không đủ điều kiện của mức nào: cấp có thẩm quyền xem xét quyết định");
  return { band, rank: lower, notes };
}

export interface RankCase { avg: number | null; monthsWorked: number; leave: boolean; discipline: boolean; isHead: boolean; orgRank: RankKey | null }
/** Mức xếp loại cao nhất được phép sau khi áp dụng các trường hợp đặc biệt (chưa xét tỷ lệ xuất sắc). */
export function rankByRules(c: RankCase): { band: RankKey | null; rank: RankKey | null; notes: string[] } {
  const notes: string[] = [];
  if (c.avg == null) return { band: null, rank: null, notes: ["Chưa có điểm theo dõi, đánh giá"] };
  const band = bandOf(c.avg);
  if (c.monthsWorked < LEGAL.minMonths && !c.leave) return { band, rank: null, notes: ["Thời gian công tác trong năm chưa đủ 06 tháng: không xếp loại chất lượng"] };
  if (c.leave) notes.push("Nghỉ ốm, thai sản hoặc nghỉ không lương theo quy định: xếp loại theo thời gian làm việc thực tế");
  let rank = band;
  if (c.discipline) { rank = "kht"; notes.push("Bị xử lý kỷ luật trong năm đánh giá: xếp loại không hoàn thành nhiệm vụ"); }
  if (c.isHead && c.orgRank && better(rank, c.orgRank)) { rank = c.orgRank; notes.push("Người đứng đầu: không cao hơn mức xếp loại của tổ chức, đơn vị"); }
  if (rank === "xs") notes.push("Đạt từ 90 điểm chưa mặc nhiên là xuất sắc: còn phải trong tỷ lệ cho phép");
  return { band, rank, notes };
}

/** Trung bình cộng điểm các tháng (quý: 3 tháng, 6 tháng, năm: 12 tháng hoặc số tháng làm việc thực tế) – không cộng dồn. */
export function meanScores(list: number[]): number | null {
  return list.length ? round2(list.reduce((s, v) => s + v, 0) / list.length) : null;
}

/** Điểm tiêu chí chung: mỗi tiêu chí không âm, không vượt điểm tối đa của tiêu chí; tổng không vượt 30. */
export function generalScore(arr: number[] | null | undefined, crits?: Criterion[]): number {
  if (!arr) return 0;
  let s = 0;
  arr.forEach((x, i) => { const max = crits ? crits[i]?.max ?? 0 : LEGAL.general; s += Math.min(pos(x), max); });
  return Math.min(LEGAL.general, round2(s));
}
export function generalOf(e: Evaluation | undefined, crits?: Criterion[]): number {
  return generalScore(e?.mgr ?? e?.self, crits);
}

export function computeScore(list: Assignment[], e: Evaluation | undefined, s: Staff, cfg: Config): Score {
  const r = ratios(list, s.kind, cfg);
  const m = e?.mgmt ?? { d: 100, e: 100, f: 100 };
  const v = [r.a, r.b, r.c, mgmtRatio(m.d, s.kind), mgmtRatio(m.e, s.kind), mgmtRatio(m.f, s.kind)];
  const general = generalOf(e, cfg.criteria[s.kind === "cc" ? "335" : "233"]);
  const task = taskScore(v, formulaKey(s.kind, s.isManager), cfg);
  const r4 = (x: number) => Math.round(x * 10000) / 10000;
  return { a: r4(r.a), b: r4(r.b), c: r4(r.c), d: v[3] ?? 1, e: v[4] ?? 1, f: v[5] ?? 1, general, task, total: Math.min(100, round2(general + task)) };
}

export interface Bin { lo: number; hi: number; label: string; n: number }
/** Vị trí khoảng điểm: 0 là dưới 50, sau đó mỗi khoảng 5 điểm (50–55 ... 95–100). */
export function binIndex(total: number): number {
  return total < 50 ? 0 : Math.min(10, 1 + Math.floor((total - 50) / 5));
}
/** Phân bố điểm theo khoảng; tổng số của các khoảng luôn bằng số điểm đầu vào. */
export function scoreBins(totals: number[]): Bin[] {
  const bins: Bin[] = [{ lo: 0, hi: 50, label: "<50", n: 0 }];
  for (let lo = 50; lo < 100; lo += 5) bins.push({ lo, hi: lo + 5, label: `${lo}–${lo + 5}`, n: 0 });
  for (const t of totals) { const b = bins[binIndex(t)]; if (b) b.n++; }
  return bins;
}

export interface MScore extends Score {
  n: number; nDone: number; nOverdue: number; q: number; doneQ: number;
  status: EvalStatus; provisional: boolean; has: boolean;
}

export interface Ix {
  staff: Map<string, Staff>;
  byStaffMonth: Map<string, Assignment[]>;
  evals: Map<string, Evaluation>;
  metrics: Map<string, MScore>;
}

let cache: { a: unknown; e: unknown; c: unknown; s: unknown; ix: Ix } | null = null;

/** Bảng điểm staff × tháng, tổng hợp từ nhiệm vụ và phiếu đánh giá. Kỳ đã khóa dùng điểm đã chốt. */
export function buildIx(db: Db): Ix {
  if (cache && cache.a === db.assignments && cache.e === db.evals && cache.c === db.config && cache.s === db.staff) return cache.ix;
  const staff = new Map(db.staff.map((s) => [s.id, s]));
  const byStaffMonth = new Map<string, Assignment[]>();
  for (const x of db.assignments) {
    const k = `${x.staffId}-${x.month}`;
    const arr = byStaffMonth.get(k);
    if (arr) arr.push(x); else byStaffMonth.set(k, [x]);
  }
  const evals = new Map(db.evals.map((e) => [e.id, e]));
  const metrics = new Map<string, MScore>();
  for (const s of db.staff) {
    for (let m = 1; m <= 12; m++) {
      const k = `${s.id}-${m}`;
      const list = byStaffMonth.get(k) ?? [];
      const e = evals.get(k);
      const counted = list.filter(isCounted);
      const live = computeScore(list, e, s, db.config);
      const sc = e?.frozen ?? live;
      const r = ratios(list, s.kind, db.config);
      const status: EvalStatus = e?.status ?? "chua";
      metrics.set(k, {
        ...sc, n: counted.length, nDone: counted.filter((x) => x.status === "hoan_thanh").length,
        nOverdue: counted.filter((x) => isOverdue(x)).length, q: r.q, doneQ: r.doneQ, status,
        provisional: status === "chua" || status === "nhap", has: counted.length > 0 || !!e,
      });
    }
  }
  const ix = { staff, byStaffMonth, evals, metrics };
  cache = { a: db.assignments, e: db.evals, c: db.config, s: db.staff, ix };
  return ix;
}

export interface PScore {
  total: number | null; general: number | null; task: number | null;
  a: number | null; b: number | null; c: number | null;
  n: number; nDone: number; nOverdue: number; q: number; doneQ: number;
  status: EvalStatus; evaluated: number; missing: number;
}

/** Tổng hợp nhiều tháng: lấy trung bình các tháng đã có kết quả đánh giá (không cộng trùng tháng và quý). */
export function periodScore(ix: Ix, staffId: string, months: number[]): PScore {
  const tot: number[] = [], gen: number[] = [], tsk: number[] = [], A: number[] = [], B: number[] = [], C: number[] = [];
  let n = 0, nDone = 0, nOverdue = 0, q = 0, doneQ = 0, missing = 0;
  let status: EvalStatus = "chua";
  for (const m of months) {
    const x = ix.metrics.get(`${staffId}-${m}`);
    if (!x || !x.has) continue;
    n += x.n; nDone += x.nDone; nOverdue += x.nOverdue; q += x.q; doneQ += x.doneQ;
    status = x.status;
    if (x.n > 0) { A.push(x.a); B.push(x.b); C.push(x.c); }
    if (x.provisional) { missing++; continue; }
    tot.push(x.total); gen.push(x.general); tsk.push(x.task);
  }
  const mean = (l: number[]) => (l.length ? round2(l.reduce((s, v) => s + v, 0) / l.length) : null);
  const meanR = (l: number[]) => (l.length ? l.reduce((s, v) => s + v, 0) / l.length : null);
  return { total: mean(tot), general: mean(gen), task: mean(tsk), a: meanR(A), b: meanR(B), c: meanR(C), n, nDone, nOverdue, q, doneQ, status, evaluated: tot.length, missing };
}
