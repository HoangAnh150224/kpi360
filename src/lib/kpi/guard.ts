import type { Action, Assignment, Db, Evaluation, OrgEval, RoleKey, Staff, YearRank } from "./types";
import { ROLES, canEvaluate, scopeStaff } from "./roles";
import { changedKeys, type Change, type Doc } from "./sync";

/**
 * Kiểm tra thẩm quyền ghi dữ liệu tại máy chủ: vai trò, quyền nghiệp vụ, phạm vi dữ liệu và
 * các trường mỗi vai trò được phép thay đổi. Hàm thuần – db phải có ui.role và personas[ui.role]
 * là vai trò và hồ sơ cán bộ của tài khoản đang thao tác.
 */
export interface GuardResult {
  error: string | null;
  /** Phiếu đánh giá được khóa trong lần ghi này: máy chủ tự tính lại điểm chốt. */
  refreeze: string[];
  /** Quyết định xếp loại cần đối chiếu điều kiện bắt buộc của nghị định. */
  rankChecks: { staffId: string; final: string }[];
}

const SELF_EVAL_FROM = ["chua", "nhap", "tra_lai"];
const A_SCORE = ["accepted", "quality", "onTime", "fails", "lates", "objective", "staffId", "source", "assignerId"];
const A_DEFINE = ["w", "qty", "name", "unit", "tplId", "month", "start", "due"];
const A_SELF_STATUS = ["du_thao", "cho_duyet", "dang_thuc_hien", "cho_xac_nhan"];

/** Cán bộ thuộc phạm vi dữ liệu của người thao tác (kể cả cấp dưới trực tiếp ở đơn vị khác). */
export function scopeIds(db: Db): Set<string> {
  const me = db.personas[db.ui.role];
  const ids = new Set(scopeStaff(db).map((s) => s.id));
  for (const s of db.staff) if (s.managerId === me) ids.add(s.id);
  if (me) ids.add(me);
  return ids;
}
const allScope = (role: RoleKey) => ROLES.find((r) => r.key === role)?.scope === "all";

export function checkChanges(db: Db, olds: Map<string, Doc>, changes: Change[]): GuardResult {
  const res: GuardResult = { error: null, refreeze: [], rankChecks: [] };
  const role = db.ui.role, me = db.personas[role];
  const perms = db.config.perms?.[role] ?? [];
  const P = (a: Action) => perms.includes(a);
  const meS = db.staff.find((s) => s.id === me);
  if (!meS) return { ...res, error: "Tài khoản chưa được gắn với hồ sơ cán bộ" };
  const scope = scopeIds(db);
  const wide = allScope(role);
  const staff = new Map(db.staff.map((s) => [s.id, s]));
  const locked = (m: number) => db.periods.some((p) => p.type === "thang" && p.months[0] === m && p.status === "da_khoa");
  const no = (what: string) => `Tài khoản không có thẩm quyền ${what}`;

  const one = (ch: Change): string | null => {
    const old = olds.get(`${ch.c}/${ch.id}`), neu = ch.data;
    const k = neu ? changedKeys(old, neu) : [];
    if (neu && (ch.c === "assignments" || ch.c === "evals")) {
      const month = neu["month"];
      if (typeof month !== "number" || !Number.isInteger(month) || month < 1 || month > 12) return "Tháng đánh giá không hợp lệ";
      if (ch.c === "assignments") {
        for (const field of ["w", "qty", "done", "accepted", "quality", "onTime", "fails", "lates"]) {
          const n = neu[field];
          if (typeof n !== "number" || !Number.isFinite(n) || n < 0) return "Khối lượng và hệ số nhiệm vụ phải là số không âm";
        }
        if (Number(neu["quality"]) > Number(neu["accepted"]) || Number(neu["onTime"]) > Number(neu["accepted"])) return "Chất lượng và tiến độ không được vượt khối lượng công nhận";
      } else {
        for (const field of ["self", "mgr"]) {
          const arr = neu[field];
          if (arr != null && (!Array.isArray(arr) || arr.some((n) => typeof n !== "number" || !Number.isFinite(n) || n < 0))) return "Điểm đánh giá phải là số không âm";
        }
      }
    }
    switch (ch.c) {
      case "config": {
        if (!P("config")) return no("thay đổi cấu hình hệ thống");
        const pm = (neu?.["perms"] ?? {}) as Record<string, string[]>;
        if (!neu || !pm["qt_he_thong"]?.includes("config")) return "Không thể bỏ quyền cấu hình của vai trò Quản trị hệ thống";
        if (["decide", "evaluate", "confirm"].some((a) => pm["qt_he_thong"]?.includes(a))) return "Quản trị hệ thống không được cấp quyền sửa điểm hoặc quyết định xếp loại";
        if (pm["tccb"]?.includes("decide")) return "Bộ phận tổ chức cán bộ chỉ đề xuất, không được cấp quyền quyết định xếp loại";
        return null;
      }
      case "meta": case "workflows": return P("config") ? null : no("thay đổi cấu hình hệ thống");
      case "units": case "titles": case "workTypes": return P("catalog") || P("config") ? null : no("cập nhật danh mục");
      case "plans": return P("catalog") || P("assign") ? null : no("cập nhật kế hoạch công tác");
      case "templates":
        if (P("catalog") || P("config")) return null;
        return (P("assign") || P("confirm")) && !old && neu?.["active"] === false ? null : no("cập nhật danh mục nhiệm vụ");
      case "periods": return P("config") || P("catalog") || P("synthesize") ? null : no("thay đổi kỳ đánh giá");
      case "staff": {
        if (!P("catalog") && !P("config")) return no("cập nhật hồ sơ cán bộ");
        if (wide) return null;
        const o = old as unknown as Staff | undefined, n = neu as unknown as Staff | null;
        return (!o || o.orgId === meS.orgId) && (!n || n.orgId === meS.orgId) ? null : "Hồ sơ cán bộ ngoài phạm vi đơn vị quản lý";
      }
      case "assignments": {
        const o = old as unknown as Assignment | undefined, n = neu as unknown as Assignment | null;
        const cur = n ?? o; if (!cur) return null;
        if (o && n && o.staffId !== n.staffId) return "Không được chuyển nhiệm vụ sang hồ sơ cán bộ khác";
        if (locked(cur.month) || (o && locked(o.month))) return "Kỳ đã khóa – không thể thay đổi nhiệm vụ";
        const t = staff.get(cur.staffId);
        if ((P("assign") || P("confirm")) && cur.staffId !== me && (scope.has(cur.staffId) || t?.managerId === me)) return null;
        if (cur.staffId !== me) return no("giao nhiệm vụ hoặc xác nhận kết quả cho cán bộ này");
        if (!n) return "Không được xóa nhiệm vụ";
        if (!o) return n.source === "tu_dang_ky" && (n.status === "du_thao" || n.status === "cho_duyet") && !n.accepted && !n.quality && !n.onTime && !n.fails && !n.lates && !n.objective ? null : "Cán bộ chỉ được tự đăng ký nhiệm vụ, không tự giao hoặc tự công nhận kết quả";
        if (k.some((x) => A_SCORE.includes(x))) return "Không được tự xác nhận kết quả nhiệm vụ của chính mình";
        if (k.some((x) => A_DEFINE.includes(x)) && !(o.reg === "du_thao" || o.reg === "bo_sung")) return "Chỉ sửa được nội dung nhiệm vụ khi đăng ký còn ở bản nháp hoặc được yêu cầu bổ sung";
        if (k.includes("status") && !(A_SELF_STATUS.includes(n.status) || (n.status === "huy_bo" && o.status === "du_thao"))) return "Không được tự chuyển nhiệm vụ sang trạng thái này";
        if (k.includes("status") && ["hoan_thanh", "huy_bo", "chuyen_giao", "tam_dung"].includes(o.status)) return "Nhiệm vụ đã kết thúc – không thể cập nhật";
        if (k.includes("reg") && !(n.reg === "du_thao" || n.reg === "cho_duyet")) return "Không được tự duyệt đăng ký nhiệm vụ";
        return null;
      }
      case "evals": {
        const o = old as unknown as Evaluation | undefined, n = neu as unknown as Evaluation | null;
        if (!n) return "Không được xóa phiếu đánh giá";
        if (ch.id !== `${n.staffId}-${n.month}` || (o && (o.staffId !== n.staffId || o.month !== n.month))) return "Phiếu đánh giá không hợp lệ";
        if (o?.status === "khoa" || locked(n.month)) return "Kỳ đã khóa – không thể thay đổi phiếu đánh giá";
        const t = staff.get(n.staffId); if (!t) return "Không tìm thấy hồ sơ cán bộ";
        const frozen = k.includes("frozen");
        if (n.staffId === me) {
          if (frozen || k.includes("mgrNote") || k.includes("adjustReason") || n.mgr != null) return "Không được tự đánh giá thay lãnh đạo cho chính mình";
          if (n.status !== "nhap" && n.status !== "cho_ld") return "Không được tự chuyển phiếu sang trạng thái này";
          return !o || SELF_EVAL_FROM.includes(o.status) ? null : "Phiếu đã gửi lãnh đạo – không thể sửa";
        }
        const statusOnly = k.every((x) => x === "status" || x === "log");
        if (P("synthesize") && k.every((x) => x === "status" || x === "log" || x === "frozen") && (n.status === "da_th" || n.status === "khoa") && (n.frozen == null || n.status === "khoa")) {
          if (n.status === "khoa") res.refreeze.push(ch.id);
          return null;
        }
        if (frozen) return no("chốt điểm phiếu đánh giá");
        if (P("evaluate") && statusOnly && o?.status === "da_dg" && n.status === "da_th" && scope.has(n.staffId)) return null;
        if (!P("evaluate") || !canEvaluate(db, me, t)) return "Chỉ người quản lý trực tiếp có thẩm quyền theo dõi, đánh giá hồ sơ này";
        if (k.includes("self")) return "Không được sửa phần tự đánh giá của cán bộ";
        return ["da_dg", "tra_lai", "da_th"].includes(n.status) ? null : "Trạng thái phiếu đánh giá không hợp lệ";
      }
      case "ranks": {
        const o = old as unknown as YearRank | undefined, n = neu as unknown as YearRank | null;
        if (!n) return P("catalog") ? null : no("xóa hồ sơ xếp loại");
        if (!o) return P("catalog") && n.final == null && n.status === "cho_th" ? null : no("tạo hồ sơ xếp loại");
        if (ch.id !== n.staffId || o.staffId !== n.staffId) return "Hồ sơ xếp loại không hợp lệ";
        if (o.status === "da_cb") return "Kết quả xếp loại đã công bố – không thể thay đổi";
        for (const f of k) {
          if (f === "final" || f === "decidedAt" || f === "reason") { if (!P("decide")) return no("quyết định mức xếp loại"); if (n.staffId === me) return "Không được tự quyết định mức xếp loại của chính mình"; }
          else if (f === "status") {
            if (n.status === "da_qd") { if (!P("decide")) return no("quyết định mức xếp loại"); }
            else if (n.status === "da_cb") { if (!P("publish") || o.status !== "da_qd" || !n.final) return no("công bố kết quả xếp loại"); }
            else if (!P("propose")) return no("đề xuất mức xếp loại");
          } else if (f === "pSelf") { if (n.staffId !== me && !P("propose")) return no("đề xuất mức xếp loại"); }
          else if (f === "pGroup" || f === "party") { if (!P("propose") && !P("meeting")) return no("ghi kết quả họp nhận xét"); }
          else if (f === "note") { if (!P("propose") && !P("decide")) return no("ghi chú hồ sơ xếp loại"); }
          else if (!P("propose")) return no("đề xuất mức xếp loại");
        }
        if (k.includes("final") && n.final) res.rankChecks.push({ staffId: n.staffId, final: n.final });
        return null;
      }
      case "orgEvals": {
        const o = old as unknown as OrgEval | undefined, n = neu as unknown as OrgEval | null;
        if (!n || !o) return P("catalog") ? null : no("tạo hoặc xóa hồ sơ đánh giá tổ chức");
        const u = db.units.find((x) => x.id === n.unitId);
        const inOrg = wide || u?.orgId === meS.orgId;
        const headRec = role === "dung_dau" && u?.type === "cau_thanh" && u.orgId === meS.orgId;
        const rec = P("org_recognize") || headRec;
        for (const f of k) {
          if (f === "final" || f === "special") { if (!rec) return no("công nhận xếp loại tổ chức"); }
          else if (f === "status") {
            if (n.status === "da_cn") { if (!rec) return no("công nhận xếp loại tổ chức"); }
            else if (n.status === "da_cb") { if (!rec && !P("publish")) return no("công bố xếp loại tổ chức"); }
            else if (!P("org_eval") || !inOrg) return no("tự đánh giá tổ chức");
          } else if (!((P("org_eval") && inOrg) || rec)) return no("tự đánh giá tổ chức");
        }
        return null;
      }
      case "meetings": return P("meeting") || P("propose") ? null : no("tổ chức họp nhận xét, biểu quyết");
      case "petitions": {
        if (!neu) return "Không được xóa kiến nghị";
        if (!old) return neu["staffId"] === me && !neu["response"] && !neu["respondedBy"] ? null : "Chỉ được gửi kiến nghị của chính mình";
        return P("petition_reply") ? null : no("phản hồi kiến nghị");
      }
      case "notices": {
        if (!neu) return "Không được xóa thông báo";
        if (!old) return null;
        const mine = neu["to"] === me || (Array.isArray(neu["roles"]) && neu["roles"].includes(role));
        return mine && k.every((x) => x === "read") ? null : "Chỉ được đánh dấu đã đọc thông báo của mình";
      }
      case "audit": return !old && neu ? null : "Nhật ký hệ thống không được sửa hoặc xóa";
    }
  };
  for (const ch of changes) { const e = one(ch); if (e) return { ...res, error: e }; }
  return res;
}

/** Thu hẹp dữ liệu trả về theo phạm vi của vai trò: cán bộ không nhận hồ sơ của người ngoài phạm vi. */
export function scopeDb(db: Db): Db {
  const role = db.ui.role, me = db.personas[role];
  if (allScope(role)) return db;
  const ids = scopeIds(db);
  const myName = db.staff.find((s) => s.id === me)?.name;
  const seeAudit = role === "qt_don_vi";
  const org = db.staff.find((s) => s.id === me)?.orgId;
  const managerIds = new Set(db.staff.filter((s) => ids.has(s.id)).map((s) => s.managerId));
  return {
    ...db,
    staff: db.staff.filter((s) => ids.has(s.id) || managerIds.has(s.id)).map((s) => (ids.has(s.id) ? s : { ...s, phone: "", email: "", discipline: null })),
    assignments: db.assignments.filter((x) => ids.has(x.staffId)),
    evals: db.evals.filter((x) => ids.has(x.staffId)),
    ranks: db.ranks.filter((x) => ids.has(x.staffId)),
    petitions: db.petitions.filter((x) => ids.has(x.staffId)),
    orgEvals: db.orgEvals.filter((x) => db.units.find((u) => u.id === x.unitId)?.orgId === org),
    meetings: db.meetings.filter((x) => x.attendeeIds.includes(me) || x.evaluateeIds.some((id) => ids.has(id)) || (role !== "can_bo" && db.units.find((u) => u.id === x.unitId)?.orgId === org)),
    plans: db.plans.filter((x) => db.units.find((u) => u.id === x.unitId)?.orgId === org),
    notices: db.notices.filter((n) => n.to === me || n.roles.includes(role) || (!n.to && n.roles.length === 0)),
    audit: seeAudit ? db.audit : db.audit.filter((a) => a.by === myName),
  };
}
