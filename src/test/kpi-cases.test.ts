import { beforeEach, describe, expect, it } from "vitest";
import { seedDb } from "@/lib/kpi/seed";
import { buildIx } from "@/lib/kpi/calc";
import { configIssues, dataIssues } from "@/lib/kpi/checks";
import { CASES, runCase } from "@/lib/kpi/testcases";
import { RULES } from "@/lib/kpi/legal";
import { getDb, resetDemo, update } from "@/lib/kpi/store";
import { confirmResult, decideRank, leaderEval, lockMonth, publishRanks, yearAvg } from "@/lib/kpi/actions";
import type { RoleKey } from "@/lib/kpi/types";

const db = seedDb();

describe("Bộ dữ liệu kiểm thử tính điểm (đối chiếu NĐ 335/2025 và NĐ 233/2026)", () => {
  for (const c of CASES) {
    it(`${c.id} – ${c.name}`, () => {
      const r = runCase(c, db);
      expect(r.actual).toEqual(typeof c.expected === "number" ? expect.closeTo(c.expected, 2) : c.expected);
    });
  }
  it("mã tình huống không trùng nhau", () => {
    expect(new Set(CASES.map((c) => c.id)).size).toBe(CASES.length);
    expect(new Set(RULES.map((r) => r.id)).size).toBe(RULES.length);
  });
});

describe("Rà soát dữ liệu mô phỏng", () => {
  it("cấu hình mặc định không trái quy định bắt buộc", () => {
    expect(configIssues(db.config)).toEqual([]);
  });
  it("dữ liệu mẫu không có lỗi tính điểm, chỉ có cảnh báo cần xem xét", () => {
    expect(dataIssues(db, buildIx(db)).filter((x) => x.level === "loi")).toEqual([]);
  });
  it("nhiệm vụ đột xuất không nằm trong tổng giao ban đầu của bất kỳ tháng nào", () => {
    const ix = buildIx(db);
    for (const [k, list] of ix.byStaffMonth) {
      const m = ix.metrics.get(k)!;
      if (list.some((x) => x.source === "dot_xuat")) expect(m.a).toBeLessThanOrEqual(1);
      expect(m.task).toBeLessThanOrEqual(70);
    }
  });
});

describe("Thẩm quyền tại lớp nghiệp vụ", () => {
  const as = (r: RoleKey) => update((d) => { d.ui.role = r; });
  beforeEach(() => resetDemo());

  it("quản trị hệ thống và tổ chức cán bộ gọi thao tác chấm điểm, quyết định: dữ liệu không đổi", () => {
    const e = getDb().evals.find((x) => x.status === "cho_ld")!;
    const a = getDb().assignments.find((x) => x.status === "cho_xac_nhan")!;
    const r = getDb().ranks.find((x) => x.status === "cho_qd")!;
    for (const role of ["qt_he_thong", "tccb", "giam_sat"] as RoleKey[]) {
      as(role);
      leaderEval(e.id, { mgr: e.self ?? [], mgmt: { d: 100, e: 100, f: 100 }, note: "", reason: "" }, "xong");
      confirmResult(a.id, { decision: "dat", accepted: a.qty, quality: a.qty, onTime: a.qty, objective: false, note: "" });
      expect(decideRank([r.staffId], "tot", "", "").done).toBe(0);
      publishRanks([r.staffId]);
    }
    as("qt_he_thong"); lockMonth(12);
    expect(getDb().evals.find((x) => x.id === e.id)!.status).toBe("cho_ld");
    expect(getDb().assignments.find((x) => x.id === a.id)!.status).toBe("cho_xac_nhan");
    expect(getDb().ranks.find((x) => x.staffId === r.staffId)!.status).toBe("cho_qd");
    expect(getDb().periods.find((p) => p.id === "M12")!.status).not.toBe("da_khoa");
  });
  it("quản lý không phải cấp trên trực tiếp thì không đánh giá được hồ sơ", () => {
    as("quan_ly");
    const meId = getDb().personas.quan_ly;
    const e = getDb().evals.find((x) => x.status === "cho_ld" && getDb().staff.find((s) => s.id === x.staffId)?.managerId !== meId)!;
    leaderEval(e.id, { mgr: e.self ?? [], mgmt: { d: 100, e: 100, f: 100 }, note: "", reason: "" }, "xong");
    expect(getDb().evals.find((x) => x.id === e.id)!.status).toBe("cho_ld");
  });
  it("cấp có thẩm quyền: mức cao hơn điểm, sai với kỷ luật hoặc chưa đủ 06 tháng đều bị từ chối kèm lý do", () => {
    as("tham_quyen");
    const d = getDb(); const ix = buildIx(d);
    const low = d.staff.find((s) => { const v = yearAvg(ix, s.id); return v != null && v < 90 && s.monthsWorked >= 6 && !s.discipline; })!;
    const disc = d.staff.find((s) => s.discipline)!;
    const newbie = d.staff.find((s) => s.monthsWorked < 6)!;
    for (const [s, f] of [[low, "xs"], [disc, "tot"], [newbie, "ht"]] as const) {
      const before = getDb().ranks.find((x) => x.staffId === s.id)!.final;
      const res = decideRank([s.id], f, "thử", "");
      expect(res.done).toBe(0);
      expect(res.skipped[0]?.reasons.length).toBeGreaterThan(0);
      expect(getDb().ranks.find((x) => x.staffId === s.id)!.final).toBe(before);
    }
    expect(decideRank([disc.id], "kht", "kỷ luật", "").done).toBe(disc && getDb().ranks.find((x) => x.staffId === disc.id)!.status === "da_cb" ? 0 : 1);
  });
});
