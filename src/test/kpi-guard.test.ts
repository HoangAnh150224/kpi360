import { describe, expect, it } from "vitest";
import { seedDb } from "@/lib/kpi/seed";
import { checkChanges, scopeDb } from "@/lib/kpi/guard";
import { assemble, diffDb, explode, type Change, type Doc } from "@/lib/kpi/sync";
import { produce } from "immer";
import type { Db, RoleKey } from "@/lib/kpi/types";

const need = <T,>(v: T | null | undefined): T => { if (v == null) throw new Error("Thiếu bản ghi kiểm thử"); return v; };
const base = seedDb();
const as = (role: RoleKey, staffId?: string): Db => ({ ...base, ui: { ...base.ui, role }, personas: { ...base.personas, ...(staffId ? { [role]: staffId } : {}) } });
const olds = (db: Db, ch: Change[]) => {
  const all = new Map(explode(db).map((c) => [`${c.c}/${c.id}`, c.data as Doc]));
  return new Map(ch.filter((c) => all.has(`${c.c}/${c.id}`)).map((c) => [`${c.c}/${c.id}`, all.get(`${c.c}/${c.id}`) as Doc]));
};
const run = (db: Db, fn: (d: Db) => void) => { const ch = diffDb(db, produce(db, fn)); return checkChanges(db, olds(db, ch), ch); };
const openMonth = 12;

describe("Lưu trữ theo bản ghi", () => {
  it("tách và dựng lại Db không mất dữ liệu, giữ thứ tự", () => {
    const dump: Record<string, unknown[]> = {};
    for (const c of explode(base)) (dump[c.c] ??= []).push(c.data);
    const back = assemble(dump);
    expect(back.assignments).toEqual(base.assignments);
    expect(back.notices.map((n) => n.id)).toEqual(base.notices.map((n) => n.id));
    expect(back.config).toEqual(base.config);
  });
  it("chỉ gửi bản ghi thay đổi", () => {
    const next = produce(base, (d) => { need(d.assignments[0]).done = 99; d.ui.collapsed = true; });
    expect(diffDb(base, next).map((c) => `${c.c}/${c.id}`)).toEqual([`assignments/${need(base.assignments[0]).id}`]);
  });
});

describe("Thẩm quyền ghi dữ liệu tại máy chủ", () => {
  const staffer = need(base.staff.find((s) => s.id === base.personas.can_bo));
  const mine = (d: Db) => need(d.assignments.find((a) => a.staffId === staffer.id && a.month === openMonth && a.status !== "hoan_thanh" && a.status !== "huy_bo"));

  it("cán bộ cập nhật kết quả nhiệm vụ của mình nhưng không tự công nhận", () => {
    expect(run(as("can_bo"), (d) => { const a = mine(d); a.done = 1; a.result = "Đã làm"; a.status = "cho_xac_nhan"; }).error).toBeNull();
    expect(run(as("can_bo"), (d) => { const a = mine(d); a.accepted = a.qty; a.quality = a.qty; }).error).toMatch(/tự xác nhận/);
    expect(run(as("can_bo"), (d) => { mine(d).status = "hoan_thanh"; }).error).not.toBeNull();
  });
  it("cán bộ không sửa được nhiệm vụ của người khác", () => {
    const other = need(base.assignments.find((a) => a.staffId !== staffer.id && a.month === openMonth));
    expect(run(as("can_bo"), (d) => { need(d.assignments.find((a) => a.id === other.id)).done = 5; }).error).toMatch(/không có thẩm quyền/);
  });
  it("quản lý trực tiếp xác nhận kết quả cho cấp dưới, không cho chính mình", () => {
    const mgrId = need(staffer.managerId); const role = need(base.staff.find((s) => s.id === mgrId)).role;
    const db = as(role, mgrId);
    expect(run(db, (d) => { const a = mine(d); a.accepted = 1; a.status = "hoan_thanh"; }).error).toBeNull();
    const own = base.assignments.find((a) => a.staffId === mgrId && a.month === openMonth);
    if (own) expect(run(db, (d) => { need(d.assignments.find((a) => a.id === own.id)).accepted = 9; }).error).not.toBeNull();
  });
  it("kỳ đã khóa không thay đổi được nhiệm vụ và phiếu đánh giá", () => {
    const lockedM = need(need(base.periods.find((p) => p.type === "thang" && p.status === "da_khoa")).months[0]);
    const a = need(base.assignments.find((x) => x.month === lockedM));
    expect(run(as("tccb"), (d) => { need(d.assignments.find((x) => x.id === a.id)).done = 0; }).error).toMatch(/đã khóa/);
    const e = need(base.evals.find((x) => x.status === "khoa"));
    expect(run(as("tccb"), (d) => { need(need(d.evals.find((x) => x.id === e.id)).frozen).total = 100; }).error).toMatch(/đã khóa/);
  });
  it("cán bộ không tự chấm điểm lãnh đạo; quản trị và tổ chức cán bộ không sửa điểm", () => {
    const e = base.evals.find((x) => x.staffId === staffer.id && x.status !== "khoa");
    if (e) expect(run(as("can_bo"), (d) => { const x = need(d.evals.find((y) => y.id === e.id)); x.mgr = [10, 10, 10]; x.status = "da_dg"; }).error).not.toBeNull();
    const open = need(base.evals.find((x) => x.status !== "khoa" && x.month === openMonth));
    for (const r of ["qt_he_thong", "tccb"] as RoleKey[]) expect(run(as(r), (d) => { need(d.evals.find((y) => y.id === open.id)).mgr = [10, 10, 10]; }).error).not.toBeNull();
  });
  it("chỉ cấp có thẩm quyền quyết định xếp loại; quyết định được chuyển sang đối chiếu điều kiện", () => {
    const r = need(base.ranks.find((x) => x.status !== "da_cb" && x.staffId !== base.personas.tham_quyen));
    const decide = (d: Db) => { const x = need(d.ranks.find((y) => y.staffId === r.staffId)); x.final = "tot"; x.status = "da_qd"; };
    expect(run(as("tccb"), decide).error).toMatch(/quyết định/);
    expect(run(as("qt_he_thong"), decide).error).toMatch(/quyết định/);
    const ok = run(as("tham_quyen"), decide);
    expect(ok.error).toBeNull();
    expect(ok.rankChecks).toEqual([{ staffId: r.staffId, final: "tot" }]);
  });
  it("không cấp được quyền sửa điểm cho quản trị hệ thống", () => {
    expect(run(as("qt_he_thong"), (d) => { d.config.perms.qt_he_thong.push("decide"); }).error).toMatch(/Quản trị hệ thống/);
    expect(run(as("can_bo"), (d) => { d.config.rateNormal = 50; }).error).toMatch(/cấu hình/);
  });
  it("nhật ký chỉ được thêm, thông báo chỉ được đánh dấu đã đọc", () => {
    expect(run(as("qt_he_thong"), (d) => { need(d.audit[0]).action = "x"; }).error).toMatch(/Nhật ký/);
    expect(run(as("can_bo"), (d) => { need(d.notices[0]).title = "x"; }).error).not.toBeNull();
  });
});

describe("Phạm vi dữ liệu trả về", () => {
  it("cán bộ chỉ nhận hồ sơ của chính mình", () => {
    const db = scopeDb(as("can_bo")); const me = base.personas.can_bo;
    expect(db.assignments.length).toBeGreaterThan(0);
    expect(db.assignments.every((a) => a.staffId === me)).toBe(true);
    expect(db.evals.every((e) => e.staffId === me)).toBe(true);
    expect(db.ranks.every((r) => r.staffId === me)).toBe(true);
    expect(db.staff.filter((s) => s.id !== me).every((s) => s.phone === "" && s.discipline === null)).toBe(true);
  });
  it("vai trò toàn ngành nhận đủ dữ liệu", () => {
    expect(scopeDb(as("tccb")).assignments.length).toBe(base.assignments.length);
  });
});
