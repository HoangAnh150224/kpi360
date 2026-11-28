import { produce, type Draft } from "immer";
import { useMemo, useSyncExternalStore } from "react";
import type { Db, Notice, RoleKey, Staff } from "./types";
import { SEED_VERSION, seedDb } from "./seed";
import { buildIx, type Ix } from "./calc";
import { nowStamp, uid } from "./format";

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

export function update(fn: (d: Draft<Db>) => void): void {
  state = produce(getDb(), fn);
  persist();
  listeners.forEach((l) => l());
}
export function resetDemo(): void {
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
