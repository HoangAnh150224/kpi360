import { toast } from "sonner";
import type { Action, Assignment, Db, EvalStatus, Period, RankKey, Source, Staff } from "./types";
import { audit, getDb, notify, update, who } from "./store";
import { bandOf, better, buildIx, capRate, computeScore, excellentCap, periodScore, worse, type Ix } from "./calc";
import { DEMO_TODAY, nowStamp, uid } from "./format";
import { RANK, canEvaluate } from "./roles";

export const ALL_MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
export function periodOf(db: Db): Period { return db.periods.find((p) => p.id === db.ui.periodId) ?? (db.periods[11] as Period); }
export function openMonth(db: Db): number {
  const p = db.periods.find((x) => x.type === "thang" && !["da_khoa", "hoan_thanh", "chua_mo"].includes(x.status));
  return p?.months[0] ?? 12;
}
/** Tháng làm việc: tháng của kỳ đang chọn, hoặc tháng đang mở nếu chọn kỳ quý/năm. */
export function workMonth(db: Db): number { const p = periodOf(db); return p.type === "thang" ? (p.months[0] ?? 12) : openMonth(db); }
export function monthPeriod(db: Db, m: number): Period { return db.periods.find((p) => p.type === "thang" && p.months[0] === m) as Period; }
export function monthLocked(db: Db, m: number): boolean { return monthPeriod(db, m).status === "da_khoa"; }
export const monthName = (m: number) => `Tháng ${String(m).padStart(2, "0")}/2026`;

/** Chặn thao tác sai thẩm quyền ngay tại lớp nghiệp vụ, không chỉ ở giao diện. */
function denied(a: Action, what: string, staffId?: string): boolean {
  const d = getDb();
  const meId = d.personas[d.ui.role];
  if (!d.config.perms[d.ui.role].includes(a)) { toast.error(`Vai trò hiện tại không có thẩm quyền ${what}`); return true; }
  if (staffId && staffId === meId) { toast.error(`Không được tự ${what} cho chính mình`); return true; }
  return false;
}
function log(a: { log: { t: string; by: string; text: string }[] }, by: string, text: string) { a.log.push({ t: nowStamp(), by, text }); }

export interface AssignInput { staffId: string; tplId: string; qty: number; source: Source; start: string; due: string; note: string; month: number }
export function assignTasks(items: AssignInput[], draft: boolean): number {
  let n = 0;
  update((d) => {
    const by = who(d);
    const meId = d.personas[d.ui.role];
    for (const it of items) {
      const t = d.templates.find((x) => x.id === it.tplId);
      if (!t) continue;
      const a: Assignment = {
        id: uid("a"), staffId: it.staffId, tplId: t.id, name: t.name, unit: t.unit, month: it.month, source: it.source, w: t.base * t.weight, qty: it.qty,
        done: 0, accepted: 0, quality: 0, onTime: 0, fails: 0, lates: 0, objective: false, status: draft ? "du_thao" : "da_giao", reg: null,
        assignedAt: DEMO_TODAY, start: it.start, due: it.due, doneAt: null, assignerId: meId, note: it.note, result: "", evidence: [], log: [{ t: nowStamp(), by, text: draft ? "Lưu nháp nhiệm vụ" : "Giao nhiệm vụ" }],
      };
      d.assignments.push(a); n++;
      if (!draft) notify(d, { type: "Nhiệm vụ mới", title: "Bạn được giao nhiệm vụ mới", body: `${by} giao nhiệm vụ “${t.name}” (${it.qty} ${t.unit}), hạn ${it.due.split("-").reverse().join("/")}.`, to: it.staffId, link: "/cong-viec/nhiem-vu" });
    }
    audit(d, draft ? "Lưu nháp giao nhiệm vụ" : "Giao nhiệm vụ", `${n} lượt giao – ${monthName(items[0]?.month ?? 12)}`);
  });
  return n;
}
export function releaseDraft(id: string): void {
  update((d) => { const a = d.assignments.find((x) => x.id === id); if (!a) return; a.status = a.source === "tu_dang_ky" ? "cho_duyet" : "da_giao"; if (a.reg) a.reg = "cho_duyet"; log(a, who(d), a.reg ? "Gửi đăng ký nhiệm vụ" : "Giao nhiệm vụ"); audit(d, a.reg ? "Gửi đăng ký nhiệm vụ" : "Giao nhiệm vụ", a.name); if (a.reg) notify(d, { type: "Nhiệm vụ mới", title: "Có đăng ký nhiệm vụ chờ duyệt", body: `${who(d)} đăng ký “${a.name}”.`, to: a.assignerId, link: "/quan-ly/duyet-dang-ky" }); else notify(d, { type: "Nhiệm vụ mới", title: "Bạn được giao nhiệm vụ mới", body: `${who(d)} giao nhiệm vụ “${a.name}” (${a.qty} ${a.unit}), hạn ${a.due.split("-").reverse().join("/")}.`, to: a.staffId, link: "/cong-viec/nhiem-vu" }); });
}
export function cancelTask(id: string, reason: string): void {
  update((d) => { const a = d.assignments.find((x) => x.id === id); if (!a) return; const wasDraft = a.status === "du_thao"; a.status = "huy_bo"; log(a, who(d), `Hủy bỏ: ${reason}`); audit(d, "Hủy nhiệm vụ", a.name); if (!wasDraft) notify(d, { type: "Nhiệm vụ bị trả lại", title: "Nhiệm vụ đã được hủy bỏ", body: `${who(d)} hủy nhiệm vụ “${a.name}” – không tính vào khối lượng giao của kỳ.`, to: a.staffId, link: "/cong-viec/nhiem-vu" }); });
}

export interface RegInput { tplId: string | null; name: string; unit: string; weight: number; qty: number; reason: string; start: string; due: string; month: number; file: string }
export function registerTask(inp: RegInput, submit: boolean): void {
  update((d) => {
    const s = d.staff.find((x) => x.id === d.personas[d.ui.role]);
    if (!s) return;
    const t = inp.tplId ? d.templates.find((x) => x.id === inp.tplId) : null;
    const a: Assignment = {
      id: uid("a"), staffId: s.id, tplId: t?.id ?? "NEW", name: t?.name ?? inp.name, unit: t?.unit ?? inp.unit, month: inp.month, source: "tu_dang_ky", w: t ? t.base * t.weight : inp.weight, qty: inp.qty,
      done: 0, accepted: 0, quality: 0, onTime: 0, fails: 0, lates: 0, objective: false, status: submit ? "cho_duyet" : "du_thao", reg: submit ? "cho_duyet" : "du_thao",
      assignedAt: DEMO_TODAY, start: inp.start, due: inp.due, doneAt: null, assignerId: s.managerId ?? s.id, note: inp.reason, result: "", evidence: inp.file ? [inp.file] : [], log: [{ t: nowStamp(), by: s.name, text: submit ? "Gửi đăng ký nhiệm vụ" : "Lưu nháp đăng ký" }],
    };
    d.assignments.push(a);
    audit(d, submit ? "Gửi đăng ký nhiệm vụ" : "Lưu nháp đăng ký nhiệm vụ", a.name);
    if (submit && s.managerId) notify(d, { type: "Nhiệm vụ mới", title: "Có đăng ký nhiệm vụ chờ duyệt", body: `${s.name} đăng ký “${a.name}”.`, to: s.managerId, roles: [], link: "/quan-ly/duyet-dang-ky" });
  });
}
export function decideReg(id: string, decision: "duyet" | "bo_sung" | "tu_choi", note: string, weight?: number): void {
  update((d) => {
    const a = d.assignments.find((x) => x.id === id); if (!a) return;
    const by = who(d);
    if (decision === "duyet") {
      a.status = "da_giao"; a.reg = "da_duyet";
      if (weight) a.w = weight;
      if (a.tplId === "NEW") {
        const code = `DX${String(d.templates.filter((t) => t.id.startsWith("DX")).length + 1).padStart(2, "0")}`;
        d.templates.push({ id: code, name: a.name, typeId: "hc", unitScope: "Theo đề xuất", titleScope: "Theo vị trí việc làm", output: "Theo đăng ký", unit: a.unit, complexity: d.config.complexity.find((c) => c.weight === a.w)?.level ?? 2, base: 1, weight: a.w, norm: a.qty, quality: "Theo yêu cầu của người giao", timing: "Theo thời hạn đăng ký", evidence: "Sản phẩm đầu ra", legal: "Bổ sung danh mục – chờ cấp có thẩm quyền phê duyệt hệ số quy đổi", version: 1, effectiveDate: DEMO_TODAY, active: false, history: [{ t: nowStamp(), by, text: "Đề xuất bổ sung từ đăng ký nhiệm vụ" }] });
        a.tplId = code;
      }
    } else if (decision === "bo_sung") { a.reg = "bo_sung"; a.status = "cho_duyet"; }
    else { a.reg = "tu_choi"; a.status = "huy_bo"; }
    log(a, by, `${decision === "duyet" ? "Phê duyệt đăng ký" : decision === "bo_sung" ? "Yêu cầu bổ sung" : "Từ chối đăng ký"}${note ? `: ${note}` : ""}`);
    audit(d, decision === "duyet" ? "Phê duyệt đăng ký nhiệm vụ" : decision === "bo_sung" ? "Yêu cầu bổ sung đăng ký" : "Từ chối đăng ký nhiệm vụ", a.name);
    notify(d, { type: decision === "duyet" ? "Nhiệm vụ được duyệt" : "Nhiệm vụ bị trả lại", title: decision === "duyet" ? "Đăng ký nhiệm vụ đã được duyệt" : decision === "bo_sung" ? "Đăng ký nhiệm vụ cần bổ sung" : "Đăng ký nhiệm vụ bị từ chối", body: `“${a.name}”${note ? ` – ${note}` : ""}`, to: a.staffId, link: "/cong-viec/dang-ky" });
  });
}

export interface ResultInput { done: number; result: string; file: string; quality: string; issue: string; lateReason: string; extend: string; doneAt: string }
export function updateResult(id: string, r: ResultInput, submit: boolean): void {
  update((d) => {
    const a = d.assignments.find((x) => x.id === id); if (!a) return;
    a.done = r.done; a.result = r.result;
    if (r.file && !a.evidence.includes(r.file)) a.evidence.push(r.file);
    if (a.status === "da_giao" || a.status === "yeu_cau_bo_sung") a.status = "dang_thuc_hien";
    const extra = [r.quality && `Chất lượng sơ bộ: ${r.quality}`, r.issue && `Khó khăn: ${r.issue}`, r.lateReason && `Nguyên nhân chậm: ${r.lateReason}`, r.extend && `Đề xuất: ${r.extend}`].filter(Boolean).join("; ");
    log(a, who(d), `Cập nhật kết quả: ${r.done}/${a.qty} ${a.unit}${extra ? ` – ${extra}` : ""}`);
    if (submit) {
      a.status = "cho_xac_nhan"; a.doneAt = r.doneAt || DEMO_TODAY;
      log(a, who(d), "Gửi xác nhận hoàn thành");
      notify(d, { type: "Có hồ sơ cần đánh giá", title: "Nhiệm vụ chờ xác nhận kết quả", body: `${who(d)} báo cáo hoàn thành “${a.name}” (${r.done}/${a.qty} ${a.unit}).`, to: a.assignerId, link: "/quan-ly/xac-nhan" });
    }
    audit(d, submit ? "Gửi xác nhận hoàn thành nhiệm vụ" : "Cập nhật kết quả nhiệm vụ", a.name);
  });
}
export interface ConfirmInput { decision: "dat" | "mot_phan" | "bo_sung" | "chua_dat"; accepted: number; quality: number; onTime: number; objective: boolean; note: string }
export function confirmResult(id: string, c: ConfirmInput): void {
  if (denied("confirm", "xác nhận kết quả nhiệm vụ", getDb().assignments.find((x) => x.id === id)?.staffId)) return;
  update((d) => {
    const a = d.assignments.find((x) => x.id === id); if (!a) return;
    const by = who(d);
    a.objective = c.objective;
    if (c.decision === "bo_sung") { a.status = "yeu_cau_bo_sung"; log(a, by, `Yêu cầu bổ sung: ${c.note}`); }
    else if (c.decision === "chua_dat") { a.fails += 1; a.status = "yeu_cau_bo_sung"; log(a, by, `Xác nhận chưa đạt (lần ${a.fails}): ${c.note}`); }
    else {
      a.accepted = Math.min(c.accepted, a.qty); a.quality = Math.min(c.quality, a.accepted); a.onTime = Math.min(c.onTime, a.accepted);
      if (a.doneAt && a.doneAt.slice(0, 10) > a.due && a.lates === 0) a.lates = 1;
      a.status = "hoan_thanh";
      log(a, by, `${c.decision === "dat" ? "Xác nhận đạt" : "Xác nhận một phần"}: công nhận ${a.accepted}/${a.qty} ${a.unit}; đạt chất lượng ${a.quality}; đúng tiến độ ${a.onTime}${c.objective ? "; ghi nhận nguyên nhân khách quan" : ""}${c.note ? ` – ${c.note}` : ""}`);
    }
    audit(d, "Xác nhận kết quả nhiệm vụ", `${a.name} – ${{ dat: "đạt", mot_phan: "một phần", bo_sung: "yêu cầu bổ sung", chua_dat: "chưa đạt" }[c.decision]}`);
    notify(d, { type: c.decision === "dat" || c.decision === "mot_phan" ? "Kết quả đánh giá đã xác nhận" : "Nhiệm vụ bị trả lại", title: c.decision === "dat" || c.decision === "mot_phan" ? "Kết quả nhiệm vụ đã được xác nhận" : "Nhiệm vụ cần bổ sung", body: `“${a.name}”${c.note ? ` – ${c.note}` : ""}`, to: a.staffId, link: "/cong-viec/nhiem-vu" });
  });
}

export interface SelfInput { self: number[]; mgmt: { d: number; e: number; f: number }; strengths: string; weaknesses: string; explain: string; plan: string; cNotes: string[] }
export function saveSelf(staffId: string, month: number, v: SelfInput, submit: boolean): void {
  update((d) => {
    let e = d.evals.find((x) => x.id === `${staffId}-${month}`);
    if (!e) { e = { id: `${staffId}-${month}`, staffId, month, self: null, mgr: null, mgmt: { d: 100, e: 100, f: 100 }, status: "chua", strengths: "", weaknesses: "", explain: "", plan: "", mgrNote: "", adjustReason: "", frozen: null, log: [] }; d.evals.push(e); }
    e.self = v.self; e.mgmt = v.mgmt; e.strengths = v.strengths; e.weaknesses = v.weaknesses; e.explain = v.explain; e.plan = v.plan; e.cNotes = v.cNotes;
    e.status = submit ? "cho_ld" : "nhap"; e.mgr = null;
    log(e, who(d), submit ? "Gửi phiếu tự đánh giá" : "Lưu nháp phiếu tự đánh giá");
    audit(d, submit ? "Gửi phiếu tự đánh giá" : "Lưu nháp phiếu tự đánh giá", monthName(month));
    const s = d.staff.find((x) => x.id === staffId);
    if (submit && s?.managerId) notify(d, { type: "Có hồ sơ cần đánh giá", title: "Có phiếu tự đánh giá chờ đánh giá", body: `${s.name} đã gửi phiếu tự đánh giá ${monthName(month)}.`, to: s.managerId, link: "/quan-ly/danh-gia" });
  });
}
export function leaderEval(evalId: string, v: { mgr: number[]; mgmt: { d: number; e: number; f: number }; note: string; reason: string }, decision: "xong" | "tra_lai"): void {
  const db0 = getDb(); const e0 = db0.evals.find((x) => x.id === evalId); const s0 = db0.staff.find((x) => x.id === e0?.staffId);
  if (denied("evaluate", "đánh giá", s0?.id)) return;
  if (s0 && !canEvaluate(db0, db0.personas[db0.ui.role], s0)) return void toast.error("Chỉ người quản lý trực tiếp có thẩm quyền theo dõi, đánh giá hồ sơ này");
  update((d) => {
    const e = d.evals.find((x) => x.id === evalId); if (!e) return;
    const by = who(d);
    e.mgrNote = v.note; e.adjustReason = v.reason;
    if (decision === "tra_lai") { e.status = "tra_lai"; log(e, by, `Trả lại yêu cầu bổ sung: ${v.note}`); }
    else { e.mgr = v.mgr; e.mgmt = v.mgmt; e.status = "da_dg"; log(e, by, `Hoàn thành đánh giá${v.reason ? ` – điều chỉnh: ${v.reason}` : ""}`); }
    audit(d, decision === "xong" ? "Hoàn thành đánh giá cán bộ" : "Trả lại phiếu tự đánh giá", `${d.staff.find((s) => s.id === e.staffId)?.name ?? ""} – ${monthName(e.month)}`);
    notify(d, { type: decision === "xong" ? "Kết quả đánh giá đã xác nhận" : "Nhiệm vụ bị trả lại", title: decision === "xong" ? `Kết quả đánh giá ${monthName(e.month)} đã được xác nhận` : "Phiếu tự đánh giá bị trả lại", body: v.note || "Xem chi tiết tại phiếu đánh giá.", to: e.staffId, link: decision === "xong" ? "/cong-viec/ket-qua" : "/cong-viec/tu-danh-gia" });
  });
}
export function forwardHr(evalIds: string[]): number {
  let n = 0;
  update((d) => {
    for (const id of evalIds) { const e = d.evals.find((x) => x.id === id); if (e && e.status === "da_dg") { e.status = "da_th"; log(e, who(d), "Chuyển cơ quan tổng hợp"); n++; } }
    audit(d, "Chuyển cơ quan tổng hợp", `${n} hồ sơ`);
    if (n) notify(d, { type: "Có yêu cầu tổng hợp", title: "Có hồ sơ đánh giá chuyển tổng hợp", body: `${who(d)} chuyển ${n} hồ sơ đánh giá.`, roles: ["tccb"], link: "/to-chuc/tong-hop-ky" });
  });
  return n;
}
export function synthesize(month: number): number {
  let n = 0;
  update((d) => {
    for (const e of d.evals) if (e.month === month && e.status === "da_dg") { e.status = "da_th"; log(e, who(d), "Tổng hợp tự động"); n++; }
    const p = d.periods.find((x) => x.type === "thang" && x.months[0] === month); if (p && p.status !== "da_khoa") p.status = "tong_hop";
    audit(d, "Tổng hợp tự động", `${monthName(month)} – ${n} hồ sơ`);
  });
  return n;
}
export function lockMonth(month: number): void {
  if (denied("synthesize", "tổng hợp, khóa kết quả kỳ")) return;
  update((d) => {
    const cfg = d.config;
    for (const e of d.evals) {
      if (e.month !== month) continue;
      const s = d.staff.find((x) => x.id === e.staffId); if (!s) continue;
      if (e.status === "da_dg" || e.status === "da_th") {
        e.frozen = computeScore(d.assignments.filter((a) => a.staffId === e.staffId && a.month === month), e, s, cfg);
        e.status = "khoa";
      }
    }
    const p = d.periods.find((x) => x.type === "thang" && x.months[0] === month);
    if (p) { p.status = "da_khoa"; p.history.push({ t: nowStamp(), by: who(d), text: "Khóa kết quả kỳ" }); }
    audit(d, "Khóa kết quả kỳ", monthName(month));
    notify(d, { type: "Kết quả đánh giá đã xác nhận", title: `Kết quả ${monthName(month)} đã được khóa`, body: "Điểm KPI của các hồ sơ đã được lãnh đạo đánh giá đã chốt, không thay đổi khi sửa quy chế sau này.", roles: ["can_bo", "quan_ly", "cap_pho", "dung_dau", "tv_hop", "cap_uy"], link: "/cong-viec/ket-qua" });
  });
}
export function remind(staffIds: string[], title: string, body: string, link: string): void {
  update((d) => { for (const id of staffIds) notify(d, { type: "Đến hạn tự đánh giá", title, body, to: id, link }); audit(d, "Gửi nhắc việc", `${title} – ${staffIds.length} người`); });
  toast.success(`Đã gửi nhắc việc tới ${staffIds.length} người`);
}

// ---------- Xếp loại cuối năm
export function yearAvg(ix: Ix, staffId: string): number | null { return periodScore(ix, staffId, ALL_MONTHS).total; }
/** Nghỉ ốm, thai sản: xếp loại theo thời gian làm việc thực tế (khoản 2 Điều 11 NĐ 335, khoản 2 Điều 14 NĐ 233). */
export const onLeave = (s: Staff): boolean => /thai sản|ốm/i.test(s.status);
export interface Cond { ok: boolean; notes: string[]; forced: RankKey | "none" | null }
export function conditions(db: Db, s: Staff, ix: Ix): Cond {
  const notes: string[] = [];
  let forced: Cond["forced"] = null;
  const leave = onLeave(s);
  if (s.monthsWorked < 6 && !leave) { notes.push("Thời gian công tác trong năm chưa đủ 06 tháng – không xếp loại"); forced = "none"; }
  if (s.discipline) { notes.push(`Bị xử lý kỷ luật trong năm: ${s.discipline}`); forced = "kht"; }
  if (leave) notes.push(`${s.status} – xếp loại theo thời gian làm việc thực tế`);
  if (s.isHead) {
    const oe = db.orgEvals.find((o) => o.unitId === s.unitId);
    const r = oe?.final ?? oe?.proposed;
    if (r) notes.push(`Người đứng đầu: mức xếp loại không cao hơn mức của tổ chức (${RANK[r].short})`);
  }
  const p = periodScore(ix, s.id, ALL_MONTHS);
  if (p.missing > 0) notes.push(`Còn ${p.missing} kỳ chưa có kết quả đánh giá`);
  return { ok: forced == null, notes, forced };
}
export { worse };
/** Tỷ lệ xuất sắc áp dụng cho một cơ quan, đơn vị. */
export function orgRate(db: Db, orgId: string): { rate: number; special: boolean } {
  const oe = db.orgEvals.find((o) => o.unitId === orgId);
  const decree = db.units.find((u) => u.id === orgId)?.decree ?? "335";
  const rate = capRate(db.config, decree, oe?.special ?? false, oe?.final ?? null);
  return { rate, special: rate > Math.min(db.config.rateNormal, 20) };
}
/** Lý do một mức xếp loại không được phép quyết định cho cán bộ (rỗng: hợp lệ). */
export function rankViolations(db: Db, ix: Ix, s: Staff, final: RankKey): string[] {
  const c = conditions(db, s, ix); const v = yearAvg(ix, s.id);
  if (c.forced === "none") return ["Thời gian công tác trong năm chưa đủ 06 tháng – không xếp loại chất lượng"];
  if (v == null) return ["Chưa có điểm theo dõi, đánh giá để xếp loại"];
  const out: string[] = [];
  if (c.forced === "kht" && final !== "kht") out.push("Bị xử lý kỷ luật trong năm đánh giá – chỉ được xếp loại không hoàn thành nhiệm vụ");
  if (better(final, bandOf(v))) out.push(`Mức ${RANK[final].short} cao hơn mức tương ứng với điểm năm (${v} điểm – ${RANK[bandOf(v)].short})`);
  if (s.isHead) { const oe = db.orgEvals.find((o) => o.unitId === s.unitId); const lim = oe?.final ?? oe?.proposed; if (lim && better(final, lim)) out.push(`Người đứng đầu không được xếp loại cao hơn mức của tổ chức (${RANK[lim].short})`); }
  return out;
}
export function effRank(db: Db, ix: Ix, s: Staff): RankKey | null {
  const r = db.ranks.find((x) => x.staffId === s.id);
  if (r?.final) return r.final;
  if (r?.pHr) return r.pHr;
  const v = yearAvg(ix, s.id);
  return v == null || (s.monthsWorked < 6 && !onLeave(s)) ? null : bandOf(v, db.config);
}
export interface CapRow { orgId: string; group: string; n: number; nGood: number; nXs: number; rate: number; cap: number; over: number; special: boolean }
export function capStats(db: Db, ix: Ix): CapRow[] {
  const map = new Map<string, CapRow>();
  for (const s of db.staff) {
    const k = `${s.orgId}|${s.taskGroup}`;
    const { rate, special } = orgRate(db, s.orgId);
    const row = map.get(k) ?? { orgId: s.orgId, group: s.taskGroup, n: 0, nGood: 0, nXs: 0, rate, cap: 0, over: 0, special };
    const r = effRank(db, ix, s);
    row.n++; if (r === "xs" || r === "tot") row.nGood++; if (r === "xs") row.nXs++;
    map.set(k, row);
  }
  return [...map.values()].map((r) => { const cap = excellentCap(r.nGood, r.rate); return { ...r, cap, over: Math.max(0, r.nXs - cap) }; });
}
/** Đề xuất tự động: theo điểm, điều kiện đặc biệt và hạn mức xuất sắc theo đơn vị × nhóm nhiệm vụ tương đồng. */
export function autoPropose(orgId: string): number {
  const db = getDb(); const ix = buildIx(db);
  const out = new Map<string, RankKey | null>();
  const list = db.staff.filter((s) => s.orgId === orgId);
  const { rate } = orgRate(db, orgId);
  const groups = new Map<string, Staff[]>();
  for (const s of list) groups.set(s.taskGroup, [...(groups.get(s.taskGroup) ?? []), s]);
  for (const g of groups.values()) {
    const base = new Map<string, RankKey | null>();
    for (const s of g) {
      const c = conditions(db, s, ix); const v = yearAvg(ix, s.id);
      let b: RankKey | null = v == null || c.forced === "none" ? null : c.forced ?? bandOf(v, db.config);
      if (b && s.isHead) { const oe = db.orgEvals.find((o) => o.unitId === s.unitId); const lim = oe?.final ?? oe?.proposed; if (lim) b = worse(b, lim); }
      base.set(s.id, b);
    }
    const good = g.filter((s) => { const b = base.get(s.id); return b === "xs" || b === "tot"; }).length;
    const cap = excellentCap(good, rate);
    let k = 0;
    for (const s of [...g].sort((a, b) => (yearAvg(ix, b.id) ?? 0) - (yearAvg(ix, a.id) ?? 0))) {
      let b = base.get(s.id) ?? null;
      if (b === "xs") { if (k < cap) k++; else b = "tot"; }
      out.set(s.id, b);
    }
  }
  update((d) => {
    for (const r of d.ranks) {
      if (!out.has(r.staffId) || r.status === "da_qd" || r.status === "da_cb") continue;
      const b = out.get(r.staffId) ?? null;
      r.pHr = b; if (b && !r.pSelf) { const v = yearAvg(ix, r.staffId); r.pSelf = v == null ? null : bandOf(v, d.config); }
      if (r.status === "cho_th") r.status = b ? "da_dx" : "cho_th";
    }
    audit(d, "Đề xuất xếp loại tự động", `${d.units.find((u) => u.id === orgId)?.name ?? orgId} – áp dụng hạn mức ${rate}%`);
  });
  return out.size;
}
export function submitRanks(orgId: string): number {
  let n = 0;
  update((d) => {
    const ids = new Set(d.staff.filter((s) => s.orgId === orgId).map((s) => s.id));
    for (const r of d.ranks) if (ids.has(r.staffId) && r.status === "da_dx" && r.pHr) { r.status = "cho_qd"; if (!r.pGroup) r.pGroup = r.pHr; n++; }
    audit(d, "Trình cấp có thẩm quyền", `Hồ sơ xếp loại – ${d.units.find((u) => u.id === orgId)?.name ?? orgId} (${n} hồ sơ)`);
    if (n) notify(d, { type: "Có yêu cầu tổng hợp", title: "Hồ sơ xếp loại chờ quyết định", body: `${d.units.find((u) => u.id === orgId)?.name ?? ""}: ${n} hồ sơ xếp loại năm 2026.`, roles: ["tham_quyen"], link: "/to-chuc/phe-duyet" });
  });
  return n;
}
export interface DecideResult { done: number; skipped: { id: string; name: string; reasons: string[] }[] }
/** Quyết định mức xếp loại; hồ sơ vi phạm điều kiện bắt buộc của nghị định bị bỏ qua và trả về lý do. */
export function decideRank(staffIds: string[], final: RankKey | null, reason: string, note: string): DecideResult {
  const res: DecideResult = { done: 0, skipped: [] };
  if (denied("decide", "quyết định mức xếp loại")) return res;
  const db0 = getDb(); const ix = buildIx(db0); const meId = db0.personas[db0.ui.role];
  const okIds: string[] = [];
  for (const id of staffIds) {
    const s = db0.staff.find((x) => x.id === id); const r = db0.ranks.find((x) => x.staffId === id);
    if (!s || !r || r.status === "da_cb") continue;
    const f = final ?? r.pHr;
    const reasons = id === meId ? ["Không được tự quyết định mức xếp loại của chính mình"] : f ? rankViolations(db0, ix, s, f) : ["Chưa có mức đề xuất"];
    if (reasons.length) res.skipped.push({ id, name: s.name, reasons }); else okIds.push(id);
  }
  res.done = okIds.length;
  if (!okIds.length) return res;
  staffIds = okIds;
  update((d) => {
    for (const id of staffIds) {
      const r = d.ranks.find((x) => x.staffId === id); if (!r || r.status === "da_cb") continue;
      r.final = final ?? r.pHr; r.reason = reason; if (note) r.note = note; r.status = "da_qd"; r.decidedAt = DEMO_TODAY;
    }
    audit(d, "Quyết định mức xếp loại", `${staffIds.length} hồ sơ${final ? ` – ${RANK[final].short}` : " – theo mức đề xuất"}`);
    notify(d, { type: "Có yêu cầu tổng hợp", title: "Hồ sơ xếp loại đã có quyết định, chờ công bố", body: `${who(d)} đã quyết định mức xếp loại của ${staffIds.length} hồ sơ.`, roles: ["tccb", "tham_quyen"], link: "/to-chuc/cong-bo" });
  });
  return res;
}
export function publishRanks(staffIds: string[]): void {
  if (denied("publish", "công bố kết quả xếp loại")) return;
  update((d) => {
    for (const id of staffIds) {
      const r = d.ranks.find((x) => x.staffId === id); if (!r || r.status !== "da_qd" || !r.final) continue;
      r.status = "da_cb";
      notify(d, { type: "Kết quả xếp loại được công bố", title: "Kết quả xếp loại chất lượng năm 2026", body: `Mức xếp loại: ${RANK[r.final].name}.`, to: id, link: "/cong-viec/lich-su" });
    }
    audit(d, "Công bố kết quả xếp loại", `${staffIds.length} hồ sơ – đã khóa`);
  });
}
export const EVAL_ORDER: EvalStatus[] = ["chua", "nhap", "cho_ld", "tra_lai", "da_dg", "da_th", "khoa"];
