import { useRef, useState, type ComponentType, type ReactNode } from "react";
import { ChevronDown, ChevronRight, Copy, Download, FileUp, History, Lock, LockOpen, Pencil, Plus, Power } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { audit, update, useDb, who } from "@/lib/kpi/store";
import { askConfirm } from "@/lib/kpi/ui";
import { A_STATUS, ACTIONS, P_STATUS, RANK, ROLES, SOURCE, BAND_LABEL, can, decreeName, unitName } from "@/lib/kpi/roles";
import { fmt, fmtDate, nowStamp, uid } from "@/lib/kpi/format";
import { exportCsv, parseCsv } from "@/lib/kpi/export";
import type { Db, HistoryItem, PeriodStatus, Staff, TaskTemplate, Unit, Workflow, WorkflowStep, WorkType } from "@/lib/kpi/types";
type Pos = Db["config"]["positions"][number];
type TGroup = Db["config"]["taskGroups"][number];
import { DataTable, type Col } from "../DataTable";
import { DemoNote, Field, Info, Panel, Pill, Sel, type Opt } from "../common";
import { useGo } from "../nav";

export interface FDef { key: string; label: string; type?: "text" | "number" | "select" | "switch" | "textarea" | "date"; options?: Opt[]; required?: boolean; lock?: boolean; wide?: boolean }
export type Vals = Record<string, string | boolean>;
const S = (v: Vals, k: string) => String(v[k] ?? "").trim();
const ACT = (on: boolean) => <Pill cls={on ? "bg-primary/10 text-primary border-primary/20" : undefined}>{on ? "Đang hoạt động" : "Ngừng hoạt động"}</Pill>;

export function FormDialog({ open, onClose, title, desc, fields, init, onSave, isNew }: { open: boolean; onClose: () => void; title: string; desc?: string; fields: FDef[]; init: Vals; onSave: (v: Vals) => string | null; isNew: boolean }) {
  const [v, setV] = useState<Vals>(init); const [err, setErr] = useState<Record<string, string>>({}); const [k, setK] = useState(0);
  const [seen, setSeen] = useState(open);
  if (open !== seen) { setSeen(open); if (open) { setV(init); setErr({}); setK(k + 1); } }
  const dirty = JSON.stringify(v) !== JSON.stringify(init);
  const close = () => (dirty ? askConfirm({ title: "Bỏ các thay đổi chưa lưu?", desc: "Dữ liệu vừa nhập sẽ không được lưu.", okText: "Bỏ thay đổi", danger: true, onOk: onClose }) : onClose());
  const save = () => {
    const e: Record<string, string> = {};
    for (const f of fields) { if (f.required && !S(v, f.key)) e[f.key] = `Vui lòng nhập ${f.label.toLowerCase()}`; if (f.type === "number" && S(v, f.key) && Number.isNaN(Number(v[f.key]))) e[f.key] = "Giá trị phải là số"; }
    if (!Object.keys(e).length) { const m = onSave(v); if (m) e["_"] = m; }
    setErr(e); if (Object.keys(e).length) return;
    toast.success(isNew ? "Đã thêm mới" : "Đã lưu thay đổi"); onClose();
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}><DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
      <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{desc ?? "Các trường có dấu * là bắt buộc."}</DialogDescription></DialogHeader>
      <div key={k} className="grid gap-3 sm:grid-cols-2">
        {fields.map((f) => <Field key={f.key} label={f.label} required={f.required ?? false} error={err[f.key]} className={f.wide || f.type === "textarea" ? "sm:col-span-2" : ""}>
          {f.type === "select" ? <Sel value={S(v, f.key)} onChange={(x) => setV({ ...v, [f.key]: x })} options={f.options ?? []} className="h-9" placeholder="Chọn" disabled={!!f.lock && !isNew} />
            : f.type === "switch" ? <div className="flex h-9 items-center"><Switch checked={v[f.key] === true} onCheckedChange={(c) => setV({ ...v, [f.key]: c })} aria-label={f.label} /></div>
            : f.type === "textarea" ? <Textarea rows={2} value={S(v, f.key)} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} maxLength={500} />
            : <Input type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"} value={String(v[f.key] ?? "")} disabled={!!f.lock && !isNew} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} maxLength={200} />}
        </Field>)}
      </div>
      {err["_"] ? <p className="text-xs text-destructive">{err["_"]}</p> : null}
      <DialogFooter><Button variant="outline" onClick={close}>Hủy</Button><Button onClick={save}>Lưu</Button></DialogFooter>
    </DialogContent></Dialog>
  );
}
function HistDialog({ h, onClose, title }: { h: HistoryItem[] | null; onClose: () => void; title: string }) {
  return <Dialog open={h != null} onOpenChange={(o) => !o && onClose()}><DialogContent><DialogHeader><DialogTitle>Lịch sử thay đổi</DialogTitle><DialogDescription>{title}</DialogDescription></DialogHeader>
    {h?.length ? <ol className="max-h-80 space-y-2 overflow-y-auto border-l pl-4 text-xs">{[...h].reverse().map((x, i) => <li key={i}><p className="font-medium">{x.text}</p><p className="text-muted-foreground">{x.by} · {fmtDate(x.t)}</p></li>)}</ol> : <p className="text-xs text-muted-foreground">Chưa có lịch sử thay đổi.</p>}</DialogContent></Dialog>;
}

function Crud<T>({ title, desc, rows, cols, rowKey, fields, toVals, blank, onSave, docTitle, toggle, onRowClick, extra, note }: {
  title: string; desc?: string; rows: T[]; cols: Col<T>[]; rowKey: (r: T) => string; fields: FDef[]; toVals: (r: T) => Vals; blank: Vals; onSave: (v: Vals, row: T | null) => string | null;
  docTitle: string; toggle?: { is: (r: T) => boolean; set: (r: T, on: boolean) => void }; onRowClick?: (r: T) => void; extra?: ReactNode; note?: ReactNode;
}) {
  const db = useDb(); const ok = can(db, "catalog");
  const [ed, setEd] = useState<{ row: T | null } | null>(null);
  const all: Col<T>[] = [...cols, { key: "_a", header: "Thao tác", value: () => "", noSort: true, noExport: true, cell: (r) => <span className="flex gap-1">
    <Button size="icon" variant="ghost" className="h-6 w-6" aria-label="Sửa" disabled={!ok} onClick={(e) => { e.stopPropagation(); setEd({ row: r }); }}><Pencil /></Button>
    {toggle ? <Button size="icon" variant="ghost" className="h-6 w-6" aria-label={toggle.is(r) ? "Ngừng hoạt động" : "Kích hoạt lại"} disabled={!ok} onClick={(e) => { e.stopPropagation(); const on = toggle.is(r); askConfirm({ title: on ? "Ngừng hoạt động bản ghi này?" : "Kích hoạt lại bản ghi này?", desc: "Bản ghi đã phát sinh dữ liệu nghiệp vụ không bị xóa cứng, chỉ chuyển trạng thái.", danger: on, onOk: () => { toggle.set(r, !on); toast.success(on ? "Đã ngừng hoạt động" : "Đã kích hoạt lại"); } }); }}><Power /></Button> : null}</span> }];
  return (
    <Panel title={title} desc={desc} actions={<>{extra}<Button size="sm" disabled={!ok} onClick={() => setEd({ row: null })}><Plus />Thêm mới</Button></>}>
      {note ? <div className="mb-3">{note}</div> : null}
      {!ok ? <p className="mb-2 text-xs text-muted-foreground">Vai trò hiện tại chỉ xem danh mục.</p> : null}
      <DataTable rows={rows} cols={all} rowKey={rowKey} doc={{ org: "Sở Y tế", title: docTitle }} {...(onRowClick ? { onRowClick } : {})} />
      <FormDialog open={ed != null} onClose={() => setEd(null)} title={ed?.row ? "Cập nhật thông tin" : "Thêm mới"} fields={fields} init={ed?.row ? toVals(ed.row) : blank} isNew={!ed?.row} onSave={(v) => onSave(v, ed?.row ?? null)} />
    </Panel>
  );
}
const hist = (text: string, d: Db | { staff: Staff[]; personas: Db["personas"]; ui: Db["ui"] }): HistoryItem => ({ t: nowStamp(), by: who(d as Db), text });

// ---------- Đơn vị
const UT: Record<string, string> = { ubnd_tinh: "UBND cấp tỉnh", so: "Cơ quan chuyên môn cấp tỉnh", phong_so: "Phòng thuộc sở", dvsn: "Đơn vị sự nghiệp công lập", cau_thanh: "Đơn vị cấu thành", ubnd_xa: "UBND cấp xã", phong_xa: "Cơ quan chuyên môn cấp xã" };
function Units() {
  const db = useDb(); const ok = can(db, "catalog");
  const [sel, setSel] = useState("so"); const [openIds, setOpenIds] = useState<Set<string>>(new Set(["tinh", "so", "xa"])); const [q, setQ] = useState("");
  const [ed, setEd] = useState<{ row: Unit | null } | null>(null); const [h, setH] = useState<HistoryItem[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const u = db.units.find((x) => x.id === sel) ?? db.units[0]!;
  const kids = (id: string | null) => db.units.filter((x) => x.parentId === id);
  const hit = (x: Unit): boolean => !q.trim() || `${x.name} ${x.code}`.toLowerCase().includes(q.trim().toLowerCase()) || kids(x.id).some(hit);
  const node = (x: Unit, depth: number): ReactNode => { const ch = kids(x.id).filter(hit); const op = openIds.has(x.id) || !!q.trim(); return (
    <li key={x.id}><div className={cn("flex items-center gap-1 rounded px-1 py-1 text-xs", sel === x.id ? "bg-primary text-primary-foreground" : "hover:bg-accent", !x.active && "opacity-50")} style={{ paddingLeft: depth * 14 + 4 }}>
      {ch.length ? <button type="button" aria-label={op ? "Thu gọn" : "Mở rộng"} className="cursor-pointer" onClick={() => setOpenIds((s) => { const n = new Set(s); if (n.has(x.id)) n.delete(x.id); else n.add(x.id); return n; })}>{op ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}</button> : <span className="w-3.5" />}
      <button type="button" className="min-w-0 flex-1 cursor-pointer truncate text-left" onClick={() => setSel(x.id)}>{x.name}</button><span className="text-[10px] opacity-70">{db.staff.filter((s) => s.unitId === x.id).length || ""}</span></div>
      {ch.length && op ? <ul>{ch.map((c) => node(c, depth + 1))}</ul> : null}</li>); };
  const head = db.staff.find((s) => s.id === u.headId);
  const parentU = db.units.find((x) => x.id === u.parentId);
  const fields: FDef[] = [{ key: "code", label: "Mã đơn vị", required: true, lock: true }, { key: "name", label: "Tên đơn vị", required: true }, { key: "short", label: "Tên viết tắt", required: true }, { key: "parentId", label: "Đơn vị cấp trên", type: "select", required: true, options: db.units.map((x) => ({ v: x.id, l: x.name })) }, { key: "type", label: "Loại đơn vị", type: "select", required: true, options: Object.entries(UT).map(([v, l]) => ({ v, l })) }, { key: "decree", label: "Văn bản pháp lý áp dụng", type: "select", required: true, options: [{ v: "335", l: decreeName("335") }, { v: "233", l: decreeName("233") }] }, { key: "effectiveDate", label: "Ngày hiệu lực", type: "date", required: true }];
  const save = (v: Vals, row: Unit | null): string | null => {
    if (!row && db.units.some((x) => x.code === S(v, "code"))) return "Mã đơn vị đã tồn tại";
    if (row && S(v, "parentId") === row.id) return "Đơn vị cấp trên không hợp lệ";
    update((d) => { const p = d.units.find((x) => x.id === S(v, "parentId")); const base = { code: S(v, "code"), name: S(v, "name"), short: S(v, "short"), parentId: S(v, "parentId"), type: S(v, "type") as Unit["type"], decree: S(v, "decree") as Unit["decree"], effectiveDate: S(v, "effectiveDate") };
      if (row) { const x = d.units.find((y) => y.id === row.id); if (x) { Object.assign(x, base); x.history.push(hist("Cập nhật thông tin đơn vị", d)); } }
      else { const id = uid("u"); d.units.push({ id, ...base, orgId: ["dvsn", "so", "ubnd_xa"].includes(base.type) ? id : p?.orgId ?? id, headId: null, active: true, history: [hist("Thêm mới đơn vị", d)] }); d.orgEvals.push({ unitId: id, general: [0, 0, 0], task: base.decree === "335" ? [0, 0, 0, 0, 0, 0, 0, 0] : [0, 0, 0, 0], status: "tu_dg", proposed: null, final: null, note: "", special: false, targets: [], evidence: [] }); }
      audit(d, row ? "Cập nhật đơn vị" : "Thêm đơn vị", base.name); });
    return null;
  };
  const importCsv = async (f: File) => { const rows = parseCsv(await f.text()).slice(1); let n = 0; const bad: string[] = [];
    update((d) => { rows.forEach((r, i) => { const p = d.units.find((x) => x.code === r[2]); if (!r[0] || !r[1]) bad.push(`dòng ${i + 2}: thiếu mã hoặc tên`); else if (d.units.some((x) => x.code === r[0])) bad.push(`dòng ${i + 2}: trùng mã`); else if (!p) bad.push(`dòng ${i + 2}: không tìm thấy đơn vị cấp trên`); else { d.units.push({ id: uid("u"), code: r[0], name: r[1], short: r[1], parentId: p.id, type: p.decree === "233" ? "cau_thanh" : "phong_so", decree: p.decree, orgId: p.orgId, headId: null, active: true, effectiveDate: "2026-12-24", history: [hist("Nhập từ tệp", d)] }); n++; } }); if (n) audit(d, "Nhập danh mục đơn vị từ tệp", `${n} đơn vị`); });
    if (n) toast.success(`Đã nhập ${n} đơn vị`); if (bad.length) toast.error(`Lỗi ${bad.length} dòng: ${bad.slice(0, 2).join("; ")}`); if (!n && !bad.length) toast.error("Tệp không có dữ liệu"); };
  const list = [u, ...kids(u.id)];
  return (
    <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
      <Panel title="Cây tổ chức" bodyClass="p-2" className="self-start"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm đơn vị..." aria-label="Tìm đơn vị" className="mb-2 h-8 text-xs" /><ul className="max-h-[70vh] overflow-y-auto">{kids(null).filter(hit).map((x) => node(x, 0))}</ul><p className="mt-2 px-1 text-[11px] text-muted-foreground">Cơ cấu giả lập, không phải cơ cấu bắt buộc của mọi địa phương.</p></Panel>
      <div className="min-w-0 space-y-4">
        <Panel title={u.name} desc={`${u.code} · ${UT[u.type]}`} actions={<>
          <Button size="sm" variant="outline" onClick={() => setH(u.history)}><History />Lịch sử thay đổi</Button>
          <Button size="sm" variant="outline" disabled={!ok} onClick={() => setEd({ row: u })}><Pencil />Sửa</Button>
          <Button size="sm" variant="outline" disabled={!ok || u.id === "tinh"} onClick={() => askConfirm({ title: u.active ? "Ngừng hoạt động đơn vị này?" : "Kích hoạt lại đơn vị?", desc: "Đơn vị đã phát sinh dữ liệu nghiệp vụ không bị xóa cứng.", danger: u.active, onOk: () => { update((d) => { const x = d.units.find((y) => y.id === u.id); if (x) { x.active = !x.active; x.history.push(hist(x.active ? "Kích hoạt lại" : "Ngừng hoạt động", d)); audit(d, x.active ? "Kích hoạt đơn vị" : "Ngừng hoạt động đơn vị", x.name); } }); toast.success("Đã cập nhật trạng thái"); } })}><Power />{u.active ? "Ngừng hoạt động" : "Kích hoạt lại"}</Button>
          <Button size="sm" disabled={!ok} onClick={() => setEd({ row: null })}><Plus />Thêm đơn vị</Button></>}>
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Info label="Mã đơn vị">{u.code}</Info><Info label="Tên viết tắt">{u.short}</Info><Info label="Đơn vị cấp trên">{parentU?.name ?? "—"}</Info><Info label="Loại đơn vị">{UT[u.type]}</Info>
            <Info label="Cơ quan quản lý">{u.orgId === "xa" || u.orgId === "tyt" ? "UBND xã An Bình" : u.id === "tinh" ? "—" : "UBND tỉnh / Sở Y tế"}</Info><Info label="Người đứng đầu">{head?.name ?? "Chưa xác định"}</Info><Info label="Văn bản pháp lý áp dụng">{decreeName(u.decree)}</Info>
            <Info label="Quy chế đánh giá áp dụng">{db.config.regulations.find((r) => r.decree === u.decree && r.status === "hieu_luc")?.name ?? "—"}</Info><Info label="Cơ quan có thẩm quyền đánh giá">{parentU ? `Người đứng đầu ${parentU.name}` : "Theo phân cấp"}</Info>
            <Info label="Cơ quan có thẩm quyền xếp loại">{u.type === "cau_thanh" ? unitName(db, u.orgId) : parentU?.name ?? "Theo phân cấp"}</Info><Info label="Kỳ đánh giá mặc định">Hằng tháng; xếp loại cuối năm</Info><Info label="Ngày hiệu lực">{fmtDate(u.effectiveDate)}</Info><Info label="Trạng thái">{ACT(u.active)}</Info><Info label="Số nhân sự">{db.staff.filter((s) => s.unitId === u.id).length}</Info>
          </dl>
        </Panel>
        <Panel title="Đơn vị và các đơn vị trực thuộc" actions={<><Button size="sm" variant="outline" onClick={() => exportCsv("mau-nhap-don-vi", ["Mã đơn vị", "Tên đơn vị", "Mã đơn vị cấp trên"], [["BV-TMH", "Khoa Tai Mũi Họng", "BVDK"]])}><Download />Tệp mẫu</Button><Button size="sm" variant="outline" disabled={!ok} onClick={() => fileRef.current?.click()}><FileUp />Nhập từ tệp CSV</Button><input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importCsv(f); e.target.value = ""; }} /></>}>
          <DataTable rows={list} rowKey={(x) => x.id} onRowClick={(x) => setSel(x.id)} doc={{ org: "Sở Y tế", title: "Danh mục đơn vị", subtitle: u.name }} cols={[
            { key: "c", header: "Mã", value: (x) => x.code }, { key: "n", header: "Tên đơn vị", value: (x) => x.name, cell: (x) => <span className="font-medium text-info">{x.name}</span> }, { key: "t", header: "Loại đơn vị", value: (x) => UT[x.type] ?? "" }, { key: "h", header: "Người đứng đầu", value: (x) => db.staff.find((s) => s.id === x.headId)?.name ?? "" },
            { key: "d", header: "Văn bản áp dụng", value: (x) => decreeName(x.decree) }, { key: "s", header: "Số nhân sự", value: (x) => db.staff.filter((s) => s.unitId === x.id).length, align: "right" }, { key: "a", header: "Trạng thái", value: (x) => (x.active ? "Đang hoạt động" : "Ngừng hoạt động"), cell: (x) => ACT(x.active) }]} />
        </Panel>
      </div>
      <FormDialog open={ed != null} onClose={() => setEd(null)} title={ed?.row ? "Cập nhật đơn vị" : "Thêm đơn vị"} fields={fields} isNew={!ed?.row} init={ed?.row ? { code: ed.row.code, name: ed.row.name, short: ed.row.short, parentId: ed.row.parentId ?? "tinh", type: ed.row.type, decree: ed.row.decree, effectiveDate: ed.row.effectiveDate } : { code: "", name: "", short: "", parentId: u.id, type: u.decree === "233" ? "cau_thanh" : "phong_so", decree: u.decree, effectiveDate: "2026-12-24" }} onSave={(v) => save(v, ed?.row ?? null)} />
      <HistDialog h={h} onClose={() => setH(null)} title={u.name} />
    </div>
  );
}

function Titles() {
  const db = useDb();
  return <Crud title="Chức vụ, chức danh" desc="Một cán bộ có thể đồng thời có chức vụ quản lý và chức danh nghề nghiệp" rows={db.titles} rowKey={(t) => t.id} docTitle="Danh mục chức vụ, chức danh"
    cols={[{ key: "c", header: "Mã", value: (t) => t.code }, { key: "n", header: "Tên chức danh", value: (t) => t.name, cell: (t) => <span className="font-medium">{t.name}</span> }, { key: "g", header: "Nhóm chức danh", value: (t) => t.group }, { key: "s", header: "Đơn vị áp dụng", value: (t) => t.scope }, { key: "p", header: "Vị trí việc làm liên quan", value: (t) => t.position },
      { key: "m", header: "Chức vụ quản lý", value: (t) => (t.isManager ? "Có" : "Không") }, { key: "h", header: "Người đứng đầu", value: (t) => (t.isHead ? "Có" : "Không") }, { key: "f", header: "Công thức tính KPI", value: (t) => (t.isManager ? "Có tiêu chí quản lý (6 thành phần)" : "Số lượng – chất lượng – tiến độ") }, { key: "tc", header: "Bộ tiêu chí", value: () => "Theo nghị định áp dụng của đơn vị" },
      { key: "nb", header: "Số nhân sự", value: (t) => db.staff.filter((s) => s.titleId === t.id).length, align: "right" }, { key: "a", header: "Trạng thái", value: (t) => (t.active ? "Đang hoạt động" : "Ngừng"), cell: (t) => ACT(t.active) }]}
    fields={[{ key: "code", label: "Mã chức danh", required: true, lock: true }, { key: "name", label: "Tên chức danh", required: true }, { key: "group", label: "Nhóm chức danh", type: "select", required: true, options: db.config.taskGroups.map((g) => ({ v: g.name, l: g.name })) }, { key: "scope", label: "Đơn vị áp dụng", required: true }, { key: "position", label: "Vị trí việc làm liên quan", type: "select", options: db.config.positions.map((p) => ({ v: p.name, l: p.name })) }, { key: "isManager", label: "Giữ chức vụ quản lý", type: "switch" }, { key: "isHead", label: "Là người đứng đầu", type: "switch" }, { key: "desc", label: "Mô tả chức năng, nhiệm vụ", type: "textarea" }]}
    toVals={(t) => ({ code: t.code, name: t.name, group: t.group, scope: t.scope, position: t.position, isManager: t.isManager, isHead: t.isHead, desc: t.desc })} blank={{ code: "", name: "", group: "", scope: "", position: "", isManager: false, isHead: false, desc: "" }}
    onSave={(v, row) => { if (!row && db.titles.some((t) => t.code === S(v, "code"))) return "Mã chức danh đã tồn tại"; update((d) => { const base = { code: S(v, "code"), name: S(v, "name"), group: S(v, "group"), scope: S(v, "scope"), position: S(v, "position"), taskGroup: S(v, "group"), isManager: v["isManager"] === true, isHead: v["isHead"] === true, desc: S(v, "desc") }; if (row) { const t = d.titles.find((x) => x.id === row.id); if (t) Object.assign(t, base); } else d.titles.push({ id: uid("t"), ...base, active: true }); audit(d, row ? "Cập nhật chức danh" : "Thêm chức danh", base.name); }); return null; }}
    toggle={{ is: (t) => t.active, set: (t, on) => update((d) => { const x = d.titles.find((y) => y.id === t.id); if (x) x.active = on; audit(d, on ? "Kích hoạt chức danh" : "Ngừng chức danh", t.name); }) }} />;
}
type Simple = { id: string; name: string; active: boolean };
function SimpleCat<T extends Simple>({ title, docTitle, get, set, second, note, counter }: { title: string; docTitle: string; get: (d: Db) => T[]; set: (d: Db, list: T[]) => void; second: { key: keyof T & string; label: string }; note?: ReactNode; counter?: (r: T, db: Db) => number }) {
  const db = useDb();
  const mut = (fn: (list: T[]) => T[], action: string, target: string) => update((d) => { set(d as Db, fn([...get(d as Db)])); audit(d, action, target); });
  return <Crud title={title} rows={get(db)} rowKey={(r) => r.id} docTitle={docTitle} note={note}
    cols={[{ key: "id", header: "Mã", value: (r) => r.id }, { key: "n", header: "Tên", value: (r) => r.name, cell: (r) => <span className="font-medium">{r.name}</span> }, { key: "s", header: second.label, value: (r) => String(r[second.key] ?? "") }, ...(counter ? [{ key: "c", header: "Số bản ghi liên quan", value: (r: T) => counter(r, db), align: "right" as const }] : []), { key: "a", header: "Trạng thái", value: (r) => (r.active ? "Đang hoạt động" : "Ngừng"), cell: (r) => ACT(r.active) }]}
    fields={[{ key: "id", label: "Mã", required: true, lock: true }, { key: "name", label: "Tên", required: true }, { key: second.key, label: second.label, wide: true }]} toVals={(r) => ({ id: r.id, name: r.name, [second.key]: String(r[second.key] ?? "") })} blank={{ id: "", name: "", [second.key]: "" }}
    onSave={(v, row) => { if (!row && get(db).some((x) => x.id === S(v, "id"))) return "Mã đã tồn tại"; mut((l) => (row ? l.map((x) => (x.id === row.id ? { ...x, name: S(v, "name"), [second.key]: S(v, second.key) } : x)) : [...l, { id: S(v, "id"), name: S(v, "name"), [second.key]: S(v, second.key), active: true } as unknown as T]), row ? "Cập nhật danh mục" : "Thêm danh mục", S(v, "name")); return null; }}
    toggle={{ is: (r) => r.active, set: (r, on) => mut((l) => l.map((x) => (x.id === r.id ? { ...x, active: on } : x)), on ? "Kích hoạt danh mục" : "Ngừng danh mục", r.name) }} />;
}

function StaffCat() {
  const db = useDb(); const go = useGo();
  const [org, setOrg] = useState("all");
  const rows = db.staff.filter((s) => org === "all" || s.orgId === org);
  const tn = (s: Staff) => db.titles.find((t) => t.id === s.titleId)?.name ?? "";
  return <Crud title={`Hồ sơ cán bộ (${rows.length})`} desc="Dữ liệu giả lập – bấm vào một dòng để mở hồ sơ chi tiết" rows={rows} rowKey={(s) => s.id} docTitle="Danh mục cán bộ" onRowClick={(s) => go(`/can-bo/${s.id}`)}
    extra={<Sel value={org} onChange={setOrg} className="w-52" options={[{ v: "all", l: "Đơn vị: Tất cả" }, ...db.units.filter((u) => u.id === u.orgId && u.id !== "tinh").map((u) => ({ v: u.id, l: u.name }))]} />}
    cols={[{ key: "c", header: "Mã cán bộ", value: (s) => s.code }, { key: "n", header: "Họ và tên", value: (s) => s.name, sticky: true, cell: (s) => <span className="whitespace-nowrap font-medium text-info">{s.name}</span> }, { key: "g", header: "Giới tính", value: (s) => s.gender, hide: true }, { key: "e", header: "Email", value: (s) => s.email, hide: true }, { key: "ph", header: "Điện thoại", value: (s) => s.phone, hide: true },
      { key: "o", header: "Đơn vị công tác", value: (s) => unitName(db, s.orgId) }, { key: "u", header: "Phòng, khoa", value: (s) => unitName(db, s.unitId) }, { key: "t", header: "Chức vụ, chức danh", value: tn }, { key: "pt", header: "Chức danh nghề nghiệp", value: (s) => s.profTitle }, { key: "p", header: "Vị trí việc làm", value: (s) => s.position, hide: true },
      { key: "tg", header: "Nhóm nhiệm vụ tương đồng", value: (s) => s.taskGroup }, { key: "k", header: "Đối tượng", value: (s) => (s.kind === "cc" ? "Công chức" : "Viên chức") }, { key: "m", header: "Người quản lý trực tiếp", value: (s) => db.staff.find((x) => x.id === s.managerId)?.name ?? "" },
      { key: "r", header: "Vai trò hệ thống", value: (s) => ROLES.find((r) => r.key === s.role)?.name ?? "", hide: true }, { key: "sd", header: "Ngày bắt đầu công tác", value: (s) => s.startDate, cell: (s) => fmtDate(s.startDate), hide: true }, { key: "st", header: "Trạng thái công tác", value: (s) => s.status }]}
    fields={[{ key: "code", label: "Mã cán bộ", required: true, lock: true }, { key: "name", label: "Họ và tên", required: true }, { key: "gender", label: "Giới tính", type: "select", options: [{ v: "Nam", l: "Nam" }, { v: "Nữ", l: "Nữ" }] }, { key: "email", label: "Email", required: true }, { key: "phone", label: "Số điện thoại (giả lập)" },
      { key: "unitId", label: "Phòng, khoa", type: "select", required: true, options: db.units.filter((u) => u.id !== "tinh" && u.active).map((u) => ({ v: u.id, l: `${u.name} (${db.units.find((x) => x.id === u.orgId)?.short})` })) }, { key: "titleId", label: "Chức vụ, chức danh", type: "select", required: true, options: db.titles.filter((t) => t.active).map((t) => ({ v: t.id, l: t.name })) },
      { key: "profTitle", label: "Chức danh nghề nghiệp" }, { key: "startDate", label: "Ngày bắt đầu công tác", type: "date", required: true }, { key: "status", label: "Trạng thái công tác", type: "select", options: ["Đang công tác", "Nghỉ thai sản", "Nghỉ ốm dài ngày", "Nghỉ không hưởng lương", "Chuyển công tác"].map((x) => ({ v: x, l: x })) }]}
    toVals={(s) => ({ code: s.code, name: s.name, gender: s.gender, email: s.email, phone: s.phone, unitId: s.unitId, titleId: s.titleId, profTitle: s.profTitle, startDate: s.startDate, status: ["Đang công tác", "Nghỉ thai sản", "Nghỉ ốm dài ngày", "Nghỉ không hưởng lương", "Chuyển công tác"].find((x) => s.status.startsWith(x)) ?? "Đang công tác" })}
    blank={{ code: "", name: "", gender: "Nam", email: "", phone: "", unitId: "", titleId: "", profTitle: "", startDate: "2026-12-01", status: "Đang công tác" }}
    onSave={(v, row) => {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(S(v, "email"))) return "Email không hợp lệ";
      if (!row && db.staff.some((s) => s.code === S(v, "code"))) return "Mã cán bộ đã tồn tại";
      update((d) => { const u = d.units.find((x) => x.id === S(v, "unitId")); const t = d.titles.find((x) => x.id === S(v, "titleId")); if (!u || !t) return;
        const base = { code: S(v, "code"), name: S(v, "name"), gender: S(v, "gender") as Staff["gender"], email: S(v, "email"), phone: S(v, "phone"), unitId: u.id, orgId: u.orgId, titleId: t.id, profTitle: S(v, "profTitle") || t.name, position: t.position, taskGroup: t.taskGroup, kind: (u.decree === "335" ? "cc" : "vc") as Staff["kind"], isManager: t.isManager, isHead: t.isHead, startDate: S(v, "startDate"), status: S(v, "status") };
        if (row) { const s = d.staff.find((x) => x.id === row.id); if (s) Object.assign(s, base); }
        else { const id = uid("s"); d.staff.push({ id, ...base, managerId: u.headId, role: "can_bo", discipline: null, monthsWorked: 1, locked: false }); d.ranks.push({ staffId: id, pSelf: null, pGroup: null, pHr: null, party: "", final: null, status: "cho_th", reason: "", note: "", decidedAt: null }); }
        audit(d, row ? "Cập nhật hồ sơ cán bộ" : "Thêm hồ sơ cán bộ", base.name); }); return null; }}
    toggle={{ is: (s) => !s.locked, set: (s, on) => update((d) => { const x = d.staff.find((y) => y.id === s.id); if (x) x.locked = !on; audit(d, on ? "Mở khóa hồ sơ cán bộ" : "Ngừng hoạt động hồ sơ cán bộ", s.name); }) }} />;
}

function RolesCat() {
  const db = useDb();
  return <Panel title="11 vai trò hệ thống" desc="Phân quyền theo vai trò kết hợp phạm vi dữ liệu theo đơn vị (RBAC)"><div className="mb-3"><DemoNote>Trong bản trình diễn, việc chuyển vai trò chỉ thay đổi giao diện. Khi tích hợp máy chủ thật, quyền và phạm vi dữ liệu phải được kiểm tra ở phía máy chủ, không chỉ ẩn menu.</DemoNote></div>
    <DataTable rows={ROLES} rowKey={(r) => r.key} pageSize={15} doc={{ org: "Sở Y tế", title: "Danh mục vai trò" }} cols={[
      { key: "i", header: "STT", value: (_r, i) => i + 1, align: "center" }, { key: "n", header: "Vai trò", value: (r) => r.name, cell: (r) => <span className="font-medium">{r.name}</span> }, { key: "d", header: "Mô tả", value: (r) => r.desc },
      { key: "s", header: "Phạm vi dữ liệu", value: (r) => ({ self: "Cá nhân", dept: "Phòng, khoa phụ trách", org: "Trong đơn vị", all: "Toàn ngành" })[r.scope] }, { key: "p", header: "Quyền nghiệp vụ", value: (r) => db.config.perms[r.key].map((a) => ACTIONS.find((x) => x.key === a)?.name).join("; ") || "Thao tác dữ liệu cá nhân / chỉ xem" },
      { key: "u", header: "Người dùng trình diễn", value: (r) => db.staff.find((s) => s.id === db.personas[r.key])?.name ?? "" }, { key: "c", header: "Số tài khoản", value: (r) => db.staff.filter((s) => s.role === r.key).length, align: "right" }]} /></Panel>;
}

function WorkTypes() {
  return <div className="space-y-4">
    <SimpleCat<WorkType> title="Loại công việc" docTitle="Danh mục loại công việc" get={(d) => d.workTypes} set={(d, l) => { d.workTypes = l; }} second={{ key: "desc", label: "Mô tả" }} counter={(r, db) => db.templates.filter((t) => t.typeId === r.id).length} />
    <div className="grid gap-4 md:grid-cols-2">
      <Panel title="Nguồn nhiệm vụ" desc="Phân loại nguồn gốc nhiệm vụ – khác với trạng thái xử lý"><ul className="space-y-1.5 text-sm">{Object.values(SOURCE).map((s) => <li key={s} className="rounded-md border px-3 py-1.5">{s}</li>)}</ul></Panel>
      <Panel title="Trạng thái xử lý nhiệm vụ" desc="“Quá hạn” không phải trạng thái: được tính tự động từ hạn hoàn thành và trạng thái"><div className="flex flex-wrap gap-1.5">{Object.values(A_STATUS).map((s) => <Pill key={s.name} cls={s.cls}>{s.name}</Pill>)}</div></Panel>
    </div></div>;
}
function Complexity() {
  const db = useDb(); const ok = can(db, "catalog");
  return <Panel title="Mức độ phức tạp và trọng số quy đổi" desc="Tối đa 05 nhóm theo cấp độ phức tạp của vị trí việc làm (Điều 13 NĐ 335)"><div className="mb-3"><DemoNote>Các trọng số 1 – 2 – 3 – 5 – 8 là dữ liệu cấu hình minh họa, không phải định mức pháp lý bắt buộc. Thay đổi trọng số chỉ áp dụng cho nhiệm vụ giao sau thời điểm cập nhật.</DemoNote></div>
    <table className="w-full text-sm"><thead className="bg-secondary text-xs"><tr>{["Nhóm", "Tên mức độ", "Trọng số", "Số nhiệm vụ trong danh mục"].map((h) => <th key={h} className="px-3 py-2 text-left">{h}</th>)}</tr></thead>
      <tbody>{db.config.complexity.map((c, i) => <tr key={c.level} className="border-t"><td className="px-3 py-2">{c.level}</td><td className="px-3 py-2 font-medium">{c.name}</td><td className="px-3 py-2"><Input type="number" min={1} step={1} disabled={!ok} aria-label={`Trọng số ${c.name}`} defaultValue={c.weight} key={c.weight} className="h-8 w-24" onBlur={(e) => { const n = Number(e.target.value); if (!(n > 0)) { e.target.value = String(c.weight); return void toast.error("Trọng số phải lớn hơn 0"); } if (n !== c.weight) { update((d) => { d.config.complexity[i]!.weight = n; audit(d, "Cập nhật trọng số mức độ phức tạp", `${c.name}: ${c.weight} → ${n}`); }); toast.success("Đã cập nhật trọng số"); } }} /></td><td className="px-3 py-2">{db.templates.filter((t) => t.complexity === c.level).length}</td></tr>)}</tbody></table></Panel>;
}

function Templates() {
  const db = useDb(); const ok = can(db, "catalog");
  const [h, setH] = useState<TaskTemplate | null>(null); const [type, setType] = useState("all");
  const fileRef = useRef<HTMLInputElement>(null);
  const rows = db.templates.filter((t) => type === "all" || t.typeId === type);
  const setW = (t: TaskTemplate, n: number) => { update((d) => { const x = d.templates.find((y) => y.id === t.id); if (!x) return; x.history.push(hist(`Trọng số ${x.weight} → ${n} (phiên bản ${x.version + 1})`, d)); x.weight = n; x.version += 1; x.complexity = d.config.complexity.find((c) => c.weight === n)?.level ?? x.complexity; x.effectiveDate = "2026-12-24"; audit(d, "Cập nhật trọng số nhiệm vụ", `${x.id} – trọng số ${n} (phiên bản ${x.version})`); }); toast.success(`Đã lưu phiên bản mới của ${t.id}. Nhiệm vụ đã giao và kỳ đã khóa không thay đổi.`); };
  const imp = async (f: File) => { const r = parseCsv(await f.text()).slice(1); let n = 0; update((d) => { for (const row of r) { const x = d.templates.find((y) => y.id === row[0]); const w = Number(row[4]); if (x && w > 0 && w !== x.weight) { x.history.push(hist(`Nhập từ tệp: trọng số ${x.weight} → ${w}`, d)); x.weight = w; x.version += 1; n++; } } if (n) audit(d, "Nhập danh mục nhiệm vụ từ tệp", `${n} nhiệm vụ thay đổi trọng số`); }); n ? toast.success(`Đã cập nhật trọng số ${n} nhiệm vụ từ tệp`) : toast.info("Không có thay đổi hợp lệ trong tệp"); };
  return <>
    <Crud title={`Danh mục sản phẩm/công việc (${rows.length} mẫu nhiệm vụ)`} desc="Điểm quy đổi của một sản phẩm = Điểm chuẩn × Trọng số. Sửa trọng số trực tiếp trong bảng." rows={rows} rowKey={(t) => t.id} docTitle="Danh mục nhiệm vụ và sản phẩm đầu ra"
      note={<DemoNote>Với nhiệm vụ y tế, đánh giá phải chú trọng tiêu chuẩn chất lượng, đạo đức nghề nghiệp và an toàn người bệnh – không chỉ dựa trên số lượng lượt khám hoặc thủ thuật. Trọng số là cấu hình minh họa.</DemoNote>}
      extra={<><Sel value={type} onChange={setType} className="w-52" options={[{ v: "all", l: "Nhóm công việc: Tất cả" }, ...db.workTypes.map((w) => ({ v: w.id, l: w.name }))]} /><Button size="sm" variant="outline" disabled={!ok} onClick={() => fileRef.current?.click()}><FileUp />Nhập CSV</Button><input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void imp(f); e.target.value = ""; }} /></>}
      cols={[{ key: "id", header: "Mã", value: (t) => t.id, sticky: true, cell: (t) => <span className="font-medium">{t.id}</span> }, { key: "n", header: "Tên nhiệm vụ", value: (t) => t.name }, { key: "ty", header: "Nhóm công việc", value: (t) => db.workTypes.find((w) => w.id === t.typeId)?.name ?? "" }, { key: "u", header: "Đơn vị tính", value: (t) => t.unit },
        { key: "b", header: "Điểm chuẩn", value: (t) => t.base, align: "right" },
        { key: "w", header: "Trọng số", value: (t) => t.weight, align: "right", cell: (t) => <Input type="number" min={1} disabled={!ok} defaultValue={t.weight} key={`${t.id}-${t.version}`} aria-label={`Trọng số ${t.id}`} onClick={(e) => e.stopPropagation()} onBlur={(e) => { const n = Number(e.target.value); if (!(n > 0)) { e.target.value = String(t.weight); return void toast.error("Trọng số phải lớn hơn 0"); } if (n !== t.weight) setW(t, n); }} className="ml-auto h-6 w-16 px-1 text-right text-xs" /> },
        { key: "q", header: "Điểm quy đổi", value: (t) => t.base * t.weight, align: "right", cell: (t) => <b>{fmt(t.base * t.weight)}</b> }, { key: "cx", header: "Mức độ phức tạp", value: (t) => db.config.complexity.find((c) => c.level === t.complexity)?.name ?? "" }, { key: "nm", header: "Định mức khối lượng/tháng", value: (t) => t.norm, align: "right" },
        { key: "o", header: "Sản phẩm đầu ra", value: (t) => t.output }, { key: "us", header: "Đơn vị áp dụng", value: (t) => t.unitScope, hide: true }, { key: "ql", header: "Tiêu chuẩn chất lượng", value: (t) => t.quality, hide: true }, { key: "tm", header: "Tiêu chuẩn tiến độ", value: (t) => t.timing, hide: true }, { key: "ev", header: "Yêu cầu minh chứng", value: (t) => t.evidence, hide: true }, { key: "lg", header: "Văn bản, quy chế áp dụng", value: (t) => t.legal, hide: true },
        { key: "v", header: "Phiên bản", value: (t) => t.version, align: "center", cell: (t) => <button type="button" className="cursor-pointer text-info hover:underline" onClick={(e) => { e.stopPropagation(); setH(t); }}>v{t.version}</button> }, { key: "ef", header: "Ngày hiệu lực", value: (t) => t.effectiveDate, cell: (t) => fmtDate(t.effectiveDate) }, { key: "a", header: "Trạng thái", value: (t) => (t.active ? "Đang áp dụng" : "Chờ phê duyệt / ngừng"), cell: (t) => <Pill cls={t.active ? "bg-primary/10 text-primary border-primary/20" : "bg-warning/15 text-warning border-warning/30"}>{t.active ? "Đang áp dụng" : "Chờ phê duyệt / ngừng"}</Pill> }]}
      fields={[{ key: "id", label: "Mã nhiệm vụ", required: true, lock: true }, { key: "name", label: "Tên nhiệm vụ", required: true }, { key: "typeId", label: "Nhóm công việc", type: "select", required: true, options: db.workTypes.map((w) => ({ v: w.id, l: w.name })) }, { key: "unit", label: "Đơn vị tính", required: true }, { key: "output", label: "Sản phẩm đầu ra", required: true }, { key: "weight", label: "Mức độ phức tạp (trọng số)", type: "select", required: true, options: db.config.complexity.map((c) => ({ v: String(c.weight), l: `${c.name} – trọng số ${c.weight}` })) }, { key: "norm", label: "Định mức khối lượng/tháng", type: "number", required: true }, { key: "unitScope", label: "Đơn vị áp dụng" }, { key: "quality", label: "Tiêu chuẩn chất lượng", type: "textarea" }, { key: "evidence", label: "Yêu cầu minh chứng", type: "textarea" }]}
      toVals={(t) => ({ id: t.id, name: t.name, typeId: t.typeId, unit: t.unit, output: t.output, weight: String(t.weight), norm: String(t.norm), unitScope: t.unitScope, quality: t.quality, evidence: t.evidence })} blank={{ id: "", name: "", typeId: "", unit: "", output: "", weight: "1", norm: "1", unitScope: "Tất cả đơn vị", quality: "", evidence: "" }}
      onSave={(v, row) => { if (!row && db.templates.some((t) => t.id === S(v, "id"))) return "Mã nhiệm vụ đã tồn tại"; if (!(Number(v["norm"]) > 0)) return "Định mức phải lớn hơn 0"; update((d) => { const w = Number(v["weight"]); const base = { name: S(v, "name"), typeId: S(v, "typeId"), unit: S(v, "unit"), output: S(v, "output"), weight: w, complexity: d.config.complexity.find((c) => c.weight === w)?.level ?? 1, norm: Number(v["norm"]), unitScope: S(v, "unitScope"), quality: S(v, "quality"), evidence: S(v, "evidence") };
        if (row) { const t = d.templates.find((x) => x.id === row.id); if (t) { Object.assign(t, base); t.version += 1; t.history.push(hist(`Cập nhật thông tin (phiên bản ${t.version})`, d)); } } else d.templates.push({ id: S(v, "id"), ...base, titleScope: "Theo vị trí việc làm", base: 1, timing: "Hoàn thành trong thời hạn được giao", legal: "Quy chế của đơn vị", version: 1, effectiveDate: "2026-12-24", active: true, history: [hist("Thêm mới", d)] }); audit(d, row ? "Cập nhật danh mục nhiệm vụ" : "Thêm nhiệm vụ vào danh mục", S(v, "name")); }); return null; }}
      toggle={{ is: (t) => t.active, set: (t, on) => update((d) => { const x = d.templates.find((y) => y.id === t.id); if (x) { x.active = on; x.history.push(hist(on ? "Phê duyệt / kích hoạt áp dụng" : "Ngừng áp dụng", d)); } audit(d, on ? "Kích hoạt nhiệm vụ danh mục" : "Ngừng nhiệm vụ danh mục", t.id); }) }} />
    <HistDialog h={h?.history ?? null} onClose={() => setH(null)} title={`${h?.id} – ${h?.name}`} /></>;
}

const NEXT: Partial<Record<PeriodStatus, PeriodStatus>> = { chua_mo: "xac_lap", xac_lap: "thuc_hien", thuc_hien: "tu_danh_gia", tu_danh_gia: "danh_gia", danh_gia: "tong_hop", tong_hop: "hoan_thanh", hoan_thanh: "da_khoa" };
function Periods() {
  const db = useDb(); const ok = can(db, "catalog") || can(db, "synthesize");
  const [re, setRe] = useState<string | null>(null); const [reason, setReason] = useState(""); const [h, setH] = useState<HistoryItem[] | null>(null); const [type, setType] = useState("thang");
  const rows = db.periods.filter((p) => type === "all" || p.type === type);
  const setSt = (id: string, st: PeriodStatus, text: string) => update((d) => { const p = d.periods.find((x) => x.id === id); if (!p) return; p.status = st; p.history.push(hist(text, d)); audit(d, text, p.name); });
  return <Panel title="Kỳ đánh giá năm 2026" desc="Tổng hợp quý, 6 tháng, năm lấy từ kết quả các tháng – không tính trùng" actions={<Sel value={type} onChange={setType} className="w-44" options={[{ v: "all", l: "Tất cả loại kỳ" }, { v: "thang", l: "Kỳ tháng" }, { v: "quy", l: "Kỳ quý" }, { v: "6thang", l: "Kỳ 6 tháng" }, { v: "nam", l: "Kỳ xếp loại cuối năm" }]} />}>
    <DataTable rows={rows} rowKey={(p) => p.id} pageSize={20} doc={{ org: "Sở Y tế", title: "Danh mục kỳ đánh giá", subtitle: "Năm 2026" }} cols={[
      { key: "id", header: "Mã kỳ", value: (p) => p.id }, { key: "n", header: "Tên kỳ", value: (p) => p.name, sticky: true, cell: (p) => <span className="whitespace-nowrap font-medium">{p.name}</span> }, { key: "y", header: "Năm", value: (p) => p.year }, { key: "t", header: "Loại kỳ", value: (p) => ({ thang: "Tháng", quy: "Quý", "6thang": "6 tháng", nam: "Năm" })[p.type] },
      { key: "s", header: "Bắt đầu", value: (p) => p.start, cell: (p) => fmtDate(p.start) }, { key: "e", header: "Kết thúc", value: (p) => p.end, cell: (p) => fmtDate(p.end) }, { key: "r", header: "Hạn đăng ký NV", value: (p) => p.dReg, cell: (p) => fmtDate(p.dReg) }, { key: "se", header: "Hạn tự đánh giá", value: (p) => p.dSelf, cell: (p) => fmtDate(p.dSelf) },
      { key: "l", header: "Hạn lãnh đạo đánh giá", value: (p) => p.dLeader, cell: (p) => fmtDate(p.dLeader) }, { key: "su", header: "Hạn tổng hợp", value: (p) => p.dSum, cell: (p) => fmtDate(p.dSum) }, { key: "rk", header: "Hạn xếp loại", value: (p) => p.dRank, cell: (p) => fmtDate(p.dRank) }, { key: "pb", header: "Ngày công bố", value: (p) => p.dPublish, cell: (p) => fmtDate(p.dPublish) },
      { key: "ap", header: "Đơn vị áp dụng", value: () => "Toàn ngành", hide: true }, { key: "st", header: "Trạng thái", value: (p) => P_STATUS[p.status] ?? "", cell: (p) => <Pill cls={p.status === "da_khoa" ? "bg-navy/10 text-navy border-navy/20" : p.status === "chua_mo" ? undefined : "bg-primary/10 text-primary border-primary/20"}>{P_STATUS[p.status]}</Pill> },
      { key: "a", header: "Thao tác", value: () => "", noSort: true, noExport: true, cell: (p) => <span className="flex gap-1">
        {p.status === "chua_mo" ? <Button size="sm" variant="outline" className="h-6" disabled={!ok} onClick={() => { setSt(p.id, "xac_lap", "Mở kỳ đánh giá"); toast.success("Đã mở kỳ"); }}><LockOpen />Mở kỳ</Button> : null}
        {p.status !== "chua_mo" && p.status !== "da_khoa" ? <Button size="sm" variant="outline" className="h-6" disabled={!ok} onClick={() => { const n = NEXT[p.status]; if (n) askConfirm({ title: n === "da_khoa" ? `Khóa kỳ ${p.name}?` : `Chuyển ${p.name} sang “${P_STATUS[n]}”?`, desc: n === "da_khoa" ? "Để chốt điểm, hãy dùng chức năng Khóa kết quả tại màn hình Tổng hợp kết quả tháng, quý." : "Đóng bước hiện tại và chuyển sang bước tiếp theo của kỳ.", onOk: () => { setSt(p.id, n, n === "da_khoa" ? "Khóa kỳ" : `Chuyển bước: ${P_STATUS[n]}`); toast.success("Đã cập nhật trạng thái kỳ"); } }); }}>{NEXT[p.status] === "da_khoa" ? <><Lock />Khóa kỳ</> : "Đóng bước"}</Button> : null}
        {p.status === "da_khoa" ? <Button size="sm" variant="outline" className="h-6" disabled={!ok} onClick={() => { setRe(p.id); setReason(""); }}><LockOpen />Mở lại</Button> : null}
        <Button size="icon" variant="ghost" className="h-6 w-6" aria-label="Sao chép cấu hình kỳ trước" disabled={!ok || p.type !== "thang" || p.months[0] === 1} onClick={() => { update((d) => { const x = d.periods.find((y) => y.id === p.id); const prev = d.periods.find((y) => y.type === "thang" && y.months[0] === (p.months[0] ?? 2) - 1); if (!x || !prev) return; const day = (s: string) => s.slice(8, 10); const mm = String(p.months[0]).padStart(2, "0"); x.dReg = `2026-${mm}-${day(prev.dReg)}`; x.dSelf = `2026-${mm}-${day(prev.dSelf)}`; x.history.push(hist("Sao chép cấu hình hạn từ kỳ trước", d)); audit(d, "Sao chép cấu hình kỳ trước", x.name); }); toast.success("Đã sao chép cấu hình hạn từ kỳ trước"); }}><Copy /></Button>
        <Button size="icon" variant="ghost" className="h-6 w-6" aria-label="Lịch sử" onClick={() => setH(p.history)}><History /></Button></span> }]} />
    <Dialog open={re != null} onOpenChange={(o) => !o && setRe(null)}><DialogContent><DialogHeader><DialogTitle>Mở lại kỳ đã khóa</DialogTitle><DialogDescription>Việc mở lại phải có lý do và được ghi nhật ký. Điểm đã chốt được giữ nguyên cho đến khi đánh giá lại.</DialogDescription></DialogHeader>
      <Field label="Lý do mở lại" required><Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></Field>
      <DialogFooter><Button variant="outline" onClick={() => setRe(null)}>Hủy</Button><Button onClick={() => { if (reason.trim().length < 10) return void toast.error("Lý do mở lại tối thiểu 10 ký tự"); if (re) setSt(re, "tong_hop", `Mở lại kỳ có lý do: ${reason.trim()}`); toast.success("Đã mở lại kỳ và ghi nhật ký"); setRe(null); }}>Mở lại kỳ</Button></DialogFooter></DialogContent></Dialog>
    <HistDialog h={h} onClose={() => setH(null)} title="Kỳ đánh giá" />
  </Panel>;
}

export function WorkflowScreen({ editable }: { editable: boolean }) {
  const db = useDb(); const ok = editable && can(db, "config");
  const [id, setId] = useState(db.workflows[0]?.id ?? ""); const [ed, setEd] = useState<WorkflowStep | null>(null);
  const wf: Workflow | undefined = db.workflows.find((w) => w.id === id);
  if (!wf) return null;
  return <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
    <Panel title="Mẫu quy trình" bodyClass="p-0" className="self-start"><ul>{db.workflows.map((w) => <li key={w.id}><button type="button" onClick={() => setId(w.id)} className={cn("w-full cursor-pointer border-b px-3 py-2 text-left text-xs last:border-0 hover:bg-accent/50", w.id === id && "bg-accent font-medium")}><span className="block">{w.name}</span><span className="text-muted-foreground">{w.target} · {w.steps.length} bước</span></button></li>)}</ul></Panel>
    <Panel title={wf.name} desc={wf.note} actions={ok ? <Button size="sm" variant="outline" onClick={() => { update((d) => { const w = d.workflows.find((x) => x.id === id); if (w) { w.steps.push({ id: uid("s"), name: "Bước mới", handler: "Mô tả công việc của bước", role: "Bộ phận tổ chức cán bộ", days: 3, cond: "Hoàn thành bước trước", back: `Bước ${w.steps.length}`, notify: true }); audit(d, "Thêm bước quy trình", w.name); } }); toast.success("Đã thêm bước"); }}><Plus />Thêm bước</Button> : null}>
      <div className="mb-3"><DemoNote>Đánh giá định kỳ chủ yếu thực hiện từ bước xác lập nhiệm vụ đến cơ quan tổng hợp. Họp, biểu quyết, quyết định xếp loại thuộc quy trình cuối năm; biểu quyết không mặc định là điều kiện bắt buộc cho mọi đối tượng.</DemoNote></div>
      <ol className="relative space-y-3">{wf.steps.map((s, i) => <li key={s.id} className="flex gap-3">
        <div className="flex flex-col items-center"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{i + 1}</span>{i < wf.steps.length - 1 ? <span className="w-px flex-1 bg-border" /> : null}</div>
        <div className="mb-1 min-w-0 flex-1 rounded-md border p-3"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-sm font-semibold">{s.name}</p><p className="text-xs text-muted-foreground">{s.handler}</p></div>{ok ? <Button size="sm" variant="ghost" className="h-7" onClick={() => setEd(s)}><Pencil />Cấu hình</Button> : null}</div>
          <dl className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-5"><Info label="Vai trò xử lý">{s.role}</Info><Info label="Thời hạn">{s.days} ngày</Info><Info label="Điều kiện chuyển bước">{s.cond}</Info><Info label="Bước trả lại">{s.back}</Info><Info label="Thông báo tự động">{s.notify ? "Bật" : "Tắt"}</Info></dl></div></li>)}</ol>
      {!ok ? <p className="mt-3 text-xs text-muted-foreground">{editable ? "Vai trò hiện tại chỉ xem." : "Cấu hình chi tiết các bước tại Quản trị hệ thống › Cấu hình quy trình."}</p> : null}
    </Panel>
    <FormDialog open={ed != null} onClose={() => setEd(null)} title="Cấu hình bước quy trình" isNew={false} fields={[{ key: "name", label: "Tên bước", required: true }, { key: "role", label: "Vai trò xử lý", type: "select", required: true, options: [...new Set([...ROLES.map((r) => r.name), ed?.role ?? ""])].filter(Boolean).map((r) => ({ v: r, l: r })) }, { key: "handler", label: "Người xử lý / nội dung công việc", required: true, wide: true }, { key: "days", label: "Thời hạn (ngày)", type: "number", required: true }, { key: "back", label: "Bước trả lại" }, { key: "cond", label: "Điều kiện chuyển bước", wide: true }, { key: "notify", label: "Thông báo tự động", type: "switch" }]}
      init={ed ? { name: ed.name, role: ed.role, handler: ed.handler, days: String(ed.days), back: ed.back, cond: ed.cond, notify: ed.notify } : {}} onSave={(v) => { if (!(Number(v["days"]) > 0)) return "Thời hạn phải lớn hơn 0"; update((d) => { const s = d.workflows.find((w) => w.id === id)?.steps.find((x) => x.id === ed?.id); if (s) { s.name = S(v, "name"); s.role = S(v, "role"); s.handler = S(v, "handler"); s.days = Number(v["days"]); s.back = S(v, "back"); s.cond = S(v, "cond"); s.notify = v["notify"] === true; } audit(d, "Cấu hình bước quy trình", `${wf.name} – ${S(v, "name")}`); }); return null; }} />
  </div>;
}

function Criteria() {
  const db = useDb(); const ok = can(db, "catalog");
  const [dec, setDec] = useState<"335" | "233">("335");
  const list = db.config.criteria[dec]; const total = list.reduce((a, c) => a + c.max, 0);
  return <Panel title="Bộ tiêu chí chung (tối đa 30 điểm)" actions={<Sel value={dec} onChange={(v) => setDec(v as "335" | "233")} className="w-72" options={[{ v: "335", l: "Công chức – NĐ 335/2025/NĐ-CP" }, { v: "233", l: "Viên chức – NĐ 233/2026/NĐ-CP" }]} />}>
    <div className="mb-3"><DemoNote>{dec === "335" ? "Tiêu chí và điểm tối đa theo mẫu phiếu tại phụ lục Nghị định 335 – không cho phép chỉnh sửa." : "Khung tiêu chí theo Phụ lục I Nghị định 233. Điểm thành phần do quy chế của đơn vị quy định – giá trị dưới đây là cấu hình minh họa, có thể điều chỉnh nhưng tổng phải bằng 30."}</DemoNote></div>
    <table className="w-full text-xs"><thead className="bg-secondary"><tr>{["Mã", "Nhóm tiêu chí", "Nội dung tiêu chí", "Điểm tối đa"].map((h) => <th key={h} className="px-3 py-2 text-left">{h}</th>)}</tr></thead>
      <tbody>{list.map((c, i) => <tr key={c.id} className="border-t align-top"><td className="px-3 py-2">{c.group}.{list.filter((x) => x.group === c.group).indexOf(c) + 1}</td><td className="max-w-xs px-3 py-2 text-muted-foreground">{c.groupName}</td><td className="px-3 py-2">{c.name}</td><td className="px-3 py-2">{dec === "233" ? <Input type="number" step={0.25} min={0} disabled={!ok} defaultValue={c.max} key={c.max} aria-label={`Điểm tối đa ${c.id}`} className="h-7 w-20 text-xs" onBlur={(e) => { const n = Number(e.target.value); if (!(n >= 0) || Math.abs(total - c.max + n - 30) > 10) { e.target.value = String(c.max); return void toast.error("Giá trị không hợp lệ"); } if (n !== c.max) { update((d) => { d.config.criteria["233"][i]!.max = n; audit(d, "Cập nhật điểm tối đa tiêu chí", `${c.id}: ${c.max} → ${n}`); }); } }} /> : fmt(c.max, 2)}</td></tr>)}
        <tr className="border-t bg-secondary font-semibold"><td className="px-3 py-2" colSpan={3}>Tổng cộng</td><td className={cn("px-3 py-2", total !== 30 && "text-destructive")}>{fmt(total, 2)}{total !== 30 ? " – phải bằng 30" : ""}</td></tr></tbody></table>
  </Panel>;
}
function Ranks() {
  const db = useDb();
  return <Panel title="Mức xếp loại chất lượng" desc="Khoảng điểm theo Điều 20 NĐ 335 và Điều 12 NĐ 233"><div className="mb-3"><DemoNote>Phân biệt ba khái niệm: <b>mức tương ứng theo điểm</b> (tham chiếu), <b>mức đề xuất xếp loại</b> (cơ quan tổng hợp) và <b>mức xếp loại chính thức</b> (cấp có thẩm quyền quyết định). Đạt từ 90 điểm chưa mặc nhiên được xếp loại xuất sắc.</DemoNote></div>
    <table className="w-full text-sm"><thead className="bg-secondary text-xs"><tr>{["Mã", "Mức xếp loại", "Khoảng điểm", "Điều kiện bổ sung"].map((h) => <th key={h} className="px-3 py-2 text-left">{h}</th>)}</tr></thead>
      <tbody>{db.config.bands.map((b) => <tr key={b.key} className="border-t"><td className="px-3 py-2 uppercase">{b.key}</td><td className="px-3 py-2"><Pill cls={RANK[b.key].cls}>{b.name}</Pill></td><td className="px-3 py-2">{BAND_LABEL[b.key]}</td><td className="px-3 py-2 text-xs text-muted-foreground">{b.key === "xs" ? `Trong hạn mức ${db.config.rateNormal}% (đặc biệt ${db.config.rateSpecial}%) số được xếp loại hoàn thành tốt, theo đơn vị và nhóm nhiệm vụ tương đồng` : b.key === "kht" ? "Hoặc thuộc trường hợp bị kỷ luật, vi phạm theo quy định" : "Người đứng đầu không cao hơn mức xếp loại của tổ chức"}</td></tr>)}</tbody></table></Panel>;
}

export const CATALOGS: Record<string, ComponentType> = {
  "/danh-muc/don-vi": Units, "/danh-muc/chuc-danh": Titles, "/danh-muc/can-bo": StaffCat, "/danh-muc/vai-tro": RolesCat, "/danh-muc/loai-cong-viec": WorkTypes,
  "/danh-muc/vi-tri-viec-lam": () => <SimpleCat<Pos> title="Vị trí việc làm" docTitle="Danh mục vị trí việc làm" get={(d) => d.config.positions} set={(d, l) => { d.config.positions = l; }} second={{ key: "group", label: "Nhóm vị trí" }} counter={(r, db) => db.staff.filter((s) => s.position === r.name).length} />,
  "/danh-muc/nhom-nhiem-vu": () => <SimpleCat<TGroup> title="Nhóm nhiệm vụ tương đồng" docTitle="Danh mục nhóm nhiệm vụ" get={(d) => d.config.taskGroups} set={(d, l) => { d.config.taskGroups = l; }} second={{ key: "desc", label: "Mô tả" }} counter={(r, db) => db.staff.filter((s) => s.taskGroup === r.name).length} note={<DemoNote>Tỷ lệ xếp loại xuất sắc được kiểm soát theo từng đơn vị và từng nhóm nhân sự có nhiệm vụ tương đồng.</DemoNote>} />,
  "/danh-muc/muc-do-phuc-tap": Complexity, "/danh-muc/nhiem-vu": Templates, "/danh-muc/ky-danh-gia": Periods, "/danh-muc/quy-trinh": () => <WorkflowScreen editable={false} />, "/danh-muc/tieu-chi": Criteria, "/danh-muc/muc-xep-loai": Ranks,
};
