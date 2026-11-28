import type { Action, Db, RankKey, RoleKey, Staff, Unit } from "./types";

export const ROLES: { key: RoleKey; name: string; scope: "self" | "dept" | "org" | "all"; desc: string }[] = [
  { key: "can_bo", name: "Cán bộ, công chức, viên chức", scope: "self", desc: "Xem và cập nhật dữ liệu thuộc phạm vi cá nhân" },
  { key: "quan_ly", name: "Quản lý trực tiếp", scope: "dept", desc: "Giao nhiệm vụ, xác nhận kết quả, đánh giá cán bộ thuộc phạm vi phụ trách" },
  { key: "cap_pho", name: "Cấp phó người đứng đầu", scope: "org", desc: "Phụ trách lĩnh vực được phân công trong đơn vị" },
  { key: "dung_dau", name: "Người đứng đầu đơn vị", scope: "org", desc: "Quản lý, đánh giá trong phạm vi đơn vị" },
  { key: "tccb", name: "Bộ phận tổ chức cán bộ", scope: "all", desc: "Tổng hợp, rà soát, đề xuất xếp loại (không quyết định xếp loại)" },
  { key: "tv_hop", name: "Thành viên cuộc họp đánh giá", scope: "org", desc: "Tham dự họp, nhận xét, biểu quyết khi quy chế quy định" },
  { key: "cap_uy", name: "Đại diện cấp ủy", scope: "all", desc: "Cho ý kiến đối với các đối tượng áp dụng" },
  { key: "tham_quyen", name: "Cấp có thẩm quyền xếp loại", scope: "all", desc: "Quyết định và công bố mức xếp loại chất lượng" },
  { key: "giam_sat", name: "Cán bộ kiểm tra, giám sát", scope: "all", desc: "Chỉ xem, phục vụ kiểm tra, giám sát" },
  { key: "qt_don_vi", name: "Quản trị đơn vị", scope: "org", desc: "Quản lý danh mục, tài khoản trong đơn vị" },
  { key: "qt_he_thong", name: "Quản trị hệ thống", scope: "all", desc: "Cấu hình hệ thống (không sửa điểm, không quyết định xếp loại)" },
];
export const roleName = (k: RoleKey) => ROLES.find((r) => r.key === k)?.name ?? k;

export const ACTIONS: { key: Action; name: string }[] = [
  { key: "assign", name: "Giao nhiệm vụ, duyệt đăng ký" }, { key: "confirm", name: "Xác nhận kết quả nhiệm vụ" },
  { key: "evaluate", name: "Đánh giá cán bộ cấp dưới" }, { key: "synthesize", name: "Tổng hợp, khóa kết quả kỳ" },
  { key: "propose", name: "Đề xuất mức xếp loại" }, { key: "decide", name: "Quyết định mức xếp loại" },
  { key: "publish", name: "Công bố kết quả" }, { key: "meeting", name: "Họp nhận xét, biểu quyết" },
  { key: "org_eval", name: "Tự đánh giá tổ chức" }, { key: "org_recognize", name: "Công nhận xếp loại tổ chức" },
  { key: "petition_reply", name: "Phản hồi kiến nghị" }, { key: "catalog", name: "Quản lý danh mục" }, { key: "config", name: "Cấu hình hệ thống" },
];
export function can(db: Db, a: Action): boolean { return db.config.perms[db.ui.role].includes(a); }

export function descendants(db: Db, unitId: string): Set<string> {
  const out = new Set<string>([unitId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const u of db.units) if (u.parentId && out.has(u.parentId) && !out.has(u.id)) { out.add(u.id); grew = true; }
  }
  return out;
}
/**
 * Thẩm quyền theo dõi, đánh giá (Điều 10 NĐ 335, Điều 13 NĐ 233): chỉ người quản lý trực tiếp
 * – người đứng đầu đơn vị trực tiếp sử dụng hoặc cấp trên của người đứng đầu – và không tự đánh giá.
 */
export function canEvaluate(_db: Db, evaluatorId: string | undefined, s: Staff): boolean {
  return !!evaluatorId && evaluatorId !== s.id && s.managerId === evaluatorId;
}
/** Phạm vi dữ liệu theo vai trò đang chọn. */
export function scopeStaff(db: Db): Staff[] {
  const role = ROLES.find((r) => r.key === db.ui.role);
  const p = db.staff.find((s) => s.id === db.personas[db.ui.role]);
  if (!role || !p) return [];
  if (role.scope === "all") return db.staff;
  if (role.scope === "self") return [p];
  if (role.scope === "org") return db.staff.filter((s) => s.orgId === p.orgId);
  const ids = descendants(db, p.unitId);
  return db.staff.filter((s) => ids.has(s.unitId));
}
export function directReports(db: Db): Staff[] {
  const id = db.personas[db.ui.role];
  return db.staff.filter((s) => s.managerId === id);
}
/** Cán bộ mà vai trò hiện tại được giao việc / xác nhận (thuộc phạm vi, trừ bản thân). */
export function managed(db: Db): Staff[] {
  const id = db.personas[db.ui.role];
  return scopeStaff(db).filter((s) => s.id !== id);
}

export const ORG_IDS = ["so", "bv", "cdc", "xa", "tyt"] as const;
export function orgUnits(db: Db): Unit[] { return db.units.filter((u) => u.id === u.orgId && u.id !== "tinh"); }
export function unitName(db: Db, id: string): string { return db.units.find((u) => u.id === id)?.name ?? id; }
export function decreeName(d: "335" | "233"): string { return d === "335" ? "NĐ 335/2025/NĐ-CP" : "NĐ 233/2026/NĐ-CP"; }

export const RANK: Record<RankKey, { name: string; short: string; cls: string; color: string }> = {
  xs: { name: "Hoàn thành xuất sắc nhiệm vụ", short: "Xuất sắc", cls: "bg-primary/10 text-primary border-primary/20", color: "var(--chart-1)" },
  tot: { name: "Hoàn thành tốt nhiệm vụ", short: "Hoàn thành tốt", cls: "bg-info/10 text-info border-info/20", color: "var(--chart-2)" },
  ht: { name: "Hoàn thành nhiệm vụ", short: "Hoàn thành", cls: "bg-warning/15 text-warning border-warning/30", color: "var(--chart-3)" },
  kht: { name: "Không hoàn thành nhiệm vụ", short: "Không hoàn thành", cls: "bg-destructive/10 text-destructive border-destructive/20", color: "var(--chart-4)" },
};
export const RANK_KEYS: RankKey[] = ["xs", "tot", "ht", "kht"];
export const BAND_LABEL: Record<RankKey, string> = { xs: "Từ 90 đến 100 điểm", tot: "Từ 70 đến dưới 90 điểm", ht: "Từ 50 đến dưới 70 điểm", kht: "Dưới 50 điểm" };

export const A_STATUS: Record<string, { name: string; cls: string }> = {
  du_thao: { name: "Dự thảo", cls: "bg-muted text-muted-foreground border-border" },
  cho_duyet: { name: "Chờ duyệt", cls: "bg-warning/15 text-warning border-warning/30" },
  da_giao: { name: "Đã giao", cls: "bg-secondary text-secondary-foreground border-border" },
  dang_thuc_hien: { name: "Đang thực hiện", cls: "bg-info/10 text-info border-info/20" },
  cho_xac_nhan: { name: "Chờ xác nhận kết quả", cls: "bg-chart-6/10 text-chart-6 border-chart-6/20" },
  yeu_cau_bo_sung: { name: "Yêu cầu bổ sung", cls: "bg-warning/15 text-warning border-warning/30" },
  hoan_thanh: { name: "Hoàn thành", cls: "bg-primary/10 text-primary border-primary/20" },
  tam_dung: { name: "Tạm dừng", cls: "bg-muted text-muted-foreground border-border" },
  chuyen_giao: { name: "Chuyển giao", cls: "bg-muted text-muted-foreground border-border" },
  huy_bo: { name: "Hủy bỏ", cls: "bg-destructive/10 text-destructive border-destructive/20" },
};
export const REG_STATUS: Record<string, { name: string; cls: string }> = {
  du_thao: { name: "Dự thảo", cls: "bg-muted text-muted-foreground border-border" },
  cho_duyet: { name: "Chờ duyệt", cls: "bg-warning/15 text-warning border-warning/30" },
  da_duyet: { name: "Đã duyệt", cls: "bg-primary/10 text-primary border-primary/20" },
  bo_sung: { name: "Yêu cầu bổ sung", cls: "bg-warning/15 text-warning border-warning/30" },
  tu_choi: { name: "Từ chối", cls: "bg-destructive/10 text-destructive border-destructive/20" },
};
export const E_STATUS: Record<string, { name: string; cls: string }> = {
  chua: { name: "Chưa tự đánh giá", cls: "bg-muted text-muted-foreground border-border" },
  nhap: { name: "Đang soạn (lưu nháp)", cls: "bg-secondary text-secondary-foreground border-border" },
  cho_ld: { name: "Chờ lãnh đạo đánh giá", cls: "bg-warning/15 text-warning border-warning/30" },
  tra_lai: { name: "Bị trả lại bổ sung", cls: "bg-destructive/10 text-destructive border-destructive/20" },
  da_dg: { name: "Lãnh đạo đã đánh giá", cls: "bg-info/10 text-info border-info/20" },
  da_th: { name: "Đã tổng hợp", cls: "bg-primary/10 text-primary border-primary/20" },
  khoa: { name: "Đã khóa", cls: "bg-navy/10 text-navy border-navy/20" },
};
export const R_STATUS: Record<string, { name: string; cls: string }> = {
  cho_th: { name: "Chờ tổng hợp", cls: "bg-muted text-muted-foreground border-border" },
  da_dx: { name: "Đã đề xuất", cls: "bg-secondary text-secondary-foreground border-border" },
  cho_qd: { name: "Chờ quyết định", cls: "bg-warning/15 text-warning border-warning/30" },
  da_qd: { name: "Đã quyết định", cls: "bg-info/10 text-info border-info/20" },
  da_cb: { name: "Đã công bố", cls: "bg-primary/10 text-primary border-primary/20" },
};
export const P_STATUS: Record<string, string> = {
  chua_mo: "Chưa mở", xac_lap: "Đang xác lập nhiệm vụ", thuc_hien: "Đang thực hiện", tu_danh_gia: "Đang tự đánh giá",
  danh_gia: "Đang đánh giá", tong_hop: "Đang tổng hợp", hoan_thanh: "Đã hoàn thành", da_khoa: "Đã khóa",
};
export const SOURCE: Record<string, string> = { chung: "Nhiệm vụ chung", dot_xuat: "Nhiệm vụ đột xuất", tu_dang_ky: "Nhiệm vụ tự đăng ký" };
export const O_STATUS: Record<string, { name: string; cls: string }> = {
  tu_dg: { name: "Đang tự đánh giá", cls: "bg-muted text-muted-foreground border-border" },
  cho_xx: { name: "Chờ cấp trên xem xét", cls: "bg-warning/15 text-warning border-warning/30" },
  da_cn: { name: "Đã công nhận", cls: "bg-info/10 text-info border-info/20" },
  da_cb: { name: "Đã công bố", cls: "bg-primary/10 text-primary border-primary/20" },
};
export function scoreCls(v: number | null | undefined): string {
  if (v == null) return "text-muted-foreground";
  return v >= 90 ? "text-primary" : v >= 70 ? "text-info" : v >= 50 ? "text-warning" : "text-destructive";
}
