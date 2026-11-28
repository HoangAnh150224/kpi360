import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ArrowDownRight, ArrowUpRight, CircleHelp, Inbox, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { fmt } from "@/lib/kpi/format";
import { RANK, scoreCls } from "@/lib/kpi/roles";
import type { RankKey } from "@/lib/kpi/types";
import { openHelp } from "@/lib/kpi/ui";

export function PageHeader({ title, desc, actions, guide }: { title: string; desc?: string | undefined; actions?: ReactNode; guide?: string | undefined }) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h1 className="truncate text-xl font-semibold tracking-tight text-foreground">{title}</h1>
          <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground" aria-label="Hướng dẫn nhanh" onClick={() => openHelp(guide ?? "chung")}>
            <CircleHelp />
          </Button>
        </div>
        {desc ? <p className="mt-0.5 text-sm text-muted-foreground">{desc}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Panel({ title, desc, actions, children, className, bodyClass }: { title?: ReactNode; desc?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={cn("rounded-[10px] border bg-card shadow-card", className)}>
      {title || actions ? (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-foreground">{title}</h2>
            {desc ? <p className="text-xs text-muted-foreground">{desc}</p> : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-1.5">{actions}</div> : null}
        </header>
      ) : null}
      <div className={cn("p-4", bodyClass)}>{children}</div>
    </section>
  );
}

export function Spark({ data, className }: { data: number[]; className?: string }) {
  if (data.length < 2) return null;
  const lo = Math.min(...data), hi = Math.max(...data), span = hi - lo || 1;
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * 60},${18 - ((v - lo) / span) * 16}`).join(" ");
  return <svg viewBox="0 0 60 20" className={cn("h-5 w-16", className)} aria-hidden><polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" /></svg>;
}

export function Stat({ label, value, sub, icon: Icon, delta, deltaUnit = "", invert, spark, progress, tone = "primary", onClick }: {
  label: string; value: ReactNode; sub?: ReactNode; icon: LucideIcon; delta?: number | null | undefined; deltaUnit?: string; invert?: boolean;
  spark?: number[] | undefined; progress?: number | null | undefined; tone?: "primary" | "info" | "warning" | "danger" | "navy"; onClick?: (() => void) | undefined;
}) {
  const tones = { primary: "bg-primary/10 text-primary", info: "bg-info/10 text-info", warning: "bg-warning/15 text-warning", danger: "bg-destructive/10 text-destructive", navy: "bg-navy/10 text-navy" };
  const good = delta == null ? null : invert ? delta <= 0 : delta >= 0;
  const Tag = onClick ? "button" : "div";
  return (
    <Tag type={onClick ? "button" : undefined} onClick={onClick} className={cn("flex min-w-0 flex-col gap-1.5 rounded-[10px] border bg-card p-3 text-left shadow-card", onClick && "cursor-pointer transition-colors hover:border-primary/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring")}>
      <div className="flex items-center justify-between gap-2">
        <span className="line-clamp-2 text-xs font-medium leading-tight text-muted-foreground">{label}</span>
        <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-md", tones[tone])}><Icon className="h-4 w-4" /></span>
      </div>
      <div className="flex items-end justify-between gap-2">
        <span className="text-2xl font-semibold leading-none tracking-tight text-foreground">{value}</span>
        {spark ? <Spark data={spark} className={tone === "danger" ? "text-destructive" : "text-primary"} /> : null}
      </div>
      {progress != null ? <Bar value={progress} className="h-1" tone={progress >= 90 ? "bg-primary" : progress >= 70 ? "bg-info" : progress >= 50 ? "bg-warning" : "bg-destructive"} /> : null}
      <div className="flex min-h-4 flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
        {delta != null ? (
          <span className={cn("inline-flex items-center font-medium", good ? "text-primary" : "text-destructive")}>
            {delta >= 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
            {delta >= 0 ? "+" : ""}{fmt(delta, 1)}{deltaUnit}
          </span>
        ) : null}
        <span className="truncate">{sub}</span>
      </div>
    </Tag>
  );
}

export function Pill({ cls, children, className }: { cls?: string | undefined; children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium", cls ?? "bg-muted text-muted-foreground border-border", className)}>{children}</span>;
}
export function StatusPill({ map, k }: { map: Record<string, { name: string; cls: string }>; k: string }) {
  const s = map[k];
  return <Pill cls={s?.cls}>{s?.name ?? k}</Pill>;
}
export function RankPill({ k, short = true }: { k: RankKey | null | undefined; short?: boolean }) {
  if (!k) return <span className="text-muted-foreground">—</span>;
  return <Pill cls={RANK[k].cls}>{short ? RANK[k].short : RANK[k].name}</Pill>;
}
export function ScoreText({ v, d = 1, className }: { v: number | null | undefined; d?: number; className?: string }) {
  return <span className={cn("font-semibold tabular-nums", scoreCls(v), className)}>{fmt(v, d)}</span>;
}

export function Empty({ title = "Chưa có dữ liệu", desc, icon: Icon = Inbox, action }: { title?: string; desc?: string; icon?: LucideIcon; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground"><Icon className="h-5 w-5" /></span>
      <p className="text-sm font-medium text-foreground">{title}</p>
      {desc ? <p className="max-w-md text-xs text-muted-foreground">{desc}</p> : null}
      {action}
    </div>
  );
}
export function NoAccess() {
  return <div className="rounded-[10px] border bg-card shadow-card"><Empty icon={ShieldAlert} title="Vai trò hiện tại không được truy cập chức năng này" desc="Hãy chọn vai trò khác trên thanh tiêu đề để trình diễn chức năng. Khi tích hợp hệ thống thật, quyền được kiểm tra tại máy chủ theo phạm vi dữ liệu." /></div>;
}

export function Field({ label, required, error, hint, children, className }: { label: string; required?: boolean; error?: string | undefined; hint?: string; children: ReactNode; className?: string }) {
  const auto = useId();
  const el = isValidElement(children) ? (children as ReactElement<{ id?: string }>) : null;
  const id = el?.props.id ?? auto;
  return (
    <div className={cn("space-y-1", className)}>
      <Label htmlFor={id} className="text-xs font-medium text-foreground">{label}{required ? <span className="text-destructive"> *</span> : null}</Label>
      {el ? cloneElement(el, { id }) : children}
      {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export interface Opt { v: string; l: string }
export function Sel({ value, onChange, options, placeholder, className, label, disabled, id }: { value: string; onChange: (v: string) => void; options: Opt[]; placeholder?: string; className?: string; label?: string; disabled?: boolean; id?: string }) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled ?? false}>
      <SelectTrigger {...(id ? { id } : { "aria-label": label ?? placeholder ?? "Chọn" })} className={cn("h-8 bg-card text-xs", className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className="max-h-72">
        {options.map((o) => <SelectItem key={o.v} value={o.v} className="text-xs">{o.l}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
export function Info({ label, children }: { label: string; children: ReactNode }) {
  return <div className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-sm font-medium text-foreground">{children}</dd></div>;
}
export function Bar({ value, className, tone = "bg-primary" }: { value: number; className?: string; tone?: string }) {
  return <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-muted", className)}><div className={cn("h-full rounded-full", tone)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div>;
}
export function DemoNote({ children }: { children: ReactNode }) {
  return <p className="rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-foreground">{children}</p>;
}
