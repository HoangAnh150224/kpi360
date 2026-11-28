import { useMemo, useState, type ComponentType } from "react";
import { Bar as RBar, BarChart, CartesianGrid, Cell, Legend, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import { useDb, useIx } from "@/lib/kpi/store";
import { openStaff, openTask } from "@/lib/kpi/ui";
import { A_STATUS, RANK, RANK_KEYS, SOURCE, scopeStaff, unitName } from "@/lib/kpi/roles";
import { avg, fmt, fmtDate, sum } from "@/lib/kpi/format";
import { bandOf, isCounted, isOverdue, periodScore, type PScore } from "@/lib/kpi/calc";
import { effRank, periodOf } from "@/lib/kpi/actions";
import { titleName } from "@/lib/kpi/docs";
import type { Assignment, Staff } from "@/lib/kpi/types";
import { AX, Chart, LG, TT, short } from "../charts";
import { DataTable, type Col } from "../DataTable";
import { Panel, Pill, RankPill, ScoreText, Sel, StatusPill } from "../common";

type Kind = "org" | "orgx" | "unit" | "staff" | "title" | "load" | "abc" | "late" | "adhoc" | "rank" | "cmp";
interface G { id: string; name: string; list: { s: Staff; p: PScore }[]; n: number; avg: number | null; gen: number | null; task: number | null; a: number; b: number; c: number; nt: number; done: number; over: number; q: number; dq: number }

function Report({ kind }: { kind: Kind }) {
  const db = useDb(); const ix = useIx();
  const per = periodOf(db);
  const [org, setOrg] = useState("all"); const [other, setOther] = useState(() => db.periods.filter((p) => p.type === "thang")[10]?.id ?? "M11");
  const staff = useMemo(() => scopeStaff(db).filter((s) => org === "all" || s.orgId === org), [db, org]);
  const rows = useMemo(() => staff.map((s) => ({ s, p: periodScore(ix, s.id, per.months) })), [staff, ix, per]);
  const orgs = db.units.filter((u) => u.id === u.orgId && scopeStaff(db).some((s) => s.orgId === u.id));
  const doc = (title: string) => ({ org: org === "all" ? (orgs.length === 1 ? orgs[0]!.name : "Sở Y tế") : unitName(db, org), title, subtitle: per.name, signs: ["Người lập biểu", "Thủ trưởng đơn vị"] });
  const group = (key: (s: Staff) => string, name: (id: string) => string): G[] => {
    const map = new Map<string, { s: Staff; p: PScore }[]>();
    for (const r of rows) map.set(key(r.s), [...(map.get(key(r.s)) ?? []), r]);
    const m = (l: { p: PScore }[], f: (p: PScore) => number | null) => avg(l.map((x) => f(x.p)).filter((v): v is number => v != null));
    return [...map.entries()].map(([id, list]) => ({ id, name: name(id), list, n: list.length, avg: m(list, (p) => p.total), gen: m(list, (p) => p.general), task: m(list, (p) => p.task), a: (m(list, (p) => p.a) ?? 0) * 100, b: (m(list, (p) => p.b) ?? 0) * 100, c: (m(list, (p) => p.c) ?? 0) * 100, nt: sum(list.map((x) => x.p.n)), done: sum(list.map((x) => x.p.nDone)), over: sum(list.map((x) => x.p.nOverdue)), q: sum(list.map((x) => x.p.q)), dq: sum(list.map((x) => x.p.doneQ)) })).sort((x, y) => (y.avg ?? 0) - (x.avg ?? 0));
  };
  const filter = <Sel value={org} onChange={setOrg} className="w-56" options={[{ v: "all", l: "Đơn vị: Tất cả trong phạm vi" }, ...orgs.map((o) => ({ v: o.id, l: o.name }))]} />;
  const r1 = (v: number | null) => (v == null ? null : Math.round(v * 10) / 10);
  const gcols = (label: string): Col<G>[] => [
    { key: "name", header: label, value: (g) => g.name, sticky: true, cell: (g) => <span className="whitespace-nowrap font-medium">{g.name}</span> }, { key: "n", header: "Số cán bộ", value: (g) => g.n, align: "right" },
    { key: "avg", header: "Điểm KPI trung bình", value: (g) => r1(g.avg), align: "right", cell: (g) => <ScoreText v={g.avg} /> }, { key: "gen", header: "Điểm chung /30", value: (g) => r1(g.gen), align: "right" }, { key: "task", header: "Điểm NV /70", value: (g) => r1(g.task), align: "right" },
    { key: "a", header: "% Số lượng", value: (g) => r1(g.a), align: "right" }, { key: "b", header: "% Chất lượng", value: (g) => r1(g.b), align: "right" }, { key: "c", header: "% Tiến độ", value: (g) => r1(g.c), align: "right" },
    { key: "nt", header: "Số nhiệm vụ", value: (g) => g.nt, align: "right" }, { key: "done", header: "Hoàn thành", value: (g) => g.done, align: "right" }, { key: "over", header: "Quá hạn", value: (g) => g.over, align: "right" },
    ...RANK_KEYS.map((k): Col<G> => ({ key: k, header: `Mức ${RANK[k].short} (theo điểm)`, value: (g) => g.list.filter((x) => x.p.total != null && bandOf(x.p.total, db.config) === k).length, align: "right" })),
  ];
  const bar = (data: G[], keys: [keyof G, string, string][], max = 100) => (
    <Chart h={260}><BarChart data={data.slice(0, 24).map((g) => ({ ...g, name: short(g.name, 16), avg: r1(g.avg), a: r1(g.a), b: r1(g.b), c: r1(g.c), q: r1(g.q), dq: r1(g.dq) }))} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} /><XAxis dataKey="name" {...AX} interval={0} angle={data.length > 6 ? -30 : 0} textAnchor={data.length > 6 ? "end" : "middle"} height={data.length > 6 ? 66 : 28} /><YAxis {...AX} {...(max ? { domain: [0, max] } : {})} /><Tooltip {...TT} cursor={{ fill: "var(--accent)" }} /><Legend {...LG} />
      {max === 100 && keys.length === 1 ? <ReferenceLine y={90} stroke="var(--chart-1)" strokeDasharray="4 4" /> : null}
      {keys.map(([k, n, c]) => <RBar isAnimationActive={false} key={String(k)} dataKey={String(k)} name={n} fill={c} radius={[3, 3, 0, 0]} maxBarSize={36} />)}</BarChart></Chart>);

  if (kind === "org" || kind === "orgx" || kind === "unit" || kind === "title") {
    const label = kind === "title" ? "Chức danh" : kind === "unit" || (kind === "orgx" && org !== "all") ? "Phòng, khoa" : "Đơn vị";
    const data = kind === "title" ? group((s) => s.titleId, (id) => db.titles.find((t) => t.id === id)?.name ?? id) : kind === "unit" || (kind === "orgx" && org !== "all") ? group((s) => s.unitId, (id) => `${unitName(db, id)}${org === "all" ? ` (${db.units.find((u) => u.id === db.units.find((x) => x.id === id)?.orgId)?.short})` : ""}`) : group((s) => s.orgId, (id) => unitName(db, id));
    const title = { org: "Báo cáo KPI toàn ngành", orgx: "Báo cáo KPI theo đơn vị", unit: "Báo cáo KPI theo phòng, khoa", title: "Báo cáo KPI theo chức danh" }[kind];
    return <div className="space-y-4"><Panel title={`Điểm KPI trung bình theo ${label.toLowerCase()} – ${per.name}`} actions={filter}>{bar(data, [["avg", "Điểm KPI trung bình", "var(--chart-1)"]])}</Panel>
      <Panel title="Bảng số liệu" desc={kind === "orgx" && org === "all" ? "Chọn một đơn vị để xem chi tiết theo phòng, khoa" : undefined}><DataTable rows={data} cols={gcols(label)} rowKey={(g) => g.id} doc={doc(title)} pageSize={30} {...(kind === "orgx" && org === "all" ? { onRowClick: (g: G) => setOrg(g.id) } : {})} /></Panel></div>;
  }
  if (kind === "staff") return <Panel title={`Kết quả KPI cá nhân – ${per.name}`} actions={filter}><DataTable rows={rows} rowKey={(r) => r.s.id} onRowClick={(r) => openStaff(r.s.id)} doc={doc("Báo cáo KPI cá nhân")} cols={[
    { key: "c", header: "Mã cán bộ", value: (r) => r.s.code }, { key: "n", header: "Họ và tên", value: (r) => r.s.name, sticky: true, cell: (r) => <span className="whitespace-nowrap font-medium text-info">{r.s.name}</span> }, { key: "t", header: "Chức danh", value: (r) => titleName(db, r.s) }, { key: "u", header: "Phòng, khoa", value: (r) => unitName(db, r.s.unitId) },
    { key: "nt", header: "Số NV", value: (r) => r.p.n, align: "right" }, { key: "a", header: "% SL", value: (r) => r1((r.p.a ?? 0) * 100), align: "right" }, { key: "b", header: "% CL", value: (r) => r1((r.p.b ?? 0) * 100), align: "right" }, { key: "cc", header: "% TĐ", value: (r) => r1((r.p.c ?? 0) * 100), align: "right" },
    { key: "g", header: "Điểm chung", value: (r) => r.p.general, align: "right" }, { key: "tk", header: "Điểm NV", value: (r) => r.p.task, align: "right" }, { key: "tot", header: "Tổng điểm", value: (r) => r.p.total, align: "right", cell: (r) => <ScoreText v={r.p.total} d={2} /> },
    { key: "band", header: "Mức tương ứng theo điểm", value: (r) => (r.p.total == null ? "" : RANK[bandOf(r.p.total, db.config)].short), cell: (r) => <RankPill k={r.p.total == null ? null : bandOf(r.p.total, db.config)} /> }]} /></Panel>;
  if (kind === "load") {
    const data = group((s) => s.unitId, (id) => unitName(db, id));
    return <div className="space-y-4"><Panel title="Khối lượng giao và hoàn thành (đã quy đổi) theo phòng, khoa" actions={filter}>{bar(data, [["q", "Khối lượng giao (quy đổi)", "var(--chart-5)"], ["dq", "Khối lượng hoàn thành (quy đổi)", "var(--chart-1)"]], 0)}</Panel>
      <Panel title="Khối lượng công việc theo cá nhân"><DataTable rows={rows} rowKey={(r) => r.s.id} onRowClick={(r) => openStaff(r.s.id)} doc={doc("Báo cáo khối lượng công việc")} cols={[
        { key: "n", header: "Họ và tên", value: (r) => r.s.name, sticky: true, cell: (r) => <span className="whitespace-nowrap font-medium text-info">{r.s.name}</span> }, { key: "t", header: "Chức danh", value: (r) => titleName(db, r.s) }, { key: "u", header: "Phòng, khoa", value: (r) => unitName(db, r.s.unitId) },
        { key: "nt", header: "Số nhiệm vụ", value: (r) => r.p.n, align: "right" }, { key: "q", header: "Khối lượng giao (quy đổi)", value: (r) => r1(r.p.q), align: "right" }, { key: "dq", header: "Khối lượng hoàn thành (quy đổi)", value: (r) => r1(r.p.doneQ), align: "right" },
        { key: "p", header: "Tỷ lệ hoàn thành", value: (r) => (r.p.q ? r1((r.p.doneQ / r.p.q) * 100) : null), align: "right", cell: (r) => (r.p.q ? `${fmt((r.p.doneQ / r.p.q) * 100)}%` : "—") },
        { key: "cmp", header: "So với TB cùng chức danh", value: (r) => { const peers = rows.filter((x) => x.s.titleId === r.s.titleId); const a = avg(peers.map((x) => x.p.q)) ?? 0; return a ? r1((r.p.q / a) * 100) : null; }, align: "right", cell: (r) => { const peers = rows.filter((x) => x.s.titleId === r.s.titleId); const a = avg(peers.map((x) => x.p.q)) ?? 0; return a ? `${fmt((r.p.q / a) * 100, 0)}%` : "—"; } }]} /></Panel></div>;
  }
  if (kind === "abc") {
    const data = group((s) => s.unitId, (id) => unitName(db, id));
    return <div className="space-y-4"><Panel title={`Tỷ lệ số lượng, chất lượng, tiến độ – ${per.name}`} actions={filter}>{bar(data, [["a", "% Số lượng", "var(--chart-1)"], ["b", "% Chất lượng", "var(--chart-2)"], ["c", "% Tiến độ", "var(--chart-3)"]])}</Panel>
      <Panel title="Bảng số liệu"><DataTable rows={data} rowKey={(g) => g.id} doc={doc("Báo cáo chất lượng và tiến độ")} pageSize={30} cols={[...gcols("Phòng, khoa").slice(0, 2), ...gcols("").slice(5, 11), { key: "f", header: "Lần đánh giá chưa đạt", value: (g) => sum(db.assignments.filter((a) => per.months.includes(a.month) && g.list.some((x) => x.s.id === a.staffId)).map((a) => a.fails)), align: "right" }, { key: "l", header: "Lần chậm tiến độ", value: (g) => sum(db.assignments.filter((a) => per.months.includes(a.month) && g.list.some((x) => x.s.id === a.staffId)).map((a) => a.lates)), align: "right" }]} /></Panel></div>;
  }
  if (kind === "late" || kind === "adhoc") {
    const ids = new Set(staff.map((s) => s.id));
    const list = db.assignments.filter((a) => ids.has(a.staffId) && per.months.includes(a.month) && isCounted(a) && (kind === "late" ? isOverdue(a) : a.source === "dot_xuat"));
    const st = (id: string) => db.staff.find((s) => s.id === id);
    const cols: Col<Assignment>[] = [
      { key: "s", header: "Người thực hiện", value: (a) => st(a.staffId)?.name ?? "", sticky: true, cell: (a) => <span className="whitespace-nowrap font-medium text-info">{st(a.staffId)?.name}</span> }, { key: "u", header: "Phòng, khoa", value: (a) => unitName(db, st(a.staffId)?.unitId ?? "") },
      { key: "n", header: "Nhiệm vụ", value: (a) => `${a.tplId} – ${a.name}` }, { key: "src", header: "Nguồn nhiệm vụ", value: (a) => SOURCE[a.source] ?? "" }, { key: "q", header: "Giao", value: (a) => a.qty, align: "right" }, { key: "d", header: "Hoàn thành", value: (a) => a.done, align: "right" },
      { key: "due", header: "Hạn hoàn thành", value: (a) => a.due, cell: (a) => fmtDate(a.due) }, { key: "da", header: "Ngày hoàn thành", value: (a) => a.doneAt, cell: (a) => fmtDate(a.doneAt) },
      { key: "late", header: "Số ngày quá hạn", value: (a) => Math.max(0, Math.round((Date.parse((a.doneAt ?? "2026-12-24").slice(0, 10)) - Date.parse(a.due)) / 86400000)), align: "right" },
      { key: "kq", header: "Nguyên nhân khách quan", value: (a) => (a.objective ? "Có" : "Không") }, { key: "st", header: "Trạng thái", value: (a) => A_STATUS[a.status]?.name ?? "", cell: (a) => <StatusPill map={A_STATUS} k={a.status} /> }];
    return <Panel title={`${list.length} ${kind === "late" ? "nhiệm vụ quá hạn (đang thực hiện quá hạn hoặc hoàn thành sau hạn)" : "nhiệm vụ đột xuất, phát sinh"} – ${per.name}`} actions={filter}><DataTable rows={list} cols={kind === "late" ? cols : cols.filter((c) => c.key !== "late")} rowKey={(a) => a.id} onRowClick={(a) => openTask(a.id)} doc={doc(kind === "late" ? "Báo cáo nhiệm vụ quá hạn" : "Báo cáo nhiệm vụ đột xuất")} empty="Không có nhiệm vụ phù hợp trong kỳ" /></Panel>;
  }
  if (kind === "rank") {
    const data = orgs.filter((o) => org === "all" || o.id === org).map((o) => { const l = db.staff.filter((s) => s.orgId === o.id); const c = (fn: (s: Staff) => string | null | undefined, k: string) => l.filter((s) => fn(s) === k).length; const fin = (s: Staff) => { const r = db.ranks.find((x) => x.staffId === s.id); return r?.status === "da_cb" || r?.status === "da_qd" ? r.final : null; }; return { id: o.id, name: o.name, n: l.length, v: Object.fromEntries(RANK_KEYS.flatMap((k) => [[`e_${k}`, c((s) => effRank(db, ix, s), k)], [`f_${k}`, c(fin, k)]])) as Record<string, number>, none: l.filter((s) => effRank(db, ix, s) == null).length }; });
    return <div className="space-y-4"><Panel title="Cơ cấu mức xếp loại theo đơn vị (đề xuất hoặc đã quyết định)" desc="Kết quả chính thức chỉ có sau khi cấp có thẩm quyền quyết định và công bố" actions={filter}>
      <Chart h={260}><BarChart data={data.map((d) => ({ ...d.v, name: short(d.name, 18) }))} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} /><XAxis dataKey="name" {...AX} interval={0} /><YAxis {...AX} allowDecimals={false} /><Tooltip {...TT} cursor={{ fill: "var(--accent)" }} /><Legend {...LG} />{RANK_KEYS.map((k) => <RBar isAnimationActive={false} key={k} dataKey={`e_${k}`} stackId="s" name={RANK[k].short} fill={RANK[k].color} maxBarSize={44} />)}</BarChart></Chart></Panel>
      <Panel title="Bảng số liệu"><DataTable rows={data} rowKey={(d) => d.id} doc={{ ...doc("Báo cáo xếp loại chất lượng cuối năm"), subtitle: "Năm 2026" }} cols={[{ key: "n", header: "Đơn vị", value: (d) => d.name, cell: (d) => <span className="font-medium">{d.name}</span> }, { key: "c", header: "Số nhân sự", value: (d) => d.n, align: "right" }, ...RANK_KEYS.map((k): Col<(typeof data)[number]> => ({ key: `e${k}`, header: `${RANK[k].short} (đề xuất/hiện tại)`, value: (d) => d.v[`e_${k}`] ?? 0, align: "right" })), ...RANK_KEYS.map((k): Col<(typeof data)[number]> => ({ key: `f${k}`, header: `${RANK[k].short} (đã quyết định)`, value: (d) => d.v[`f_${k}`] ?? 0, align: "right" })), { key: "none", header: "Không xếp loại", value: (d) => d.none, align: "right" }]} /></Panel></div>;
  }
  const op = db.periods.find((p) => p.id === other) ?? per;
  const data = group((s) => s.unitId, (id) => unitName(db, id)).map((g) => { const o = avg(g.list.map((x) => periodScore(ix, x.s.id, op.months).total).filter((v): v is number => v != null)); return { ...g, o, diff: g.avg != null && o != null ? g.avg - o : null }; });
  return <div className="space-y-4"><Panel title={`So sánh ${per.name} với ${op.name}`} actions={<>{filter}<Sel value={other} onChange={setOther} className="w-52" options={db.periods.filter((p) => p.id !== per.id).map((p) => ({ v: p.id, l: `So với: ${p.name}` }))} /></>}>
    <Chart h={260}><BarChart data={data.slice(0, 24).map((g) => ({ name: short(g.name, 16), cur: r1(g.avg), o: r1(g.o) }))} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} /><XAxis dataKey="name" {...AX} interval={0} angle={-30} textAnchor="end" height={66} /><YAxis {...AX} domain={[0, 100]} /><Tooltip {...TT} cursor={{ fill: "var(--accent)" }} /><Legend {...LG} /><RBar isAnimationActive={false} dataKey="o" name={op.name} fill="var(--chart-5)" maxBarSize={18} /><RBar isAnimationActive={false} dataKey="cur" name={per.name} fill="var(--chart-1)" maxBarSize={18} /></BarChart></Chart></Panel>
    <Panel title="Bảng số liệu"><DataTable rows={data} rowKey={(g) => g.id} pageSize={30} doc={{ ...doc("Báo cáo so sánh giữa các kỳ"), subtitle: `${per.name} so với ${op.name}` }} cols={[{ key: "n", header: "Phòng, khoa", value: (g) => g.name, cell: (g) => <span className="font-medium">{g.name}</span> }, { key: "c", header: "Số cán bộ", value: (g) => g.n, align: "right" }, { key: "cur", header: per.name, value: (g) => r1(g.avg), align: "right", cell: (g) => <ScoreText v={g.avg} /> }, { key: "o", header: op.name, value: (g) => r1(g.o), align: "right", cell: (g) => <ScoreText v={g.o} /> },
      { key: "d", header: "Chênh lệch", value: (g) => r1(g.diff), align: "right", cell: (g) => (g.diff == null ? "—" : <span className={g.diff >= 0 ? "font-medium text-primary" : "font-medium text-destructive"}>{g.diff >= 0 ? "+" : ""}{fmt(g.diff)}</span>) }, { key: "t", header: "Xu hướng", value: (g) => (g.diff == null ? "" : g.diff >= 1 ? "Tăng" : g.diff <= -1 ? "Giảm" : "Ổn định"), cell: (g) => (g.diff == null ? "—" : <Pill cls={g.diff >= 1 ? "bg-primary/10 text-primary border-primary/20" : g.diff <= -1 ? "bg-destructive/10 text-destructive border-destructive/20" : undefined}>{g.diff >= 1 ? "Tăng" : g.diff <= -1 ? "Giảm" : "Ổn định"}</Pill>) }]} /></Panel></div>;
}

const R = (kind: Kind): ComponentType => () => <Report kind={kind} />;
export const REPORTS: Record<string, ComponentType> = {
  "/bao-cao/toan-nganh": R("org"), "/bao-cao/don-vi": R("orgx"), "/bao-cao/phong-khoa": R("unit"), "/bao-cao/ca-nhan": R("staff"), "/bao-cao/chuc-danh": R("title"), "/bao-cao/khoi-luong": R("load"),
  "/bao-cao/chat-luong-tien-do": R("abc"), "/bao-cao/qua-han": R("late"), "/bao-cao/dot-xuat": R("adhoc"), "/bao-cao/xep-loai-cuoi-nam": R("rank"), "/bao-cao/so-sanh-ky": R("cmp"),
};
