import { produce, type Draft } from "immer";
import { useMemo, useSyncExternalStore } from "react";
import type { Db, Notice, RoleKey, Staff } from "./types";
import { SEED_VERSION, seedDb } from "./seed";
import { buildIx, type Ix } from "./calc";
import { nowStamp, uid } from "./format";
import { diffDb, type Change } from "./sync";
import { toast } from "sonner";

const KEY = "kpi360:db";
let state: Db | null = null;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

function load(): Db {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw) as Db;
      if (d.version === SEED_VERSION && Array.isArray(d.staff)) return d;
    }
  } catch { /* dữ liệu lưu không hợp lệ: khởi tạo lại */ }
  return seedDb();
}
function persist() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    try { if (state) window.localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* hết dung lượng lưu trữ */ }
  }, 400);
}
export function getDb(): Db {
  if (!state) state = load();
  return state;
}
function subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }

export function useDb(): Db { return useSyncExternalStore(subscribe, getDb); }
export function useIx(): Ix { const db = useDb(); return useMemo(() => buildIx(db), [db]); }

/** Lớp lưu trữ từ xa (Lovable Cloud). Khi chưa kết nối, dữ liệu nằm trong trình duyệt (kiểm thử). */
export interface Remote { readOnly: boolean; commit: (changes: Change[]) => void; saveUi: (ui: Db["ui"]) => void }
let remote: Remote | null = null;
export function connect(db: Db, r: Remote): void { state = db; remote = r; listeners.forEach((l) => l()); }
export function disconnect(): void { remote = null; state = null; }
export const isCloud = (): boolean => remote !== null;

export function update(fn: (d: Draft<Db>) => void): void {
  const prev = getDb();
  const next = produce(prev, fn);
  if (next === prev) return;
  if (remote) {
    const changes = diffDb(prev, next);
    if (changes.length && remote.readOnly) { toast.warning("Đang xem thử vai trò khác – thao tác này không được ghi vào dữ liệu"); return; }
    state = next;
    if (next.ui !== prev.ui) remote.saveUi(next.ui);
    if (changes.length) remote.commit(changes);
  } else { state = next; persist(); }
  listeners.forEach((l) => l());
}
export function resetDemo(): void {
  if (remote) return;
  const keep = getDb().ui;
  state = { ...seedDb(), ui: { ...keep, periodId: "M12" } };
  persist();
  listeners.forEach((l) => l());
}

export function me(db: Db): Staff {
  const id = db.personas[db.ui.role];
  return db.staff.find((s) => s.id === id) ?? (db.staff[0] as Staff);
}
export function useMe(): Staff { const db = useDb(); return useMemo(() => me(db), [db]); }

/** Ghi nhật ký thao tác (gọi bên trong update). */
export function audit(d: Draft<Db>, action: string, target: string): void {
  const u = d.staff.find((s) => s.id === d.personas[d.ui.role]);
  d.audit.unshift({ id: uid("l"), t: nowStamp(), by: u?.name ?? "", role: d.ui.role, action, target });
  if (d.audit.length > 400) d.audit.length = 400;
}
export function notify(d: Draft<Db>, n: { type: string; title: string; body: string; to?: string | null; roles?: RoleKey[]; link: string }): void {
  if (d.config.notifyTypes[n.type] === false) return;
  const item: Notice = { id: uid("n"), type: n.type, title: n.title, body: n.body, date: nowStamp(), read: false, to: n.to ?? null, roles: n.roles ?? [], link: n.link };
  d.notices.unshift(item);
}
export function who(d: Draft<Db> | Db): string {
  return d.staff.find((s) => s.id === d.personas[d.ui.role])?.name ?? "";
}
