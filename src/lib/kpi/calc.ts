import type { Assignment, AStatus, Config, Db, EvalStatus, Evaluation, FKey, Kind, RankKey, Score, Staff } from "./types";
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

export interface Ratios { a: number; b: number; c: number; q: number; doneQ: number }

/**
 * Tỷ lệ số lượng (a), chất lượng (b), tiến độ (c) trên khối lượng đã quy đổi.
 * Cơ chế trừ 25% mỗi lần chưa đạt/chậm chỉ áp dụng khi quy chế của đối tượng bật (mặc định: công chức).
 */
export function ratios(list: Assignment[], kind: Kind, cfg: Config): Ratios {
  let q = 0, acc = 0, ql = 0, ot = 0;
  const rate = cfg.penaltyRate / 100;
  for (const x of list) {
    if (!isCounted(x)) continue;
    q += x.qty * x.w;
    const pen = cfg.penalty[kind] && !x.objective;
    acc += (cfg.capRatio ? Math.min(x.accepted, x.qty) : x.accepted) * x.w;
    ql += Math.min(x.quality, x.qty) * x.w * (pen ? Math.max(0, 1 - rate * x.fails) : 1);
    ot += Math.min(x.onTime, x.qty) * x.w * (pen ? Math.max(0, 1 - rate * x.lates) : 1);
  }
  if (q === 0) return { a: 0, b: 0, c: 0, q: 0, doneQ: 0 };
  return { a: acc / q, b: ql / q, c: ot / q, q, doneQ: acc };
}

export function formulaKey(kind: Kind, isManager: boolean): FKey {
  return kind === "cc" ? (isManager ? "cc_ql" : "cc") : isManager ? "vc_ql" : "vc";
}

/** Điểm kết quả nhiệm vụ (tối đa 70) = 70 × Σ(trọng số% × tỷ lệ). */
export function taskScore(v: number[], key: FKey, cfg: Config): number {
  const w = cfg.weights[key];
  let s = 0;
  for (let i = 0; i < w.length; i++) s += (w[i] ?? 0) * (v[i] ?? 0);
  return Math.min(70, round2((70 * s) / 100));
}

export function bandOf(total: number, cfg: Config): RankKey {
  for (const b of cfg.bands) if (total >= b.min) return b.key;
  return "kht";
}

/** Số lượng tối đa được xếp loại xuất sắc trên số người đạt mức hoàn thành tốt trở lên. */
export function excellentCap(nGood: number, ratePct: number): number {
  return Math.floor((nGood * ratePct) / 100);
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

export function generalOf(e: Evaluation | undefined): number {
  const arr = e?.mgr ?? e?.self;
  return arr ? round2(arr.reduce((s, x) => s + x, 0)) : 0;
}

export function computeScore(list: Assignment[], e: Evaluation | undefined, s: Staff, cfg: Config): Score {
  const r = ratios(list, s.kind, cfg);
  const m = e?.mgmt ?? { d: 100, e: 100, f: 100 };
  const v = [r.a, r.b, r.c, m.d / 100, m.e / 100, m.f / 100];
  const general = Math.min(30, generalOf(e));
  const task = taskScore(v, formulaKey(s.kind, s.isManager), cfg);
  const r4 = (x: number) => Math.round(x * 10000) / 10000;
  return { a: r4(r.a), b: r4(r.b), c: r4(r.c), d: v[3] ?? 1, e: v[4] ?? 1, f: v[5] ?? 1, general, task, total: round2(general + task) };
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
