import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { Evaluation, RankKey, RoleKey, YearRank } from "./types";
import { DOC_KEYS, deepEq, type Change, type Doc } from "./sync";
import { checkChanges, scopeDb } from "./guard";
import { buildIx, computeScore } from "./calc";
import { capStats, rankViolations } from "./actions";
import { nowStamp } from "./format";
import { atomicChanges, accountCount, createAccountRow, deleteAccountRow, dumpDb, fetchDocs, listAccountRows, updateAccountRow, writeChanges, type AccountRow } from "./cloud.server";

const ROLE_KEYS = ["can_bo", "quan_ly", "cap_pho", "dung_dau", "tccb", "tv_hop", "cap_uy", "tham_quyen", "giam_sat", "qt_don_vi", "qt_he_thong"] as const;
const roleZ = z.enum(ROLE_KEYS);
const emailZ = z.string().trim().toLowerCase().email().max(200);
const passZ = z.string().min(8).max(72);

interface Me { role: RoleKey; staffId: string }
type Sb = SupabaseClient<Database>;

/** Vai trò và hồ sơ cán bộ của tài khoản đang gọi, đọc bằng quyền của chính người đó. */
async function whoAmI(supabase: Sb, userId: string): Promise<Me | string> {
  const [p, r] = await Promise.all([
    supabase.from("profiles").select("staff_id,locked").eq("id", userId).maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", userId).limit(1),
  ]);
  const role = r.data?.[0]?.role as RoleKey | undefined;
  if (!p.data || !role) return "Tài khoản chưa được gắn với hồ sơ cán bộ hoặc chưa được cấp vai trò. Hãy liên hệ quản trị hệ thống.";
  if (p.data.locked) return "Tài khoản đã bị khóa. Hãy liên hệ quản trị hệ thống.";
  return { role, staffId: p.data.staff_id };
}

export const loadDb = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ viewAs: roleZ.optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const me = await whoAmI(context.supabase, context.userId);
    if (typeof me === "string") return { ok: false as const, error: me };
    const db = await dumpDb();
    let role = me.role, staffId = me.staffId, readOnly = false;
    if (data.viewAs && data.viewAs !== me.role) {
      if (me.role !== "qt_he_thong") return { ok: false as const, error: "Chỉ quản trị hệ thống được xem thử vai trò khác" };
      role = data.viewAs; staffId = db.personas[role] ?? staffId; readOnly = true;
    }
    db.ui = { role, periodId: "M12", collapsed: false };
    db.personas = { ...db.personas, [role]: staffId };
    return { ok: true as const, json: JSON.stringify(scopeDb(db)), role: me.role, readOnly };
  });

const changeZ = z.object({ c: z.enum(DOC_KEYS), id: z.string().min(1).max(120), data: z.record(z.string(), z.unknown()).nullable(), expected: z.record(z.string(), z.unknown()).nullable() });

export const commitChanges = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ changes: z.array(changeZ).min(1).max(4000) }).parse(d))
  .handler(async ({ data, context }) => {
    const me = await whoAmI(context.supabase, context.userId);
    if (typeof me === "string") return { ok: false as const, error: me };
    let changes = data.changes as Change[];
    // Khóa phiếu hoặc quyết định xếp loại: cần toàn bộ dữ liệu để tính lại điểm chốt và đối chiếu điều kiện.
    const full = changes.some((c) => (c.c === "evals" && c.data?.["status"] === "khoa") || (c.c === "ranks" && c.data?.["final"]));
    const db = await dumpDb(full ? undefined : ["staff", "units", "periods", "config", "meta"]);
    db.ui = { role: me.role, periodId: "M12", collapsed: false };
    db.personas = { ...db.personas, [me.role]: me.staffId };
    const olds = await fetchDocs(changes.map((c) => ({ c: c.c, id: c.id })));
    // Nhật ký chỉ được thêm; việc cắt bớt phía trình duyệt không áp dụng cho máy chủ.
    changes = changes.filter((c) => c.c !== "audit" || (c.data && !olds.has(`audit/${c.id}`)));
    if (changes.some((c) => !deepEq(c.expected, olds.get(`${c.c}/${c.id}`) ?? null))) return { ok: false as const, error: "Hồ sơ đã được người khác cập nhật. Dữ liệu mới đã được tải lại; hãy thực hiện lại thao tác." };
    const meS = db.staff.find((s) => s.id === me.staffId);
    const res = checkChanges(db, olds, changes);
    if (res.error) return { ok: false as const, error: res.error };
    if (res.rankChecks.length) {
      const ix = buildIx(db);
      for (const rc of res.rankChecks) {
        const s = db.staff.find((x) => x.id === rc.staffId);
        const why = s ? rankViolations(db, ix, s, rc.final as RankKey) : ["Không tìm thấy hồ sơ cán bộ"];
        if (why.length) return { ok: false as const, error: `${s?.name ?? rc.staffId}: ${why[0]}` };
      }
      const proposed = new Map(changes.filter((c) => c.c === "ranks" && c.data).map((c) => [c.id, c.data as unknown as YearRank]));
      const nextDb = { ...db, ranks: db.ranks.map((r) => proposed.get(r.staffId) ?? r) };
      const groups = capStats(nextDb, ix);
      for (const rc of res.rankChecks.filter((r) => r.final === "xs")) {
        const s = db.staff.find((x) => x.id === rc.staffId);
        const group = groups.find((g) => g.orgId === s?.orgId && g.group === s?.taskGroup);
        if (group && group.over > 0) return { ok: false as const, error: "Quyết định vượt hạn mức xếp loại xuất sắc của đơn vị và nhóm nhiệm vụ tương đồng" };
      }
    }
    for (const c of changes) {
      if (c.c === "audit" && c.data) c.data = { ...c.data, by: meS?.name ?? "", role: me.role };
      if (c.c === "evals" && c.data && res.refreeze.includes(c.id)) {
        const e = c.data as unknown as Evaluation;
        const s = db.staff.find((x) => x.id === e.staffId);
        if (s) c.data = { ...c.data, frozen: computeScore(db.assignments.filter((a) => a.staffId === e.staffId && a.month === e.month), { ...e, frozen: null }, s, db.config) as unknown as Doc };
      }
    }
    if (changes.length) {
      const saved = await atomicChanges(changes, context.userId);
      if (!saved) return { ok: false as const, error: "Dữ liệu vừa thay đổi bởi tài khoản khác. Hãy thực hiện lại thao tác." };
    }
    return { ok: true as const };
  });

/** Chưa có tài khoản nào: màn hình đăng nhập cho phép tạo tài khoản quản trị đầu tiên. */
export const setupStatus = createServerFn({ method: "GET" }).handler(async () => ({ needsSetup: (await accountCount()) === 0 }));

export const setupAdmin = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ email: emailZ, password: passZ, setupCode: z.string().min(16).max(200) }).parse(d))
  .handler(async ({ data }) => {
    const expected = process.env["KPI_SETUP_CODE"];
    if (!expected || expected !== data.setupCode) return { ok: false as const, error: "Mã thiết lập không đúng" };
    if ((await accountCount()) > 0) return { ok: false as const, error: "Hệ thống đã có tài khoản quản trị. Hãy đăng nhập." };
    const db = await dumpDb(["meta"]);
    const staffId = db.personas["qt_he_thong"];
    if (!staffId) return { ok: false as const, error: "Chưa có dữ liệu ban đầu để gắn tài khoản quản trị" };
    const err = await createAccountRow({ staffId, email: data.email, password: data.password, role: "qt_he_thong" });
    return err ? { ok: false as const, error: err } : { ok: true as const };
  });

async function log(me: Me, userId: string, action: string, target: string): Promise<void> {
  const st = await fetchDocs([{ c: "staff", id: me.staffId }]);
  const id = `l${crypto.randomUUID()}`;
  await writeChanges([{ c: "audit", id, data: { id, t: nowStamp(), by: String(st.get(`staff/${me.staffId}`)?.["name"] ?? ""), role: me.role, action, target } }], userId);
}
const ADMIN_VIEW: RoleKey[] = ["qt_he_thong", "qt_don_vi", "giam_sat"];

export const listAccounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ ok: true; rows: AccountRow[] } | { ok: false; error: string }> => {
    const me = await whoAmI(context.supabase, context.userId);
    if (typeof me === "string") return { ok: false, error: me };
    if (!ADMIN_VIEW.includes(me.role)) return { ok: false, error: "Tài khoản không có thẩm quyền xem danh sách tài khoản" };
    return { ok: true, rows: await listAccountRows() };
  });

const DENY = "Chỉ quản trị hệ thống được cấp, khóa hoặc xóa tài khoản";

export const createAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ staffId: z.string().min(1).max(60), email: emailZ, password: passZ, role: roleZ }).parse(d))
  .handler(async ({ data, context }) => {
    const me = await whoAmI(context.supabase, context.userId);
    if (typeof me === "string") return { ok: false as const, error: me };
    if (me.role !== "qt_he_thong") return { ok: false as const, error: DENY };
    const st = await fetchDocs([{ c: "staff", id: data.staffId }]);
    const s = st.get(`staff/${data.staffId}`);
    if (!s) return { ok: false as const, error: "Không tìm thấy hồ sơ cán bộ" };
    const err = await createAccountRow(data);
    if (err) return { ok: false as const, error: err };
    await log(me, context.userId, "Cấp tài khoản", `${String(s["name"])} – ${data.email}`);
    return { ok: true as const };
  });

export const updateAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ userId: z.string().uuid(), role: roleZ.optional(), locked: z.boolean().optional(), password: passZ.optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const me = await whoAmI(context.supabase, context.userId);
    if (typeof me === "string") return { ok: false as const, error: me };
    if (me.role !== "qt_he_thong") return { ok: false as const, error: DENY };
    if (data.userId === context.userId && (data.role || data.locked !== undefined)) return { ok: false as const, error: "Không được tự đổi vai trò hoặc khóa tài khoản của chính mình" };
    const err = await updateAccountRow(data.userId, { role: data.role, locked: data.locked, password: data.password });
    if (err) return { ok: false as const, error: err };
    await log(me, context.userId, data.password ? "Đặt lại mật khẩu" : data.locked !== undefined ? (data.locked ? "Khóa tài khoản" : "Mở khóa tài khoản") : "Thay đổi vai trò tài khoản", data.userId);
    return { ok: true as const };
  });

export const deleteAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ userId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const me = await whoAmI(context.supabase, context.userId);
    if (typeof me === "string") return { ok: false as const, error: me };
    if (me.role !== "qt_he_thong") return { ok: false as const, error: DENY };
    if (data.userId === context.userId) return { ok: false as const, error: "Không được tự xóa tài khoản của chính mình" };
    const err = await deleteAccountRow(data.userId);
    if (err) return { ok: false as const, error: err };
    await log(me, context.userId, "Xóa tài khoản", data.userId);
    return { ok: true as const };
  });

export const downloadEvidence = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ file: z.string().startsWith("kpi-file:").max(500) }).parse(d))
  .handler(async ({ data, context }) => {
    const me = await whoAmI(context.supabase, context.userId);
    if (typeof me === "string") return { ok: false as const, error: me };
    const db = await dumpDb();
    db.ui.role = me.role; db.personas[me.role] = me.staffId;
    const scoped = scopeDb(db);
    const path = data.file.slice(9);
    const linked = scoped.assignments.some((a) => a.evidence.includes(data.file)) || scoped.meetings.some((m) => m.docs.includes(data.file)) || scoped.orgEvals.some((o) => o.evidence.includes(data.file));
    if (!linked && !path.startsWith(`${context.userId}/`)) return { ok: false as const, error: "Bạn không có quyền xem tệp minh chứng này" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: signed, error } = await supabaseAdmin.storage.from("kpi-evidence").createSignedUrl(path, 120, { download: true });
    if (error || !signed) return { ok: false as const, error: "Không tìm thấy tệp minh chứng" };
    const url = new URL(signed.signedUrl);
    const origin = new URL(import.meta.env["VITE_SUPABASE_URL"]);
    url.host = origin.host; url.protocol = origin.protocol;
    return { ok: true as const, url: url.toString() };
  });
