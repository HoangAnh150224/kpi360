import type { Config, Db, RoleKey } from "./types";

/** Các danh sách của Db được lưu thành từng bản ghi riêng trên Lovable Cloud. */
export const LISTS = ["units", "titles", "staff", "workTypes", "templates", "periods", "assignments", "evals", "ranks", "orgEvals", "meetings", "petitions", "notices", "audit", "plans", "workflows"] as const;
export type ListKey = (typeof LISTS)[number];
export type DocKey = ListKey | "config" | "meta";
export const DOC_KEYS: [DocKey, ...DocKey[]] = [...LISTS, "config", "meta"];
/** Danh sách thêm mới ở đầu (mới nhất trước). */
const NEWEST_FIRST: ListKey[] = ["notices", "audit"];

export type Doc = Record<string, unknown>;
export interface Change { c: DocKey; id: string; data: Doc | null; expected?: Doc | null }

export function keyOf(c: ListKey, x: Doc): string {
  return String(c === "ranks" ? x["staffId"] : c === "orgEvals" ? x["unitId"] : x["id"]);
}
const list = (db: Db, c: ListKey) => db[c] as unknown as Doc[];

/** Các bản ghi thay đổi giữa hai trạng thái (dựa trên chia sẻ cấu trúc của immer). */
export function diffDb(prev: Db, next: Db): Change[] {
  const out: Change[] = [];
  for (const c of LISTS) {
    const a = list(prev, c), b = list(next, c);
    if (a === b) continue;
    const old = new Map(a.map((x) => [keyOf(c, x), x]));
    const ups: Change[] = [];
    for (const x of b) { const id = keyOf(c, x); if (old.get(id) !== x) ups.push({ c, id, data: x, expected: old.get(id) ?? null }); old.delete(id); }
    if (NEWEST_FIRST.includes(c)) ups.reverse();
    out.push(...ups);
    for (const id of old.keys()) out.push({ c, id, data: null, expected: a.find((x) => keyOf(c, x) === id) ?? null });
  }
  if (prev.config !== next.config) out.push({ c: "config", id: "main", data: next.config as unknown as Doc, expected: prev.config as unknown as Doc });
  if (prev.personas !== next.personas) out.push({ c: "meta", id: "personas", data: next.personas as unknown as Doc, expected: prev.personas as unknown as Doc });
  return out;
}

/** Toàn bộ Db thành danh sách bản ghi theo đúng thứ tự lưu. */
export function explode(db: Db): Change[] {
  const out: Change[] = [];
  for (const c of LISTS) {
    const rows = list(db, c).map((x) => ({ c, id: keyOf(c, x), data: x }) as Change);
    if (NEWEST_FIRST.includes(c)) rows.reverse();
    out.push(...rows);
  }
  out.push({ c: "config", id: "main", data: db.config as unknown as Doc }, { c: "meta", id: "personas", data: db.personas as unknown as Doc });
  return out;
}

/** Dựng lại Db từ kết quả đọc cơ sở dữ liệu (mỗi danh sách đã xếp theo thứ tự lưu). */
export function assemble(dump: Record<string, unknown[] | undefined>): Db {
  const get = (c: ListKey) => { const rows = [...(dump[c] ?? [])]; return NEWEST_FIRST.includes(c) ? rows.reverse() : rows; };
  const db = { version: 0, config: (dump["config"]?.[0] ?? {}) as Config, personas: (dump["meta"]?.[0] ?? {}) as Record<RoleKey, string>, ui: { role: "can_bo", periodId: "M12", collapsed: false } } as unknown as Db;
  for (const c of LISTS) (db as unknown as Record<string, unknown>)[c] = get(c);
  return db;
}

export function deepEq(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => deepEq(x, b[i]));
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => deepEq((a as Doc)[k], (b as Doc)[k]));
}
/** Tên các trường khác nhau giữa bản cũ và bản mới. */
export function changedKeys(old: Doc | undefined, neu: Doc): string[] {
  const keys = new Set([...Object.keys(old ?? {}), ...Object.keys(neu)]);
  return [...keys].filter((k) => !deepEq(old?.[k], neu[k]));
}
