import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Json } from "@/integrations/supabase/types";
import type { Db, RoleKey } from "./types";
import { assemble, type Change, type Doc } from "./sync";

/** Truy cập cơ sở dữ liệu bằng quyền máy chủ. Chỉ gọi sau khi đã xác thực tài khoản và vai trò của người thao tác. */
export async function dumpDb(collections?: string[]): Promise<Db> {
  const { data, error } = await supabaseAdmin.rpc("kpi_dump", collections ? { _collections: collections } : {});
  if (error) throw new Error(`kpi_dump: ${error.message}`);
  return assemble((data ?? {}) as Record<string, unknown[]>);
}

export async function fetchDocs(keys: { c: string; id: string }[]): Promise<Map<string, Doc>> {
  const by = new Map<string, string[]>();
  for (const k of keys) by.set(k.c, [...(by.get(k.c) ?? []), k.id]);
  const out = new Map<string, Doc>();
  for (const [c, ids] of by) {
    for (let i = 0; i < ids.length; i += 200) {
      const { data, error } = await supabaseAdmin.from("kpi_docs").select("id,data").eq("collection", c).in("id", ids.slice(i, i + 200));
      if (error) throw new Error(`kpi_docs: ${error.message}`);
      for (const r of data ?? []) out.set(`${c}/${r.id}`, r.data as Doc);
    }
  }
  return out;
}

export async function writeChanges(changes: Change[], userId: string): Promise<void> {
  const now = new Date().toISOString();
  const ups = changes.filter((c) => c.data).map((c) => ({ collection: c.c, id: c.id, data: c.data as Json, updated_at: now, updated_by: userId }));
  for (let i = 0; i < ups.length; i += 400) {
    const { error } = await supabaseAdmin.from("kpi_docs").upsert(ups.slice(i, i + 400), { onConflict: "collection,id" });
    if (error) throw new Error(`kpi_docs: ${error.message}`);
  }
  const dels = new Map<string, string[]>();
  for (const c of changes) if (!c.data) dels.set(c.c, [...(dels.get(c.c) ?? []), c.id]);
  for (const [c, ids] of dels) {
    const { error } = await supabaseAdmin.from("kpi_docs").delete().eq("collection", c).in("id", ids);
    if (error) throw new Error(`kpi_docs: ${error.message}`);
  }
}

export async function accountCount(): Promise<number> {
  const { count, error } = await supabaseAdmin.from("user_roles").select("id", { count: "exact", head: true });
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export interface AccountRow { userId: string; staffId: string; email: string; role: RoleKey; locked: boolean }
export async function listAccountRows(): Promise<AccountRow[]> {
  const [p, r] = await Promise.all([supabaseAdmin.from("profiles").select("id,staff_id,email,locked"), supabaseAdmin.from("user_roles").select("user_id,role")]);
  if (p.error || r.error) throw new Error(p.error?.message ?? r.error?.message ?? "");
  const roles = new Map((r.data ?? []).map((x) => [x.user_id, x.role as RoleKey]));
  return (p.data ?? []).map((x) => ({ userId: x.id, staffId: x.staff_id, email: x.email, role: roles.get(x.id) ?? "can_bo", locked: x.locked }));
}

const authMsg = (m: string) => (/already|registered|exists/i.test(m) ? "Email này đã được dùng cho một tài khoản khác" : /password/i.test(m) ? "Mật khẩu chưa đạt yêu cầu (tối thiểu 8 ký tự, không dùng mật khẩu đã bị lộ)" : "Không tạo hoặc cập nhật được tài khoản");

/** Tạo tài khoản đăng nhập gắn với một hồ sơ cán bộ và một vai trò. Trả về thông báo lỗi hoặc null. */
export async function createAccountRow(a: { staffId: string; email: string; password: string; role: RoleKey }): Promise<string | null> {
  const dup = await supabaseAdmin.from("profiles").select("id").eq("staff_id", a.staffId).maybeSingle();
  if (dup.data) return "Hồ sơ cán bộ này đã có tài khoản";
  const { data, error } = await supabaseAdmin.auth.admin.createUser({ email: a.email, password: a.password, email_confirm: true });
  if (error || !data.user) return authMsg(error?.message ?? "");
  const id = data.user.id;
  const p = await supabaseAdmin.from("profiles").insert({ id, staff_id: a.staffId, email: a.email });
  const r = p.error ? p : await supabaseAdmin.from("user_roles").insert({ user_id: id, role: a.role });
  if (p.error || r.error) { await supabaseAdmin.auth.admin.deleteUser(id); return p.error ? "Hồ sơ cán bộ này đã có tài khoản" : "Không gán được vai trò cho tài khoản"; }
  await patchStaff(a.staffId, { email: a.email, role: a.role, locked: false });
  return null;
}

export async function updateAccountRow(userId: string, v: { role?: RoleKey | undefined; locked?: boolean | undefined; password?: string | undefined }): Promise<string | null> {
  const p = await supabaseAdmin.from("profiles").select("staff_id").eq("id", userId).maybeSingle();
  if (!p.data) return "Không tìm thấy tài khoản";
  if (v.password) { const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, { password: v.password }); if (error) return authMsg(error.message); }
  if (v.locked !== undefined) {
    const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, { ban_duration: v.locked ? "876000h" : "none" });
    if (error) return authMsg(error.message);
    await supabaseAdmin.from("profiles").update({ locked: v.locked }).eq("id", userId);
    await patchStaff(p.data.staff_id, { locked: v.locked });
  }
  if (v.role) {
    await supabaseAdmin.from("user_roles").delete().eq("user_id", userId);
    const { error } = await supabaseAdmin.from("user_roles").insert({ user_id: userId, role: v.role });
    if (error) return "Không gán được vai trò cho tài khoản";
    await patchStaff(p.data.staff_id, { role: v.role });
  }
  return null;
}

export async function deleteAccountRow(userId: string): Promise<string | null> {
  const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
  return error ? "Không xóa được tài khoản" : null;
}

async function patchStaff(staffId: string, patch: Doc): Promise<void> {
  const cur = await supabaseAdmin.from("kpi_docs").select("data").eq("collection", "staff").eq("id", staffId).maybeSingle();
  if (!cur.data) return;
  await supabaseAdmin.from("kpi_docs").update({ data: { ...(cur.data.data as Doc), ...patch } as Json, updated_at: new Date().toISOString() }).eq("collection", "staff").eq("id", staffId);
}

export async function atomicChanges(changes: Change[], userId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin.rpc("kpi_commit", { _changes: changes as unknown as Json, _user_id: userId });
  if (error) throw new Error(error.message);
  return data === true;
}
