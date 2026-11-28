import type { ReactElement } from "react";
import { ResponsiveContainer } from "recharts";

export const TT = { contentStyle: { borderRadius: 8, border: "1px solid var(--border)", background: "var(--popover)", fontSize: 12, padding: "6px 10px", boxShadow: "var(--shadow-card)" }, labelStyle: { fontWeight: 600, marginBottom: 2 }, itemStyle: { padding: 0 } } as const;
export const AX = { tick: { fontSize: 11, fill: "var(--muted-foreground)" }, axisLine: { stroke: "var(--border)" }, tickLine: false } as const;
export const LG = { wrapperStyle: { fontSize: 11 }, iconSize: 9 } as const;
export const C = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)", "var(--chart-6)"] as const;
export function Chart({ h = 240, children }: { h?: number; children: ReactElement }) {
  return <div style={{ height: h }} className="w-full"><ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer></div>;
}
export const short = (s: string, n = 14) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
