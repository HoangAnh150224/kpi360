import { EvidenceInput } from "../Evidence";
import { useMemo, useState, type ComponentType } from "react";
import { useBlocker } from "@tanstack/react-router";
import { AlarmClock, CalendarDays, CheckCheck, CheckCircle2, Eye, FileText, Hourglass, KanbanSquare, List, ListTodo, Plus, Printer, Save, Send, Timer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { update, useDb, useIx, useMe } from "@/lib/kpi/store";
import { askConfirm, openTask } from "@/lib/kpi/ui";
import { A_STATUS, E_STATUS, RANK, REG_STATUS, R_STATUS, SOURCE, decreeName, unitName } from "@/lib/kpi/roles";
import { DEMO_TODAY, fmt, fmtDate, pct } from "@/lib/kpi/format";
import { bandOf, computeScore, isCounted, isDueSoon, isOverdue } from "@/lib/kpi/calc";
import { ALL_MONTHS, monthLocked, monthName, monthPeriod, openMonth, registerTask, releaseDraft, saveSelf, workMonth, yearAvg } from "@/lib/kpi/actions";
import { decreeOf, evalDoc, titleName } from "@/lib/kpi/docs";
import { docHtml, pdfDoc, printDoc } from "@/lib/kpi/export";
import { MENU, allowed, noticesFor, pendingCounts } from "@/lib/kpi/menu";
import type { Assignment } from "@/lib/kpi/types";
import { DataTable, type Col } from "../DataTable";
import { Bar, DemoNote, Empty, Field, Info, Panel, Pill, RankPill, ScoreText, Sel, Stat, StatusPill } from "../common";
import { useGo } from "../nav";
import { StaffProfile } from "../StaffProfile";

function WorkCenter() {
  const db = useDb(); const ix = useIx(); const go = useGo();
  const counts = useMemo(() => pendingCounts(db, ix), [db, ix]);
  const mp = monthPeriod(db, openMonth(db));
  const dl: Record<string, string> = { myTasks: mp.end, self: mp.dSelf, reg: mp.dReg, confirm: mp.dLeader, eval: mp.dLeader, sum: mp.dSum, decide: "2026-12-28", publish: "2026-12-31", petition: "2026-12-30" };
  const items = MENU.flatMap((g) => g.items).filter((i) => i.badge && !["todo", "notice"].includes(i.badge) && allowed(i, db.ui.role)).map((i) => ({ ...i, n: counts[i.badge ?? ""] ?? 0, due: dl[i.badge ?? ""] ?? mp.end })).sort((a, b) => (b.n > 0 ? 1 : 0) - (a.n > 0 ? 1 : 0) || a.due.localeCompare(b.due));
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Panel className="lg:col-span-2" title={`Tác vụ cần xử lý – ${mp.name}`} desc="Sắp xếp theo thời hạn; bấm để tới đúng màn hình xử lý" bodyClass="p-0">
        {items.length ? <ul>{items.map((i) => { const d = Math.round((Date.parse(i.due) - Date.parse(DEMO_TODAY)) / 86400000); return (
          <li key={i.path} className="flex items-center gap-3 border-b px-4 py-2.5 last:border-0">
            <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-md", i.n ? "bg-warning/15 text-warning" : "bg-muted text-muted-foreground")}><i.icon className="h-4 w-4" /></span>
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{i.label}</p><p className="text-xs text-muted-foreground">Hạn {fmtDate(i.due)} · {i.n === 0 ? "không có việc tồn" : d < 0 ? `đã quá ${-d} ngày` : `còn ${d} ngày`}</p></div>
            <span className="text-lg font-semibold tabular-nums">{i.n}</span>
            <Button size="sm" variant={i.n ? "default" : "outline"} onClick={() => go(i.path)}>Xử lý</Button>
          </li>); })}</ul> : <Empty title="Vai trò này không có tác vụ xử lý trực tiếp" desc="Vai trò giám sát, quản trị chỉ theo dõi và cấu hình hệ thống." />}
      </Panel>
      <Panel title="Mốc thời gian của kỳ" bodyClass="space-y-2">
        {[["Hạn đăng ký nhiệm vụ", mp.dReg], ["Hạn tự đánh giá", mp.dSelf], ["Hạn lãnh đạo đánh giá", mp.dLeader], ["Hạn tổng hợp", mp.dSum], ["Ngày công bố / khóa kỳ", mp.dPublish]].map((x) => <div key={x[0]} className="flex items-center justify-between text-xs"><span className="text-muted-foreground">{x[0]}</span><span className={cn("font-medium", x[1]! < DEMO_TODAY && "text-muted-foreground line-through")}>{fmtDate(x[1])}</span></div>)}
        <p className="border-t pt-2 text-xs text-muted-foreground">Ngày làm việc giả lập: {fmtDate(DEMO_TODAY)}</p>
      </Panel>
    </div>
  );
}

function Notices() {
  const db = useDb(); const go = useGo();
  const [type, setType] = useState("all"); const [only, setOnly] = useState("all");
  const all = useMemo(() => noticesFor(db), [db]);
  const list = all.filter((n) => (type === "all" || n.type === type) && (only === "all" || !n.read));
  const read = (id: string) => update((d) => { const x = d.notices.find((n) => n.id === id); if (x) x.read = true; });
  return (
    <Panel title={`${all.filter((n) => !n.read).length} thông báo chưa đọc`} actions={<>
      <Sel value={type} onChange={setType} className="w-52" options={[{ v: "all", l: "Tất cả loại thông báo" }, ...Object.keys(db.config.notifyTypes).map((t) => ({ v: t, l: t }))]} />
      <Sel value={only} onChange={setOnly} className="w-32" options={[{ v: "all", l: "Tất cả" }, { v: "unread", l: "Chưa đọc" }]} />
      <Button size="sm" variant="outline" onClick={() => { update((d) => { const id = d.personas[d.ui.role]; d.notices.forEach((n) => { if (n.to === id || n.roles.includes(d.ui.role)) n.read = true; }); }); toast.success("Đã đánh dấu tất cả là đã đọc"); }}><CheckCheck />Đánh dấu tất cả đã đọc</Button></>} bodyClass="p-0">
      {list.length ? <ul>{list.map((n) => (
        <li key={n.id} className={cn("flex items-start gap-3 border-b px-4 py-2.5 last:border-0", !n.read && "bg-accent/40")}>
          <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.read ? "bg-border" : "bg-primary")} />
          <button type="button" className="min-w-0 flex-1 cursor-pointer text-left" onClick={() => { read(n.id); go(n.link); }}><p className="text-sm font-medium">{n.title}</p><p className="text-xs text-muted-foreground">{n.body}</p><p className="mt-0.5 text-[11px] text-muted-foreground">{n.type} · {fmtDate(n.date)}</p></button>
          {!n.read ? <Button size="sm" variant="ghost" onClick={() => read(n.id)}>Đánh dấu đã đọc</Button> : null}
        </li>))}</ul> : <Empty title="Không có thông báo phù hợp" />}
    </Panel>
  );
}

const KB: [string, string[]][] = [["Đã giao", ["da_giao"]], ["Đang thực hiện", ["dang_thuc_hien"]], ["Yêu cầu bổ sung", ["yeu_cau_bo_sung"]], ["Chờ xác nhận", ["cho_xac_nhan"]], ["Hoàn thành", ["hoan_thanh"]]];
function MyTasks({ activeOnly }: { activeOnly?: boolean }) {
  const db = useDb(); const meS = useMe();
  const m = workMonth(db);
  const [view, setView] = useState<"list" | "kanban" | "cal">(activeOnly ? "kanban" : "list");
  const [st, setSt] = useState("all");
  const all = useMemo(() => db.assignments.filter((a) => a.staffId === meS.id && a.month === m && isCounted(a)), [db.assignments, meS.id, m]);
  const list = all.filter((a) => (st === "all" || a.status === st) && (!activeOnly || a.status !== "hoan_thanh"));
  const cols: Col<Assignment>[] = [
    { key: "id", header: "Mã", value: (a) => a.tplId }, { key: "name", header: "Nhiệm vụ", value: (a) => a.name, cell: (a) => <span className="font-medium text-info">{a.name}</span> },
    { key: "src", header: "Nguồn nhiệm vụ", value: (a) => SOURCE[a.source] ?? "" }, { key: "qty", header: "Khối lượng giao", value: (a) => a.qty, align: "right", cell: (a) => `${fmt(a.qty)} ${a.unit}` },
    { key: "done", header: "Đã hoàn thành", value: (a) => a.done, align: "right" }, { key: "p", header: "Tiến độ", value: (a) => Math.round((a.done / a.qty) * 100), cell: (a) => <div className="flex w-28 items-center gap-2"><Bar value={(a.done / a.qty) * 100} /><span className="tabular-nums">{Math.min(100, Math.round((a.done / a.qty) * 100))}%</span></div> },
    { key: "q", header: "Quy đổi", value: (a) => a.qty * a.w, align: "right" }, { key: "due", header: "Hạn hoàn thành", value: (a) => a.due, cell: (a) => <span className={isOverdue(a) ? "font-medium text-destructive" : ""}>{fmtDate(a.due)}</span> },
    { key: "st", header: "Trạng thái", value: (a) => A_STATUS[a.status]?.name ?? "", cell: (a) => <span className="flex gap-1"><StatusPill map={A_STATUS} k={a.status} />{isOverdue(a) ? <Pill cls="bg-destructive/10 text-destructive border-destructive/20">Quá hạn</Pill> : null}</span> },
  ];
  const first = new Date(2026, m - 1, 1).getDay(); const days = new Date(2026, m, 0).getDate(); const lead = (first + 6) % 7;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Tổng nhiệm vụ" value={all.length} icon={ListTodo} tone="navy" sub={monthName(m)} onClick={() => setSt("all")} />
        <Stat label="Đã hoàn thành" value={all.filter((a) => a.status === "hoan_thanh").length} icon={CheckCircle2} onClick={() => setSt("hoan_thanh")} />
        <Stat label="Đang thực hiện" value={all.filter((a) => ["da_giao", "dang_thuc_hien", "yeu_cau_bo_sung"].includes(a.status)).length} icon={Timer} tone="info" onClick={() => setSt("dang_thuc_hien")} />
        <Stat label="Chờ xác nhận" value={all.filter((a) => a.status === "cho_xac_nhan").length} icon={Hourglass} tone="warning" onClick={() => setSt("cho_xac_nhan")} />
        <Stat label="Quá hạn" value={all.filter((a) => isOverdue(a) && a.status !== "hoan_thanh").length} icon={AlarmClock} tone="danger" />
        <Stat label="Sắp đến hạn" value={all.filter((a) => isDueSoon(a)).length} icon={CalendarDays} tone="warning" sub="trong 5 ngày" />
      </div>
      <Panel title={`Nhiệm vụ của tôi – ${monthName(m)}`} desc="Bấm vào nhiệm vụ để xem chi tiết và cập nhật kết quả" actions={<>
        <Sel value={st} onChange={setSt} className="w-44" options={[{ v: "all", l: "Tất cả trạng thái" }, ...["da_giao", "dang_thuc_hien", "yeu_cau_bo_sung", "cho_xac_nhan", "hoan_thanh"].map((s) => ({ v: s, l: A_STATUS[s]?.name ?? s }))]} />
        <div className="flex rounded-md border bg-card p-0.5">{([["list", List, "Danh sách"], ["kanban", KanbanSquare, "Kanban"], ["cal", CalendarDays, "Lịch công tác"]] as const).map(([k, I, l]) => <button key={k} type="button" onClick={() => setView(k)} className={cn("flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-xs", view === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent")}><I className="h-3.5 w-3.5" />{l}</button>)}</div></>}>
        {view === "list" ? <DataTable rows={list} cols={cols} rowKey={(a) => a.id} onRowClick={(a) => openTask(a.id)} doc={{ org: unitName(db, meS.orgId), title: "Danh sách nhiệm vụ được giao", subtitle: `${meS.name} – ${monthName(m)}` }} empty="Chưa có nhiệm vụ trong kỳ này" /> : null}
        {view === "kanban" ? <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-5">{KB.map(([title, sts]) => { const items = list.filter((a) => sts.includes(a.status)); return (
          <div key={title} className="rounded-md bg-muted p-2"><p className="mb-2 flex items-center justify-between px-1 text-xs font-semibold">{title}<span className="rounded-full bg-card px-1.5 text-[11px]">{items.length}</span></p>
            <div className="space-y-2">{items.map((a) => <button key={a.id} type="button" onClick={() => openTask(a.id)} className="w-full cursor-pointer rounded-md border bg-card p-2 text-left shadow-card hover:border-primary/50"><p className="text-xs font-medium">{a.name}</p><p className="mt-0.5 text-[11px] text-muted-foreground">{fmt(a.done)}/{fmt(a.qty)} {a.unit} · hạn {fmtDate(a.due).slice(0, 5)}</p><Bar value={(a.done / a.qty) * 100} className="mt-1.5" tone={isOverdue(a) ? "bg-destructive" : "bg-primary"} /></button>)}{items.length === 0 ? <p className="px-1 py-3 text-center text-[11px] text-muted-foreground">Không có nhiệm vụ</p> : null}</div></div>); })}</div> : null}
        {view === "cal" ? <div><div className="grid grid-cols-7 gap-px overflow-hidden rounded-md border bg-border text-xs">{["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((d) => <div key={d} className="bg-secondary px-2 py-1 text-center font-semibold">{d}</div>)}
          {Array.from({ length: lead }).map((_, i) => <div key={`e${i}`} className="min-h-20 bg-muted" />)}
          {Array.from({ length: days }).map((_, i) => { const d = `2026-${String(m).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`; const it = list.filter((a) => a.due === d); return <div key={d} className={cn("min-h-20 bg-card p-1", d === DEMO_TODAY && "ring-2 ring-inset ring-primary")}><p className="text-[11px] text-muted-foreground">{i + 1}</p>{it.map((a) => <button key={a.id} type="button" onClick={() => openTask(a.id)} className={cn("mt-0.5 block w-full cursor-pointer truncate rounded px-1 py-0.5 text-left text-[11px]", a.status === "hoan_thanh" ? "bg-primary/10 text-primary" : isOverdue(a) ? "bg-destructive/10 text-destructive" : "bg-info/10 text-info")}>{a.name}</button>)}</div>; })}</div><p className="mt-2 text-xs text-muted-foreground">Nhiệm vụ hiển thị theo hạn hoàn thành. Ô viền xanh là ngày làm việc hiện tại (giả lập).</p></div> : null}
      </Panel>
    </div>
  );
}

function Register() {
  const db = useDb(); const meS = useMe();
  const m = openMonth(db);
  const [open, setOpen] = useState(false);
  const blank = { mode: "cat", tplId: "", name: "", unit: "", weight: "2", qty: "1", reason: "", start: DEMO_TODAY, due: "2026-12-30", file: "" };
  const [v, setV] = useState(blank); const [err, setErr] = useState<Record<string, string>>({});
  const list = db.assignments.filter((a) => a.staffId === meS.id && a.source === "tu_dang_ky");
  const tpl = db.templates.find((t) => t.id === v.tplId);
  const w = v.mode === "cat" ? (tpl ? tpl.base * tpl.weight : 0) : Number(v.weight);
  const save = (submit: boolean) => {
    const e: Record<string, string> = {};
    if (v.mode === "cat" && !tpl) e["tpl"] = "Chọn nhiệm vụ từ danh mục";
    if (v.mode === "new" && v.name.trim().length < 5) e["name"] = "Tên nhiệm vụ tối thiểu 5 ký tự";
    if (v.mode === "new" && !v.unit.trim()) e["unit"] = "Nhập đơn vị tính";
    if (!(Number(v.qty) > 0)) e["qty"] = "Số lượng phải lớn hơn 0";
    if (submit && v.reason.trim().length < 10) e["reason"] = "Nêu lý do đăng ký (tối thiểu 10 ký tự)";
    if (v.due < v.start) e["due"] = "Hạn hoàn thành phải sau ngày bắt đầu";
    setErr(e); if (Object.keys(e).length) return;
    registerTask({ tplId: v.mode === "cat" ? v.tplId : null, name: v.name.trim(), unit: v.unit.trim(), weight: Number(v.weight), qty: Number(v.qty), reason: v.reason.trim(), start: v.start, due: v.due, month: m, file: v.file }, submit);
    toast.success(submit ? "Đã gửi đăng ký tới người phê duyệt" : "Đã lưu nháp đăng ký"); setOpen(false); setV(blank);
  };
  const cols: Col<Assignment>[] = [
    { key: "name", header: "Nhiệm vụ đăng ký", value: (a) => a.name, cell: (a) => <span className="font-medium text-info">{a.name}{a.tplId === "NEW" ? <Pill className="ml-1">Ngoài danh mục</Pill> : null}</span> },
    { key: "m", header: "Kỳ", value: (a) => monthName(a.month) }, { key: "qty", header: "Số lượng dự kiến", value: (a) => a.qty, align: "right", cell: (a) => `${fmt(a.qty)} ${a.unit}` },
    { key: "q", header: "Khối lượng quy đổi", value: (a) => a.qty * a.w, align: "right" }, { key: "due", header: "Hạn hoàn thành", value: (a) => a.due, cell: (a) => fmtDate(a.due) },
    { key: "ap", header: "Người phê duyệt", value: (a) => db.staff.find((s) => s.id === a.assignerId)?.name ?? "" },
    { key: "st", header: "Trạng thái", value: (a) => REG_STATUS[a.reg ?? "da_duyet"]?.name ?? "", cell: (a) => <StatusPill map={REG_STATUS} k={a.reg ?? "da_duyet"} /> },
    { key: "act", header: "Thao tác", value: () => "", noSort: true, noExport: true, cell: (a) => (a.reg === "du_thao" || a.reg === "bo_sung" ? <Button size="sm" variant="outline" className="h-6" onClick={(e) => { e.stopPropagation(); releaseDraft(a.id); toast.success("Đã gửi phê duyệt"); }}>Gửi phê duyệt</Button> : null) },
  ];
  return (
    <Panel title="Nhiệm vụ tôi đã đăng ký" desc="Sau khi được phê duyệt, nhiệm vụ được đưa vào danh sách nhiệm vụ chính thức của kỳ" actions={<Button size="sm" onClick={() => setOpen(true)} disabled={monthLocked(db, m)}><Plus />Đăng ký nhiệm vụ</Button>}>
      <DataTable rows={list} cols={cols} rowKey={(a) => a.id} onRowClick={(a) => openTask(a.id)} doc={{ org: unitName(db, meS.orgId), title: "Danh sách nhiệm vụ đăng ký", subtitle: meS.name }} empty="Bạn chưa đăng ký nhiệm vụ nào" />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>Đăng ký nhiệm vụ – {monthName(m)}</DialogTitle><DialogDescription>Người phê duyệt: {db.staff.find((s) => s.id === meS.managerId)?.name ?? "Cấp trên trực tiếp"}</DialogDescription></DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Hình thức" className="sm:col-span-2"><Sel value={v.mode} onChange={(x) => setV({ ...v, mode: x })} className="h-9" options={[{ v: "cat", l: "Chọn từ danh mục nhiệm vụ" }, { v: "new", l: "Đề xuất nhiệm vụ mới (ngoài danh mục)" }]} /></Field>
            {v.mode === "cat" ? <Field label="Nhiệm vụ" required error={err["tpl"]} className="sm:col-span-2"><Sel value={v.tplId} onChange={(x) => setV({ ...v, tplId: x })} placeholder="Chọn nhiệm vụ" className="h-9" options={db.templates.filter((t) => t.active).map((t) => ({ v: t.id, l: `${t.id} – ${t.name} (${t.unit})` }))} /></Field> : <>
              <Field label="Tên nhiệm vụ" required error={err["name"]} className="sm:col-span-2"><Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} maxLength={150} /></Field>
              <Field label="Đơn vị tính / sản phẩm dự kiến" required error={err["unit"]}><Input value={v.unit} onChange={(e) => setV({ ...v, unit: e.target.value })} placeholder="VD: Báo cáo" /></Field>
              <Field label="Mức độ phức tạp đề xuất"><Sel value={v.weight} onChange={(x) => setV({ ...v, weight: x })} className="h-9" options={db.config.complexity.map((c) => ({ v: String(c.weight), l: `${c.name} (trọng số ${c.weight})` }))} /></Field>
              <div className="sm:col-span-2"><DemoNote>Nhiệm vụ ngoài danh mục phải được bổ sung danh mục và phê duyệt hệ số quy đổi trước khi tính điểm chính thức.</DemoNote></div></>}
            <Field label="Nhóm công việc"><Input readOnly className="bg-muted" value={tpl ? db.workTypes.find((x) => x.id === tpl.typeId)?.name ?? "" : "Theo đề xuất"} /></Field>
            <Field label="Số lượng dự kiến" required error={err["qty"]}><Input type="number" min={1} value={v.qty} onChange={(e) => setV({ ...v, qty: e.target.value })} /></Field>
            <Field label="Điểm chuẩn × Trọng số"><Input readOnly className="bg-muted" value={`1 × ${fmt(w)}`} /></Field>
            <Field label="Khối lượng quy đổi (tự tính)"><Input readOnly className="bg-muted" value={fmt(Number(v.qty) * w)} /></Field>
            <Field label="Ngày bắt đầu"><Input type="date" value={v.start} onChange={(e) => setV({ ...v, start: e.target.value })} /></Field>
            <Field label="Hạn hoàn thành" required error={err["due"]}><Input type="date" value={v.due} onChange={(e) => setV({ ...v, due: e.target.value })} /></Field>
            <Field label="Lý do đăng ký" required error={err["reason"]} className="sm:col-span-2"><Textarea rows={2} value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} maxLength={500} /></Field>
            <Field label="Tài liệu đính kèm" className="sm:col-span-2"><EvidenceInput value={v.file} onChange={(file) => setV({ ...v, file })} /></Field>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Hủy bỏ</Button><Button variant="outline" onClick={() => save(false)}><Save />Lưu nháp</Button><Button onClick={() => save(true)}><Send />Gửi phê duyệt</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}

function SelfEval() {
  const db = useDb(); const ix = useIx(); const meS = useMe();
  const m = workMonth(db);
  const e = ix.evals.get(`${meS.id}-${m}`);
  const crits = db.config.criteria[decreeOf(meS)];
  const init = () => ({ self: crits.map((_, i) => (e?.self?.[i] != null ? String(e.self[i]) : "")), cNotes: crits.map((_, i) => e?.cNotes?.[i] ?? ""), mgmt: e?.mgmt ?? { d: 100, e: 100, f: 100 }, strengths: e?.strengths ?? "", weaknesses: e?.weaknesses ?? "", explain: e?.explain ?? "", plan: e?.plan ?? "" });
  const [v, setV] = useState(init); const [dirty, setDirty] = useState(false); const [preview, setPreview] = useState(false); const [tab, setTab] = useState("chung");
  const [key, setKey] = useState(`${meS.id}-${m}`);
  if (key !== `${meS.id}-${m}`) { setKey(`${meS.id}-${m}`); setV(init()); setDirty(false); }
  useBlocker({ shouldBlockFn: () => dirty && !window.confirm("Phiếu tự đánh giá có thay đổi chưa lưu. Bạn vẫn muốn rời khỏi trang?"), enableBeforeUnload: () => dirty });
  const status = e?.status ?? "chua";
  const editable = ["chua", "nhap", "tra_lai"].includes(status) && !monthLocked(db, m);
  const list = (ix.byStaffMonth.get(`${meS.id}-${m}`) ?? []).filter(isCounted);
  const nums = v.self.map((x) => (x === "" ? NaN : Number(x)));
  const bad = nums.map((n, i) => (Number.isNaN(n) ? "Chưa chấm" : n < 0 || n > crits[i]!.max ? `Từ 0 đến ${crits[i]!.max}` : ""));
  const general = nums.reduce((a, n) => a + (Number.isNaN(n) ? 0 : n), 0);
  const sc = computeScore(list, { id: "", staffId: meS.id, month: m, self: nums.map((n) => (Number.isNaN(n) ? 0 : n)), mgr: null, mgmt: v.mgmt, status: "nhap", strengths: "", weaknesses: "", explain: "", plan: "", mgrNote: "", adjustReason: "", frozen: null, log: [] }, meS, db.config);
  const mx = ix.metrics.get(`${meS.id}-${m}`);
  const set = (p: Partial<typeof v>) => { setV({ ...v, ...p }); setDirty(true); };
  const save = (submit: boolean) => {
    if (submit) {
      if (bad.some(Boolean)) { setTab("chung"); return void toast.error("Không thể gửi: còn tiêu chí bắt buộc chưa chấm hoặc điểm không hợp lệ"); }
      if (!v.strengths.trim() || !v.weaknesses.trim()) { setTab("th"); return void toast.error("Vui lòng nhập ưu điểm và hạn chế trước khi gửi"); }
    } else if (nums.some((n, i) => !Number.isNaN(n) && (n < 0 || n > crits[i]!.max))) return void toast.error("Có điểm vượt quá điểm tối đa của tiêu chí");
    const run = () => { saveSelf(meS.id, m, { ...v, self: nums.map((n) => (Number.isNaN(n) ? 0 : n)) }, submit); setDirty(false); toast.success(submit ? "Đã gửi phiếu tới lãnh đạo đánh giá" : "Đã lưu nháp phiếu tự đánh giá"); };
    if (submit) askConfirm({ title: "Gửi phiếu tự đánh giá?", desc: "Sau khi gửi, bạn không thể chỉnh sửa cho đến khi lãnh đạo trả lại.", okText: "Gửi lãnh đạo", onOk: run }); else run();
  };
  const doc = () => evalDoc(db, ix, meS, m);
  const groups = [...new Set(crits.map((c) => c.group))];
  return (
    <div className="space-y-4">
      <Panel>
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
          <Info label="Cán bộ">{meS.name}</Info><Info label="Chức danh">{titleName(db, meS)}</Info><Info label="Đơn vị">{unitName(db, meS.unitId)}</Info><Info label="Kỳ đánh giá">{monthName(m)}</Info>
          <Info label="Nghị định áp dụng">{decreeName(decreeOf(meS))}</Info><Info label="Quy chế áp dụng">{db.config.regulations.find((r) => r.decree === decreeOf(meS) && r.status === "hieu_luc")?.version ? `Phiên bản ${db.config.regulations.find((r) => r.decree === decreeOf(meS) && r.status === "hieu_luc")?.version}` : "—"}</Info>
          <Info label="Trạng thái phiếu"><StatusPill map={E_STATUS} k={status} /></Info><Info label="Tổng điểm tạm tính"><ScoreText v={sc.total} d={2} className="text-lg" /> <span className="text-xs text-muted-foreground">/100</span></Info>
        </dl>
        {status === "tra_lai" && e?.mgrNote ? <p className="mt-3 rounded-md border border-destructive/30 bg-destructive/5 p-2 text-xs"><b>Lãnh đạo trả lại:</b> {e.mgrNote}</p> : null}
        {!editable ? <p className="mt-3 text-xs text-muted-foreground">Phiếu đang ở trạng thái “{E_STATUS[status]?.name}” – chỉ xem.</p> : null}
      </Panel>
      <Panel bodyClass="p-3">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="h-auto flex-wrap justify-start"><TabsTrigger value="chung" className="text-xs">1. Tiêu chí chung (tối đa 30)</TabsTrigger><TabsTrigger value="nv" className="text-xs">2. Kết quả thực hiện nhiệm vụ (tối đa 70)</TabsTrigger>{meS.isManager ? <TabsTrigger value="ql" className="text-xs">3. Tiêu chí quản lý</TabsTrigger> : null}<TabsTrigger value="th" className="text-xs">{meS.isManager ? "4" : "3"}. Tổng hợp và nhận xét</TabsTrigger></TabsList>
          <TabsContent value="chung">
            <p className="mb-2 text-xs text-muted-foreground">{meS.kind === "cc" ? "Tiêu chí và điểm tối đa theo mẫu phiếu tại phụ lục Nghị định 335/2025/NĐ-CP." : "Khung tiêu chí theo Phụ lục I Nghị định 233/2026/NĐ-CP; điểm thành phần theo quy chế của đơn vị (cấu hình minh họa)."}</p>
            <div className="overflow-auto rounded-md border"><table className="w-full text-xs"><thead className="bg-secondary"><tr><th className="px-2 py-2 text-left">Mã</th><th className="px-2 py-2 text-left">Nội dung tiêu chí</th><th className="px-2 py-2 text-right">Điểm tối đa</th><th className="w-28 px-2 py-2 text-left">Điểm tự đánh giá</th><th className="min-w-52 px-2 py-2 text-left">Nhận xét, minh chứng</th></tr></thead>
              <tbody>{groups.map((g) => { const items = crits.map((c, i) => ({ c, i })).filter((x) => x.c.group === g); return [
                <tr key={g} className="border-t bg-muted"><td className="px-2 py-1.5 font-semibold">{g}</td><td className="px-2 py-1.5 font-semibold" colSpan={1}>{items[0]?.c.groupName}</td><td className="px-2 py-1.5 text-right font-semibold">{fmt(items.reduce((a, x) => a + x.c.max, 0), 2)}</td><td className="px-2 py-1.5 font-semibold">{fmt(items.reduce((a, x) => a + (Number.isNaN(nums[x.i]!) ? 0 : nums[x.i]!), 0), 2)}</td><td /></tr>,
                ...items.map(({ c, i }, k) => <tr key={c.id} className="border-t"><td className="px-2 py-1.5 align-top">{g}.{k + 1}</td><td className="px-2 py-1.5 align-top">{c.name}</td><td className="px-2 py-1.5 text-right align-top">{fmt(c.max, 2)}</td>
                  <td className="px-2 py-1.5 align-top"><Input type="number" step={0.25} min={0} max={c.max} disabled={!editable} value={v.self[i]} aria-label={`Điểm tự đánh giá tiêu chí ${g}.${k + 1}`} onChange={(ev) => { const s = [...v.self]; s[i] = ev.target.value; set({ self: s }); }} className={cn("h-7 text-xs", dirty && bad[i] && "border-destructive")} />{dirty && bad[i] ? <span className="text-[11px] text-destructive">{bad[i]}</span> : null}</td>
                  <td className="px-2 py-1.5 align-top"><Input disabled={!editable} value={v.cNotes[i]} onChange={(ev) => { const s = [...v.cNotes]; s[i] = ev.target.value; set({ cNotes: s }); }} placeholder="Nhận xét, tên minh chứng..." className="h-7 text-xs" /></td></tr>)]; })}
                <tr className="border-t bg-secondary font-semibold"><td /><td className="px-2 py-2">Tổng cộng</td><td className="px-2 py-2 text-right">30</td><td className="px-2 py-2">{fmt(general, 2)}</td><td /></tr></tbody></table></div>
          </TabsContent>
          <TabsContent value="nv" className="space-y-3">
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              {[["Khối lượng giao ban đầu (quy đổi)", fmt(list.filter((a) => a.source === "chung").reduce((s, a) => s + a.qty * a.w, 0))], ["Khối lượng phát sinh (quy đổi)", fmt(list.filter((a) => a.source !== "chung").reduce((s, a) => s + a.qty * a.w, 0))], ["Khối lượng hoàn thành", fmt(list.reduce((s, a) => s + a.accepted * a.w, 0))], ["Khối lượng đạt chất lượng", fmt(list.reduce((s, a) => s + a.quality * a.w, 0))], ["Khối lượng bảo đảm tiến độ", fmt(list.reduce((s, a) => s + a.onTime * a.w, 0))], ["Tỷ lệ số lượng (A)", pct(mx?.a)], ["Tỷ lệ chất lượng (B)", pct(mx?.b)], ["Tỷ lệ tiến độ (C)", pct(mx?.c)]].map((x) => <div key={x[0]} className="rounded-md border p-2"><p className="text-[11px] text-muted-foreground">{x[0]}</p><p className="text-base font-semibold">{x[1]}</p></div>)}
            </div>
            <p className="text-sm">Điểm nhiệm vụ (hệ thống tự tính): <b className="text-primary">{fmt(sc.task, 2)}</b> / 70 <span className="text-xs text-muted-foreground">– {meS.kind === "cc" ? (meS.isManager ? "(A+B+C+D+E+F)/6 × 70 theo Điều 16 NĐ 335" : "(A+B+C)/3 × 70 theo Điều 16 NĐ 335") : "theo trọng số quy chế của đơn vị (minh họa)"}</span></p>
            <DataTable rows={list} rowKey={(a) => a.id} onRowClick={(a) => openTask(a.id)} pageSize={10} dense searchable={false} noExport cols={[
              { key: "n", header: "Nhiệm vụ", value: (a) => a.name, cell: (a) => <span className="font-medium text-info">{a.name}</span> }, { key: "s", header: "Nguồn", value: (a) => SOURCE[a.source] ?? "" },
              { key: "q", header: "Giao", value: (a) => a.qty, align: "right" }, { key: "a", header: "Công nhận", value: (a) => a.accepted, align: "right" }, { key: "b", header: "Đạt CL", value: (a) => a.quality, align: "right" }, { key: "c", header: "Đúng TĐ", value: (a) => a.onTime, align: "right" },
              { key: "w", header: "Hệ số", value: (a) => a.w, align: "right" }, { key: "f", header: "Lần chưa đạt/chậm", value: (a) => `${a.fails}/${a.lates}`, align: "center" }, { key: "st", header: "Trạng thái", value: (a) => A_STATUS[a.status]?.name ?? "", cell: (a) => <StatusPill map={A_STATUS} k={a.status} /> }]} />
            <p className="text-xs text-muted-foreground">Điểm nhiệm vụ không nhập tay. Nhiệm vụ chưa được lãnh đạo xác nhận chưa được tính khối lượng hoàn thành.</p>
          </TabsContent>
          {meS.isManager ? <TabsContent value="ql" className="space-y-3">
            {([["d", "Kết quả hoạt động của đơn vị hoặc lĩnh vực phụ trách", "100%: tất cả nhân sự thuộc quyền đạt mức hoàn thành nhiệm vụ trở lên · 50%: có nhân sự ở mức không hoàn thành nhiệm vụ"], ["e", "Khả năng tổ chức triển khai thực hiện nhiệm vụ", "100%: hoàn thành đầy đủ, đúng hạn, có giải pháp hiệu quả · 50%: có tồn tại, chậm trễ kéo dài"], ["f", "Năng lực tập hợp, đoàn kết nhân sự thuộc phạm vi quản lý", "100%: duy trì môi trường đoàn kết · 50%: phát sinh phản ánh, mất đoàn kết kéo dài"]] as const).map(([k, label, hint]) => (
              <div key={k} className="grid gap-2 rounded-md border p-3 sm:grid-cols-[1fr_180px] sm:items-center"><div><p className="text-sm font-medium">{label}</p><p className="text-xs text-muted-foreground">{hint}</p></div><Sel disabled={!editable} value={String(v.mgmt[k])} onChange={(x) => set({ mgmt: { ...v.mgmt, [k]: Number(x) } })} options={[{ v: "100", l: "Đạt tỷ lệ 100%" }, { v: "50", l: "Đạt tỷ lệ 50%" }]} className="h-9" /></div>))}
          </TabsContent> : null}
          <TabsContent value="th" className="space-y-3">
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              <div className="rounded-md border p-2.5"><p className="text-xs text-muted-foreground">Điểm tiêu chí chung</p><p className="text-xl font-semibold">{fmt(general, 2)}<span className="text-xs font-normal text-muted-foreground"> /30</span></p></div>
              <div className="rounded-md border p-2.5"><p className="text-xs text-muted-foreground">Điểm kết quả nhiệm vụ</p><p className="text-xl font-semibold">{fmt(sc.task, 2)}<span className="text-xs font-normal text-muted-foreground"> /70</span></p></div>
              <div className="rounded-md border p-2.5"><p className="text-xs text-muted-foreground">Tổng điểm</p><p className="text-xl"><ScoreText v={sc.total} d={2} /><span className="text-xs text-muted-foreground"> /100</span></p></div>
              <div className="rounded-md border p-2.5"><p className="text-xs text-muted-foreground">Mức tương ứng theo điểm</p><div className="pt-1.5"><RankPill k={bandOf(sc.total, db.config)} /></div></div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Ưu điểm" required><Textarea rows={3} disabled={!editable} value={v.strengths} onChange={(ev) => set({ strengths: ev.target.value })} maxLength={1000} /></Field>
              <Field label="Hạn chế, khuyết điểm" required><Textarea rows={3} disabled={!editable} value={v.weaknesses} onChange={(ev) => set({ weaknesses: ev.target.value })} maxLength={1000} /></Field>
              <Field label="Giải trình (nếu có)"><Textarea rows={2} disabled={!editable} value={v.explain} onChange={(ev) => set({ explain: ev.target.value })} maxLength={1000} /></Field>
              <Field label="Phương hướng khắc phục"><Textarea rows={2} disabled={!editable} value={v.plan} onChange={(ev) => set({ plan: ev.target.value })} maxLength={1000} /></Field>
            </div>
          </TabsContent>
        </Tabs>
        <div className="mt-3 flex flex-wrap justify-end gap-2 border-t pt-3">
          <Button variant="outline" size="sm" onClick={() => setPreview(true)}><Eye />Xem trước phiếu</Button>
          <Button variant="outline" size="sm" onClick={() => toast.promise(pdfDoc(doc(), `phieu-tu-danh-gia-${meS.code}-T${m}`), { loading: "Đang tạo PDF...", success: "Đã xuất phiếu (PDF)", error: "Lỗi tạo tệp" })}><FileText />Xuất PDF</Button>
          <Button variant="outline" size="sm" onClick={() => printDoc(doc())}><Printer />In phiếu</Button>
          <Button variant="outline" size="sm" disabled={!editable} onClick={() => save(false)}><Save />Lưu nháp</Button>
          <Button size="sm" disabled={!editable} onClick={() => save(true)}><Send />Gửi lãnh đạo đánh giá</Button>
        </div>
      </Panel>
      <Dialog open={preview} onOpenChange={setPreview}><DialogContent className="max-w-4xl"><DialogHeader><DialogTitle>Xem trước phiếu đánh giá</DialogTitle><DialogDescription>Bản xem trước theo dữ liệu đã lưu. Lưu nháp để cập nhật thay đổi mới nhất.</DialogDescription></DialogHeader><iframe title="Xem trước phiếu đánh giá" tabIndex={-1} srcDoc={docHtml(doc())} className="h-[65vh] w-full rounded-md border bg-card" /></DialogContent></Dialog>
    </div>
  );
}

function MyResult() { const meS = useMe(); return <Panel><StaffProfile staffId={meS.id} /></Panel>; }

function MyHistory() {
  const db = useDb(); const ix = useIx(); const meS = useMe();
  const rows = ALL_MONTHS.map((m) => ({ m, x: ix.metrics.get(`${meS.id}-${m}`) })).filter((r) => r.x?.has);
  const rank = db.ranks.find((r) => r.staffId === meS.id); const y = yearAvg(ix, meS.id);
  return (
    <div className="space-y-4">
      <Panel title="Kết quả xếp loại chất lượng">
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-5"><Info label="Điểm trung bình năm 2026 (tạm tính)"><ScoreText v={y} d={2} /></Info><Info label="Mức tương ứng theo điểm"><RankPill k={y != null ? bandOf(y, db.config) : null} /></Info><Info label="Trạng thái hồ sơ"><StatusPill map={R_STATUS} k={rank?.status ?? "cho_th"} /></Info><Info label="Xếp loại chính thức 2026">{rank?.status === "da_cb" && rank.final ? RANK[rank.final].name : "Chưa công bố"}</Info><Info label="Xếp loại năm 2025">Hoàn thành tốt nhiệm vụ (minh họa)</Info></dl>
      </Panel>
      <Panel title="Lịch sử đánh giá các kỳ năm 2026">
        <DataTable rows={rows} rowKey={(r) => String(r.m)} searchable={false} pageSize={12} doc={{ org: unitName(db, meS.orgId), title: "Lịch sử đánh giá KPI cá nhân", subtitle: `${meS.name} – năm 2026` }} cols={[
          { key: "m", header: "Kỳ đánh giá", value: (r) => monthName(r.m) }, { key: "n", header: "Số nhiệm vụ", value: (r) => r.x!.n, align: "right" }, { key: "nd", header: "Hoàn thành", value: (r) => r.x!.nDone, align: "right" },
          { key: "a", header: "% Số lượng", value: (r) => Math.round(r.x!.a * 1000) / 10, align: "right" }, { key: "b", header: "% Chất lượng", value: (r) => Math.round(r.x!.b * 1000) / 10, align: "right" }, { key: "c", header: "% Tiến độ", value: (r) => Math.round(r.x!.c * 1000) / 10, align: "right" },
          { key: "g", header: "Điểm chung /30", value: (r) => r.x!.general, align: "right" }, { key: "t", header: "Điểm NV /70", value: (r) => r.x!.task, align: "right" },
          { key: "tot", header: "Tổng điểm", value: (r) => (r.x!.provisional ? null : r.x!.total), align: "right", cell: (r) => (r.x!.provisional ? "—" : <ScoreText v={r.x!.total} d={2} />) },
          { key: "band", header: "Mức tương ứng theo điểm", value: (r) => (r.x!.provisional ? "" : RANK[bandOf(r.x!.total, db.config)].short), cell: (r) => (r.x!.provisional ? "—" : <RankPill k={bandOf(r.x!.total, db.config)} />) },
          { key: "st", header: "Trạng thái", value: (r) => E_STATUS[r.x!.status]?.name ?? "", cell: (r) => <StatusPill map={E_STATUS} k={r.x!.status} /> }]} />
      </Panel>
    </div>
  );
}

export const WORK: Record<string, ComponentType> = {
  "/tong-quan/trung-tam-cong-viec": WorkCenter, "/tong-quan/thong-bao": Notices,
  "/cong-viec/nhiem-vu": () => <MyTasks />, "/cong-viec/cap-nhat-ket-qua": () => <MyTasks activeOnly />, "/cong-viec/dang-ky": Register,
  "/cong-viec/tu-danh-gia": SelfEval, "/cong-viec/ket-qua": MyResult, "/cong-viec/lich-su": MyHistory,
};
