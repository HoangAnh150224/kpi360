import { useState, type ComponentType } from "react";
import { KeyRound, Lock, LockOpen, PlugZap, Plus, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { audit, resetDemo, update, useDb } from "@/lib/kpi/store";
import { askConfirm } from "@/lib/kpi/ui";
import { ACTIONS, RANK, ROLES, can, decreeName, roleName, unitName } from "@/lib/kpi/roles";
import { fmt, fmtDate, nowStamp, uid } from "@/lib/kpi/format";
import { bandOf, taskScore } from "@/lib/kpi/calc";
import type { Action, Audit, FKey, Regulation, RoleKey, Staff } from "@/lib/kpi/types";
import { DataTable } from "../DataTable";
import { DemoNote, Field, Info, Panel, Pill, RankPill, ScoreText, Sel } from "../common";
import { FormDialog, WorkflowScreen } from "./catalogs";

function Accounts() {
  const db = useDb(); const ok = can(db, "config") || can(db, "catalog");
  const [role, setRole] = useState("all");
  const rows = db.staff.filter((s) => role === "all" || s.role === role);
  return <Panel title={`Tài khoản người dùng (${rows.length})`} desc="Tài khoản giả lập – tên đăng nhập lấy theo email" actions={<Sel value={role} onChange={setRole} className="w-56" options={[{ v: "all", l: "Vai trò: Tất cả" }, ...ROLES.map((r) => ({ v: r.key, l: r.name }))]} />}>
    <DataTable<Staff> rows={rows} rowKey={(s) => s.id} doc={{ org: "Sở Y tế", title: "Danh sách tài khoản người dùng" }} cols={[
      { key: "u", header: "Tên đăng nhập", value: (s) => s.email.split("@")[0] ?? "" }, { key: "n", header: "Họ và tên", value: (s) => s.name, cell: (s) => <span className="font-medium">{s.name}</span> }, { key: "o", header: "Đơn vị", value: (s) => unitName(db, s.unitId) },
      { key: "r", header: "Vai trò", value: (s) => roleName(s.role), cell: (s) => <Sel value={s.role} disabled={!can(db, "config")} onChange={(v) => { update((d) => { const x = d.staff.find((y) => y.id === s.id); if (x) x.role = v as RoleKey; audit(d, "Thay đổi vai trò tài khoản", `${s.name}: ${roleName(v as RoleKey)}`); }); toast.success("Đã cập nhật vai trò"); }} options={ROLES.map((r) => ({ v: r.key, l: r.name }))} className="h-7 w-52" /> },
      { key: "s", header: "Trạng thái", value: (s) => (s.locked ? "Đã khóa" : "Hoạt động"), cell: (s) => <Pill cls={s.locked ? "bg-destructive/10 text-destructive border-destructive/20" : "bg-primary/10 text-primary border-primary/20"}>{s.locked ? "Đã khóa" : "Hoạt động"}</Pill> },
      { key: "a", header: "Thao tác", value: () => "", noSort: true, noExport: true, cell: (s) => <span className="flex gap-1"><Button size="sm" variant="outline" className="h-6" disabled={!ok} onClick={() => askConfirm({ title: s.locked ? `Mở khóa tài khoản ${s.name}?` : `Khóa tài khoản ${s.name}?`, danger: !s.locked, onOk: () => { update((d) => { const x = d.staff.find((y) => y.id === s.id); if (x) x.locked = !x.locked; audit(d, s.locked ? "Mở khóa tài khoản" : "Khóa tài khoản", s.name); }); toast.success("Đã cập nhật trạng thái tài khoản"); } })}>{s.locked ? <><LockOpen />Mở khóa</> : <><Lock />Khóa</>}</Button>
        <Button size="sm" variant="outline" className="h-6" disabled={!ok} onClick={() => askConfirm({ title: `Đặt lại mật khẩu cho ${s.name}?`, desc: "Mật khẩu tạm thời sẽ được gửi qua email (mô phỏng).", onOk: () => { update((d) => audit(d, "Đặt lại mật khẩu", s.name)); toast.success("Đã đặt lại mật khẩu (mô phỏng)"); } })}><KeyRound />Đặt lại mật khẩu</Button></span> }]} />
  </Panel>;
}

function Perms() {
  const db = useDb(); const ok = can(db, "config");
  const toggle = (r: RoleKey, a: Action, on: boolean) => {
    if (on && r === "qt_he_thong" && ["decide", "evaluate", "confirm"].includes(a)) return void toast.error("Quản trị hệ thống không được cấp quyền sửa điểm hoặc quyết định xếp loại");
    if (on && r === "tccb" && a === "decide") return void toast.error("Bộ phận tổ chức cán bộ chỉ đề xuất, không được cấp quyền quyết định xếp loại");
    if (!on && r === "qt_he_thong" && a === "config") return void toast.error("Không thể bỏ quyền cấu hình của vai trò Quản trị hệ thống");
    update((d) => { const l = d.config.perms[r]; if (on) l.push(a); else d.config.perms[r] = l.filter((x) => x !== a); audit(d, on ? "Cấp quyền" : "Thu hồi quyền", `${roleName(r)} – ${ACTIONS.find((x) => x.key === a)?.name}`); });
  };
  return <Panel title="Ma trận phân quyền theo vai trò" desc="Thay đổi có hiệu lực ngay với các nút chức năng trong hệ thống">
    <div className="mb-3"><DemoNote>Quyền nghiệp vụ kết hợp với phạm vi dữ liệu theo đơn vị. Bản trình diễn chỉ kiểm tra ở giao diện; hệ thống thật phải kiểm tra quyền tại máy chủ.</DemoNote></div>
    <div className="overflow-auto rounded-md border"><table className="w-full border-separate border-spacing-0 text-xs"><thead><tr><th className="sticky left-0 top-0 z-20 border-b border-r bg-secondary px-3 py-2 text-left">Vai trò</th>{ACTIONS.map((a) => <th key={a.key} className="border-b bg-secondary px-2 py-2 text-center font-medium">{a.name}</th>)}</tr></thead>
      <tbody>{ROLES.map((r) => <tr key={r.key}><td className="sticky left-0 z-10 whitespace-nowrap border-b border-r bg-card px-3 py-2 font-medium">{r.name}</td>{ACTIONS.map((a) => <td key={a.key} className="border-b px-2 py-2 text-center"><Checkbox checked={db.config.perms[r.key].includes(a.key)} disabled={!ok} aria-label={`${r.name} – ${a.name}`} onCheckedChange={(c) => toggle(r.key, a.key, c === true)} /></td>)}</tr>)}</tbody></table></div>
  </Panel>;
}

function Regs() {
  const db = useDb(); const ok = can(db, "config");
  const [ed, setEd] = useState<{ row: Regulation | null } | null>(null);
  const RS: Record<string, string> = { du_thao: "Dự thảo", hieu_luc: "Đang hiệu lực", het_hieu_luc: "Hết hiệu lực" };
  return <Panel title="Quy chế đánh giá theo phiên bản" desc="Thay đổi quy chế không làm thay đổi kết quả các kỳ đã khóa" actions={<Button size="sm" disabled={!ok} onClick={() => setEd({ row: null })}><Plus />Tạo phiên bản dự thảo</Button>}>
    <div className="mb-3"><DemoNote>Quy chế, trọng số và hệ số quy đổi trong hệ thống là minh họa. Hệ thống không tự khẳng định tuân thủ đầy đủ pháp luật khi quy chế chưa được cơ quan có thẩm quyền phê duyệt.</DemoNote></div>
    <DataTable<Regulation> rows={db.config.regulations} rowKey={(r) => r.id} doc={{ org: "Sở Y tế", title: "Danh sách quy chế đánh giá" }} cols={[
      { key: "n", header: "Tên quy chế", value: (r) => r.name, cell: (r) => <span className="font-medium">{r.name}</span> }, { key: "d", header: "Văn bản căn cứ", value: (r) => decreeName(r.decree) }, { key: "v", header: "Phiên bản", value: (r) => r.version, align: "center" },
      { key: "e", header: "Ngày hiệu lực", value: (r) => r.effective, cell: (r) => fmtDate(r.effective) }, { key: "no", header: "Ghi chú", value: (r) => r.note }, { key: "s", header: "Trạng thái", value: (r) => RS[r.status] ?? "", cell: (r) => <Pill cls={r.status === "hieu_luc" ? "bg-primary/10 text-primary border-primary/20" : r.status === "du_thao" ? "bg-warning/15 text-warning border-warning/30" : undefined}>{RS[r.status]}</Pill> },
      { key: "a", header: "Thao tác", value: () => "", noSort: true, noExport: true, cell: (r) => (r.status === "du_thao" ? <span className="flex gap-1"><Button size="sm" variant="outline" className="h-6" disabled={!ok} onClick={() => setEd({ row: r })}>Sửa</Button><Button size="sm" className="h-6" disabled={!ok} onClick={() => askConfirm({ title: `Ban hành quy chế phiên bản ${r.version}?`, desc: "Phiên bản đang hiệu lực cùng văn bản căn cứ sẽ chuyển sang hết hiệu lực. Chỉ ban hành khi đã được cấp có thẩm quyền phê duyệt.", onOk: () => { update((d) => { d.config.regulations.forEach((x) => { if (x.decree === r.decree && x.status === "hieu_luc") x.status = "het_hieu_luc"; }); const x = d.config.regulations.find((y) => y.id === r.id); if (x) x.status = "hieu_luc"; audit(d, "Ban hành quy chế", `${r.name} v${r.version}`); }); toast.success("Đã ban hành phiên bản quy chế"); } })}>Ban hành</Button></span> : null) }]} />
    <FormDialog open={ed != null} onClose={() => setEd(null)} title={ed?.row ? "Sửa dự thảo quy chế" : "Tạo phiên bản dự thảo"} isNew={!ed?.row} fields={[{ key: "name", label: "Tên quy chế", required: true, wide: true }, { key: "decree", label: "Văn bản căn cứ", type: "select", required: true, options: [{ v: "335", l: decreeName("335") }, { v: "233", l: decreeName("233") }] }, { key: "version", label: "Phiên bản", required: true }, { key: "effective", label: "Ngày hiệu lực", type: "date", required: true }, { key: "note", label: "Ghi chú nội dung thay đổi", type: "textarea" }]}
      init={ed?.row ? { name: ed.row.name, decree: ed.row.decree, version: ed.row.version, effective: ed.row.effective, note: ed.row.note } : { name: "", decree: "233", version: "", effective: "2027-01-01", note: "" }}
      onSave={(v) => { const ver = String(v["version"]).trim(); if (!ed?.row && db.config.regulations.some((r) => r.decree === v["decree"] && r.version === ver)) return "Phiên bản này đã tồn tại"; update((d) => { const base = { name: String(v["name"]).trim(), decree: v["decree"] as "335" | "233", version: ver, effective: String(v["effective"]), note: String(v["note"]).trim() }; if (ed?.row) { const x = d.config.regulations.find((y) => y.id === ed.row?.id); if (x) Object.assign(x, base); } else d.config.regulations.push({ id: uid("qc"), ...base, status: "du_thao" }); audit(d, ed?.row ? "Sửa dự thảo quy chế" : "Tạo dự thảo quy chế", `${base.name} v${ver}`); }); return null; }} />
  </Panel>;
}

const FK: { key: FKey; name: string; law: string; fixed: boolean }[] = [
  { key: "cc", name: "Công chức không giữ chức vụ lãnh đạo, quản lý", law: "Điểm nhiệm vụ = (A + B + C) / 3 × 70 – khoản 1 Điều 16 NĐ 335", fixed: true },
  { key: "cc_ql", name: "Công chức lãnh đạo, quản lý", law: "Điểm nhiệm vụ = (A + B + C + D + E + F) / 6 × 70 – khoản 2 Điều 16 NĐ 335", fixed: true },
  { key: "vc", name: "Viên chức không giữ chức vụ quản lý", law: "Điểm nhiệm vụ = 70 × (wA·A + wB·B + wC·C) – theo quy chế đơn vị (NĐ 233)", fixed: false },
  { key: "vc_ql", name: "Viên chức quản lý", law: "Điểm nhiệm vụ = 70 × Σ(trọng số × tỷ lệ) với 6 thành phần – theo quy chế đơn vị (NĐ 233)", fixed: false },
];
const LB = ["A – Số lượng", "B – Chất lượng", "C – Tiến độ", "D – Kết quả hoạt động đơn vị", "E – Tổ chức triển khai", "F – Tập hợp, đoàn kết"];
function Weights({ sim }: { sim: boolean }) {
  const db = useDb(); const ok = can(db, "config"); const cfg = db.config;
  const [k, setK] = useState<FKey>("vc"); const [g, setG] = useState("27"); const [v, setV] = useState(["95", "90", "85", "100", "100", "50"]);
  const setW = (key: FKey, i: number, n: number) => update((d) => { d.config.weights[key][i] = n; });
  const nums = v.map((x) => Math.max(0, Math.min(100, Number(x) || 0)) / 100);
  const task = taskScore(nums, k, cfg); const total = Math.min(30, Math.max(0, Number(g) || 0)) + task;
  return <div className="space-y-4">
    <DemoNote>Công thức của công chức cố định theo Điều 16 Nghị định 335. Trọng số của viên chức là <b>đề xuất minh họa</b>, được phép thay đổi theo quy chế do người đứng đầu đơn vị sự nghiệp ban hành. Thay đổi chỉ ảnh hưởng tới các kỳ chưa khóa. Các trường hợp vượt định mức, không có nhiệm vụ trong kỳ, quy tắc làm tròn là cấu hình cần phê duyệt, không phải quy định pháp luật.</DemoNote>
    <div className="grid gap-4 xl:grid-cols-2">{FK.map((f) => { const w = cfg.weights[f.key]; const s = w.reduce((a, b) => a + b, 0); return (
      <Panel key={f.key} title={f.name} desc={f.law}>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3">{LB.map((l, i) => (f.key === "cc" || f.key === "vc") && i > 2 ? null : <Field key={l} label={`${l} (%)`}><Input type="number" min={0} max={100} step={1} disabled={!ok || f.fixed} value={Math.round((w[i] ?? 0) * 100) / 100} onChange={(e) => setW(f.key, i, Number(e.target.value) || 0)} className="h-8" /></Field>)}</div>
        <p className={`mt-2 text-xs ${Math.abs(s - 100) > 0.01 ? "font-semibold text-destructive" : "text-muted-foreground"}`}>Tổng trọng số: {fmt(s, 2)}%{Math.abs(s - 100) > 0.01 ? " – phải bằng 100% của nhóm 70 điểm" : ""}{f.fixed ? " · cố định theo nghị định" : " · điểm tối đa từng thành phần: " + w.filter((x) => x > 0).map((x) => fmt(x * 0.7, 1)).join(" – ")}</p>
        {!f.fixed && ok ? <Button size="sm" variant="outline" className="mt-2" onClick={() => { update((d) => { d.config.weights[f.key] = f.key === "vc" ? [30, 50, 20, 0, 0, 0] : [15, 25, 10, 25, 15, 10]; audit(d, "Khôi phục trọng số mặc định", f.name); }); toast.success("Đã khôi phục trọng số minh họa mặc định"); }}><RotateCcw />Khôi phục mặc định</Button> : null}
      </Panel>); })}</div>
    {sim ? <>
      <Panel title="Quy tắc xử lý nghiệp vụ tính điểm">
        <div className="grid gap-3 md:grid-cols-2">
          {([["cc", "Công chức: trừ điểm mỗi lần đánh giá chưa đạt / chậm tiến độ (Điều 14 NĐ 335)"], ["vc", "Viên chức: áp dụng cơ chế trừ điểm tương tự (chỉ khi quy chế đơn vị quy định)"]] as const).map(([kk, l]) => <label key={kk} className="flex items-center justify-between gap-3 rounded-md border p-3 text-sm"><span>{l}</span><Switch checked={cfg.penalty[kk]} disabled={!ok || kk === "cc"} onCheckedChange={(c) => update((d) => { d.config.penalty[kk] = c; audit(d, "Cấu hình cơ chế trừ điểm", `${kk === "cc" ? "Công chức" : "Viên chức"}: ${c ? "bật" : "tắt"}`); })} aria-label={l} /></label>)}
          <label className="flex items-center justify-between gap-3 rounded-md border p-3 text-sm"><span>Giới hạn khối lượng công nhận không vượt khối lượng giao (cấu hình cần phê duyệt)</span><Switch checked={cfg.capRatio} disabled={!ok} onCheckedChange={(c) => update((d) => { d.config.capRatio = c; audit(d, "Cấu hình giới hạn tỷ lệ", c ? "bật" : "tắt"); })} aria-label="Giới hạn khối lượng" /></label>
          <dl className="grid grid-cols-3 gap-2 rounded-md border p-3"><Info label="Mức trừ mỗi lần">{cfg.penaltyRate}%</Info><Info label="Làm tròn">{cfg.rounding} chữ số</Info><Info label="Tổng điểm tối đa">100</Info></dl>
        </div>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-muted-foreground"><li>Ghi nhận riêng nhiệm vụ giao ban đầu, nhiệm vụ đột xuất/phát sinh và nhiệm vụ tự đăng ký.</li><li>Nhiệm vụ chuyển giao do không có khả năng hoàn thành vẫn tính trong tổng giao ban đầu của người chuyển.</li><li>Nguyên nhân khách quan được cấp có thẩm quyền xác nhận thì không trừ điểm sản phẩm đó.</li><li>Không tính trùng sản phẩm đầu ra giữa nhiều người hoặc nhiều kỳ.</li></ul>
      </Panel>
      <Panel title="Mô phỏng tính điểm" desc="Nhập dữ liệu mẫu để xem kết quả trước khi ban hành phiên bản quy chế">
        <div className="grid gap-3 md:grid-cols-4">
          <Field label="Đối tượng" className="md:col-span-2"><Sel value={k} onChange={(x) => setK(x as FKey)} options={FK.map((f) => ({ v: f.key, l: f.name }))} className="h-9" /></Field>
          <Field label="Điểm tiêu chí chung (0–30)"><Input type="number" min={0} max={30} step={0.25} value={g} onChange={(e) => setG(e.target.value)} className="h-9" /></Field><div />
          {LB.map((l, i) => (k === "cc" || k === "vc") && i > 2 ? null : <Field key={l} label={`${l} (%)`}>{i > 2 ? <Sel value={v[i] ?? "100"} onChange={(x) => { const n = [...v]; n[i] = x; setV(n); }} options={[{ v: "100", l: "100%" }, { v: "50", l: "50%" }]} className="h-9" /> : <Input type="number" min={0} max={100} value={v[i]} onChange={(e) => { const n = [...v]; n[i] = e.target.value; setV(n); }} className="h-9" />}</Field>)}
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 rounded-md bg-muted p-3 md:grid-cols-4"><Info label="Điểm tiêu chí chung">{fmt(Math.min(30, Math.max(0, Number(g) || 0)), 2)} / 30</Info><Info label="Điểm kết quả nhiệm vụ">{fmt(task, 2)} / 70</Info><Info label="Tổng điểm KPI"><ScoreText v={total} d={2} className="text-lg" /></Info><Info label="Mức tương ứng theo điểm"><RankPill k={bandOf(total, cfg)} /></Info></dl>
        <p className="mt-2 text-xs text-muted-foreground">Cách tính: 70 × ({cfg.weights[k].map((w, i) => (w > 0 ? `${fmt(w, 2)}% × ${fmt((nums[i] ?? 0) * 100, 0)}%` : null)).filter(Boolean).join(" + ")}) = {fmt(task, 2)}. Ví dụ đối chiếu: {RANK[bandOf(total, cfg)].name} chỉ là mức tham chiếu theo điểm.</p>
      </Panel></> : <Panel title="Hệ số quy đổi theo mức độ phức tạp" desc="Chỉnh sửa tại Danh mục › Mức độ phức tạp và Danh mục nhiệm vụ"><div className="flex flex-wrap gap-2">{cfg.complexity.map((c) => <div key={c.level} className="rounded-md border px-3 py-2 text-center"><p className="text-xs text-muted-foreground">{c.name}</p><p className="text-xl font-semibold">{c.weight}</p></div>)}</div></Panel>}
  </div>;
}

function NotifyCfg() {
  const db = useDb(); const ok = can(db, "config");
  return <Panel title="Các loại thông báo tự động" desc="Tắt một loại thông báo thì hệ thống không tạo thông báo loại đó nữa"><div className="grid gap-2 md:grid-cols-2">{Object.entries(db.config.notifyTypes).map(([t, on]) => <label key={t} className="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm"><span>{t}</span><Switch checked={on} disabled={!ok} aria-label={t} onCheckedChange={(c) => { update((d) => { d.config.notifyTypes[t] = c; audit(d, "Cấu hình thông báo", `${t}: ${c ? "bật" : "tắt"}`); }); toast.success(`${c ? "Đã bật" : "Đã tắt"} thông báo “${t}”`); }} /></label>)}</div></Panel>;
}
function AuditLog() {
  const db = useDb(); const [role, setRole] = useState("all");
  const rows = db.audit.filter((a) => role === "all" || a.role === role);
  return <Panel title={`Nhật ký thao tác (${rows.length})`} desc="Ghi nhận mọi thao tác nghiệp vụ và cấu hình" actions={<Sel value={role} onChange={setRole} className="w-56" options={[{ v: "all", l: "Vai trò: Tất cả" }, ...ROLES.map((r) => ({ v: r.key, l: r.name }))]} />}>
    <DataTable<Audit> rows={rows} rowKey={(a) => a.id} pageSize={25} doc={{ org: "Sở Y tế", title: "Nhật ký hệ thống" }} empty="Chưa có nhật ký" cols={[{ key: "t", header: "Thời gian", value: (a) => a.t, cell: (a) => <span className="whitespace-nowrap">{fmtDate(a.t)}</span> }, { key: "b", header: "Người thực hiện", value: (a) => a.by, cell: (a) => <span className="font-medium">{a.by}</span> }, { key: "r", header: "Vai trò", value: (a) => roleName(a.role) }, { key: "a", header: "Thao tác", value: (a) => a.action }, { key: "g", header: "Đối tượng", value: (a) => a.target }]} /></Panel>;
}
function Integrations() {
  const db = useDb(); const ok = can(db, "config");
  const IS: Record<string, [string, string]> = { chua_ket_noi: ["Chưa kết nối", ""], da_ket_noi: ["Đã kết nối (mô phỏng)", "bg-primary/10 text-primary border-primary/20"], loi: ["Lỗi kết nối", "bg-destructive/10 text-destructive border-destructive/20"] };
  return <div className="space-y-4"><DemoNote>Các kết nối dưới đây là mô phỏng. Kiến trúc dữ liệu tập trung cho phép thay lớp dữ liệu giả lập bằng API hoặc cơ sở dữ liệu thật ở giai đoạn sau. Không đồng bộ thông tin bệnh án hay dữ liệu cá nhân của người bệnh.</DemoNote>
    <div className="grid gap-4 md:grid-cols-2">{db.config.integrations.map((it) => <Panel key={it.id} title={it.name} desc={it.desc} actions={<Pill cls={IS[it.status]?.[1] || undefined}>{IS[it.status]?.[0]}</Pill>}>
      <p className="mb-3 text-xs text-muted-foreground">Đồng bộ gần nhất: {it.last ? fmtDate(it.last) : "chưa thực hiện"}</p>
      <div className="flex gap-2"><Button size="sm" variant="outline" disabled={!ok} onClick={() => toast.promise(new Promise<void>((res) => setTimeout(res, 900)).then(() => update((d) => { const x = d.config.integrations.find((y) => y.id === it.id); if (x) { x.status = "da_ket_noi"; x.last = nowStamp(); } audit(d, "Kiểm tra kết nối tích hợp", it.name); })), { loading: "Đang kiểm tra kết nối...", success: "Kết nối mô phỏng thành công", error: "Không kết nối được" })}><PlugZap />Kiểm tra kết nối</Button>
        <Button size="sm" variant="outline" disabled={!ok || it.status !== "da_ket_noi"} onClick={() => { update((d) => { const x = d.config.integrations.find((y) => y.id === it.id); if (x) x.status = "chua_ket_noi"; audit(d, "Ngắt kết nối tích hợp", it.name); }); toast.info("Đã ngắt kết nối"); }}>Ngắt kết nối</Button></div></Panel>)}</div>
    <Panel title="Dữ liệu trình diễn"><p className="mb-3 text-sm text-muted-foreground">Dữ liệu được lưu trong trình duyệt và giữ nguyên sau khi tải lại trang. {db.staff.length} cán bộ · {db.units.length} đơn vị · {db.assignments.length} lượt giao nhiệm vụ · {db.evals.length} phiếu đánh giá.</p><Button size="sm" variant="outline" onClick={() => askConfirm({ title: "Khôi phục dữ liệu demo ban đầu?", desc: "Toàn bộ thay đổi trong bản trình diễn sẽ bị xóa.", danger: true, okText: "Khôi phục", onOk: () => { resetDemo(); toast.success("Đã khôi phục dữ liệu demo ban đầu"); } })}><RotateCcw />Khôi phục dữ liệu demo</Button></Panel></div>;
}

export const ADMIN: Record<string, ComponentType> = {
  "/quan-tri/tai-khoan": Accounts, "/quan-tri/phan-quyen": Perms, "/quan-tri/quy-che": Regs, "/quan-tri/cong-thuc": () => <Weights sim />, "/quan-tri/trong-so": () => <Weights sim={false} />,
  "/quan-tri/quy-trinh": () => <WorkflowScreen editable />, "/quan-tri/thong-bao": NotifyCfg, "/quan-tri/nhat-ky": AuditLog, "/quan-tri/tich-hop": Integrations,
};
