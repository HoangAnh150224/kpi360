import { useMemo, useState } from "react";
import { Bar as RBar, BarChart, CartesianGrid, Cell, ComposedChart, ReferenceArea, Legend, Line, LineChart, Pie, PieChart, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import { AlarmClock, AlertTriangle, Building2, CheckCircle2, ChevronRight, ClipboardList, FileSpreadsheet, FileText, Filter, Gauge, Printer, RotateCcw, SlidersHorizontal, Timer, Users, UserCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { update, useDb, useIx } from "@/lib/kpi/store";
import { openStaff, openTask } from "@/lib/kpi/ui";
import { A_STATUS, BAND_LABEL, E_STATUS, O_STATUS, RANK, RANK_KEYS, R_STATUS, SOURCE, decreeName, roleName, scopeStaff, unitName } from "@/lib/kpi/roles";
import { avg, fmt, fmtDate, match, pct, sum, daysDiff, DEMO_TODAY } from "@/lib/kpi/format";
import { bandOf, binIndex, scoreBins, isCounted, isDueSoon, isOverdue, periodScore, type PScore } from "@/lib/kpi/calc";
import { ALL_MONTHS, EVAL_ORDER, capStats, conditions, monthName, openMonth, periodOf, remind, yearAvg } from "@/lib/kpi/actions";
import { decreeOf, evalDoc, titleName } from "@/lib/kpi/docs";
import { pdfDoc } from "@/lib/kpi/export";
import { allowed, findItem } from "@/lib/kpi/menu";
import type { Assignment, PeriodType, RankKey, Staff } from "@/lib/kpi/types";
import { AX, C, Chart, LG, TT, short } from "../charts";
import { DataTable, runExport, type Col } from "../DataTable";
import { Bar, DemoNote, Empty, PageHeader, Panel, Pill, RankPill, ScoreText, Sel, Stat, StatusPill } from "../common";
import { useGo } from "../nav";

interface F { mgr: string; mgmt: string; org: string; unit: string; kind: string; tgroup: string; pos: string; band: string; status: string; q: string }
const F0: F = { mgr: "all", mgmt: "all", org: "all", unit: "all", kind: "all", tgroup: "all", pos: "all", band: "all", status: "all", q: "" };
interface Row { s: Staff; cur: PScore; prev: PScore | null; band: RankKey | null; final: RankKey | null; rstatus: string }
interface GRow { id: string; full: string; n: number; has: boolean; diem: number; diff: number | null; tasks: number; doneRate: number | null; c: number; overdue: number; evalRate: number }
type Detail = { title: string; staff?: Row[]; tasks?: Assignment[]; units?: GRow[] } | null;
type ViewKey = "all" | "cao" | "chuy" | "giam" | "chua";
const VIEWS: { k: ViewKey; l: string; fn: (r: Row) => boolean }[] = [
  { k: "all", l: "Tất cả", fn: () => true },
  { k: "cao", l: "Từ 90 điểm", fn: (r) => r.cur.total != null && r.cur.total >= 90 },
  { k: "chuy", l: "Cần chú ý", fn: (r) => (r.cur.total != null && r.cur.total < 70) || r.cur.nOverdue > 0 },
  { k: "giam", l: "Giảm điểm", fn: (r) => r.cur.total != null && r.prev?.total != null && r.cur.total < r.prev.total },
  { k: "chua", l: "Chưa có kết quả", fn: (r) => r.cur.total == null },
];
function Seg<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: [T, string][]; label: string }) {
  return <div role="group" aria-label={label} className="inline-flex flex-wrap rounded-md border bg-muted p-0.5">{items.map(([v, l]) => <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)} className={cn("cursor-pointer whitespace-nowrap rounded px-2 py-1 text-xs font-medium", value === v ? "bg-card text-foreground shadow-card" : "text-muted-foreground hover:text-foreground")}>{l}</button>)}</div>;
}
const PT: [PeriodType, string][] = [["thang", "Tháng"], ["quy", "Quý"], ["6thang", "6 tháng"], ["nam", "Năm"]];
const STATUS_KEYS = ["hoan_thanh", "dang_thuc_hien", "qua_han", "chua_thuc_hien"] as const;

export function Dashboard() {
  const db = useDb(); const ix = useIx(); const go = useGo();
  const per = periodOf(db);
  const [draft, setDraft] = useState<F>(F0);
  const [f, setF] = useState<F>(F0);
  const [dPer, setDPer] = useState<{ type: PeriodType; id: string } | null>(null);
  const [tab, setTab] = useState("tq");
  const [detail, setDetail] = useState<Detail>(null);
  const [tm, setTm] = useState<"diem" | "tyle" | "quahan">("diem");
  const [sev, setSev] = useState<"all" | "danger" | "warning" | "info">("all");
  const [view, setView] = useState<ViewKey>("all");
  const role = db.ui.role;
  const curPer = dPer ?? { type: per.type, id: per.id };
  const scope = useMemo(() => scopeStaff(db), [db]);
  const orgs = useMemo(() => db.units.filter((u) => u.id === u.orgId && scope.some((s) => s.orgId === u.id)), [db.units, scope]);
  const typePeriods = db.periods.filter((p) => p.type === per.type);
  const prevPer = typePeriods[typePeriods.findIndex((p) => p.id === per.id) - 1];

  const base = useMemo(() => scope.filter((s) =>
    (f.mgmt === "all" || (f.mgmt === "so" ? ["so", "bv", "cdc"].includes(s.orgId) : ["xa", "tyt"].includes(s.orgId))) &&
    (f.org === "all" || s.orgId === f.org) && (f.unit === "all" || s.unitId === f.unit) && (f.kind === "all" || f.kind === "org" || s.kind === f.kind) &&
    (f.mgr === "all" || (f.mgr === "ql") === s.isManager) && (f.tgroup === "all" || s.taskGroup === f.tgroup) && (f.pos === "all" || s.position === f.pos) && match(`${s.name} ${s.code}`, f.q)), [scope, f]);

  const rows = useMemo<Row[]>(() => base.map((s) => {
    const cur = periodScore(ix, s.id, per.months);
    const r = db.ranks.find((x) => x.staffId === s.id);
    return { s, cur, prev: prevPer ? periodScore(ix, s.id, prevPer.months) : null, band: cur.total == null ? null : bandOf(cur.total, db.config), final: r?.status === "da_cb" ? r.final : null, rstatus: r?.status ?? "cho_th" };
  }).filter((r) => (f.band === "all" || r.band === f.band) && (f.status === "all" || r.cur.status === f.status)), [base, ix, per, prevPer, db.ranks, db.config, f.band, f.status]);

  const ids = useMemo(() => new Set(rows.map((r) => r.s.id)), [rows]);
  const tasks = useMemo(() => db.assignments.filter((a) => ids.has(a.staffId) && per.months.includes(a.month) && isCounted(a)), [db.assignments, ids, per]);
  const level: "org" | "unit" | "staff" = new Set(rows.map((r) => r.s.orgId)).size > 1 ? "org" : new Set(rows.map((r) => r.s.unitId)).size > 1 ? "unit" : "staff";
  const keyOf = (s: Staff) => (level === "org" ? s.orgId : level === "unit" ? s.unitId : s.id);
  const nameOf = (id: string) => (level === "staff" ? db.staff.find((s) => s.id === id)?.name ?? id : db.units.find((u) => u.id === id)?.short ?? id);

  const k = useMemo(() => {
    const agg = (list: PScore[]) => {
      const tot = list.map((x) => x.total).filter((v): v is number => v != null);
      const n = sum(list.map((x) => x.n)), nd = sum(list.map((x) => x.nDone));
      const cs = list.map((x) => x.c).filter((v): v is number => v != null);
      return { avg: avg(tot), done: n ? nd / n : null, ontime: avg(cs), overdue: sum(list.map((x) => x.nOverdue)), evaluated: list.length ? tot.length / list.length : null };
    };
    const cur = agg(rows.map((r) => r.cur));
    const prev = prevPer ? agg(rows.map((r) => r.prev).filter((x): x is PScore => x != null)) : null;
    const evs = db.evals.filter((e) => ids.has(e.staffId) && per.months.includes(e.month));
    const pending = evs.filter((e) => ["cho_ld", "tra_lai", "da_dg"].includes(e.status)).length + tasks.filter((a) => a.status === "cho_xac_nhan").length + db.assignments.filter((a) => ids.has(a.staffId) && a.reg === "cho_duyet").length;
    const series = ALL_MONTHS.map((m) => {
      const list = rows.map((r) => ix.metrics.get(`${r.s.id}-${m}`)).filter((x) => x?.has);
      const ok = list.filter((x) => !x!.provisional);
      const n = sum(list.map((x) => x!.n));
      return { m, name: `T${m}`, avg: ok.length ? Math.round((sum(ok.map((x) => x!.total)) / ok.length) * 10) / 10 : null, chung: ok.length ? Math.round((sum(ok.map((x) => x!.general)) / ok.length) * 10) / 10 : null, nv: ok.length ? Math.round((sum(ok.map((x) => x!.task)) / ok.length) * 10) / 10 : null, done: n ? (sum(list.map((x) => x!.nDone)) / n) * 100 : 0, overdue: sum(list.map((x) => x!.nOverdue)), cRate: list.length ? (sum(list.map((x) => x!.c)) / list.length) * 100 : 0 };
    });
    return { cur, prev, pending, series, units: new Set(rows.map((r) => r.s.unitId)).size };
  }, [rows, prevPer, db.evals, db.assignments, ids, per, tasks, ix]);

  const mkGroups = (key: (s: Staff) => string, label: (id: string) => string) => {
    const map = new Map<string, Row[]>();
    for (const r of rows) map.set(key(r.s), [...(map.get(key(r.s)) ?? []), r]);
    return [...map.entries()].map(([id, list]) => {
      const tot = list.map((x) => x.cur.total).filter((v): v is number => v != null);
      const tk = tasks.filter((a) => list.some((x) => x.s.id === a.staffId));
      const m = (g: (x: PScore) => number | null) => avg(list.map((x) => g(x.cur)).filter((v): v is number => v != null)) ?? 0;
      const st = Object.fromEntries(EVAL_ORDER.map((s) => [s, 0])) as Record<string, number>;
      for (const x of list) st[x.cur.status] = (st[x.cur.status] ?? 0) + 1;
      const pv = list.map((x) => x.prev?.total).filter((v): v is number => v != null);
      const nT = sum(list.map((x) => x.cur.n));
      const r1 = (v: number) => Math.round(v * 10) / 10;
      return {
        ...st, has: tot.length > 0, tasks: nT, overdue: sum(list.map((x) => x.cur.nOverdue)), doneRate: nT ? r1((sum(list.map((x) => x.cur.nDone)) / nT) * 100) : null,
        evalRate: r1((tot.length / list.length) * 100), diff: tot.length && pv.length ? r1(sum(tot) / tot.length - sum(pv) / pv.length) : null,
        id, name: short(label(id), 16), full: label(id), n: list.length, diem: tot.length ? Math.round((sum(tot) / tot.length) * 10) / 10 : 0,
        chung: Math.round(m((x) => x.general) * 10) / 10, nv: Math.round(m((x) => x.task) * 10) / 10, a: Math.round(m((x) => x.a) * 1000) / 10, b: Math.round(m((x) => x.b) * 1000) / 10, c: Math.round(m((x) => x.c) * 1000) / 10,
        hoan_thanh: tk.filter((a) => a.status === "hoan_thanh").length, qua_han: tk.filter((a) => a.status !== "hoan_thanh" && isOverdue(a)).length,
        dang_thuc_hien: tk.filter((a) => ["dang_thuc_hien", "cho_xac_nhan", "yeu_cau_bo_sung"].includes(a.status) && !isOverdue(a)).length, chua_thuc_hien: tk.filter((a) => a.status === "da_giao" && !isOverdue(a)).length,
      };
    }).sort((x, y) => y.diem - x.diem);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const groups = useMemo(() => mkGroups(keyOf, nameOf).slice(0, level === "staff" ? 18 : 30), [rows, tasks, level]);

  const scored = rows.map((r) => r.cur.total).filter((v): v is number => v != null);
  const bins = scoreBins(scored);
  const dist = RANK_KEYS.map((b) => ({ key: b, name: BAND_LABEL[b], value: rows.filter((r) => r.band === b).length }));
  const src = (["chung", "dot_xuat", "tu_dang_ky"] as const).map((s, i) => ({ name: SOURCE[s] ?? s, value: tasks.filter((a) => a.source === s).length, fill: C[i] }));
  const abc = [{ name: "Số lượng", v: (avg(rows.map((r) => r.cur.a).filter((v): v is number => v != null)) ?? 0) * 100 }, { name: "Chất lượng", v: (avg(rows.map((r) => r.cur.b).filter((v): v is number => v != null)) ?? 0) * 100 }, { name: "Tiến độ", v: (avg(rows.map((r) => r.cur.c).filter((v): v is number => v != null)) ?? 0) * 100 }].map((x) => ({ ...x, v: Math.round(x.v * 10) / 10 }));

  const radar = useMemo(() => {
    const calc = (list: Row[]) => {
      const g = [0, 0, 0]; let n = 0;
      for (const r of list) for (const m of per.months) {
        const e = ix.evals.get(`${r.s.id}-${m}`); const arr = e?.mgr ?? e?.self; if (!arr) continue;
        const cr = db.config.criteria[decreeOf(r.s)]; const names = [...new Set(cr.map((c) => c.group))];
        cr.forEach((c, i) => { const gi = names.indexOf(c.group); if (gi >= 0 && gi < 3) g[gi] = (g[gi] ?? 0) + (arr[i] ?? 0); }); n++;
      }
      const m = (fn: (x: PScore) => number | null) => (avg(list.map((x) => fn(x.cur)).filter((v): v is number => v != null)) ?? 0) * 100;
      return [n ? ((g[0] ?? 0) / n) * 10 : 0, n ? ((g[1] ?? 0) / n) * 10 : 0, n ? ((g[2] ?? 0) / n) * 10 : 0, m((x) => x.a), m((x) => x.b), m((x) => x.c)].map((v) => Math.round(v * 10) / 10);
    };
    const a = calc(rows.filter((r) => !r.s.isManager)), b = calc(rows.filter((r) => r.s.isManager));
    return ["Phẩm chất, kỷ luật", "Năng lực, trách nhiệm", "Đổi mới, sáng tạo", "Số lượng", "Chất lượng", "Tiến độ"].map((name, i) => ({ k: name, cn: a[i] ?? 0, ql: b[i] ?? 0 }));
  }, [rows, per, ix, db.config]);

  const caps = useMemo(() => capStats(db, ix).filter((c) => orgs.some((o) => o.id === c.orgId) && (f.org === "all" || c.orgId === f.org)).map((c) => ({ ...c, name: `${db.units.find((u) => u.id === c.orgId)?.short} · ${short(c.group, 11)}` })).filter((c) => c.nGood > 0), [db, ix, orgs, f.org]);
  const orgEv = db.orgEvals.filter((o) => { const u = db.units.find((x) => x.id === o.unitId); return u && orgs.some((g) => g.id === u.orgId) && (f.org === "all" || u.orgId === f.org); });

  const alerts = useMemo(() => {
    const m = openMonth(db);
    const act = db.assignments.filter((a) => ids.has(a.staffId) && a.month === m);
    const evs = db.evals.filter((e) => e.month === m && ids.has(e.staffId));
    const st = (list: string[]) => rows.filter((r) => list.includes(r.s.id));
    const drop = rows.filter((r) => r.cur.total != null && r.prev?.total != null && r.cur.total - r.prev.total <= -8);
    const high = rows.filter((r) => { const y = yearAvg(ix, r.s.id); const rk = db.ranks.find((x) => x.staffId === r.s.id); return y != null && y >= 90 && (!conditions(db, r.s, ix).ok || (rk?.pHr != null && rk.pHr !== "xs")); });
    const over = caps.filter((c) => c.over > 0);
    const mp = db.periods.find((p) => p.type === "thang" && p.months[0] === m);
    const lockIn = mp ? daysDiff(mp.dPublish, DEMO_TODAY) : 99;
    const notSum = new Set(evs.filter((e) => e.status === "da_dg").map((e) => db.staff.find((s) => s.id === e.staffId)?.unitId));
    return [
      { t: "Nhiệm vụ sắp đến hạn (5 ngày)", n: act.filter((a) => isDueSoon(a)).length, tone: "warning", link: role === "can_bo" ? "/cong-viec/nhiem-vu" : "/quan-ly/tien-do", tasks: act.filter((a) => isDueSoon(a)) },
      { t: "Nhiệm vụ quá hạn chưa hoàn thành", n: act.filter((a) => a.status !== "hoan_thanh" && a.status !== "cho_xac_nhan" && isOverdue(a)).length, tone: "danger", link: "/bao-cao/qua-han", tasks: act.filter((a) => a.status !== "hoan_thanh" && a.status !== "cho_xac_nhan" && isOverdue(a)) },
      { t: "Cán bộ chưa tự đánh giá", n: evs.filter((e) => e.status === "chua" || e.status === "nhap").length, tone: "warning", link: "/to-chuc/tien-do-danh-gia", staff: st(evs.filter((e) => e.status === "chua" || e.status === "nhap").map((e) => e.staffId)) },
      { t: "Hồ sơ chờ lãnh đạo xác nhận", n: evs.filter((e) => e.status === "cho_ld").length + act.filter((a) => a.status === "cho_xac_nhan").length, tone: "info", link: "/quan-ly/danh-gia", staff: st(evs.filter((e) => e.status === "cho_ld").map((e) => e.staffId)) },
      { t: "Hồ sơ bị trả lại", n: evs.filter((e) => e.status === "tra_lai").length, tone: "danger", link: "/to-chuc/tien-do-danh-gia", staff: st(evs.filter((e) => e.status === "tra_lai").map((e) => e.staffId)) },
      { t: "Đơn vị chưa tổng hợp", n: notSum.size, tone: "warning", link: "/to-chuc/tong-hop-ky", staff: st(evs.filter((e) => e.status === "da_dg").map((e) => e.staffId)) },
      { t: "Cá nhân có KPI giảm mạnh (≥ 8 điểm)", n: drop.length, tone: "danger", link: "", staff: drop },
      { t: "Điểm cao nhưng chưa đủ điều kiện xếp loại xuất sắc", n: high.length, tone: "warning", link: "/to-chuc/tong-hop-nam", staff: high },
      { t: "Nhóm vượt tỷ lệ xếp loại xuất sắc", n: over.length, tone: "danger", link: "/to-chuc/ty-le-xuat-sac" },
      { t: `Kỳ ${monthName(m)} sắp khóa`, n: lockIn <= 10 && lockIn >= 0 ? 1 : 0, tone: "info", link: "/danh-muc/ky-danh-gia", note: mp ? `Dự kiến ${fmtDate(mp.dPublish)}` : "" },
      { t: "Hồ sơ xếp loại chờ quyết định", n: db.ranks.filter((r) => r.status === "cho_qd" && ids.has(r.staffId)).length, tone: "info", link: "/to-chuc/phe-duyet", staff: st(db.ranks.filter((r) => r.status === "cho_qd").map((r) => r.staffId)) },
    ] as { t: string; n: number; tone: string; link: string; staff?: Row[]; tasks?: Assignment[]; note?: string }[];
  }, [db, ids, rows, ix, caps, role]);

  const clickAlert = (a: (typeof alerts)[number]) => {
    const it = a.link ? findItem(a.link) : undefined;
    if (it && allowed(it, role)) return go(a.link);
    if (a.staff?.length) return setDetail({ title: a.t, staff: a.staff });
    if (a.tasks?.length) return setDetail({ title: a.t, tasks: a.tasks });
    toast.info(a.n ? `Vai trò ${roleName(role)} không xử lý trực tiếp nội dung này.` : "Không có nội dung cần xử lý.");
  };
  const sevN = (t: string) => alerts.filter((a) => a.tone === t && a.n > 0).length;
  const shownAlerts = alerts.filter((a) => sev === "all" || a.tone === sev).sort((x, y) => Number(y.n > 0) - Number(x.n > 0));
  const chips = ([
    ["mgmt", f.mgmt === "so" ? "Sở Y tế" : "UBND xã An Bình"], ["kind", f.kind === "cc" ? "Công chức" : f.kind === "vc" ? "Viên chức" : "Tổ chức"],
    ["mgr", f.mgr === "ql" ? "Lãnh đạo, quản lý" : "Không giữ chức vụ"], ["tgroup", f.tgroup], ["pos", f.pos],
    ["band", BAND_LABEL[f.band as RankKey] ?? f.band], ["status", E_STATUS[f.status]?.name ?? f.status], ["q", `Tìm: “${f.q}”`],
  ] as [keyof F, string][]).filter(([key]) => f[key] !== F0[key]);
  const nActive = chips.length + (f.org !== "all" ? 1 : 0) + (f.unit !== "all" ? 1 : 0);
  const dirty = dPer != null || (Object.keys(F0) as (keyof F)[]).some((x) => draft[x] !== f[x]);
  const apply = () => { setF(draft); if (dPer && dPer.id !== per.id) update((d) => { d.ui.periodId = dPer.id; }); setDPer(null); if (draft.kind === "org") setTab("tc"); toast.success("Đã áp dụng bộ lọc cho toàn bộ dashboard"); };
  const reset = () => { setDraft(F0); setF(F0); setDPer(null); toast.info("Đã đặt lại bộ lọc"); };
  const drill = (id: string) => { if (level === "org") { const n = { ...f, org: id, unit: "all" }; setF(n); setDraft(n); } else if (level === "unit") { const n = { ...f, unit: id }; setF(n); setDraft(n); } else openStaff(id); };
  const setBoth = (p: Partial<F>) => { const n = { ...f, ...p }; setF(n); setDraft(n); };

  const cols: Col<Row>[] = [
    { key: "stt", header: "STT", value: (_r, i) => i + 1, noSort: true, align: "center" },
    { key: "code", header: "Mã cán bộ", value: (r) => r.s.code },
    { key: "name", header: "Họ và tên", value: (r) => r.s.name, sticky: true, cell: (r) => <button type="button" className="cursor-pointer whitespace-nowrap font-medium text-info hover:underline" onClick={(e) => { e.stopPropagation(); openStaff(r.s.id); }}>{r.s.name}</button> },
    { key: "title", header: "Chức danh", value: (r) => titleName(db, r.s), className: "whitespace-nowrap" },
    { key: "unit", header: "Đơn vị", value: (r) => `${unitName(db, r.s.unitId)}${r.s.unitId !== r.s.orgId ? ` – ${db.units.find((u) => u.id === r.s.orgId)?.short}` : ""}`, className: "whitespace-nowrap" },
    { key: "law", header: "Văn bản áp dụng", value: (r) => decreeName(decreeOf(r.s)), className: "whitespace-nowrap" },
    { key: "n", header: "NV được giao", value: (r) => r.cur.n, align: "right" }, { key: "nd", header: "NV hoàn thành", value: (r) => r.cur.nDone, align: "right" },
    { key: "no", header: "NV quá hạn", value: (r) => r.cur.nOverdue, align: "right", cell: (r) => <span className={r.cur.nOverdue ? "font-semibold text-destructive" : ""}>{r.cur.nOverdue}</span> },
    { key: "a", header: "% Số lượng", value: (r) => (r.cur.a == null ? null : Math.round(r.cur.a * 1000) / 10), align: "right" },
    { key: "b", header: "% Chất lượng", value: (r) => (r.cur.b == null ? null : Math.round(r.cur.b * 1000) / 10), align: "right" },
    { key: "c", header: "% Tiến độ", value: (r) => (r.cur.c == null ? null : Math.round(r.cur.c * 1000) / 10), align: "right" },
    { key: "g", header: "Điểm chung /30", value: (r) => r.cur.general, align: "right", cell: (r) => fmt(r.cur.general, 2) },
    { key: "t", header: "Điểm NV /70", value: (r) => r.cur.task, align: "right", cell: (r) => fmt(r.cur.task, 2) },
    { key: "tot", header: "Tổng KPI /100", value: (r) => r.cur.total, align: "right", cell: (r) => <ScoreText v={r.cur.total} d={2} /> },
    { key: "prev", header: "Điểm kỳ trước", value: (r) => r.prev?.total ?? null, align: "right", cell: (r) => fmt(r.prev?.total, 2) },
    { key: "diff", header: "Chênh lệch", value: (r) => (r.cur.total != null && r.prev?.total != null ? Math.round((r.cur.total - r.prev.total) * 100) / 100 : null), align: "right", cell: (r) => { const d = r.cur.total != null && r.prev?.total != null ? r.cur.total - r.prev.total : null; return d == null ? "—" : <span className={d >= 0 ? "text-primary" : "text-destructive"}>{d >= 0 ? "+" : ""}{fmt(d, 2)}</span>; } },
    { key: "band", header: "Mức tương ứng theo điểm", value: (r) => (r.band ? RANK[r.band].short : null), cell: (r) => <RankPill k={r.band} /> },
    { key: "final", header: "Xếp loại chính thức", value: (r) => (r.final ? RANK[r.final].short : "Chưa có"), cell: (r) => (r.final ? <RankPill k={r.final} /> : <span className="text-muted-foreground">Chưa có</span>) },
    { key: "st", header: "Trạng thái đánh giá", value: (r) => (per.type === "thang" ? E_STATUS[r.cur.status]?.name ?? "" : `${r.cur.evaluated}/${r.cur.evaluated + r.cur.missing} kỳ`), cell: (r) => (per.type === "thang" ? <StatusPill map={E_STATUS} k={r.cur.status} /> : <span className="whitespace-nowrap">{r.cur.evaluated}/{r.cur.evaluated + r.cur.missing} kỳ có kết quả</span>) },
    { key: "act", header: "Thao tác", value: () => "", noSort: true, noExport: true, cell: (r) => <span className="flex gap-1"><Button variant="ghost" size="sm" className="h-6 px-1.5" onClick={(e) => { e.stopPropagation(); openStaff(r.s.id); }}>Hồ sơ</Button><Button variant="ghost" size="sm" className="h-6 px-1.5" onClick={(e) => { e.stopPropagation(); const m = per.months[per.months.length - 1] ?? 12; toast.promise(pdfDoc(evalDoc(db, ix, r.s, m), `phieu-${r.s.code}-T${m}`), { loading: "Đang tạo phiếu...", success: "Đã xuất phiếu đánh giá", error: "Lỗi tạo tệp" }); }}>Phiếu</Button></span> },
  ];
  const scopeLabel = f.unit !== "all" ? unitName(db, f.unit) : f.org !== "all" ? unitName(db, f.org) : orgs.length === 1 ? orgs[0]!.name : "Toàn ngành Y tế";
  const tdoc = { org: orgs.length === 1 ? orgs[0]!.name : "Sở Y tế", title: "Bảng tổng hợp kết quả đánh giá KPI", subtitle: `${per.name} – ${scopeLabel}` };
  const tableRows = rows.filter(VIEWS.find((v) => v.k === view)?.fn ?? (() => true));
  const ucols: Col<GRow>[] = [
    { key: "u", header: level === "staff" ? "Cán bộ" : "Đơn vị", value: (g) => g.full, cell: (g) => <span className="whitespace-nowrap font-medium text-info">{g.full}</span> },
    { key: "n", header: "Số cán bộ", value: (g) => g.n, align: "right" },
    { key: "d", header: "Điểm KPI TB", value: (g) => (g.has ? g.diem : null), align: "right", cell: (g) => <span className="inline-flex items-center justify-end gap-2"><Bar value={g.diem} className="w-16" tone={g.diem >= 90 ? "bg-primary" : g.diem >= 70 ? "bg-info" : g.diem >= 50 ? "bg-warning" : "bg-destructive"} /><ScoreText v={g.has ? g.diem : null} /></span> },
    { key: "p", header: "So với kỳ trước", value: (g) => g.diff, align: "right", cell: (g) => (g.diff == null ? "—" : <span className={g.diff >= 0 ? "text-primary" : "text-destructive"}>{g.diff >= 0 ? "+" : ""}{fmt(g.diff)}</span>) },
    { key: "t", header: "NV được giao", value: (g) => g.tasks, align: "right" },
    { key: "dr", header: "% hoàn thành NV", value: (g) => g.doneRate, align: "right", cell: (g) => (g.doneRate == null ? "—" : `${fmt(g.doneRate)}%`) },
    { key: "c", header: "% tiến độ", value: (g) => g.c, align: "right", cell: (g) => `${fmt(g.c)}%` },
    { key: "o", header: "NV quá hạn", value: (g) => g.overdue, align: "right", cell: (g) => <span className={g.overdue ? "font-semibold text-destructive" : ""}>{g.overdue}</span> },
    { key: "e", header: "% đã đánh giá", value: (g) => g.evalRate, align: "right", cell: (g) => `${fmt(g.evalRate)}%` },
  ];
  const exp = (kind: "xlsx" | "pdf" | "print") => { const ec = cols.filter((c) => !c.noExport); runExport(kind, tdoc, ec.map((c) => c.header), tableRows.map((r, i) => ec.map((c) => c.value(r, i)))); };
  const inProg = per.months.some((m) => db.periods.find((p) => p.type === "thang" && p.months[0] === m)?.status !== "da_khoa" && m >= 11);
  const dl = (v: number | null | undefined, p: number | null | undefined, mul = 1) => (v != null && p != null ? (v - p) * mul : null);
  const open = (title: string, fn: (r: Row) => boolean) => setDetail({ title, staff: rows.filter(fn) });

  return (
    <div className="space-y-4">
      <PageHeader title="Dashboard báo cáo đánh giá KPI" desc={`${scopeLabel} · ${per.name} · phạm vi dữ liệu theo vai trò “${roleName(role)}”`} guide="dashboard"
        actions={<><Button variant="outline" size="sm" className="bg-card" onClick={() => exp("xlsx")}><FileSpreadsheet />Xuất Excel</Button><Button variant="outline" size="sm" className="bg-card" onClick={() => exp("pdf")}><FileText />Xuất PDF</Button><Button variant="outline" size="sm" className="bg-card" onClick={() => exp("print")}><Printer />In báo cáo</Button></>} />

      <Panel bodyClass="p-3" title={<span className="flex items-center gap-1.5"><SlidersHorizontal className="h-4 w-4 text-primary" />Bộ lọc báo cáo{nActive ? <Pill cls="border-primary/30 bg-primary/10 text-primary">{nActive} đang áp dụng</Pill> : null}</span>}
        actions={<><Input value={draft.q} onChange={(e) => setDraft({ ...draft, q: e.target.value })} onKeyDown={(e) => e.key === "Enter" && apply()} placeholder="Tìm nhanh cán bộ..." aria-label="Tìm nhanh cán bộ" className="h-8 w-44 bg-card text-xs" /><Button variant="outline" size="sm" className="bg-card" onClick={reset}><RotateCcw />Đặt lại</Button><Button size="sm" onClick={apply}><Filter />Áp dụng bộ lọc</Button></>}>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-6">
          <Sel label="Năm đánh giá" value="2026" onChange={() => {}} options={[{ v: "2026", l: "Năm 2026" }]} />
          <Sel label="Loại kỳ" value={curPer.type} onChange={(v) => { const list = db.periods.filter((p) => p.type === v); const pick = v === "thang" ? list.find((p) => p.months[0] === openMonth(db)) : list[list.length - 1]; setDPer({ type: v as PeriodType, id: pick?.id ?? list[0]!.id }); }} options={PT.map((p) => ({ v: p[0], l: `Loại kỳ: ${p[1]}` }))} />
          <Sel label="Kỳ đánh giá" value={curPer.id} onChange={(v) => setDPer({ type: curPer.type, id: v })} options={db.periods.filter((p) => p.type === curPer.type).map((p) => ({ v: p.id, l: p.name }))} />
          <Sel label="Cơ quan quản lý" value={draft.mgmt} onChange={(v) => setDraft({ ...draft, mgmt: v, org: "all", unit: "all" })} options={[{ v: "all", l: "Cơ quan quản lý: Tất cả" }, { v: "so", l: "Sở Y tế" }, { v: "xa", l: "UBND xã An Bình" }]} />
          <Sel label="Đơn vị" value={draft.org} onChange={(v) => setDraft({ ...draft, org: v, unit: "all" })} options={[{ v: "all", l: "Đơn vị: Tất cả" }, ...orgs.map((o) => ({ v: o.id, l: o.name }))]} />
          <Sel label="Phòng, khoa" value={draft.unit} onChange={(v) => setDraft({ ...draft, unit: v })} disabled={draft.org === "all"} options={[{ v: "all", l: "Phòng, khoa: Tất cả" }, ...db.units.filter((u) => u.orgId === draft.org && scope.some((s) => s.unitId === u.id)).map((u) => ({ v: u.id, l: u.name }))]} />
          <Sel label="Đối tượng" value={draft.kind} onChange={(v) => setDraft({ ...draft, kind: v })} options={[{ v: "all", l: "Đối tượng: Tất cả" }, { v: "cc", l: "Công chức" }, { v: "vc", l: "Viên chức" }, { v: "org", l: "Tổ chức" }]} />
          <Sel label="Nhóm chức danh" value={draft.tgroup} onChange={(v) => setDraft({ ...draft, tgroup: v })} options={[{ v: "all", l: "Nhóm chức danh: Tất cả" }, ...db.config.taskGroups.map((g) => ({ v: g.name, l: g.name }))]} />
          <Sel label="Vị trí việc làm" value={draft.pos} onChange={(v) => setDraft({ ...draft, pos: v })} options={[{ v: "all", l: "Vị trí việc làm: Tất cả" }, ...db.config.positions.map((g) => ({ v: g.name, l: g.name }))]} />
          <Sel label="Mức điểm" value={draft.band} onChange={(v) => setDraft({ ...draft, band: v })} options={[{ v: "all", l: "Mức điểm: Tất cả" }, ...RANK_KEYS.map((b) => ({ v: b, l: BAND_LABEL[b] }))]} />
          <Sel label="Trạng thái đánh giá" value={draft.status} onChange={(v) => setDraft({ ...draft, status: v })} options={[{ v: "all", l: "Trạng thái: Tất cả" }, ...EVAL_ORDER.map((s) => ({ v: s, l: E_STATUS[s]?.name ?? s }))]} />
          <Sel label="Nhóm cán bộ" value={draft.mgr} onChange={(v) => setDraft({ ...draft, mgr: v })} options={[{ v: "all", l: "Nhóm cán bộ: Tất cả" }, { v: "ql", l: "Lãnh đạo, quản lý" }, { v: "cn", l: "Không giữ chức vụ" }]} />
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <nav aria-label="Phạm vi" className="flex flex-wrap items-center gap-1 text-xs">
            <button type="button" className={cn("cursor-pointer rounded px-1.5 py-0.5 hover:bg-accent", f.org === "all" && "font-semibold text-primary")} onClick={() => setBoth({ org: "all", unit: "all", mgmt: "all" })}>{orgs.length === 1 ? orgs[0]!.name : "Toàn ngành"}</button>
            {f.org !== "all" && orgs.length > 1 ? <><ChevronRight className="h-3 w-3 text-muted-foreground" /><button type="button" className={cn("cursor-pointer rounded px-1.5 py-0.5 hover:bg-accent", f.unit === "all" && "font-semibold text-primary")} onClick={() => setBoth({ unit: "all" })}>{unitName(db, f.org)}</button></> : null}
            {f.unit !== "all" ? <><ChevronRight className="h-3 w-3 text-muted-foreground" /><span className="px-1.5 font-semibold text-primary">{unitName(db, f.unit)}</span></> : null}
            {chips.map(([key, label]) => <Pill key={key} className="ml-1 gap-1">{label}<button type="button" aria-label={`Bỏ lọc ${label}`} className="cursor-pointer rounded-full hover:text-destructive" onClick={() => setBoth({ [key]: F0[key] })}><X className="h-3 w-3" /></button></Pill>)}
          </nav>
          {dirty ? <span className="text-xs font-medium text-warning">Có thay đổi chưa áp dụng</span> : <span className="text-xs text-muted-foreground">{rows.length} cán bộ · {k.units} đơn vị trong phạm vi lọc</span>}
        </div>
      </Panel>

      {inProg ? <DemoNote>Kỳ <b>{per.name}</b> đang thực hiện: điểm là <b>tạm tính</b>, chỉ gồm các phiếu đã gửi đánh giá và nhiệm vụ đã được xác nhận. Phân bố điểm KPI định kỳ không phải là kết quả xếp loại chất lượng chính thức cuối năm.</DemoNote> : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 2xl:grid-cols-8">
        <Stat label="Tổng số đơn vị" value={k.units} icon={Building2} tone="navy" sub="phòng, khoa, bộ phận" onClick={() => setDetail({ title: "So sánh theo phòng, khoa, bộ phận", units: mkGroups((s) => s.unitId, (id) => unitName(db, id)) })} />
        <Stat label="Tổng số cán bộ" value={rows.length} icon={Users} tone="navy" sub={`${rows.filter((r) => r.s.kind === "cc").length} CC · ${rows.filter((r) => r.s.kind === "vc").length} VC`} onClick={() => setDetail({ title: "Danh sách cán bộ", staff: rows })} />
        <Stat label="Điểm KPI trung bình" value={fmt(k.cur.avg)} progress={k.cur.avg} icon={Gauge} delta={dl(k.cur.avg, k.prev?.avg)} sub="so với kỳ trước" spark={k.series.map((x) => x.avg ?? 0).filter((v) => v > 0)} onClick={() => open("Cán bộ đã có điểm KPI", (r) => r.cur.total != null)} />
        <Stat label="Tỷ lệ hoàn thành NV" value={pct(k.cur.done)} progress={k.cur.done == null ? null : k.cur.done * 100} icon={CheckCircle2} delta={dl(k.cur.done, k.prev?.done, 100)} deltaUnit=" đ.%" sub="kỳ trước" spark={k.series.map((x) => x.done)} onClick={() => setDetail({ title: "Nhiệm vụ chưa hoàn thành", tasks: tasks.filter((a) => a.status !== "hoan_thanh") })} />
        <Stat label="Tỷ lệ đúng hạn" value={pct(k.cur.ontime)} progress={k.cur.ontime == null ? null : k.cur.ontime * 100} icon={Timer} tone="info" delta={dl(k.cur.ontime, k.prev?.ontime, 100)} deltaUnit=" đ.%" sub="kỳ trước" spark={k.series.map((x) => x.cRate)} onClick={() => setDetail({ title: "Nhiệm vụ chậm tiến độ", tasks: tasks.filter((a) => isOverdue(a) || a.lates > 0) })} />
        <Stat label="Nhiệm vụ quá hạn" value={k.cur.overdue} icon={AlarmClock} tone="danger" invert delta={dl(k.cur.overdue, k.prev?.overdue)} sub="kỳ trước" spark={k.series.map((x) => x.overdue)} onClick={() => setDetail({ title: "Nhiệm vụ quá hạn", tasks: tasks.filter((a) => isOverdue(a)) })} />
        <Stat label="Tỷ lệ đã được đánh giá" value={pct(k.cur.evaluated)} progress={k.cur.evaluated == null ? null : k.cur.evaluated * 100} icon={UserCheck} tone="info" sub="có kết quả trong kỳ" onClick={() => open("Cán bộ chưa có kết quả đánh giá", (r) => r.cur.total == null)} />
        <Stat label="Hồ sơ chờ xử lý" value={k.pending} icon={ClipboardList} tone="warning" sub="phiếu, xác nhận, đăng ký" onClick={() => open("Hồ sơ đang chờ xử lý", (r) => ["cho_ld", "tra_lai", "da_dg"].includes(r.cur.status))} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <Tabs value={tab} onValueChange={setTab} className="min-w-0">
          <TabsList className="h-auto flex-wrap justify-start bg-card shadow-card">
            {[["tq", "Tổng quan"], ["cn", "Đánh giá cá nhân"], ["tc", "Đánh giá tổ chức"], ["nv", "Kết quả thực hiện nhiệm vụ"], ["td", "Tiến độ quy trình đánh giá"], ["xl", "Xếp loại cuối năm"]].map((t) => <TabsTrigger key={t[0]} value={t[0]!} className="text-xs data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">{t[1]}</TabsTrigger>)}
          </TabsList>

          <TabsContent value="tq" className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-3">
              <Panel className="lg:col-span-2" title="Xu hướng 12 tháng năm 2026" desc="Phần đánh dấu là kỳ đang xem · bấm vào một tháng để chuyển kỳ" actions={<Seg label="Chỉ số xu hướng" value={tm} onChange={setTm} items={[["diem", "Điểm KPI"], ["tyle", "Hoàn thành, đúng hạn"], ["quahan", "Quá hạn"]]} />}>
                <Chart><ComposedChart data={k.series} margin={{ top: 8, right: 12, left: -18, bottom: 0 }} onClick={(e) => { const m = (e as { activePayload?: { payload?: { m?: number } }[] } | null)?.activePayload?.[0]?.payload?.m; if (m) update((d) => { d.ui.periodId = `M${String(m).padStart(2, "0")}`; }); }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="name" {...AX} /><YAxis domain={tm === "quahan" ? [0, "auto"] : [0, 100]} allowDecimals={false} {...AX} /><Tooltip {...TT} formatter={(v: number) => fmt(v)} /><Legend {...LG} />
                  {per.months.length > 1 ? <ReferenceArea x1={`T${per.months[0]}`} x2={`T${per.months[per.months.length - 1]}`} fill="var(--primary)" fillOpacity={0.08} /> : <ReferenceLine x={`T${per.months[0]}`} stroke="var(--navy)" strokeDasharray="2 3" />}
                  {tm === "diem" ? [
                    <ReferenceLine key="r90" y={90} stroke="var(--chart-1)" strokeDasharray="4 4" />, <ReferenceLine key="r70" y={70} stroke="var(--chart-2)" strokeDasharray="4 4" />,
                    <Line key="avg" isAnimationActive={false} type="monotone" dataKey="avg" name="Tổng điểm KPI" stroke="var(--chart-1)" strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} connectNulls />,
                    <Line key="nv" isAnimationActive={false} type="monotone" dataKey="nv" name="Điểm nhiệm vụ (/70)" stroke="var(--chart-2)" strokeWidth={1.5} dot={false} connectNulls />,
                    <Line key="chung" isAnimationActive={false} type="monotone" dataKey="chung" name="Điểm tiêu chí chung (/30)" stroke="var(--chart-3)" strokeWidth={1.5} dot={false} connectNulls />,
                  ] : tm === "tyle" ? [
                    <Line key="done" isAnimationActive={false} type="monotone" dataKey="done" name="Tỷ lệ hoàn thành nhiệm vụ (%)" stroke="var(--chart-1)" strokeWidth={2.5} dot={{ r: 3 }} activeDot={{ r: 5 }} />,
                    <Line key="cRate" isAnimationActive={false} type="monotone" dataKey="cRate" name="Tỷ lệ đúng hạn (%)" stroke="var(--chart-2)" strokeWidth={2} dot={{ r: 2 }} />,
                  ] : [
                    <RBar key="overdue" isAnimationActive={false} dataKey="overdue" name="Nhiệm vụ quá hạn" fill="var(--chart-4)" radius={[3, 3, 0, 0]} maxBarSize={28} />,
                  ]}
                </ComposedChart></Chart>
              </Panel>
              <Panel title="Phân bố cá nhân theo khoảng điểm" desc="Điểm KPI định kỳ – bấm để lọc bảng">
                {rows.some((r) => r.band) ? <Chart><PieChart><Tooltip {...TT} /><Legend {...LG} />
                  <Pie isAnimationActive={false} data={dist} dataKey="value" nameKey="name" innerRadius="52%" outerRadius="82%" paddingAngle={2} onClick={(d: { key?: RankKey }) => d.key && setBoth({ band: f.band === d.key ? "all" : d.key })} className="cursor-pointer">
                    {dist.map((d) => <Cell key={d.key} fill={RANK[d.key].color} stroke="var(--card)" opacity={f.band === "all" || f.band === d.key ? 1 : 0.35} />)}
                  </Pie></PieChart></Chart> : <Empty title="Chưa có điểm trong kỳ" />}
              </Panel>
            </div>
            <div className="grid gap-4 lg:grid-cols-3">
              <Panel title="Phân bố điểm KPI" desc={`${scored.length} cán bộ có điểm · trung bình ${fmt(k.cur.avg)} · bấm cột để xem danh sách`}>
                {scored.length ? <Chart h={260}><BarChart data={bins} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} /><XAxis dataKey="label" {...AX} interval={0} tickFormatter={(v: string) => v.split("–")[0] ?? v} /><YAxis {...AX} allowDecimals={false} /><Tooltip {...TT} cursor={{ fill: "var(--accent)" }} />
                  <RBar isAnimationActive={false} dataKey="n" name="Số cán bộ" radius={[3, 3, 0, 0]} className="cursor-pointer" onClick={(d: { lo?: number; label?: string }) => { const lo = d.lo; if (lo == null) return; open(`Cán bộ có điểm KPI ${lo < 50 ? "dưới 50" : `từ ${d.label}`}`, (r) => r.cur.total != null && binIndex(r.cur.total) === binIndex(lo)); }}>{bins.map((b) => <Cell key={b.label} fill={RANK[bandOf(b.lo, db.config)].color} />)}</RBar></BarChart></Chart> : <Empty title="Chưa có điểm trong kỳ" />}
              </Panel>
            <Panel className="lg:col-span-2" title={`So sánh điểm KPI giữa các ${level === "org" ? "đơn vị" : level === "unit" ? "phòng, khoa" : "cán bộ"}`} desc={level === "staff" ? "Bấm vào cột để mở hồ sơ cán bộ" : "Bấm vào cột để xem chi tiết cấp dưới (drill-down)"}>
              <Chart h={260}><BarChart data={groups} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} /><XAxis dataKey="name" {...AX} interval={0} angle={groups.length > 8 ? -30 : 0} textAnchor={groups.length > 8 ? "end" : "middle"} height={groups.length > 8 ? 64 : 28} /><YAxis domain={[0, 100]} {...AX} /><Tooltip {...TT} cursor={{ fill: "var(--accent)" }} /><Legend {...LG} />
                <ReferenceLine y={90} stroke="var(--chart-1)" strokeDasharray="4 4" /><ReferenceLine y={70} stroke="var(--chart-2)" strokeDasharray="4 4" />
                <RBar isAnimationActive={false} dataKey="diem" name="Điểm KPI trung bình" fill="var(--chart-2)" radius={[4, 4, 0, 0]} maxBarSize={44} className="cursor-pointer" onClick={(d: { id?: string }) => d.id && drill(d.id)}>{groups.map((g) => <Cell key={g.id} fill={g.diem >= 90 ? "var(--chart-1)" : g.diem >= 70 ? "var(--chart-2)" : g.diem >= 50 ? "var(--chart-3)" : "var(--chart-4)"} />)}</RBar>
              </BarChart></Chart>
            </Panel>
            </div>
            {level !== "staff" ? <Panel title={`Bảng xếp hạng ${level === "org" ? "đơn vị" : "phòng, khoa"}`} desc="Cùng nguồn dữ liệu với biểu đồ · bấm một dòng để xem chi tiết cấp dưới">
              <DataTable rows={groups} cols={ucols} rowKey={(g) => g.id} pageSize={10} dense doc={{ org: tdoc.org, title: `Bảng xếp hạng ${level === "org" ? "đơn vị" : "phòng, khoa"} theo điểm KPI`, subtitle: tdoc.subtitle }} onRowClick={(g) => drill(g.id)} />
            </Panel> : null}
          </TabsContent>

          <TabsContent value="cn" className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title="Kết quả theo các tiêu chí đánh giá" desc="Thang 100 – so sánh cá nhân và lãnh đạo, quản lý">
                <Chart h={270}><RadarChart data={radar} outerRadius="70%"><PolarGrid stroke="var(--border)" /><PolarAngleAxis dataKey="k" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} /><PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} /><Tooltip {...TT} /><Legend {...LG} />
                  <Radar isAnimationActive={false} name="Không giữ chức vụ" dataKey="cn" stroke="var(--chart-1)" fill="var(--chart-1)" fillOpacity={0.28} /><Radar isAnimationActive={false} name="Lãnh đạo, quản lý" dataKey="ql" stroke="var(--chart-2)" fill="var(--chart-2)" fillOpacity={0.1} /></RadarChart></Chart>
              </Panel>
              <Panel title="Điểm tiêu chí chung và điểm kết quả nhiệm vụ" desc="Trung bình theo nhóm – tối đa 30 và 70 điểm">
                <Chart h={270}><BarChart data={groups} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} /><XAxis dataKey="name" {...AX} interval={0} angle={groups.length > 6 ? -30 : 0} textAnchor={groups.length > 6 ? "end" : "middle"} height={groups.length > 6 ? 64 : 28} /><YAxis domain={[0, 100]} {...AX} /><Tooltip {...TT} cursor={{ fill: "var(--accent)" }} /><Legend {...LG} />
                  <RBar isAnimationActive={false} dataKey="chung" name="Tiêu chí chung (/30)" stackId="s" fill="var(--chart-3)" maxBarSize={40} className="cursor-pointer" onClick={(d: { id?: string }) => d.id && drill(d.id)} /><RBar isAnimationActive={false} dataKey="nv" name="Kết quả nhiệm vụ (/70)" stackId="s" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={40} className="cursor-pointer" onClick={(d: { id?: string }) => d.id && drill(d.id)} /></BarChart></Chart>
              </Panel>
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              {[["Điểm KPI cao nhất trong kỳ", [...rows].filter((r) => r.cur.total != null).sort((a, b) => (b.cur.total ?? 0) - (a.cur.total ?? 0)).slice(0, 6)], ["Điểm KPI thấp nhất trong kỳ", [...rows].filter((r) => r.cur.total != null).sort((a, b) => (a.cur.total ?? 0) - (b.cur.total ?? 0)).slice(0, 6)]].map((x) => (
                <Panel key={x[0] as string} title={x[0] as string} bodyClass="p-0">
                  <ul>{(x[1] as Row[]).map((r) => <li key={r.s.id}><button type="button" onClick={() => openStaff(r.s.id)} className="flex w-full cursor-pointer items-center justify-between gap-2 border-b px-4 py-2 text-left text-xs last:border-0 hover:bg-accent/50"><span className="min-w-0"><span className="block truncate font-medium">{r.s.name}</span><span className="block truncate text-muted-foreground">{titleName(db, r.s)} · {unitName(db, r.s.unitId)}</span></span><ScoreText v={r.cur.total} d={2} /></button></li>)}{(x[1] as Row[]).length === 0 ? <li><Empty /></li> : null}</ul>
                </Panel>))}
            </div>
          </TabsContent>

          <TabsContent value="tc" className="space-y-4">
            <DemoNote>Điểm của tổ chức được chấm theo bộ tiêu chí riêng (Điều 6, 7 NĐ 335; Điều 5, 6 NĐ 233), <b>không</b> lấy từ điểm trung bình cá nhân.</DemoNote>
            <Panel title="Điểm đánh giá tổ chức năm 2026" desc="Tiêu chí chung (tối đa 30) và kết quả thực hiện nhiệm vụ (tối đa 70)">
              <Chart h={280}><BarChart data={orgEv.map((o) => ({ name: short(db.units.find((u) => u.id === o.unitId)?.short ?? "", 14), chung: sum(o.general), nv: sum(o.task) }))} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} /><XAxis dataKey="name" {...AX} interval={0} angle={-35} textAnchor="end" height={70} /><YAxis domain={[0, 100]} {...AX} /><Tooltip {...TT} cursor={{ fill: "var(--accent)" }} /><Legend {...LG} /><ReferenceLine y={90} stroke="var(--chart-1)" strokeDasharray="4 4" />
                <RBar isAnimationActive={false} dataKey="chung" name="Tiêu chí chung" stackId="s" fill="var(--chart-5)" maxBarSize={32} /><RBar isAnimationActive={false} dataKey="nv" name="Kết quả thực hiện nhiệm vụ" stackId="s" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={32} /></BarChart></Chart>
            </Panel>
            <Panel title="Tình hình đánh giá, xếp loại tổ chức" actions={<Button size="sm" variant="outline" onClick={() => go("/to-chuc/danh-gia-to-chuc")}>Mở phân hệ đánh giá tổ chức</Button>} bodyClass="p-0">
              <div className="max-h-80 overflow-auto"><table className="w-full text-xs"><thead className="sticky top-0 bg-secondary"><tr>{["Tổ chức", "Văn bản", "Tổng điểm", "Mức đề xuất", "Mức công nhận", "Trạng thái"].map((h) => <th key={h} className="px-3 py-2 text-left">{h}</th>)}</tr></thead>
                <tbody>{orgEv.map((o) => { const u = db.units.find((x) => x.id === o.unitId)!; return <tr key={o.unitId} className="border-t"><td className="px-3 py-1.5 font-medium">{u.name}</td><td className="px-3 py-1.5">{decreeName(u.decree)}</td><td className="px-3 py-1.5"><ScoreText v={sum(o.general) + sum(o.task)} d={2} /></td><td className="px-3 py-1.5"><RankPill k={o.proposed} /></td><td className="px-3 py-1.5"><RankPill k={o.final} /></td><td className="px-3 py-1.5"><StatusPill map={O_STATUS} k={o.status} /></td></tr>; })}</tbody></table></div>
            </Panel>
          </TabsContent>

          <TabsContent value="nv" className="space-y-4">
            <Panel title="Số lượng nhiệm vụ theo tình trạng thực hiện" desc="Quá hạn được tính tự động từ hạn hoàn thành và trạng thái">
              <Chart h={260}><BarChart data={groups} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} /><XAxis dataKey="name" {...AX} interval={0} angle={groups.length > 8 ? -30 : 0} textAnchor={groups.length > 8 ? "end" : "middle"} height={groups.length > 8 ? 64 : 28} /><YAxis {...AX} allowDecimals={false} /><Tooltip {...TT} cursor={{ fill: "var(--accent)" }} /><Legend {...LG} />
                {STATUS_KEYS.map((s, i) => <RBar isAnimationActive={false} key={s} dataKey={s} stackId="s" name={["Hoàn thành", "Đang thực hiện", "Quá hạn", "Chưa thực hiện"][i]!} fill={["var(--chart-1)", "var(--chart-2)", "var(--chart-4)", "var(--chart-5)"][i]!} maxBarSize={40} className="cursor-pointer" onClick={(d: { id?: string }) => d.id && drill(d.id)} />)}</BarChart></Chart>
            </Panel>
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title="Phân bố theo nguồn nhiệm vụ" desc="Nhiệm vụ chung, đột xuất, tự đăng ký – bấm để xem danh sách">
                {tasks.length ? <Chart h={230}><PieChart><Tooltip {...TT} /><Legend {...LG} /><Pie isAnimationActive={false} data={src} dataKey="value" nameKey="name" outerRadius="78%" innerRadius="45%" paddingAngle={2} className="cursor-pointer" onClick={(d: { name?: string }) => setDetail({ title: d.name ?? "Nhiệm vụ", tasks: tasks.filter((a) => SOURCE[a.source] === d.name) })}>{src.map((s) => <Cell key={s.name} fill={s.fill} stroke="var(--card)" />)}</Pie></PieChart></Chart> : <Empty />}
              </Panel>
              <Panel title="Tỷ lệ hoàn thành về số lượng, chất lượng, tiến độ" desc="Tính trên khối lượng sản phẩm/công việc đã quy đổi">
                <Chart h={230}><BarChart data={abc} layout="vertical" margin={{ top: 8, right: 24, left: 8, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} /><XAxis type="number" domain={[0, 100]} {...AX} unit="%" /><YAxis type="category" dataKey="name" {...AX} width={72} /><Tooltip {...TT} cursor={{ fill: "var(--accent)" }} formatter={(v: number) => `${fmt(v)}%`} /><Legend {...LG} />
                  <RBar isAnimationActive={false} dataKey="v" name="Tỷ lệ đạt" radius={[0, 4, 4, 0]} maxBarSize={30} label={{ position: "right", fontSize: 11, formatter: (v: number) => `${fmt(v)}%` }}>{abc.map((x, i) => <Cell key={x.name} fill={C[i]!} />)}</RBar></BarChart></Chart>
              </Panel>
            </div>
          </TabsContent>

          <TabsContent value="td" className="space-y-4">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
              {EVAL_ORDER.map((s) => { const n = rows.filter((r) => r.cur.status === s).length; return <button key={s} type="button" onClick={() => setBoth({ status: f.status === s ? "all" : s })} className={cn("cursor-pointer rounded-[10px] border bg-card p-2.5 text-left shadow-card hover:border-primary/50", f.status === s && "border-primary")}><p className="text-xl font-semibold">{n}</p><p className="text-[11px] text-muted-foreground">{E_STATUS[s]?.name}</p></button>; })}
            </div>
            <Panel title="Tiến độ thực hiện quy trình đánh giá theo đơn vị" desc={per.type === "thang" ? "Số phiếu theo từng bước của quy trình" : "Theo trạng thái của tháng gần nhất trong kỳ"}>
              <Chart h={Math.max(220, groups.length * 30 + 60)}><BarChart data={groups} layout="vertical" margin={{ top: 8, right: 12, left: 8, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} /><XAxis type="number" {...AX} allowDecimals={false} /><YAxis type="category" dataKey="name" {...AX} width={108} /><Tooltip {...TT} cursor={{ fill: "var(--accent)" }} /><Legend {...LG} />
                {EVAL_ORDER.map((s, i) => <RBar isAnimationActive={false} key={s} dataKey={s} stackId="s" name={E_STATUS[s]?.name ?? s} fill={["var(--border)", "var(--chart-5)", "var(--chart-3)", "var(--chart-4)", "var(--chart-2)", "var(--chart-1)", "var(--navy)"][i]!} maxBarSize={18} className="cursor-pointer" onClick={(d: { id?: string }) => d.id && drill(d.id)} />)}</BarChart></Chart>
            </Panel>
          </TabsContent>

          <TabsContent value="xl" className="space-y-4">
            <DemoNote>Kết quả xếp loại chất lượng do <b>cấp có thẩm quyền quyết định</b> cuối năm. Đạt từ 90 điểm không mặc nhiên được xếp loại xuất sắc; tỷ lệ xuất sắc thông thường không quá {db.config.rateNormal}% (đặc biệt không quá {db.config.rateSpecial}%) số được xếp loại hoàn thành tốt nhiệm vụ trong cùng đơn vị và nhóm nhiệm vụ tương đồng.</DemoNote>
            <div className="grid gap-4 lg:grid-cols-3">
              <Panel className="lg:col-span-2" title="Số đề xuất xếp loại xuất sắc so với hạn mức" desc="Theo đơn vị × nhóm nhiệm vụ tương đồng – cột đỏ là vượt hạn mức">
                <Chart h={300}><BarChart data={caps} margin={{ top: 8, right: 8, left: 24, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} /><XAxis dataKey="name" {...AX} interval={0} angle={-40} textAnchor="end" height={104} /><YAxis {...AX} allowDecimals={false} /><Tooltip {...TT} cursor={{ fill: "var(--accent)" }} /><Legend {...LG} />
                  <RBar isAnimationActive={false} dataKey="cap" name="Hạn mức tối đa" fill="var(--chart-5)" maxBarSize={18} /><RBar isAnimationActive={false} dataKey="nXs" name="Đề xuất / quyết định xuất sắc" fill="var(--chart-1)" maxBarSize={18} className="cursor-pointer" onClick={() => go("/to-chuc/ty-le-xuat-sac")}>{caps.map((c) => <Cell key={c.name} fill={c.over > 0 ? "var(--chart-4)" : "var(--chart-1)"} />)}</RBar></BarChart></Chart>
              </Panel>
              <Panel title="Trạng thái hồ sơ xếp loại năm 2026" bodyClass="space-y-2">
                {Object.keys(R_STATUS).map((s) => { const n = rows.filter((r) => r.rstatus === s).length; return <div key={s}><div className="mb-0.5 flex justify-between text-xs"><span>{R_STATUS[s]?.name}</span><span className="font-semibold">{n}</span></div><div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${rows.length ? (n / rows.length) * 100 : 0}%` }} /></div></div>; })}
                <div className="border-t pt-2"><p className="mb-1 text-xs font-semibold">Kết quả đã công bố</p>{RANK_KEYS.map((b) => <div key={b} className="flex items-center justify-between py-0.5 text-xs"><RankPill k={b} short={false} /><span className="font-semibold">{rows.filter((r) => r.final === b).length}</span></div>)}</div>
              </Panel>
            </div>
          </TabsContent>
        </Tabs>

        <Panel title={<span className="flex items-center gap-1.5"><AlertTriangle className="h-4 w-4 text-warning" />Cảnh báo nghiệp vụ<Pill cls="border-destructive/30 bg-destructive/10 text-destructive">{alerts.filter((a) => a.n > 0).length}</Pill></span>} bodyClass="p-0" className="self-start">
          <div className="border-b p-2"><Seg label="Mức độ cảnh báo" value={sev} onChange={setSev} items={[["all", "Tất cả"], ["danger", `Khẩn ${sevN("danger")}`], ["warning", `Chú ý ${sevN("warning")}`], ["info", `Theo dõi ${sevN("info")}`]]} /></div>
          <ul>
            {shownAlerts.map((a) => (
              <li key={a.t}><button type="button" onClick={() => clickAlert(a)} className={cn("flex w-full cursor-pointer items-center gap-2 border-b border-l-2 px-3 py-2 text-left text-xs last:border-b-0 hover:bg-accent/50", a.n === 0 ? "border-l-transparent text-muted-foreground" : a.tone === "danger" ? "border-l-destructive" : a.tone === "warning" ? "border-l-warning" : "border-l-info")}>
                <span className={cn("flex h-6 min-w-6 items-center justify-center rounded-md px-1 text-[11px] font-semibold", a.n === 0 ? "bg-muted text-muted-foreground" : a.tone === "danger" ? "bg-destructive/10 text-destructive" : a.tone === "warning" ? "bg-warning/15 text-warning" : "bg-info/10 text-info")}>{a.n}</span>
                <span className="min-w-0 flex-1"><span className="block">{a.t}</span>{a.note ? <span className="block text-[11px] text-muted-foreground">{a.note}</span> : null}</span>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              </button></li>
            ))}
            {shownAlerts.length === 0 ? <li><Empty title="Không có cảnh báo ở mức này" /></li> : null}
          </ul>
        </Panel>
      </div>

      <Panel title="Bảng tổng hợp kết quả đánh giá KPI theo cán bộ" desc={`${tableRows.length}/${rows.length} cán bộ · ${per.name} · bấm họ tên để xem hồ sơ đánh giá chi tiết`}
        actions={<Seg label="Nhóm xem nhanh" value={view} onChange={setView} items={VIEWS.map((v) => [v.k, `${v.l} (${rows.filter(v.fn).length})`])} />}>
        <DataTable rows={tableRows} cols={cols} rowKey={(r) => r.s.id} doc={tdoc} selectable pageSize={15} onRowClick={(r) => openStaff(r.s.id)}
          bulk={(sel, clear) => <Button size="sm" variant="outline" className="h-6 bg-card" onClick={() => { remind(sel.map((r) => r.s.id), "Nhắc hoàn thành tự đánh giá", `Đề nghị hoàn thành phiếu tự đánh giá ${per.name}.`, "/cong-viec/tu-danh-gia"); clear(); }}>Gửi nhắc việc</Button>} />
      </Panel>

      <Dialog open={detail != null} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="max-w-5xl">
          <DialogHeader><DialogTitle>{detail?.title}</DialogTitle><DialogDescription>{per.name} · {scopeLabel} · dữ liệu chi tiết tạo thành chỉ số</DialogDescription></DialogHeader>
          {detail?.units ? <DataTable rows={detail.units} cols={ucols} rowKey={(g) => g.id} pageSize={12} maxHeight="50vh" dense doc={{ org: tdoc.org, title: detail.title, subtitle: tdoc.subtitle }} onRowClick={(g) => { const u = db.units.find((x) => x.id === g.id); setDetail(null); if (u) setBoth({ org: u.orgId, unit: u.id }); }} /> : null}
          {detail?.staff ? <DataTable rows={detail.staff} rowKey={(r) => r.s.id} pageSize={10} maxHeight="50vh" dense doc={{ org: tdoc.org, title: detail.title, subtitle: tdoc.subtitle }} onRowClick={(r) => { setDetail(null); openStaff(r.s.id); }} cols={[cols[1]!, { ...cols[2]!, sticky: false }, cols[3]!, cols[4]!, cols[6]!, cols[7]!, cols[8]!, cols[14]!, cols[15]!, cols[16]!, cols[19]!]} /> : null}
          {detail?.tasks ? <DataTable rows={detail.tasks} rowKey={(a) => a.id} pageSize={10} maxHeight="50vh" dense doc={{ org: tdoc.org, title: detail.title, subtitle: tdoc.subtitle }} onRowClick={(a) => { setDetail(null); openTask(a.id); }} cols={[
            { key: "n", header: "Nhiệm vụ", value: (a) => a.name, cell: (a) => <span className="font-medium text-info">{a.name}</span> },
            { key: "s", header: "Người thực hiện", value: (a) => db.staff.find((s) => s.id === a.staffId)?.name ?? "" }, { key: "u", header: "Đơn vị", value: (a) => unitName(db, db.staff.find((s) => s.id === a.staffId)?.unitId ?? "") },
            { key: "src", header: "Nguồn", value: (a) => SOURCE[a.source] ?? "" }, { key: "q", header: "Giao", value: (a) => a.qty, align: "right" }, { key: "d", header: "Hoàn thành", value: (a) => a.done, align: "right" },
            { key: "due", header: "Hạn", value: (a) => a.due, cell: (a) => fmtDate(a.due) }, { key: "st", header: "Trạng thái", value: (a) => A_STATUS[a.status]?.name ?? "", cell: (a) => <StatusPill map={A_STATUS} k={a.status} /> },
          ]} /> : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
