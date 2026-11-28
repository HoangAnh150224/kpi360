import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDemo, update } from "@/lib/kpi/store";
import { assignTasks, cancelTask, confirmResult, decideRank, forwardHr, leaderEval, lockMonth, publishRanks, saveSelf, updateResult } from "@/lib/kpi/actions";
import { buildIx } from "@/lib/kpi/calc";
import type { RoleKey } from "@/lib/kpi/types";

const as = (r: RoleKey) => update((d) => { d.ui.role = r; });
const meId = () => getDb().personas.can_bo;
const key = () => `${meId()}-12`;
const task = (id: string) => getDb().assignments.find((a) => a.id === id)!;
const evalOf = () => getDb().evals.find((e) => e.id === key())!;
const rank = () => getDb().ranks.find((r) => r.staffId === meId())!;
const got = (to: string, title: string) => getDb().notices.some((n) => n.to === to && n.title.includes(title));
const mgmt = { d: 100, e: 100, f: 100 };

function assign(): string {
  as("quan_ly");
  const before = new Set(getDb().assignments.map((a) => a.id));
  assignTasks([{ staffId: meId(), tplId: "C03", qty: 4, source: "chung", start: "2026-12-24", due: "2026-12-31", note: "", month: 12 }], false);
  return getDb().assignments.find((a) => !before.has(a.id))!.id;
}
function evaluate() {
  const self = getDb().config.criteria["233"].map((c) => c.max);
  as("can_bo"); saveSelf(meId(), 12, { self, mgmt, strengths: "a", weaknesses: "b", explain: "", plan: "", cNotes: [] }, true);
  as("quan_ly"); leaderEval(key(), { mgr: self, mgmt, note: "", reason: "" }, "xong");
}

describe("Luồng nghiệp vụ: giao việc → kết quả → đánh giá → khóa kỳ → xếp loại", () => {
  beforeEach(() => resetDemo());

  it("giao nhiệm vụ tạo việc ở trạng thái Đã giao và báo cho cán bộ; xác nhận đạt làm tăng điểm nhiệm vụ", () => {
    const id = assign();
    expect(task(id).status).toBe("da_giao");
    expect(got(meId(), "Bạn được giao nhiệm vụ mới")).toBe(true);
    as("can_bo");
    updateResult(id, { done: 4, result: "Đã xong", file: "mc.pdf", quality: "Đạt", issue: "", lateReason: "", extend: "", doneAt: "2026-12-24" }, true);
    expect(task(id).status).toBe("cho_xac_nhan");
    expect(got(getDb().personas.quan_ly, "Nhiệm vụ chờ xác nhận kết quả")).toBe(true);
    const before = buildIx(getDb()).metrics.get(key())!.task;
    as("quan_ly");
    confirmResult(id, { decision: "dat", accepted: 4, quality: 4, onTime: 4, objective: false, note: "" });
    expect(task(id).status).toBe("hoan_thanh");
    expect(buildIx(getDb()).metrics.get(key())!.task).toBeGreaterThan(before);
    expect(got(meId(), "Kết quả nhiệm vụ đã được xác nhận")).toBe(true);
  });

  it("xác nhận chưa đạt trả nhiệm vụ về bổ sung và ghi nhận một lần chưa đạt; hủy nhiệm vụ báo cho cán bộ", () => {
    const id = assign();
    as("can_bo"); updateResult(id, { done: 4, result: "x", file: "mc.pdf", quality: "Đạt", issue: "", lateReason: "", extend: "", doneAt: "2026-12-24" }, true);
    as("quan_ly"); confirmResult(id, { decision: "chua_dat", accepted: 0, quality: 0, onTime: 0, objective: false, note: "Thiếu số liệu" });
    expect(task(id).status).toBe("yeu_cau_bo_sung");
    expect(task(id).fails).toBe(1);
    cancelTask(id, "Không còn phù hợp");
    expect(task(id).status).toBe("huy_bo");
    expect(got(meId(), "Nhiệm vụ đã được hủy bỏ")).toBe(true);
  });

  it("phiếu đi đúng thứ tự: chờ lãnh đạo → đã đánh giá → đã tổng hợp → khóa; điểm kỳ đã khóa không đổi khi sửa quy chế", () => {
    const self = getDb().config.criteria["233"].map((c) => c.max);
    as("can_bo"); saveSelf(meId(), 12, { self, mgmt, strengths: "a", weaknesses: "b", explain: "", plan: "", cNotes: [] }, true);
    expect(evalOf().status).toBe("cho_ld");
    as("quan_ly"); leaderEval(key(), { mgr: self, mgmt, note: "", reason: "" }, "xong");
    expect(evalOf().status).toBe("da_dg");
    expect(forwardHr([key()])).toBe(1);
    expect(evalOf().status).toBe("da_th");
    expect(getDb().notices.some((n) => n.roles.includes("tccb") && n.title.includes("chuyển tổng hợp"))).toBe(true);
    as("tccb"); lockMonth(12);
    expect(evalOf().status).toBe("khoa");
    expect(getDb().periods.find((p) => p.type === "thang" && p.months[0] === 12)!.status).toBe("da_khoa");
    expect(getDb().notices.some((n) => n.roles.includes("can_bo") && n.title.includes("đã được khóa"))).toBe(true);
    const frozen = buildIx(getDb()).metrics.get(key())!.total;
    update((d) => { d.config.weights.vc = [100, 0, 0]; d.config.penaltyRate = 90; });
    expect(buildIx(getDb()).metrics.get(key())!.total).toBe(frozen);
  });

  it("lãnh đạo trả lại thì cán bộ sửa và gửi lại được", () => {
    const self = getDb().config.criteria["233"].map((c) => c.max);
    as("can_bo"); saveSelf(meId(), 12, { self, mgmt, strengths: "a", weaknesses: "b", explain: "", plan: "", cNotes: [] }, true);
    as("quan_ly"); leaderEval(key(), { mgr: self, mgmt, note: "Bổ sung minh chứng", reason: "" }, "tra_lai");
    expect(evalOf().status).toBe("tra_lai");
    expect(got(meId(), "Phiếu tự đánh giá bị trả lại")).toBe(true);
    as("can_bo"); saveSelf(meId(), 12, { self, mgmt, strengths: "a", weaknesses: "b", explain: "đã bổ sung", plan: "", cNotes: [] }, true);
    expect(evalOf().status).toBe("cho_ld");
  });

  it("chỉ quyết định mới tạo mức chính thức; công bố thì báo cho cá nhân và khóa hồ sơ", () => {
    evaluate();
    expect(rank().final).toBeNull();
    as("tham_quyen"); decideRank([meId()], "tot", "Theo hạn mức", "");
    expect(rank().status).toBe("da_qd");
    expect(rank().final).toBe("tot");
    expect(getDb().notices.some((n) => n.roles.includes("tccb") && n.title.includes("chờ công bố"))).toBe(true);
    publishRanks([meId()]);
    expect(rank().status).toBe("da_cb");
    expect(got(meId(), "Kết quả xếp loại chất lượng năm 2026")).toBe(true);
    decideRank([meId()], "kht", "thử sửa sau công bố", "");
    expect(rank().final).toBe("tot");
  });
});
