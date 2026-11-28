import { EvidenceInput } from "../Evidence";
import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { BadgeCheck, Copy, Download, FileUp, Plus, Save, Send, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { audit, update, useDb, useIx, useMe } from "@/lib/kpi/store";
import { askConfirm, openStaff, openTask } from "@/lib/kpi/ui";
import { A_STATUS, E_STATUS, REG_STATUS, SOURCE, can, directReports, managed, scopeStaff, unitName } from "@/lib/kpi/roles";
import { DEMO_TODAY, avg, fmt, fmtDate, iso, match, pct, uid } from "@/lib/kpi/format";
import { bandOf, isCounted, isDueSoon, isOverdue, periodScore } from "@/lib/kpi/calc";
import { assignTasks, confirmResult, decideReg, forwardHr, leaderEval, monthLocked, monthName, releaseDraft, workMonth, type AssignInput } from "@/lib/kpi/actions";
import { critCode, decreeOf, titleName } from "@/lib/kpi/docs";
import { exportCsv, parseCsv } from "@/lib/kpi/export";
import type { Assignment, Source, Staff } from "@/lib/kpi/types";
import { DataTable, type Col } from "../DataTable";
import { Bar, DemoNote, Empty, Field, Info, Panel, Pill, RankPill, ScoreText, Sel, StatusPill } from "../common";
import { ConfirmDialog } from "../TaskSheet";

function AssignDialog({ open, onClose, preset }: { open: boolean; onClose: () => void; preset?: { tplId: string; qty: number } | null }) {
  const db = useDb(); const meS = useMe();
  const m = workMonth(db);
  const people = useMemo(() => managed(db), [db]);
  const last = new Date(2026, m, 0).getDate();
  const blank = () => ({ mode: "person", unit: "all", title: "all", picked: [] as string[], lead: "", co: "", tasks: [{ tplId: preset?.tplId ?? "", qty: String(preset?.qty ?? 1) }], source: "chung", start: m === 12 ? DEMO_TODAY : iso(2026, m, 1), due: iso(2026, m, last), timing: "Hoàn thành đúng hạn được giao", file: "", note: "" });
  const [v, setV] = useState(blank); const [err, setErr] = useState<Record<string, string>>({});
  useEffect(() => { if (open) { setV(blank()); setErr({}); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [open, preset?.tplId]);
  useEffect(() => { setErr({}); }, [v.picked, v.tasks, v.mode, v.unit, v.title, v.due, v.start]);
  const units = [...new Set(people.map((s) => s.unitId))];
  const titles = [...new Set(people.map((s) => s.titleId))];
  const shown = people.filter((s) => (v.unit === "all" || s.unitId === v.unit) && (v.title === "all" || s.titleId === v.title));
  const targets = v.mode === "person" ? v.picked : shown.map((s) => s.id);
  const total = v.tasks.reduce((a, t) => { const tp = db.templates.find((x) => x.id === t.tplId); return a + (tp ? Number(t.qty) * tp.base * tp.weight : 0); }, 0);
  const submit = (draft: boolean, cont: boolean) => {
    const e: Record<string, string> = {};
    if (targets.length === 0) e["staff"] = "Chọn ít nhất một người thực hiện";
    if (v.mode !== "person" && v.unit === "all" && v.title === "all") e["staff"] = "Chọn đơn vị hoặc chức danh để giao";
    if (v.tasks.some((t) => !t.tplId || !(Number(t.qty) > 0))) e["tasks"] = "Mỗi dòng phải chọn nhiệm vụ và số lượng lớn hơn 0";
    if (new Set(v.tasks.map((t) => t.tplId)).size !== v.tasks.length) e["tasks"] = "Không giao trùng một nhiệm vụ trong cùng lần giao";
    if (v.due < v.start) e["due"] = "Hạn hoàn thành phải sau ngày bắt đầu";
    setErr(e); if (Object.keys(e).length) return;
    const note = [v.note, v.lead && `Chủ trì: ${db.staff.find((s) => s.id === v.lead)?.name}`, v.co && `Phối hợp: ${v.co}`, v.timing && `Yêu cầu tiến độ: ${v.timing}`, v.file && `Tệp đính kèm: ${v.file}`].filter(Boolean).join(" · ");
    const items: AssignInput[] = targets.flatMap((sid) => v.tasks.map((t) => ({ staffId: sid, tplId: t.tplId, qty: Number(t.qty), source: v.source as Source, start: v.start, due: v.due, note, month: m })));
    const n = assignTasks(items, draft);
    toast.success(draft ? `Đã lưu nháp ${n} lượt giao` : `Đã giao ${n} lượt nhiệm vụ cho ${targets.length} người – đã gửi thông báo`);
    if (cont) setV({ ...blank(), mode: v.mode, unit: v.unit, title: v.title, picked: v.picked }); else onClose();
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto">
        <DialogHeader><DialogTitle>Giao nhiệm vụ – {monthName(m)}</DialogTitle><DialogDescription>Người giao: {meS.name} · Ngày giao: {fmtDate(DEMO_TODAY)}</DialogDescription></DialogHeader>
        <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
          <div className="space-y-2">
            <Field label="Cách giao"><Sel value={v.mode} onChange={(x) => setV({ ...v, mode: x })} className="h-9" options={[{ v: "person", l: "Giao cho cá nhân được chọn" }, { v: "title", l: "Giao theo chức danh" }, { v: "unit", l: "Giao theo đơn vị" }]} /></Field>
            <Field label="Đơn vị thực hiện"><Sel value={v.unit} onChange={(x) => setV({ ...v, unit: x })} options={[{ v: "all", l: "Tất cả đơn vị phụ trách" }, ...units.map((u) => ({ v: u, l: unitName(db, u) }))]} /></Field>
            <Field label="Chức danh"><Sel value={v.title} onChange={(x) => setV({ ...v, title: x })} options={[{ v: "all", l: "Tất cả chức danh" }, ...titles.map((t) => ({ v: t, l: db.titles.find((x) => x.id === t)?.name ?? t }))]} /></Field>
            <Field label={`Người thực hiện (${targets.length})`} required error={err["staff"]}>
              <div className="max-h-52 overflow-y-auto rounded-md border">
                {shown.map((s) => <label key={s.id} className="flex cursor-pointer items-center gap-2 border-b px-2 py-1.5 text-xs last:border-0 hover:bg-accent/50"><Checkbox disabled={v.mode !== "person"} checked={v.mode !== "person" || v.picked.includes(s.id)} onCheckedChange={(c) => setV({ ...v, picked: c ? [...v.picked, s.id] : v.picked.filter((x) => x !== s.id) })} /><span className="min-w-0"><span className="block truncate font-medium">{s.name}</span><span className="block truncate text-muted-foreground">{titleName(db, s)}</span></span></label>)}
                {shown.length === 0 ? <p className="p-3 text-center text-xs text-muted-foreground">Không có cán bộ thuộc phạm vi phụ trách</p> : null}
              </div>
            </Field>
          </div>
          <div className="space-y-3">
            <div>
              <div className="mb-1 flex items-center justify-between"><span className="text-xs font-medium">Nhiệm vụ từ danh mục <span className="text-destructive">*</span></span><Button size="sm" variant="outline" className="h-7" onClick={() => setV({ ...v, tasks: [...v.tasks, { tplId: "", qty: "1" }] })}><Plus />Thêm nhiệm vụ</Button></div>
              <div className="overflow-auto rounded-md border"><table className="w-full min-w-[700px] text-xs"><thead className="bg-secondary"><tr className="whitespace-nowrap">{["Nhiệm vụ", "Sản phẩm đầu ra", "Số lượng", "Điểm chuẩn", "Trọng số", "Quy đổi", ""].map((h) => <th key={h} className="px-2 py-1.5 text-left">{h}</th>)}</tr></thead>
                <tbody>{v.tasks.map((t, i) => { const tp = db.templates.find((x) => x.id === t.tplId); return <tr key={i} className="border-t">
                  <td className="min-w-56 px-2 py-1"><Sel value={t.tplId} onChange={(x) => { const ts = [...v.tasks]; ts[i] = { tplId: x, qty: String(db.templates.find((y) => y.id === x)?.norm ?? 1) }; setV({ ...v, tasks: ts }); }} placeholder="Chọn nhiệm vụ" options={db.templates.filter((x) => x.active).map((x) => ({ v: x.id, l: `${x.id} – ${x.name}` }))} /></td>
                  <td className="px-2 py-1 text-muted-foreground">{tp?.output ?? "—"}</td>
                  <td className="px-2 py-1"><Input type="number" min={1} value={t.qty} aria-label="Số lượng giao" onChange={(e) => { const ts = [...v.tasks]; ts[i] = { ...t, qty: e.target.value }; setV({ ...v, tasks: ts }); }} className="h-7 w-20 text-xs" /></td>
                  <td className="px-2 py-1">{tp?.base ?? "—"}</td><td className="px-2 py-1">{tp?.weight ?? "—"}</td><td className="px-2 py-1 font-medium">{tp ? fmt(Number(t.qty) * tp.base * tp.weight) : "—"}</td>
                  <td className="px-2 py-1"><Button size="icon" variant="ghost" className="h-6 w-6" aria-label="Xóa dòng" disabled={v.tasks.length === 1} onClick={() => setV({ ...v, tasks: v.tasks.filter((_, k) => k !== i) })}><Trash2 /></Button></td></tr>; })}</tbody></table></div>
              {err["tasks"] ? <p className="mt-1 text-xs text-destructive">{err["tasks"]}</p> : <p className="mt-1 text-xs text-muted-foreground">Khối lượng quy đổi mỗi người: <b>{fmt(total)}</b> · tổng {targets.length} người: <b>{fmt(total * targets.length)}</b></p>}
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Nguồn nhiệm vụ"><Sel value={v.source} onChange={(x) => setV({ ...v, source: x })} options={[{ v: "chung", l: "Nhiệm vụ chung" }, { v: "dot_xuat", l: "Nhiệm vụ đột xuất" }]} /></Field>
              <Field label="Ngày bắt đầu"><Input type="date" value={v.start} onChange={(e) => setV({ ...v, start: e.target.value })} className="h-8" /></Field>
              <Field label="Hạn hoàn thành" required error={err["due"]}><Input type="date" value={v.due} onChange={(e) => setV({ ...v, due: e.target.value })} className="h-8" /></Field>
              <Field label="Người chủ trì"><Sel value={v.lead || "none"} onChange={(x) => setV({ ...v, lead: x === "none" ? "" : x })} options={[{ v: "none", l: "Không chỉ định" }, ...shown.filter((s) => targets.includes(s.id)).map((s) => ({ v: s.id, l: s.name }))]} /></Field>
              <Field label="Người phối hợp" className="sm:col-span-2"><Input value={v.co} onChange={(e) => setV({ ...v, co: e.target.value })} className="h-8" placeholder="Tên cá nhân, bộ phận phối hợp" /></Field>
              <Field label="Tiêu chuẩn chất lượng" className="sm:col-span-3"><Input readOnly className="h-8 bg-muted" value={db.templates.find((x) => x.id === v.tasks[0]?.tplId)?.quality ?? "Theo danh mục nhiệm vụ"} /></Field>
              <Field label="Yêu cầu tiến độ" className="sm:col-span-2"><Input value={v.timing} onChange={(e) => setV({ ...v, timing: e.target.value })} className="h-8" /></Field>
              <Field label="Tệp đính kèm"><EvidenceInput value={v.file} className="h-8 text-xs" onChange={(file) => setV({ ...v, file })} /></Field>
              <Field label="Ghi chú" className="sm:col-span-3"><Textarea rows={2} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} maxLength={500} /></Field>
            </div>
          </div>
        </div>
        <DialogFooter className="gap-2"><Button variant="outline" onClick={onClose}>Hủy bỏ</Button><Button variant="outline" onClick={() => submit(true, false)}><Save />Lưu nháp</Button><Button variant="outline" onClick={() => submit(false, true)}>Giao và tiếp tục</Button><Button onClick={() => submit(false, false)}><Send />Giao nhiệm vụ</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function taskCols(db: ReturnType<typeof useDb>): Col<Assignment>[] {
  const st = (id: string) => db.staff.find((s) => s.id === id);
  return [
    { key: "staff", header: "Người thực hiện", value: (a) => st(a.staffId)?.name ?? "", sticky: true, cell: (a) => <button type="button" className="cursor-pointer whitespace-nowrap font-medium text-info hover:underline" onClick={(e) => { e.stopPropagation(); openStaff(a.staffId); }}>{st(a.staffId)?.name}</button> },
    { key: "unit", header: "Đơn vị", value: (a) => unitName(db, st(a.staffId)?.unitId ?? ""), className: "whitespace-nowrap" },
    { key: "name", header: "Nhiệm vụ", value: (a) => `${a.tplId} – ${a.name}`, className: "min-w-52" }, { key: "src", header: "Nguồn", value: (a) => SOURCE[a.source] ?? "", className: "whitespace-nowrap" },
    { key: "qty", header: "Giao", value: (a) => a.qty, align: "right", cell: (a) => `${fmt(a.qty)} ${a.unit}`, className: "whitespace-nowrap" },
    { key: "done", header: "Báo cáo hoàn thành", value: (a) => a.done, align: "right" }, { key: "acc", header: "Được công nhận", value: (a) => a.accepted, align: "right" },
    { key: "q", header: "Khối lượng quy đổi", value: (a) => a.qty * a.w, align: "right" }, { key: "due", header: "Hạn", value: (a) => a.due, cell: (a) => <span className={isOverdue(a) ? "font-medium text-destructive" : ""}>{fmtDate(a.due)}</span> },
    { key: "st", header: "Trạng thái", value: (a) => A_STATUS[a.status]?.name ?? "", cell: (a) => <span className="flex gap-1"><StatusPill map={A_STATUS} k={a.status} />{isOverdue(a) ? <Pill cls="bg-destructive/10 text-destructive border-destructive/20">Quá hạn</Pill> : null}</span> },
  ];
}

function Assign() {
  const db = useDb(); const meS = useMe();
  const m = workMonth(db); const locked = monthLocked(db, m);
  const [open, setOpen] = useState(false); const [st, setSt] = useState("all");
  const fileRef = useRef<HTMLInputElement>(null);
  const ids = useMemo(() => new Set(managed(db).map((s) => s.id)), [db]);
  const list = db.assignments.filter((a) => ids.has(a.staffId) && a.month === m && (st === "all" || a.status === st));
  const copyPrev = () => {
    const prev = db.assignments.filter((a) => ids.has(a.staffId) && a.month === m - 1 && a.source === "chung" && isCounted(a));
    if (!prev.length) return void toast.error("Kỳ trước không có nhiệm vụ chung để sao chép");
    askConfirm({ title: `Sao chép ${prev.length} nhiệm vụ chung của kỳ trước?`, desc: `Các nhiệm vụ sẽ được giao lại cho ${monthName(m)} với hạn cuối tháng.`, onOk: () => { const last = new Date(2026, m, 0).getDate(); const n = assignTasks(prev.map((a) => ({ staffId: a.staffId, tplId: a.tplId, qty: a.qty, source: "chung" as Source, start: iso(2026, m, 1), due: iso(2026, m, last), note: "Sao chép từ kỳ trước", month: m })), false); toast.success(`Đã sao chép và giao ${n} nhiệm vụ`); } });
  };
  const importCsv = async (file: File) => {
    const rows = parseCsv(await file.text()).slice(1);
    const items: AssignInput[] = []; const bad: string[] = [];
    rows.forEach((r, i) => {
      const s = db.staff.find((x) => x.code === r[0]); const t = db.templates.find((x) => x.id === r[1]); const qty = Number(r[2]);
      if (!s || !ids.has(s.id)) bad.push(`Dòng ${i + 2}: mã cán bộ không thuộc phạm vi phụ trách`);
      else if (!t) bad.push(`Dòng ${i + 2}: mã nhiệm vụ không có trong danh mục`);
      else if (!(qty > 0)) bad.push(`Dòng ${i + 2}: số lượng không hợp lệ`);
      else items.push({ staffId: s.id, tplId: t.id, qty, source: "chung", start: DEMO_TODAY, due: /^\d{4}-\d{2}-\d{2}$/.test(r[3] ?? "") ? r[3]! : iso(2026, m, new Date(2026, m, 0).getDate()), note: "Nhập từ tệp", month: m });
    });
    if (items.length) assignTasks(items, false);
    if (bad.length) toast.error(`${bad.length} dòng lỗi: ${bad.slice(0, 3).join("; ")}`); 
    if (items.length) toast.success(`Đã nhập và giao ${items.length} nhiệm vụ từ tệp`); else if (!bad.length) toast.error("Tệp không có dữ liệu hợp lệ");
  };
  const cols = [...taskCols(db), { key: "act", header: "Thao tác", value: () => "", noSort: true, noExport: true, cell: (a: Assignment) => (a.status === "du_thao" && !a.reg ? <Button size="sm" variant="outline" className="h-6" onClick={(e) => { e.stopPropagation(); releaseDraft(a.id); toast.success("Đã giao nhiệm vụ"); }}>Giao</Button> : null) } satisfies Col<Assignment>];
  return (
    <Panel title={`Nhiệm vụ đã giao – ${monthName(m)}`} desc={`${ids.size} cán bộ thuộc phạm vi phụ trách của ${meS.name}`} actions={<>
      <Sel value={st} onChange={setSt} className="w-44" options={[{ v: "all", l: "Tất cả trạng thái" }, ...Object.keys(A_STATUS).map((s) => ({ v: s, l: A_STATUS[s]?.name ?? s }))]} />
      <Button size="sm" variant="outline" disabled={locked || m === 1} onClick={copyPrev}><Copy />Sao chép kỳ trước</Button>
      <Button size="sm" variant="outline" onClick={() => exportCsv("mau-giao-nhiem-vu", ["Mã cán bộ", "Mã nhiệm vụ", "Số lượng", "Hạn hoàn thành (yyyy-mm-dd)"], managed(db).slice(0, 3).map((s) => [s.code, "C03", 2, "2026-12-30"]))}><Download />Tệp mẫu</Button>
      <Button size="sm" variant="outline" disabled={locked} onClick={() => fileRef.current?.click()}><FileUp />Nhập từ tệp CSV</Button>
      <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importCsv(f); e.target.value = ""; }} />
      <Button size="sm" disabled={locked || !can(db, "assign")} onClick={() => setOpen(true)}><Plus />Giao nhiệm vụ</Button></>}>
      {locked ? <div className="mb-3"><DemoNote>Kỳ {monthName(m)} đã khóa – không giao thêm nhiệm vụ. Chọn kỳ đang mở trên thanh tiêu đề.</DemoNote></div> : null}
      <DataTable rows={list} cols={cols} rowKey={(a) => a.id} onRowClick={(a) => openTask(a.id)} doc={{ org: unitName(db, meS.orgId), title: "Danh sách nhiệm vụ đã giao", subtitle: monthName(m) }} empty="Chưa giao nhiệm vụ trong kỳ này" />
      <AssignDialog open={open} onClose={() => setOpen(false)} />
    </Panel>
  );
}

function Plans() {
  const db = useDb(); const meS = useMe();
  const units = useMemo(() => new Set(scopeStaff(db).map((s) => s.unitId).concat(meS.orgId)), [db, meS.orgId]);
  const [add, setAdd] = useState(false); const [preset, setPreset] = useState<{ tplId: string; qty: number; id: string } | null>(null);
  const [v, setV] = useState({ name: "", tplId: "", qty: "1", unit: meS.unitId }); const [err, setErr] = useState("");
  const list = db.plans.filter((p) => units.has(p.unitId));
  const save = () => {
    if (v.name.trim().length < 5) return setErr("Tên nội dung kế hoạch tối thiểu 5 ký tự");
    if (!v.tplId) return setErr("Chọn nhiệm vụ trong danh mục");
    if (!(Number(v.qty) > 0)) return setErr("Số lượng phải lớn hơn 0");
    update((d) => { d.plans.unshift({ id: uid("kh"), unitId: v.unit, name: v.name.trim(), tplId: v.tplId, month: workMonth(d), qty: Number(v.qty), owner: meS.name, status: "moi" }); audit(d, "Thêm kế hoạch nhiệm vụ", v.name.trim()); });
    toast.success("Đã thêm nội dung kế hoạch"); setAdd(false); setV({ name: "", tplId: "", qty: "1", unit: meS.unitId }); setErr("");
  };
  return (
    <Panel title="Kế hoạch công tác" desc="Giao nhiệm vụ trực tiếp từ nội dung kế hoạch" actions={<Button size="sm" onClick={() => setAdd(true)}><Plus />Thêm nội dung kế hoạch</Button>}>
      <DataTable rows={list} rowKey={(p) => p.id} doc={{ org: unitName(db, meS.orgId), title: "Kế hoạch nhiệm vụ", subtitle: "Tháng 12/2026" }} empty="Chưa có kế hoạch" cols={[
        { key: "n", header: "Nội dung kế hoạch", value: (p) => p.name, cell: (p) => <span className="font-medium">{p.name}</span> }, { key: "u", header: "Đơn vị thực hiện", value: (p) => unitName(db, p.unitId) },
        { key: "t", header: "Nhiệm vụ danh mục", value: (p) => `${p.tplId} – ${db.templates.find((t) => t.id === p.tplId)?.name ?? ""}` }, { key: "q", header: "Số lượng", value: (p) => p.qty, align: "right" },
        { key: "m", header: "Kỳ", value: (p) => monthName(p.month) }, { key: "o", header: "Người phụ trách", value: (p) => p.owner },
        { key: "s", header: "Trạng thái", value: (p) => ({ moi: "Chưa giao", da_giao: "Đã giao", hoan_thanh: "Hoàn thành" })[p.status], cell: (p) => <Pill cls={p.status === "moi" ? undefined : "bg-primary/10 text-primary border-primary/20"}>{({ moi: "Chưa giao", da_giao: "Đã giao", hoan_thanh: "Hoàn thành" })[p.status]}</Pill> },
        { key: "a", header: "Thao tác", value: () => "", noSort: true, noExport: true, cell: (p) => <Button size="sm" variant="outline" className="h-6" disabled={!can(db, "assign")} onClick={() => setPreset({ tplId: p.tplId, qty: p.qty, id: p.id })}><Send />Giao từ kế hoạch</Button> }]} />
      <AssignDialog open={preset != null} preset={preset} onClose={() => { if (preset) update((d) => { const p = d.plans.find((x) => x.id === preset.id); if (p && d.assignments.some((a) => a.tplId === p.tplId && a.assignedAt === DEMO_TODAY && a.assignerId === meS.id)) p.status = "da_giao"; }); setPreset(null); }} />
      <Dialog open={add} onOpenChange={setAdd}><DialogContent><DialogHeader><DialogTitle>Thêm nội dung kế hoạch</DialogTitle><DialogDescription>Nội dung kế hoạch gắn với một nhiệm vụ trong danh mục.</DialogDescription></DialogHeader>
        <div className="space-y-3"><Field label="Nội dung" required><Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} maxLength={200} /></Field>
          <Field label="Đơn vị thực hiện"><Sel value={v.unit} onChange={(x) => setV({ ...v, unit: x })} className="h-9" options={[...units].map((u) => ({ v: u, l: unitName(db, u) }))} /></Field>
          <Field label="Nhiệm vụ danh mục" required><Sel value={v.tplId} onChange={(x) => setV({ ...v, tplId: x })} placeholder="Chọn nhiệm vụ" className="h-9" options={db.templates.filter((t) => t.active).map((t) => ({ v: t.id, l: `${t.id} – ${t.name}` }))} /></Field>
          <Field label="Số lượng" required error={err}><Input type="number" min={1} value={v.qty} onChange={(e) => setV({ ...v, qty: e.target.value })} /></Field></div>
        <DialogFooter><Button variant="outline" onClick={() => setAdd(false)}>Hủy</Button><Button onClick={save}>Lưu</Button></DialogFooter></DialogContent></Dialog>
    </Panel>
  );
}

function ApproveReg() {
  const db = useDb(); const meS = useMe();
  const ids = useMemo(() => new Set(managed(db).map((s) => s.id)), [db]);
  const [cur, setCur] = useState<Assignment | null>(null); const [v, setV] = useState({ d: "duyet", note: "", w: "2" }); const [err, setErr] = useState("");
  const [show, setShow] = useState("pending");
  const list = db.assignments.filter((a) => ids.has(a.staffId) && a.source === "tu_dang_ky" && a.reg && a.reg !== "du_thao" && (show === "all" || a.reg === "cho_duyet"));
  const save = () => {
    if (!cur) return;
    if (v.d !== "duyet" && v.note.trim().length < 5) return setErr("Vui lòng nêu rõ nội dung yêu cầu bổ sung hoặc lý do từ chối");
    decideReg(cur.id, v.d as "duyet" | "bo_sung" | "tu_choi", v.note.trim(), cur.tplId === "NEW" ? Number(v.w) : undefined);
    toast.success(v.d === "duyet" ? "Đã phê duyệt – nhiệm vụ được đưa vào danh sách chính thức" : v.d === "bo_sung" ? "Đã yêu cầu bổ sung" : "Đã từ chối đăng ký"); setCur(null);
  };
  return (
    <Panel title="Nhiệm vụ cán bộ đăng ký" actions={<Sel value={show} onChange={setShow} className="w-44" options={[{ v: "pending", l: "Đang chờ duyệt" }, { v: "all", l: "Tất cả đăng ký" }]} />}>
      <DataTable rows={list} rowKey={(a) => a.id} onRowClick={(a) => openTask(a.id)} doc={{ org: unitName(db, meS.orgId), title: "Danh sách nhiệm vụ đăng ký chờ duyệt" }} empty="Không có đăng ký nào đang chờ duyệt" cols={[
        { key: "s", header: "Cán bộ đăng ký", value: (a) => db.staff.find((s) => s.id === a.staffId)?.name ?? "", cell: (a) => <span className="font-medium">{db.staff.find((s) => s.id === a.staffId)?.name}</span> },
        { key: "n", header: "Nhiệm vụ", value: (a) => a.name, cell: (a) => <span>{a.name}{a.tplId === "NEW" ? <Pill className="ml-1">Ngoài danh mục</Pill> : null}</span> },
        { key: "r", header: "Lý do đăng ký", value: (a) => a.note }, { key: "q", header: "Số lượng", value: (a) => a.qty, align: "right", cell: (a) => `${fmt(a.qty)} ${a.unit}` },
        { key: "w", header: "Quy đổi", value: (a) => a.qty * a.w, align: "right" }, { key: "d", header: "Hạn", value: (a) => a.due, cell: (a) => fmtDate(a.due) },
        { key: "st", header: "Trạng thái", value: (a) => REG_STATUS[a.reg ?? ""]?.name ?? "", cell: (a) => <StatusPill map={REG_STATUS} k={a.reg ?? ""} /> },
        { key: "a", header: "Thao tác", value: () => "", noSort: true, noExport: true, cell: (a) => (a.reg === "cho_duyet" || a.reg === "bo_sung" ? <Button size="sm" className="h-6" disabled={!can(db, "assign")} onClick={(e) => { e.stopPropagation(); setCur(a); setV({ d: "duyet", note: "", w: String(a.w) }); setErr(""); }}>Xem xét</Button> : null) }]} />
      <Dialog open={cur != null} onOpenChange={(o) => !o && setCur(null)}><DialogContent>
        <DialogHeader><DialogTitle>Xem xét đăng ký nhiệm vụ</DialogTitle><DialogDescription>{cur?.name} · {db.staff.find((s) => s.id === cur?.staffId)?.name}</DialogDescription></DialogHeader>
        {cur ? <div className="space-y-3"><dl className="grid grid-cols-2 gap-3 rounded-md bg-muted p-3"><Info label="Số lượng dự kiến">{fmt(cur.qty)} {cur.unit}</Info><Info label="Khối lượng quy đổi">{fmt(cur.qty * Number(v.w))}</Info><Info label="Thời gian">{fmtDate(cur.start)} – {fmtDate(cur.due)}</Info><Info label="Lý do">{cur.note || "—"}</Info></dl>
          {cur.tplId === "NEW" ? <Field label="Hệ số quy đổi đề nghị phê duyệt" hint="Nhiệm vụ ngoài danh mục: sẽ tạo bản ghi danh mục chờ cấp có thẩm quyền phê duyệt"><Sel value={v.w} onChange={(x) => setV({ ...v, w: x })} className="h-9" options={db.config.complexity.map((c) => ({ v: String(c.weight), l: `${c.name} (trọng số ${c.weight})` }))} /></Field> : null}
          <Field label="Quyết định" required><Sel value={v.d} onChange={(x) => setV({ ...v, d: x })} className="h-9" options={[{ v: "duyet", l: "Phê duyệt" }, { v: "bo_sung", l: "Yêu cầu bổ sung" }, { v: "tu_choi", l: "Từ chối" }]} /></Field>
          <Field label="Ý kiến" error={err}><Textarea rows={2} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} maxLength={500} /></Field></div> : null}
        <DialogFooter><Button variant="outline" onClick={() => setCur(null)}>Hủy</Button><Button onClick={save}>Ghi nhận</Button></DialogFooter></DialogContent></Dialog>
    </Panel>
  );
}

function Progress() {
  const db = useDb(); const meS = useMe();
  const m = workMonth(db);
  const rows = useMemo(() => managed(db).map((s) => {
    const l = db.assignments.filter((a) => a.staffId === s.id && a.month === m && isCounted(a));
    const q = l.reduce((x, a) => x + a.qty * a.w, 0), dq = l.reduce((x, a) => x + Math.min(a.done, a.qty) * a.w, 0);
    return { s, n: l.length, done: l.filter((a) => a.status === "hoan_thanh").length, wait: l.filter((a) => a.status === "cho_xac_nhan").length, over: l.filter((a) => isOverdue(a) && a.status !== "hoan_thanh").length, soon: l.filter((a) => isDueSoon(a)).length, p: q ? (dq / q) * 100 : 0 };
  }), [db, m]);
  return (
    <Panel title={`Tiến độ thực hiện nhiệm vụ – ${monthName(m)}`} desc="Bấm vào cán bộ để xem chi tiết nhiệm vụ">
      <DataTable rows={rows} rowKey={(r) => r.s.id} onRowClick={(r) => openStaff(r.s.id)} doc={{ org: unitName(db, meS.orgId), title: "Theo dõi tiến độ thực hiện nhiệm vụ", subtitle: monthName(m) }} cols={[
        { key: "n", header: "Họ và tên", value: (r) => r.s.name, sticky: true, cell: (r) => <span className="whitespace-nowrap font-medium text-info">{r.s.name}</span> }, { key: "t", header: "Chức danh", value: (r) => titleName(db, r.s) }, { key: "u", header: "Phòng, khoa", value: (r) => unitName(db, r.s.unitId) },
        { key: "c", header: "Số nhiệm vụ", value: (r) => r.n, align: "right" }, { key: "d", header: "Hoàn thành", value: (r) => r.done, align: "right" }, { key: "w", header: "Chờ xác nhận", value: (r) => r.wait, align: "right" },
        { key: "s", header: "Sắp đến hạn", value: (r) => r.soon, align: "right", cell: (r) => <span className={r.soon ? "font-semibold text-warning" : ""}>{r.soon}</span> }, { key: "o", header: "Quá hạn", value: (r) => r.over, align: "right", cell: (r) => <span className={r.over ? "font-semibold text-destructive" : ""}>{r.over}</span> },
        { key: "p", header: "Tiến độ khối lượng (quy đổi)", value: (r) => Math.round(r.p), cell: (r) => <div className="flex w-40 items-center gap-2"><Bar value={r.p} tone={r.over ? "bg-warning" : "bg-primary"} /><span className="w-9 text-right tabular-nums">{Math.round(r.p)}%</span></div> }]} />
    </Panel>
  );
}

function Confirm() {
  const db = useDb(); const meS = useMe();
  const [cur, setCur] = useState<Assignment | null>(null);
  const ids = useMemo(() => new Set(managed(db).map((s) => s.id)), [db]);
  const list = db.assignments.filter((a) => ids.has(a.staffId) && a.status === "cho_xac_nhan" && !monthLocked(db, a.month));
  const cols: Col<Assignment>[] = [...taskCols(db).slice(0, 8),
    { key: "cl", header: "Chất lượng (sơ bộ)", value: (a) => (a.fails ? `${a.fails} lần chưa đạt` : "Chưa đánh giá") }, { key: "td", header: "Tiến độ", value: (a) => (a.doneAt && a.doneAt.slice(0, 10) > a.due ? "Chậm hạn" : "Đúng hạn"), cell: (a) => (a.doneAt && a.doneAt.slice(0, 10) > a.due ? <Pill cls="bg-destructive/10 text-destructive border-destructive/20">Chậm hạn</Pill> : <Pill cls="bg-primary/10 text-primary border-primary/20">Đúng hạn</Pill>) },
    { key: "mc", header: "Minh chứng", value: (a) => a.evidence.length, align: "center", cell: (a) => `${a.evidence.length} tệp` }, { key: "f", header: "Lần chưa đạt", value: (a) => a.fails, align: "center" }, { key: "l", header: "Lần chậm", value: (a) => a.lates, align: "center" },
    { key: "kq", header: "Nguyên nhân khách quan", value: (a) => (a.objective ? "Có" : "Không") },
    { key: "a", header: "Thao tác", value: () => "", noSort: true, noExport: true, cell: (a) => <Button size="sm" className="h-6" disabled={!can(db, "confirm")} onClick={(e) => { e.stopPropagation(); setCur(a); }}><BadgeCheck />Xác nhận</Button> }];
  return (
    <Panel title={`${list.length} nhiệm vụ chờ xác nhận kết quả`} desc="Kết quả xác nhận tự động cập nhật vào điểm KPI và dashboard">
      <DataTable rows={list} cols={cols} rowKey={(a) => a.id} onRowClick={(a) => openTask(a.id)} selectable doc={{ org: unitName(db, meS.orgId), title: "Danh sách nhiệm vụ chờ xác nhận kết quả" }} empty="Không có nhiệm vụ nào chờ xác nhận"
        bulk={(sel, clear) => <Button size="sm" className="h-6" disabled={!can(db, "confirm")} onClick={() => askConfirm({ title: `Xác nhận đạt ${sel.length} nhiệm vụ theo khối lượng báo cáo?`, desc: "Nhiệm vụ hoàn thành sau hạn sẽ được ghi nhận chậm tiến độ.", onOk: () => { sel.forEach((a) => { const late = !!a.doneAt && a.doneAt.slice(0, 10) > a.due; const q = Math.min(a.done, a.qty); confirmResult(a.id, { decision: "dat", accepted: q, quality: q, onTime: late ? 0 : q, objective: false, note: "" }); }); toast.success(`Đã xác nhận ${sel.length} nhiệm vụ`); clear(); } })}>Xác nhận đạt</Button>} />
      <ConfirmDialog a={cur} onClose={() => setCur(null)} />
    </Panel>
  );
}

function LeaderEval() {
  const db = useDb(); const ix = useIx(); const meS = useMe();
  const m = workMonth(db); const locked = monthLocked(db, m);
  const people = useMemo(() => directReports(db), [db]);
  const [sel, setSel] = useState<string | null>(null); const [q, setQ] = useState(""); const [fst, setFst] = useState("all");
  const [mgr, setMgr] = useState<string[]>([]); const [mg, setMg] = useState({ d: 100, e: 100, f: 100 }); const [note, setNote] = useState(""); const [reason, setReason] = useState("");
  const list = people.map((s) => ({ s, e: ix.evals.get(`${s.id}-${m}`) })).filter((x) => match(x.s.name, q) && (fst === "all" || (x.e?.status ?? "chua") === fst)).sort((a, b) => ((a.e?.status === "cho_ld" ? 0 : 1) - (b.e?.status === "cho_ld" ? 0 : 1)) || a.s.name.localeCompare(b.s.name, "vi"));
  const curId = sel && people.some((p) => p.id === sel) ? sel : list[0]?.s.id ?? null;
  const s = people.find((p) => p.id === curId); const e = s ? ix.evals.get(`${s.id}-${m}`) : undefined;
  useEffect(() => { setMgr((e?.mgr ?? e?.self ?? []).map(String)); setMg(e?.mgmt ?? { d: 100, e: 100, f: 100 }); setNote(e?.mgrNote ?? ""); setReason(e?.adjustReason ?? ""); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [curId, e?.status, m]);
  if (!people.length) return <Panel><Empty title="Không có cán bộ thuộc thẩm quyền đánh giá trực tiếp" desc="Chọn vai trò Quản lý trực tiếp hoặc Người đứng đầu đơn vị để trình diễn." /></Panel>;
  const crits = s ? db.config.criteria[decreeOf(s)] : [];
  const mx = s ? ix.metrics.get(`${s.id}-${m}`) : undefined;
  const editable = !!e && (e.status === "cho_ld" || e.status === "da_dg") && !locked && can(db, "evaluate");
  const nums = mgr.map(Number);
  const changed = !!e?.self && nums.some((n, i) => n !== e.self![i]);
  const tasks = s ? (ix.byStaffMonth.get(`${s.id}-${m}`) ?? []).filter(isCounted) : [];
  const done = (decision: "xong" | "tra_lai") => {
    if (!e || !s) return;
    if (decision === "tra_lai") { if (note.trim().length < 5) return void toast.error("Nhập nội dung yêu cầu bổ sung trước khi trả lại"); }
    else {
      if (nums.some((n, i) => Number.isNaN(n) || n < 0 || n > crits[i]!.max)) return void toast.error("Điểm đánh giá phải trong giới hạn từ 0 đến điểm tối đa của tiêu chí");
      if (changed && reason.trim().length < 5) return void toast.error("Điểm lãnh đạo khác điểm tự chấm – bắt buộc nhập lý do điều chỉnh");
      if (tasks.some((a) => a.status === "cho_xac_nhan")) toast.warning("Còn nhiệm vụ chờ xác nhận kết quả – điểm nhiệm vụ sẽ thay đổi sau khi xác nhận");
    }
    leaderEval(e.id, { mgr: nums, mgmt: mg, note: note.trim(), reason: changed ? reason.trim() : "" }, decision);
    toast.success(decision === "xong" ? "Đã hoàn thành đánh giá – màn hình tổng hợp đã cập nhật" : "Đã trả lại phiếu để bổ sung");
  };
  return (
    <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
      <Panel title={`Cán bộ cấp dưới (${people.length})`} bodyClass="p-0" className="self-start">
        <div className="space-y-2 border-b p-2"><Input value={q} onChange={(ev) => setQ(ev.target.value)} placeholder="Tìm cán bộ..." aria-label="Tìm cán bộ" className="h-8 text-xs" /><Sel value={fst} onChange={setFst} options={[{ v: "all", l: "Tất cả trạng thái" }, ...Object.keys(E_STATUS).map((k) => ({ v: k, l: E_STATUS[k]?.name ?? k }))]} /></div>
        <ul className="max-h-[68vh] overflow-y-auto">{list.map(({ s: p, e: pe }) => <li key={p.id}><button type="button" onClick={() => setSel(p.id)} className={cn("flex w-full cursor-pointer flex-col gap-1 border-b px-3 py-2 text-left last:border-0 hover:bg-accent/50", p.id === curId && "bg-accent")}><span className="text-sm font-medium">{p.name}</span><span className="flex items-center justify-between gap-2 text-xs text-muted-foreground"><span className="truncate">{titleName(db, p)}</span><StatusPill map={E_STATUS} k={pe?.status ?? "chua"} /></span></button></li>)}{list.length === 0 ? <li><Empty title="Không có hồ sơ phù hợp" /></li> : null}</ul>
      </Panel>
      {s ? <div className="min-w-0 space-y-4">
        <Panel title={`Phiếu đánh giá – ${s.name}`} desc={`${titleName(db, s)} · ${unitName(db, s.unitId)} · ${monthName(m)}`} actions={<Button size="sm" variant="outline" onClick={() => openStaff(s.id)}>Xem hồ sơ KPI</Button>}>
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6"><Info label="Trạng thái phiếu"><StatusPill map={E_STATUS} k={e?.status ?? "chua"} /></Info><Info label="Tỷ lệ số lượng">{pct(mx?.a)}</Info><Info label="Tỷ lệ chất lượng">{pct(mx?.b)}</Info><Info label="Tỷ lệ tiến độ">{pct(mx?.c)}</Info><Info label="Điểm nhiệm vụ /70">{fmt(mx?.task, 2)}</Info><Info label="Tổng điểm tạm tính"><ScoreText v={mx ? Math.round((nums.reduce((a, n) => a + (Number.isNaN(n) ? 0 : n), 0) + mx.task) * 100) / 100 : null} d={2} /></Info></dl>
          {!e || e.status === "chua" || e.status === "nhap" ? <div className="mt-3"><DemoNote>Cán bộ chưa gửi phiếu tự đánh giá kỳ này. Có thể gửi nhắc việc từ Dashboard.</DemoNote></div> : null}
        </Panel>
        {e?.self ? <>
          <Panel title="So sánh điểm tiêu chí chung" desc="Điều chỉnh trong giới hạn điểm tối đa của từng tiêu chí; khác điểm tự chấm phải có lý do" bodyClass="p-0">
            <div className="overflow-auto"><table className="w-full text-xs"><thead className="bg-secondary"><tr>{["Tiêu chí", "Điểm tối đa", "Cá nhân tự chấm", "Lãnh đạo đánh giá", "Chênh lệch", "Nhận xét của cá nhân"].map((h) => <th key={h} className="px-3 py-2 text-left">{h}</th>)}</tr></thead>
              <tbody>{crits.map((c, i) => { const d = (nums[i] ?? 0) - (e.self?.[i] ?? 0); return <tr key={c.id} className="border-t"><td className="px-3 py-1.5">{critCode(crits, i)} {c.name}</td><td className="px-3 py-1.5">{fmt(c.max, 2)}</td><td className="px-3 py-1.5">{fmt(e.self?.[i], 2)}</td>
                <td className="w-28 px-3 py-1.5"><Input type="number" step={0.25} min={0} max={c.max} disabled={!editable} value={mgr[i] ?? ""} aria-label={`Điểm lãnh đạo tiêu chí ${i + 1}`} onChange={(ev) => { const x = [...mgr]; x[i] = ev.target.value; setMgr(x); }} className="h-7 text-xs" /></td>
                <td className={cn("px-3 py-1.5 font-medium", d < 0 ? "text-destructive" : d > 0 ? "text-primary" : "text-muted-foreground")}>{d === 0 ? "0" : `${d > 0 ? "+" : ""}${fmt(d, 2)}`}</td><td className="px-3 py-1.5 text-muted-foreground">{e.cNotes?.[i] || "—"}</td></tr>; })}
                <tr className="border-t bg-secondary font-semibold"><td className="px-3 py-2">Tổng cộng</td><td className="px-3 py-2">30</td><td className="px-3 py-2">{fmt(e.self.reduce((a, b) => a + b, 0), 2)}</td><td className="px-3 py-2">{fmt(nums.reduce((a, n) => a + (Number.isNaN(n) ? 0 : n), 0), 2)}</td><td /><td /></tr></tbody></table></div>
          </Panel>
          {s.isManager ? <Panel title="Tiêu chí quản lý">{([["d", "Kết quả hoạt động của đơn vị hoặc lĩnh vực phụ trách"], ["e", "Khả năng tổ chức triển khai thực hiện nhiệm vụ"], ["f", "Năng lực tập hợp, đoàn kết nhân sự"]] as const).map(([k, l]) => <div key={k} className="mb-2 grid gap-2 sm:grid-cols-[1fr_170px] sm:items-center"><span className="text-sm">{l}</span><Sel disabled={!editable} value={String(mg[k])} onChange={(x) => setMg({ ...mg, [k]: Number(x) })} options={[{ v: "100", l: "Đạt tỷ lệ 100%" }, { v: "50", l: "Đạt tỷ lệ 50%" }]} /></div>)}</Panel> : null}
          <div className="grid gap-4 xl:grid-cols-2">
            <Panel title="Kết quả nhiệm vụ và minh chứng" desc="Điểm nhiệm vụ chỉ thay đổi qua xác nhận kết quả từng nhiệm vụ" bodyClass="p-0">
              <ul className="max-h-64 overflow-y-auto">{tasks.map((a) => <li key={a.id}><button type="button" onClick={() => openTask(a.id)} className="flex w-full cursor-pointer items-center justify-between gap-2 border-b px-3 py-1.5 text-left text-xs last:border-0 hover:bg-accent/50"><span className="min-w-0"><span className="block truncate font-medium text-info">{a.name}</span><span className="text-muted-foreground">Công nhận {fmt(a.accepted)}/{fmt(a.qty)} {a.unit} · {a.evidence.length} minh chứng</span></span><StatusPill map={A_STATUS} k={a.status} /></button></li>)}{tasks.length === 0 ? <li><Empty title="Không có nhiệm vụ trong kỳ" /></li> : null}</ul>
            </Panel>
            <Panel title="Nhận xét">
              <div className="space-y-2 text-xs"><p><b>Ưu điểm (cá nhân):</b> {e.strengths || "—"}</p><p><b>Hạn chế (cá nhân):</b> {e.weaknesses || "—"}</p>{e.explain ? <p><b>Giải trình:</b> {e.explain}</p> : null}
                <Field label="Nhận xét của lãnh đạo"><Textarea rows={2} disabled={!editable} value={note} onChange={(ev) => setNote(ev.target.value)} maxLength={1000} /></Field>
                <Field label="Lý do điều chỉnh điểm" required={changed}><Textarea rows={2} disabled={!editable || !changed} value={reason} onChange={(ev) => setReason(ev.target.value)} placeholder={changed ? "Bắt buộc khi điều chỉnh điểm" : "Không có điều chỉnh"} maxLength={500} /></Field></div>
            </Panel>
          </div>
          <Panel title="Lịch sử đánh giá">{e.log.length ? <ol className="space-y-1.5 border-l pl-4 text-xs">{[...e.log].reverse().map((l, i) => <li key={i}><b>{l.text}</b> <span className="text-muted-foreground">– {l.by}, {fmtDate(l.t)}</span></li>)}</ol> : <p className="text-xs text-muted-foreground">Chưa có lịch sử xử lý chi tiết.</p>}
            <div className="mt-3 flex flex-wrap justify-end gap-2 border-t pt-3">
              <Button size="sm" variant="outline" disabled={!editable} onClick={() => { setMgr((e.self ?? []).map(String)); toast.info("Đã lấy điểm theo cá nhân tự chấm"); }}>Xác nhận điểm tự chấm</Button>
              <Button size="sm" variant="outline" disabled={!editable || e.status !== "cho_ld"} onClick={() => done("tra_lai")}><Undo2 />Trả lại bổ sung</Button>
              <Button size="sm" disabled={!editable} onClick={() => done("xong")}><BadgeCheck />Hoàn thành đánh giá</Button>
              <Button size="sm" variant="outline" disabled={e.status !== "da_dg" || locked} onClick={() => { const n = forwardHr([e.id]); toast.success(`Đã chuyển ${n} hồ sơ tới cơ quan tổng hợp`); }}><Send />Chuyển cơ quan tổng hợp</Button>
            </div>
          </Panel>
        </> : null}
      </div> : null}
    </div>
  );
}

function UnitSummary() {
  const db = useDb(); const ix = useIx(); const meS = useMe();
  const m = workMonth(db);
  const rows = useMemo(() => scopeStaff(db).map((s) => ({ s, p: periodScore(ix, s.id, [m]) })), [db, ix, m]);
  const tot = rows.map((r) => r.p.total).filter((x): x is number => x != null);
  const ready = rows.filter((r) => r.p.status === "da_dg");
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">{[["Số cán bộ", rows.length], ["Đã có kết quả", tot.length], ["Điểm trung bình", fmt(avg(tot))], ["Lãnh đạo đã đánh giá", ready.length], ["Đã chuyển tổng hợp", rows.filter((r) => ["da_th", "khoa"].includes(r.p.status)).length]].map((x) => <div key={x[0] as string} className="rounded-[10px] border bg-card p-3 shadow-card"><p className="text-xs text-muted-foreground">{x[0]}</p><p className="text-2xl font-semibold">{x[1]}</p></div>)}</div>
      <Panel title={`Tổng hợp kết quả đơn vị – ${monthName(m)}`} actions={<Button size="sm" disabled={!ready.length || !can(db, "evaluate")} onClick={() => askConfirm({ title: `Chuyển ${ready.length} hồ sơ tới cơ quan tổng hợp?`, onOk: () => { const n = forwardHr(ready.map((r) => `${r.s.id}-${m}`)); toast.success(`Đã chuyển ${n} hồ sơ`); } })}><Send />Chuyển cơ quan tổng hợp ({ready.length})</Button>}>
        <DataTable rows={rows} rowKey={(r) => r.s.id} onRowClick={(r) => openStaff(r.s.id)} doc={{ org: unitName(db, meS.orgId), title: "Tổng hợp kết quả đánh giá của đơn vị", subtitle: monthName(m), signs: ["Người lập biểu", "Thủ trưởng đơn vị"] }} cols={[
          { key: "n", header: "Họ và tên", value: (r) => r.s.name, sticky: true, cell: (r) => <span className="whitespace-nowrap font-medium text-info">{r.s.name}</span> }, { key: "t", header: "Chức danh", value: (r) => titleName(db, r.s) }, { key: "u", header: "Phòng, khoa", value: (r) => unitName(db, r.s.unitId) },
          { key: "c", header: "Số NV", value: (r) => r.p.n, align: "right" }, { key: "a", header: "% SL", value: (r) => (r.p.a == null ? null : Math.round(r.p.a * 1000) / 10), align: "right" }, { key: "b", header: "% CL", value: (r) => (r.p.b == null ? null : Math.round(r.p.b * 1000) / 10), align: "right" }, { key: "cc", header: "% TĐ", value: (r) => (r.p.c == null ? null : Math.round(r.p.c * 1000) / 10), align: "right" },
          { key: "g", header: "Điểm chung", value: (r) => r.p.general, align: "right" }, { key: "tk", header: "Điểm NV", value: (r) => r.p.task, align: "right" }, { key: "tot", header: "Tổng điểm", value: (r) => r.p.total, align: "right", cell: (r) => <ScoreText v={r.p.total} d={2} /> },
          { key: "band", header: "Mức tương ứng theo điểm", value: (r) => (r.p.total == null ? "" : bandOf(r.p.total, db.config)), cell: (r) => <RankPill k={r.p.total == null ? null : bandOf(r.p.total, db.config)} /> },
          { key: "st", header: "Trạng thái", value: (r) => E_STATUS[r.p.status]?.name ?? "", cell: (r) => <StatusPill map={E_STATUS} k={r.p.status} /> }]} />
      </Panel>
    </div>
  );
}

export const MANAGE: Record<string, ComponentType> = {
  "/quan-ly/ke-hoach": Plans, "/quan-ly/giao-nhiem-vu": Assign, "/quan-ly/duyet-dang-ky": ApproveReg, "/quan-ly/tien-do": Progress,
  "/quan-ly/xac-nhan": Confirm, "/quan-ly/danh-gia": LeaderEval, "/quan-ly/tong-hop-don-vi": UnitSummary,
};
