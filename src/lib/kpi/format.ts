// Ngày mô phỏng cố định để dữ liệu demo ổn định (quá hạn, sắp đến hạn...).
export const DEMO_TODAY = "2026-12-24";

export function norm(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
}
export function match(hay: string, q: string): boolean {
  return q.trim() === "" || norm(hay).includes(norm(q.trim()));
}
export function fmt(n: number | null | undefined, d = 1): string {
  if (n == null || Number.isNaN(n)) return "—";
  return n.toLocaleString("vi-VN", { maximumFractionDigits: d });
}
export function pct(x: number | null | undefined, d = 1): string {
  if (x == null || Number.isNaN(x)) return "—";
  return `${fmt(x * 100, d)}%`;
}
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  const time = iso.length > 10 ? ` ${iso.slice(11, 16)}` : "";
  return `${d}/${m}/${y}${time}`;
}
export function daysDiff(a: string, b: string): number {
  return Math.round((Date.parse(a.slice(0, 10)) - Date.parse(b.slice(0, 10))) / 86400000);
}
export function nowStamp(): string {
  const t = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${DEMO_TODAY}T${p(t.getHours())}:${p(t.getMinutes())}`;
}
export function iso(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
export function round2(n: number): number { return Math.round(n * 100) / 100; }
export function avg(list: number[]): number | null {
  return list.length ? list.reduce((s, x) => s + x, 0) / list.length : null;
}
export function sum(list: number[]): number { return list.reduce((s, x) => s + x, 0); }
export function initials(name: string): string {
  const p = name.trim().split(/\s+/);
  return ((p[p.length - 2]?.[0] ?? "") + (p[p.length - 1]?.[0] ?? "")).toUpperCase();
}
export function uid(prefix: string): string {
  return `${prefix}${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
}
