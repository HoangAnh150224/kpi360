import { describe, expect, it } from "vitest";
import { bandOf, binIndex, buildIx, scoreBins, excellentCap, periodScore, ratios, taskScore } from "@/lib/kpi/calc";
import { seedDb } from "@/lib/kpi/seed";
import type { Assignment } from "@/lib/kpi/types";

const db = seedDb();
const cfg = db.config;
let seq = 0;
const task = (p: Partial<Assignment>): Assignment => ({ id: `x${++seq}`, staffId: "s", tplId: "C01", name: "", unit: "", month: 1, source: "chung", w: 1, qty: 10, done: 10, accepted: 10, quality: 10, onTime: 10, fails: 0, lates: 0, objective: false, status: "hoan_thanh", reg: null, assignedAt: "", start: "", due: "2026-01-20", doneAt: "2026-01-19", assignerId: "", note: "", result: "", evidence: [], log: [], ...p });

describe("Bộ máy tính điểm KPI", () => {
  it("công chức không quản lý: (A + B + C) / 3 × 70", () => {
    expect(taskScore([1, 0.9, 0.8], "cc", cfg)).toBeCloseTo(63, 2);
  });
  it("công chức lãnh đạo, quản lý: (A + B + C + D + E + F) / 6 × 70", () => {
    expect(taskScore([1, 1, 1, 1, 1, 0.5], "cc_ql", cfg)).toBeCloseTo((5.5 / 6) * 70, 2);
  });
  it("viên chức không quản lý: 21 × A + 35 × B + 14 × C", () => {
    expect(taskScore([1, 0.9, 0.8], "vc", cfg)).toBeCloseTo(21 + 31.5 + 11.2, 2);
  });
  it("viên chức quản lý: trọng số 15/25/10/25/15/10 của 70 điểm", () => {
    expect(taskScore([1, 1, 1, 0.5, 1, 1], "vc_ql", cfg)).toBeCloseTo(70 - 0.25 * 0.5 * 70, 2);
    expect(cfg.weights.vc_ql.reduce((a, b) => a + b, 0)).toBe(100);
  });
  it("tỷ lệ tính trên khối lượng đã quy đổi", () => {
    const r = ratios([task({ w: 1, qty: 10, accepted: 10, quality: 10, onTime: 10 }), task({ w: 8, qty: 1, accepted: 0, quality: 0, onTime: 0 })], "cc", cfg);
    expect(r.a).toBeCloseTo(10 / 18, 4);
  });
  it("công chức: mỗi lần chưa đạt trừ 25% điểm chất lượng, mỗi lần chậm trừ 25% điểm tiến độ của sản phẩm đó", () => {
    const r = ratios([task({ fails: 1, lates: 2 })], "cc", cfg);
    expect(r.b).toBeCloseTo(0.75, 4);
    expect(r.c).toBeCloseTo(0.5, 4);
  });
  it("nguyên nhân khách quan được xác nhận thì không trừ; viên chức không tự động áp dụng cơ chế trừ", () => {
    expect(ratios([task({ fails: 1, objective: true })], "cc", cfg).b).toBe(1);
    expect(ratios([task({ fails: 1 })], "vc", cfg).b).toBe(1);
  });
  it("nhiệm vụ chuyển giao vẫn tính trong tổng giao; nhiệm vụ hủy, chờ duyệt thì không", () => {
    const r = ratios([task({}), task({ status: "chuyen_giao", accepted: 0, quality: 0, onTime: 0 }), task({ status: "huy_bo" }), task({ status: "cho_duyet" })], "cc", cfg);
    expect(r.q).toBe(20);
    expect(r.a).toBe(0.5);
  });
  it("mức tương ứng theo điểm: 90 / 70 / 50", () => {
    expect(bandOf(90, cfg)).toBe("xs");
    expect(bandOf(89.99, cfg)).toBe("tot");
    expect(bandOf(70, cfg)).toBe("tot");
    expect(bandOf(69.99, cfg)).toBe("ht");
    expect(bandOf(50, cfg)).toBe("ht");
    expect(bandOf(49.99, cfg)).toBe("kht");
  });
  it("hạn mức xuất sắc: không quá 20% (đặc biệt 25%) số đạt hoàn thành tốt", () => {
    expect(excellentCap(10, 20)).toBe(2);
    expect(excellentCap(14, 20)).toBe(2);
    expect(excellentCap(12, 25)).toBe(3);
    expect(excellentCap(4, 20)).toBe(0);
  });
});

describe("Dữ liệu mô phỏng", () => {
  it("đủ quy mô tối thiểu và liên kết bằng ID", () => {
    expect(db.units.length).toBeGreaterThanOrEqual(25);
    expect(db.staff.length).toBe(150);
    expect(db.titles.length).toBeGreaterThanOrEqual(20);
    expect(db.workTypes.length).toBe(14);
    expect(db.templates.length).toBeGreaterThanOrEqual(60);
    expect(db.assignments.length).toBeGreaterThanOrEqual(1500);
    expect(db.notices.length).toBeGreaterThanOrEqual(30);
    const staffIds = new Set(db.staff.map((s) => s.id)), tplIds = new Set(db.templates.map((t) => t.id)), unitIds = new Set(db.units.map((u) => u.id));
    expect(db.assignments.every((a) => staffIds.has(a.staffId) && tplIds.has(a.tplId))).toBe(true);
    expect(db.staff.every((s) => unitIds.has(s.unitId) && unitIds.has(s.orgId))).toBe(true);
  });
  it("điểm năm là trung bình các tháng, không cộng trùng tháng và quý", () => {
    const ix = buildIx(db);
    const s = db.staff[5]!;
    const months = [1, 2, 3].map((m) => ix.metrics.get(`${s.id}-${m}`)!.total);
    expect(periodScore(ix, s.id, [1, 2, 3]).total).toBeCloseTo(months.reduce((a, b) => a + b, 0) / 3, 1);
  });
  it("tổng điểm không vượt 100, điểm chung không vượt 30, điểm nhiệm vụ không vượt 70", () => {
    const ix = buildIx(db);
    for (const m of ix.metrics.values()) { expect(m.general).toBeLessThanOrEqual(30); expect(m.task).toBeLessThanOrEqual(70); expect(m.total).toBeLessThanOrEqual(100); }
  });
  it("phân bố điểm: mỗi cán bộ có điểm rơi đúng một khoảng, tổng các khoảng bằng số cán bộ", () => {
    const bins = scoreBins([12, 49.99, 50, 54.99, 89.99, 90, 100]);
    expect(bins.reduce((a, b) => a + b.n, 0)).toBe(7);
    expect(bins[0]!.n).toBe(2);
    expect(bins[1]!.n).toBe(2);
    expect(bins[binIndex(89.99)]!.label).toBe("85–90");
    expect(bins[binIndex(100)]!.label).toBe("95–100");
    expect(bins[bins.length - 1]!.n).toBe(1);
  });
});
