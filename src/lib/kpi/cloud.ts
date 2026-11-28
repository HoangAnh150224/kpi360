import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Db, RoleKey } from "./types";
import type { Change } from "./sync";
import { commitChanges, loadDb } from "./cloud.functions";
import { connect, disconnect } from "./store";

/** Phiên làm việc với Lovable Cloud: tải dữ liệu theo tài khoản, gửi thay đổi lên máy chủ theo thứ tự. */
export interface CloudInfo { role: RoleKey | null; readOnly: boolean; saving: number }
let info: CloudInfo = { role: null, readOnly: false, saving: 0 };
const subs = new Set<() => void>();
const set = (p: Partial<CloudInfo>) => { info = { ...info, ...p }; subs.forEach((f) => f()); };
export function useCloud(): CloudInfo {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => info, () => info);
}

let viewAs: RoleKey | undefined;
let chain: Promise<void> = Promise.resolve();
let lastLoad = 0;
const UI_KEY = "kpi360:ui";

export type LoadResult = { ok: true } | { ok: false; error: string };

export async function loadCloud(as?: RoleKey): Promise<LoadResult> {
  const r = await loadDb({ data: as ? { viewAs: as } : {} });
  if (!r.ok) return r;
  const db = JSON.parse(r.json) as Db;
  try {
    const ui = JSON.parse(window.localStorage.getItem(UI_KEY) ?? "{}") as { periodId?: string; collapsed?: boolean };
    if (ui.periodId && db.periods.some((p) => p.id === ui.periodId)) db.ui.periodId = ui.periodId;
    db.ui.collapsed = ui.collapsed === true;
  } catch { /* tùy chọn giao diện không hợp lệ: dùng mặc định */ }
  viewAs = r.readOnly ? as : undefined;
  lastLoad = Date.now();
  connect(db, { readOnly: r.readOnly, commit, saveUi: (ui) => { try { window.localStorage.setItem(UI_KEY, JSON.stringify({ periodId: ui.periodId, collapsed: ui.collapsed })); } catch { /* bỏ qua */ } } });
  set({ role: r.role, readOnly: r.readOnly });
  return { ok: true };
}

function commit(changes: Change[]): void {
  set({ saving: info.saving + 1 });
  chain = chain.then(async () => {
    try {
      const r = await commitChanges({ data: { changes } });
      if (!r.ok) { toast.error(`Máy chủ từ chối thay đổi: ${r.error}`); await loadCloud(viewAs); }
    } catch {
      toast.error("Không lưu được thay đổi lên máy chủ. Dữ liệu đã được tải lại.");
      await loadCloud(viewAs).catch(() => undefined);
    } finally { set({ saving: Math.max(0, info.saving - 1) }); }
  });
}

/** Tải lại dữ liệu khi quay lại cửa sổ sau một thời gian, để thấy thay đổi của người khác. */
export function refreshIfIdle(maxAgeMs = 120_000): void {
  if (info.role && info.saving === 0 && Date.now() - lastLoad > maxAgeMs) void loadCloud(viewAs).catch(() => undefined);
}
export const reloadCloud = (): Promise<LoadResult> => chain.then(() => loadCloud(viewAs));

export function leaveCloud(): void {
  viewAs = undefined; lastLoad = 0;
  disconnect();
  set({ role: null, readOnly: false, saving: 0 });
}
export async function signOut(): Promise<void> {
  await chain.catch(() => undefined);
  await supabase.auth.signOut();
}
