import { EvidenceInput, EvidenceLink } from "../Evidence";
import { useEffect, useMemo, useState, type ComponentType } from "react";
import { Bar as RBar, BarChart, CartesianGrid, Cell, Legend, Tooltip, XAxis, YAxis } from "recharts";
import { BellRing, CheckCircle2, FileText, Gavel, Lock, Megaphone, Play, Plus, Printer, Save, Send, Sigma, Square, Users, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { audit, notify, update, useDb, useIx, useMe } from "@/lib/kpi/store";
import { askConfirm, openStaff } from "@/lib/kpi/ui";
import { E_STATUS, O_STATUS, RANK, RANK_KEYS, R_STATUS, can, decreeName, scopeStaff, unitName } from "@/lib/kpi/roles";
import { DEMO_TODAY, avg, fmt, fmtDate, sum, uid } from "@/lib/kpi/format";
import { bandOf, capRate, orgExcellentCap, orgScore, periodScore } from "@/lib/kpi/calc";
import { ALL_MONTHS, EVAL_ORDER, worse, autoPropose, capStats, conditions, decideRank, lockMonth, monthLocked, monthName, publishRanks, remind, submitRanks, synthesize, workMonth, yearAvg } from "@/lib/kpi/actions";
import { titleName } from "@/lib/kpi/docs";
import { pdfDoc, printDoc, type DocSpec } from "@/lib/kpi/export";
import type { Meeting, OrgEval, Petition, RankKey, Staff, YearRank } from "@/lib/kpi/types";
import { AX, Chart, LG, TT } from "../charts";
import { DataTable, type Col } from "../DataTable";
import { Bar, DemoNote, Empty, Field, Info, Panel, Pill, RankPill, ScoreText, Sel, StatusPill } from "../common";

const RANK_OPTS = RANK_KEYS.map((k) => ({ v: k, l: RANK[k].name }));

function EvalProgress() {
  const db = useDb(); const ix = useIx(); const meS = useMe();
  const m = workMonth(db);
  const rows = useMemo(() => {
    const map = new Map<string, Staff[]>();
    for (const s of scopeStaff(db)) map.set(s.unitId, [...(map.get(s.unitId) ?? []), s]);
    return [...map.entries()].map(([unitId, list]) => {
      const c = Object.fromEntries(EVAL_ORDER.map((k) => [k, 0])) as Record<string, number>;
      for (const s of list) { const st = ix.evals.get(`${s.id}-${m}`)?.status ?? "chua"; c[st] = (c[st] ?? 0) + 1; }
      const done = (c["da_dg"] ?? 0) + (c["da_th"] ?? 0) + (c["khoa"] ?? 0);
      return { unitId, list, c, done, p: (done / list.length) * 100, late: list.filter((s) => ["chua", "nhap", "tra_lai"].includes(ix.evals.get(`${s.id}-${m}`)?.status ?? "chua")) };
    }).sort((a, b) => a.p - b.p);
  }, [db, ix, m]);
  return (
    <Panel title={`Tiến độ quy trình đánh giá – ${monthName(m)}`} desc="Sắp xếp từ đơn vị chậm nhất; nhắc việc gửi thông báo tới cán bộ chưa hoàn thành tự đánh giá">
      <DataTable rows={rows} rowKey={(r) => r.unitId} doc={{ org: unitName(db, meS.orgId), title: "Tiến độ thực hiện quy trình đánh giá", subtitle: monthName(m) }} pageSize={30} cols={[
        { key: "u", header: "Phòng, khoa, bộ phận", value: (r) => unitName(db, r.unitId), sticky: true, cell: (r) => <span className="whitespace-nowrap font-medium">{unitName(db, r.unitId)}</span> },
        { key: "o", header: "Đơn vị", value: (r) => db.units.find((u) => u.id === db.units.find((x) => x.id === r.unitId)?.orgId)?.short ?? "" }, { key: "n", header: "Số cán bộ", value: (r) => r.list.length, align: "right" },
        ...EVAL_ORDER.map((k): Col<(typeof rows)[number]> => ({ key: k, header: E_STATUS[k]?.name ?? k, value: (r) => r.c[k] ?? 0, align: "right" })),
        { key: "p", header: "Hoàn thành đánh giá", value: (r) => Math.round(r.p), cell: (r) => <div className="flex w-36 items-center gap-2"><Bar value={r.p} tone={r.p < 50 ? "bg-destructive" : r.p < 90 ? "bg-warning" : "bg-primary"} /><span className="w-9 text-right tabular-nums">{Math.round(r.p)}%</span></div> },
        { key: "a", header: "Thao tác", value: () => "", noSort: true, noExport: true, cell: (r) => <Button size="sm" variant="outline" className="h-6" disabled={!r.late.length || monthLocked(db, m)} onClick={() => remind(r.late.map((s) => s.id), "Nhắc hoàn thành tự đánh giá", `Đề nghị hoàn thành phiếu tự đánh giá ${monthName(m)}.`, "/cong-viec/tu-danh-gia")}><BellRing />Nhắc {r.late.length}</Button> }]} />
    </Panel>
  );
}

interface MRow { s: Staff; mo: (number | null)[]; q: (number | null)[]; h1: number | null; h2: number | null; y: number | null; n: number; miss: number; band: RankKey | null; rank: YearRank | undefined; cond: ReturnType<typeof conditions>; st: string }
function Matrix({ mode }: { mode: "ky" | "nam" }) {
  const db = useDb(); const ix = useIx(); const meS = useMe();
  const m = workMonth(db); const locked = monthLocked(db, m);
  const [f, setF] = useState({ org: "all", grp: "all", kind: "all", band: "all", st: "all", cond: "all" });
  const [miss, setMiss] = useState(false);
  const rows = useMemo<MRow[]>(() => db.staff.map((s) => {
    const mo = ALL_MONTHS.map((k) => { const x = ix.metrics.get(`${s.id}-${k}`); return x?.has && !x.provisional ? x.total : null; });
    const mean = (ms: number[]) => periodScore(ix, s.id, ms).total;
    const y = mean(ALL_MONTHS);
    return { s, mo, q: [1, 2, 3, 4].map((k) => mean([k * 3 - 2, k * 3 - 1, k * 3])), h1: mean([1, 2, 3, 4, 5, 6]), h2: mean([7, 8, 9, 10, 11, 12]), y, n: mo.filter((v) => v != null).length, miss: mo.filter((v, i) => v == null && ix.metrics.get(`${s.id}-${i + 1}`)?.has).length, band: y == null ? null : bandOf(y, db.config), rank: db.ranks.find((r) => r.staffId === s.id), cond: conditions(db, s, ix), st: ix.evals.get(`${s.id}-${m}`)?.status ?? "chua" };
  }).filter((r) => (f.org === "all" || r.s.orgId === f.org) && (f.grp === "all" || r.s.taskGroup === f.grp) && (f.kind === "all" || r.s.kind === f.kind) && (f.band === "all" || r.band === f.band) && (f.st === "all" || (mode === "ky" ? r.st === f.st : r.rank?.status === f.st)) && (f.cond === "all" || (f.cond === "ok" ? r.cond.notes.length === 0 : r.cond.notes.length > 0))), [db, ix, f, m, mode]);
  const missing = rows.filter((r) => !["da_dg", "da_th", "khoa"].includes(r.st));
  const sc = (v: number | null) => (v == null ? <span className="text-muted-foreground">–</span> : <ScoreText v={v} className="font-medium" />);
  const cols: Col<MRow>[] = [
    { key: "name", header: "Họ và tên", value: (r) => r.s.name, sticky: true, cell: (r) => <button type="button" className="cursor-pointer whitespace-nowrap font-medium text-info hover:underline" onClick={() => openStaff(r.s.id)}>{r.s.name}</button> },
    { key: "title", header: "Chức danh", value: (r) => titleName(db, r.s), className: "whitespace-nowrap" }, { key: "unit", header: "Đơn vị", value: (r) => `${unitName(db, r.s.unitId)}`, className: "whitespace-nowrap" },
    ...ALL_MONTHS.map((k): Col<MRow> => ({ key: `m${k}`, header: `T${k}`, value: (r) => r.mo[k - 1] ?? null, align: "right", cell: (r) => sc(r.mo[k - 1] ?? null), hide: mode === "nam" && k < 7 })),
    ...[0, 1, 2, 3].map((k): Col<MRow> => ({ key: `q${k}`, header: `Quý ${["I", "II", "III", "IV"][k]}`, value: (r) => r.q[k] ?? null, align: "right", cell: (r) => sc(r.q[k] ?? null) })),
    { key: "h1", header: "TB 6 tháng đầu", value: (r) => r.h1, align: "right", cell: (r) => sc(r.h1) }, { key: "h2", header: "TB 6 tháng cuối", value: (r) => r.h2, align: "right", cell: (r) => sc(r.h2), hide: mode === "ky" },
    { key: "y", header: "TB năm", value: (r) => r.y, align: "right", cell: (r) => <ScoreText v={r.y} d={2} /> }, { key: "n", header: "Số kỳ đã đánh giá", value: (r) => r.n, align: "right" }, { key: "miss", header: "Số kỳ còn thiếu", value: (r) => r.miss, align: "right", cell: (r) => <span className={r.miss ? "font-semibold text-destructive" : ""}>{r.miss}</span> },
    { key: "band", header: "Mức tương ứng theo điểm", value: (r) => (r.band ? RANK[r.band].short : ""), cell: (r) => <RankPill k={r.band} /> },
    { key: "hr", header: "Mức đề xuất xếp loại", value: (r) => (r.rank?.pHr ? RANK[r.rank.pHr].short : ""), cell: (r) => <RankPill k={r.rank?.pHr} /> },
    { key: "cond", header: "Kiểm tra điều kiện", value: (r) => (r.cond.notes.length ? r.cond.notes.join("; ") : "Đủ điều kiện"), cell: (r) => (r.cond.notes.length ? <span title={r.cond.notes.join("\n")}><Pill cls={r.cond.ok ? "bg-warning/15 text-warning border-warning/30" : "bg-destructive/10 text-destructive border-destructive/20"}>{r.cond.ok ? "Cần lưu ý" : "Không đủ điều kiện"}</Pill></span> : <Pill cls="bg-primary/10 text-primary border-primary/20">Đủ điều kiện</Pill>) },
    { key: "st", header: "Trạng thái hồ sơ", value: (r) => (mode === "ky" ? E_STATUS[r.st]?.name ?? "" : R_STATUS[r.rank?.status ?? "cho_th"]?.name ?? ""), cell: (r) => (mode === "ky" ? <StatusPill map={E_STATUS} k={r.st} /> : <StatusPill map={R_STATUS} k={r.rank?.status ?? "cho_th"} />) },
  ];
  const needOrg = (fn: (org: string) => void) => () => (f.org === "all" ? toast.error("Chọn một đơn vị trong bộ lọc trước khi thực hiện thao tác này") : fn(f.org));
  const mkMeeting = (org: string) => { const list = db.staff.filter((s) => s.orgId === org); const head = list.find((s) => s.unitId === org && s.isHead) ?? list[0]!; update((d) => { d.meetings.unshift({ id: uid("h"), name: `Họp nhận xét, đánh giá năm 2026 – ${(d.units.find((u) => u.id === org)?.name ?? org)}`, unitId: org, time: "2026-12-28T08:30", place: "Phòng họp đơn vị", chairId: head.id, secretaryId: list[1]?.id ?? head.id, attendeeIds: list.filter((s) => s.isManager).map((s) => s.id), evaluateeIds: list.filter((s) => !s.isHead).map((s) => s.id), comments: "", party: "", docs: ["bang-tong-hop-diem-2026.xlsx"], eligible: list.filter((s) => s.isManager).length, votes: {}, status: "du_kien", minutes: "" }); audit(d, "Tạo danh sách họp", (d.units.find((u) => u.id === org)?.name ?? org)); notify(d, { type: "Lịch họp đánh giá", title: "Lịch họp nhận xét, đánh giá năm 2026", body: "08:30 ngày 28/12/2026.", roles: ["tv_hop", "cap_uy", "dung_dau"], link: "/to-chuc/hop-danh-gia" }); }); toast.success("Đã tạo danh sách họp – xem tại Họp nhận xét và đánh giá"); };
  return (
    <Panel title={mode === "ky" ? `Bảng tổng hợp theo cán bộ và kỳ – thao tác trên ${monthName(m)}` : "Tổng hợp kết quả năm 2026 và đề xuất xếp loại"} desc="Điểm quý, 6 tháng, năm là trung bình các tháng đã có kết quả – không cộng trùng tháng và quý" actions={mode === "ky" ? <>
      <Button size="sm" variant="outline" onClick={() => setMiss(true)}>Kiểm tra hồ sơ thiếu ({missing.length})</Button>
      <Button size="sm" variant="outline" disabled={locked || !can(db, "synthesize")} onClick={() => { const n = synthesize(m); toast.success(n ? `Đã tổng hợp ${n} hồ sơ đã được lãnh đạo đánh giá` : "Không có hồ sơ mới cần tổng hợp"); }}><Sigma />Tổng hợp tự động</Button>
      <Button size="sm" variant="outline" disabled={locked || !missing.length || !can(db, "synthesize")} onClick={() => remind(missing.map((r) => r.s.id), "Yêu cầu bổ sung hồ sơ đánh giá", `Đề nghị hoàn thành hồ sơ đánh giá ${monthName(m)}.`, "/cong-viec/tu-danh-gia")}><BellRing />Gửi yêu cầu bổ sung</Button>
      <Button size="sm" disabled={locked || !can(db, "synthesize")} onClick={() => askConfirm({ title: `Khóa kết quả ${monthName(m)}?`, desc: missing.length ? `Còn ${missing.length} hồ sơ chưa hoàn thành đánh giá sẽ không được chốt điểm. Sau khi khóa, chỉ thay đổi qua mở lại kỳ có lý do.` : "Điểm sẽ được chốt, không thay đổi khi sửa quy chế sau này.", okText: "Khóa kết quả", danger: true, onOk: () => { lockMonth(m); toast.success(`Đã khóa kết quả ${monthName(m)}`); } })}><Lock />{locked ? "Đã khóa" : "Khóa kết quả"}</Button></> : <>
      <Button size="sm" variant="outline" disabled={!can(db, "propose")} onClick={needOrg((org) => { autoPropose(org); toast.success("Đã đề xuất xếp loại theo điểm, điều kiện và hạn mức xuất sắc"); })}><Wand2 />Đề xuất xếp loại</Button>
      <Button size="sm" variant="outline" disabled={!can(db, "meeting")} onClick={needOrg(mkMeeting)}><Users />Tạo danh sách họp</Button>
      <Button size="sm" disabled={!can(db, "propose")} onClick={needOrg((org) => askConfirm({ title: "Trình cấp có thẩm quyền quyết định xếp loại?", desc: `Các hồ sơ đã đề xuất của ${unitName(db, org)} sẽ chuyển sang trạng thái chờ quyết định.`, onOk: () => { const n = submitRanks(org); n ? toast.success(`Đã trình ${n} hồ sơ`) : toast.error("Không có hồ sơ ở trạng thái đã đề xuất"); } }))}><Send />Trình cấp có thẩm quyền</Button></>}>
      <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-6">
        <Sel value={f.org} onChange={(v) => setF({ ...f, org: v })} options={[{ v: "all", l: "Đơn vị: Tất cả" }, ...db.units.filter((u) => u.id === u.orgId && u.id !== "tinh").map((u) => ({ v: u.id, l: u.name }))]} />
        <Sel value={f.grp} onChange={(v) => setF({ ...f, grp: v })} options={[{ v: "all", l: "Nhóm nhiệm vụ tương đồng: Tất cả" }, ...db.config.taskGroups.map((g) => ({ v: g.name, l: g.name }))]} />
        <Sel value={f.kind} onChange={(v) => setF({ ...f, kind: v })} options={[{ v: "all", l: "Đối tượng: Tất cả" }, { v: "cc", l: "Công chức" }, { v: "vc", l: "Viên chức" }]} />
        <Sel value={f.band} onChange={(v) => setF({ ...f, band: v })} options={[{ v: "all", l: "Khoảng điểm: Tất cả" }, ...RANK_KEYS.map((k) => ({ v: k, l: RANK[k].short }))]} />
        <Sel value={f.st} onChange={(v) => setF({ ...f, st: v })} options={[{ v: "all", l: "Trạng thái: Tất cả" }, ...Object.keys(mode === "ky" ? E_STATUS : R_STATUS).map((k) => ({ v: k, l: (mode === "ky" ? E_STATUS : R_STATUS)[k]?.name ?? k }))]} />
        <Sel value={f.cond} onChange={(v) => setF({ ...f, cond: v })} options={[{ v: "all", l: "Điều kiện pháp lý: Tất cả" }, { v: "ok", l: "Đủ điều kiện" }, { v: "note", l: "Có lưu ý / không đủ" }]} />
      </div>
      <DataTable rows={rows} cols={cols} rowKey={(r) => r.s.id} dense doc={{ org: "Sở Y tế", title: mode === "ky" ? "Bảng tổng hợp kết quả theo dõi, đánh giá" : "Bảng tổng hợp kết quả năm và đề xuất xếp loại", subtitle: `Năm 2026${f.org !== "all" ? ` – ${unitName(db, f.org)}` : ""}`, signs: ["Người lập biểu", "Trưởng phòng Tổ chức cán bộ", "Thủ trưởng đơn vị"] }} />
      <Dialog open={miss} onOpenChange={setMiss}><DialogContent className="max-w-3xl"><DialogHeader><DialogTitle>Hồ sơ chưa hoàn thành đánh giá – {monthName(m)}</DialogTitle><DialogDescription>{missing.length} hồ sơ chưa tới bước lãnh đạo đã đánh giá</DialogDescription></DialogHeader>
        <DataTable rows={missing} rowKey={(r) => r.s.id} pageSize={10} maxHeight="50vh" dense doc={{ org: "Sở Y tế", title: "Danh sách hồ sơ đánh giá còn thiếu", subtitle: monthName(m) }} cols={[cols[0]!, cols[1]!, cols[2]!, { key: "st", header: "Đang ở bước", value: (r) => E_STATUS[r.st]?.name ?? "", cell: (r) => <StatusPill map={E_STATUS} k={r.st} /> }]} /></DialogContent></Dialog>
    </Panel>
  );
}

const OG = { "335": ["Chấp hành chủ trương, chính sách; xây dựng và thực hiện kế hoạch phát triển", "Quản lý, sử dụng công chức; môi trường làm việc; kỷ luật, kỷ cương", "Cải cách hành chính, chuyển đổi số; cải tiến quy trình nội bộ"], "233": ["Chấp hành chủ trương, chính sách; xây dựng và thực hiện kế hoạch phát triển đơn vị", "Quản lý tổ chức bộ máy, viên chức theo vị trí việc làm; môi trường làm việc", "Cải cách hành chính, chuyển đổi số; khắc phục tồn tại, hạn chế"] };
const OT: Record<"335" | "233", [string, number][]> = {
  "335": [["Thể chế hóa chủ trương, chính sách thành kế hoạch, đề án, văn bản", 10], ["Tỷ lệ hoàn thành nhiệm vụ chương trình, kế hoạch năm và phát sinh", 15], ["Kết quả quản lý, điều hành; không để xảy ra sai phạm", 10], ["Phối hợp, điều phối liên ngành", 5], ["Chuyển đổi số, đơn giản hóa thủ tục hành chính", 10], ["Khoa học – công nghệ, đổi mới sáng tạo", 5], ["Giải quyết hồ sơ, thủ tục hành chính", 10], ["Giải quyết đơn thư, khiếu nại, phản ánh, kiến nghị", 5]],
  "233": [["Kết quả thực hiện chức năng, nhiệm vụ được giao", 25], ["Chất lượng sản phẩm, dịch vụ", 25], ["Hiệu quả sử dụng nguồn lực", 10], ["Đổi mới và phát triển", 10]],
};
function OrgEvalScreen() {
  const db = useDb(); const meS = useMe();
  const [cur, setCur] = useState<string | null>(null);
  const [g, setG] = useState<string[]>([]); const [t, setT] = useState<string[]>([]); const [fin, setFin] = useState<string>("tot");
  const mine = ["tccb", "tham_quyen", "giam_sat"].includes(db.ui.role) ? db.orgEvals : db.orgEvals.filter((o) => db.units.find((u) => u.id === o.unitId)?.orgId === meS.orgId);
  const o = db.orgEvals.find((x) => x.unitId === cur); const u = db.units.find((x) => x.id === cur);
  useEffect(() => { if (o) { setG(o.general.map(String)); setT(o.task.map(String)); setFin(o.final ?? o.proposed ?? "tot"); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [cur]);
  const tot = (x: OrgEval) => orgScore(x.general, x.task).total;
  const kids = u ? db.orgEvals.filter((x) => db.units.find((y) => y.id === x.unitId)?.parentId === u.id) : [];
  const sibs = u ? db.orgEvals.filter((x) => { const y = db.units.find((z) => z.id === x.unitId); return y?.parentId === u.parentId && y?.type === u.type; }) : [];
  const editable = !!o && o.status === "tu_dg" && can(db, "org_eval");
  const maxT = u ? OT[u.decree] : [];
  const save = (send: boolean) => {
    if (!o || !u) return;
    const gn = g.map(Number), tn = t.map(Number);
    if (gn.some((v) => Number.isNaN(v) || v < 0 || v > 10) || tn.some((v, i) => Number.isNaN(v) || v < 0 || v > (maxT[i]?.[1] ?? 0))) return void toast.error("Điểm phải trong giới hạn từ 0 đến điểm tối đa của tiêu chí");
    if (send && kids.some((k) => k.status === "tu_dg" || k.status === "cho_xx")) return void toast.error("Phải hoàn tất đánh giá các đơn vị cấu thành / trực thuộc trước khi gửi đánh giá đơn vị");
    update((d) => { const x = d.orgEvals.find((y) => y.unitId === o.unitId); if (!x) return; x.general = gn; x.task = tn; x.proposed = bandOf(sum(gn) + sum(tn), d.config); if (send) { x.status = "cho_xx"; notify(d, { type: "Có yêu cầu tổng hợp", title: "Tổ chức gửi kết quả tự đánh giá", body: `${u.name} đề nghị xem xét, công nhận mức xếp loại năm 2026.`, roles: ["tham_quyen"], link: "/to-chuc/danh-gia-to-chuc" }); } audit(d, send ? "Gửi tự đánh giá tổ chức" : "Lưu tự đánh giá tổ chức", u.name); });
    toast.success(send ? "Đã gửi cấp trên có thẩm quyền xem xét" : "Đã lưu kết quả tự đánh giá");
  };
  const recognize = () => {
    if (!o || !u) return;
    const good = sibs.filter((x) => { const r = x.unitId === o.unitId ? (fin as RankKey) : x.final ?? x.proposed; return r === "xs" || r === "tot"; }).length;
    const nx = sibs.filter((x) => (x.unitId === o.unitId ? fin : x.final) === "xs").length;
    const cap = orgExcellentCap(good, sibs.length, u.decree, capRate(db.config, "335", o.special, null));
    if (fin === "xs" && nx > Math.max(cap, 0)) return void toast.error(`Vượt hạn mức xếp loại xuất sắc của tổ chức cùng cấp (tối đa ${cap}${u.decree === "233" && sibs.length < 5 ? " – dưới 05 đơn vị trực thuộc" : ""})`);
    update((d) => { const x = d.orgEvals.find((y) => y.unitId === o.unitId); if (!x) return; x.final = fin as RankKey; x.status = "da_cn"; audit(d, "Công nhận xếp loại tổ chức", `${u.name} – ${RANK[fin as RankKey].short}`); });
    toast.success("Đã công nhận kết quả xếp loại tổ chức");
  };
  const canRec = can(db, "org_recognize") || (db.ui.role === "dung_dau" && u?.type === "cau_thanh" && u.orgId === meS.orgId);
  return (
    <div className="space-y-4">
      <DemoNote>Điểm tổ chức chấm theo bộ tiêu chí riêng, không dùng điểm trung bình cá nhân. Điểm thành phần của từng tiêu chí là cấu hình minh họa do cấp có thẩm quyền đánh giá quy định. Đơn vị cấu thành được đánh giá trước đơn vị sự nghiệp; tổ chức được đánh giá trước khi hoàn tất xếp loại cá nhân cuối năm.</DemoNote>
      <Panel title="Đánh giá, xếp loại tổ chức năm 2026">
        <DataTable rows={mine} rowKey={(x) => x.unitId} onRowClick={(x) => setCur(x.unitId)} pageSize={30} doc={{ org: "Sở Y tế", title: "Kết quả đánh giá, xếp loại tổ chức", subtitle: "Năm 2026" }} cols={[
          { key: "n", header: "Tổ chức", value: (x) => unitName(db, x.unitId), sticky: true, cell: (x) => <span className="whitespace-nowrap font-medium text-info">{unitName(db, x.unitId)}</span> },
          { key: "p", header: "Trực thuộc", value: (x) => unitName(db, db.units.find((y) => y.id === x.unitId)?.parentId ?? "") }, { key: "d", header: "Văn bản áp dụng", value: (x) => decreeName(db.units.find((y) => y.id === x.unitId)?.decree ?? "335") },
          { key: "g", header: "Tiêu chí chung /30", value: (x) => sum(x.general), align: "right" }, { key: "t", header: "Kết quả nhiệm vụ /70", value: (x) => sum(x.task), align: "right" }, { key: "tot", header: "Tổng điểm", value: tot, align: "right", cell: (x) => <ScoreText v={tot(x)} d={2} /> },
          { key: "pr", header: "Mức đề xuất", value: (x) => (x.proposed ? RANK[x.proposed].short : ""), cell: (x) => <RankPill k={x.proposed} /> }, { key: "f", header: "Mức công nhận", value: (x) => (x.final ? RANK[x.final].short : ""), cell: (x) => <RankPill k={x.final} /> },
          { key: "s", header: "Trạng thái", value: (x) => O_STATUS[x.status]?.name ?? "", cell: (x) => <StatusPill map={O_STATUS} k={x.status} /> }]} />
      </Panel>
      <Sheet open={!!o} onOpenChange={(op) => !op && setCur(null)}><SheetContent className="w-full overflow-y-auto sm:max-w-3xl">{o && u ? <>
        <SheetHeader><SheetTitle>{u.name}</SheetTitle><SheetDescription>{decreeName(u.decree)} · Người đứng đầu: {db.staff.find((s) => s.id === u.headId)?.name ?? "—"} · <StatusPill map={O_STATUS} k={o.status} /></SheetDescription></SheetHeader>
        <div className="mt-4 space-y-4">
          {[{ title: `Kết quả tiêu chí chung (tối đa 30) – ${u.decree === "335" ? "Điều 6 NĐ 335" : "Điều 5 NĐ 233"}`, items: OG[u.decree].map((n) => [n, 10] as [string, number]), val: g, set: setG }, { title: `Kết quả thực hiện nhiệm vụ (tối đa 70) – ${u.decree === "335" ? "Điều 7 NĐ 335" : "Điều 6 NĐ 233"}`, items: maxT, val: t, set: setT }].map((blk) => (
            <div key={blk.title}><h3 className="mb-1 text-sm font-semibold">{blk.title}</h3><div className="overflow-auto rounded-md border"><table className="w-full text-xs"><tbody>{blk.items.map((it, i) => <tr key={it[0]} className="border-b last:border-0"><td className="px-2 py-1.5">{it[0]}</td><td className="w-20 px-2 py-1.5 text-right text-muted-foreground">tối đa {it[1]}</td><td className="w-24 px-2 py-1.5"><Input type="number" step={0.25} min={0} max={it[1]} disabled={!editable} aria-label={it[0]} value={blk.val[i] ?? ""} onChange={(e) => { const x = [...blk.val]; x[i] = e.target.value; blk.set(x); }} className="h-7 text-xs" /></td></tr>)}</tbody></table></div></div>))}
          <dl className="grid grid-cols-3 gap-3 rounded-md bg-muted p-3"><Info label="Tổng điểm"><ScoreText v={sum(g.map(Number)) + sum(t.map(Number))} d={2} /></Info><Info label="Mức đề xuất (theo điểm)"><RankPill k={bandOf(sum(g.map(Number)) + sum(t.map(Number)), db.config)} /></Info><Info label="Mức công nhận"><RankPill k={o.final} /></Info></dl>
          <div><h3 className="mb-1 text-sm font-semibold">Chỉ tiêu kế hoạch và sản phẩm đầu ra</h3><table className="w-full text-xs"><thead className="bg-secondary"><tr>{["Chỉ tiêu", "Kế hoạch", "Thực hiện", "Tỷ lệ"].map((h) => <th key={h} className="px-2 py-1.5 text-left">{h}</th>)}</tr></thead><tbody>{o.targets.map((x) => <tr key={x.name} className="border-t"><td className="px-2 py-1.5">{x.name}</td><td className="px-2 py-1.5">{fmt(x.plan)} {x.unit}</td><td className="px-2 py-1.5">{fmt(x.actual)} {x.unit}</td><td className="px-2 py-1.5">{fmt((x.actual / x.plan) * 100)}%</td></tr>)}</tbody></table></div>
          <div><h3 className="mb-1 text-sm font-semibold">Minh chứng</h3><div className="flex flex-wrap gap-1.5">{o.evidence.map((f) => <EvidenceLink key={f} file={f} />)}</div></div>
          {kids.length ? <div><h3 className="mb-1 text-sm font-semibold">Kết quả đánh giá đơn vị cấp dưới ({kids.length})</h3><ul className="grid gap-1 sm:grid-cols-2">{kids.map((k) => <li key={k.unitId} className="flex items-center justify-between rounded-md border px-2 py-1 text-xs"><button type="button" className="cursor-pointer text-info hover:underline" onClick={() => setCur(k.unitId)}>{unitName(db, k.unitId)}</button><span className="flex items-center gap-1"><ScoreText v={tot(k)} /><StatusPill map={O_STATUS} k={k.status} /></span></li>)}</ul></div> : null}
          <div><h3 className="mb-1 text-sm font-semibold">Kiểm tra điều kiện xếp loại</h3><ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground"><li>Tỷ lệ tổ chức xếp loại xuất sắc không quá {db.config.rateNormal}% (đặc biệt {db.config.rateSpecial}%) số tổ chức cùng cấp được xếp loại hoàn thành tốt.</li>{u.decree === "233" ? <li>Có {sibs.length} đơn vị cùng cấp{sibs.length < 5 ? " (dưới 05): tối đa 01 đơn vị được xếp loại xuất sắc" : ""}.</li> : null}<li>Mức xếp loại của người đứng đầu không cao hơn mức xếp loại của tổ chức.</li></ul>
            <label className="mt-2 flex items-center gap-2 text-xs"><Switch checked={o.special} disabled={!can(db, "org_recognize")} onCheckedChange={(c) => update((d) => { const x = d.orgEvals.find((y) => y.unitId === o.unitId); if (x) x.special = c; audit(d, "Thay đổi áp dụng tỷ lệ đặc biệt", u.name); })} />Tổ chức có thành tích xuất sắc, nổi trội – áp dụng tỷ lệ cá nhân xuất sắc tối đa {db.config.rateSpecial}% (cấp có thẩm quyền quyết định)</label></div>
          <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
            {o.status === "tu_dg" ? <><Button size="sm" variant="outline" disabled={!editable} onClick={() => save(false)}><Save />Lưu tự đánh giá</Button><Button size="sm" disabled={!editable} onClick={() => save(true)}><Send />Gửi cấp trên xem xét</Button></> : null}
            {o.status === "cho_xx" ? <><Sel value={fin} onChange={setFin} options={RANK_OPTS} className="w-60" disabled={!canRec} /><Button size="sm" disabled={!canRec} onClick={recognize}><CheckCircle2 />Công nhận kết quả</Button></> : null}
            {o.status === "da_cn" ? <Button size="sm" disabled={!canRec} onClick={() => { update((d) => { const x = d.orgEvals.find((y) => y.unitId === o.unitId); if (x) x.status = "da_cb"; audit(d, "Công bố xếp loại tổ chức", u.name); }); toast.success("Đã công bố kết quả xếp loại tổ chức"); }}><Megaphone />Công bố</Button> : null}
            {!editable && !canRec && o.status !== "da_cb" ? <span className="text-xs text-muted-foreground">Vai trò hiện tại chỉ xem ở bước này.</span> : null}
          </div>
        </div></> : null}</SheetContent></Sheet>
    </div>
  );
}

function ExcellentRate() {
  const db = useDb(); const ix = useIx();
  const rows = useMemo(() => capStats(db, ix).sort((a, b) => b.over - a.over || a.orgId.localeCompare(b.orgId)), [db, ix]);
  return (
    <div className="space-y-4">
      <DemoNote>Tỷ lệ “Hoàn thành xuất sắc nhiệm vụ” không vượt quá {db.config.rateNormal}% tổng số được xếp loại “Hoàn thành tốt nhiệm vụ” trong cùng cơ quan, đơn vị và từng nhóm có nhiệm vụ tương đồng; trường hợp tổ chức có thành tích nổi trội, cấp có thẩm quyền quyết định tỷ lệ cao hơn nhưng không quá {db.config.rateSpecial}%. Cách xác định mẫu số (số đạt mức hoàn thành tốt trở lên) là cấu hình cần cơ quan có thẩm quyền xác nhận.</DemoNote>
      <Panel title="Số đề xuất xuất sắc so với hạn mức theo đơn vị và nhóm nhiệm vụ tương đồng">
        <Chart h={280}><BarChart data={rows.filter((r) => r.nGood > 0).map((r) => ({ ...r, name: `${db.units.find((u) => u.id === r.orgId)?.short} · ${r.group.slice(0, 12)}` }))} margin={{ top: 8, right: 8, left: 24, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} /><XAxis dataKey="name" {...AX} interval={0} angle={-40} textAnchor="end" height={104} /><YAxis {...AX} allowDecimals={false} /><Tooltip {...TT} cursor={{ fill: "var(--accent)" }} /><Legend {...LG} />
          <RBar isAnimationActive={false} dataKey="cap" name="Hạn mức tối đa" fill="var(--chart-5)" maxBarSize={18} /><RBar isAnimationActive={false} dataKey="nXs" name="Đề xuất / quyết định xuất sắc" fill="var(--chart-1)" maxBarSize={18}>{rows.filter((r) => r.nGood > 0).map((r) => <Cell key={`${r.orgId}${r.group}`} fill={r.over > 0 ? "var(--chart-4)" : "var(--chart-1)"} />)}</RBar></BarChart></Chart>
      </Panel>
      <Panel title="Bảng kiểm soát tỷ lệ">
        <DataTable rows={rows} rowKey={(r) => `${r.orgId}|${r.group}`} pageSize={30} doc={{ org: "Sở Y tế", title: "Bảng kiểm soát tỷ lệ xếp loại hoàn thành xuất sắc nhiệm vụ", subtitle: "Năm 2026" }} cols={[
          { key: "o", header: "Đơn vị", value: (r) => unitName(db, r.orgId), cell: (r) => <span className="font-medium">{unitName(db, r.orgId)}</span> }, { key: "g", header: "Nhóm nhiệm vụ tương đồng", value: (r) => r.group }, { key: "n", header: "Số nhân sự", value: (r) => r.n, align: "right" },
          { key: "good", header: "Đạt mức hoàn thành tốt trở lên", value: (r) => r.nGood, align: "right" }, { key: "rate", header: "Tỷ lệ áp dụng", value: (r) => r.rate, align: "right", cell: (r) => `${r.rate}%${r.special ? " (đặc biệt)" : ""}` }, { key: "cap", header: "Hạn mức xuất sắc", value: (r) => r.cap, align: "right" },
          { key: "xs", header: "Đang đề xuất xuất sắc", value: (r) => r.nXs, align: "right" }, { key: "pct", header: "Tỷ lệ thực tế", value: (r) => (r.nGood ? Math.round((r.nXs / r.nGood) * 1000) / 10 : 0), align: "right", cell: (r) => `${r.nGood ? fmt((r.nXs / r.nGood) * 100) : 0}%` },
          { key: "st", header: "Kết quả kiểm tra", value: (r) => (r.over ? `Vượt ${r.over}` : "Trong hạn mức"), cell: (r) => (r.over ? <Pill cls="bg-destructive/10 text-destructive border-destructive/20">Vượt {r.over} trường hợp</Pill> : <Pill cls="bg-primary/10 text-primary border-primary/20">Trong hạn mức</Pill>) },
          { key: "a", header: "Thao tác", value: () => "", noSort: true, noExport: true, cell: (r) => <Button size="sm" variant="outline" className="h-6" disabled={!r.over || !can(db, "propose")} onClick={() => askConfirm({ title: "Đề xuất lại theo hạn mức?", desc: `Hệ thống giữ mức xuất sắc cho các cá nhân có điểm cao nhất trong hạn mức của ${unitName(db, r.orgId)}; các trường hợp còn lại đề xuất hoàn thành tốt (không áp dụng với hồ sơ đã quyết định).`, onOk: () => { autoPropose(r.orgId); toast.success("Đã đề xuất lại theo hạn mức"); } })}>Đề xuất lại</Button> }]} />
      </Panel>
    </div>
  );
}

function meetingDoc(db: ReturnType<typeof useDb>, mt: Meeting): DocSpec {
  const nm = (id: string) => db.staff.find((s) => s.id === id)?.name ?? "";
  return { org: unitName(db, mt.unitId), title: "Biên bản họp nhận xét, đánh giá, xếp loại chất lượng", subtitle: mt.name, meta: [["Thời gian", fmtDate(mt.time)], ["Địa điểm", mt.place], ["Chủ trì", nm(mt.chairId)], ["Thư ký", nm(mt.secretaryId)], ["Số người có quyền biểu quyết", String(mt.eligible)], ["Số thành viên tham dự", String(mt.attendeeIds.length)]],
    sections: [{ heading: "I. Nội dung nhận xét", text: [mt.comments || "(Chưa ghi nhận)"] }, { heading: "II. Ý kiến cấp ủy", text: [mt.party || "(Không áp dụng / chưa có)"] },
      { heading: "III. Kết quả biểu quyết (nếu quy chế có quy định)", table: { head: ["TT", "Họ và tên", "Xuất sắc", "Hoàn thành tốt", "Hoàn thành", "Không hoàn thành", "Không hợp lệ", "Mức được đề xuất"], body: mt.evaluateeIds.map((id, i) => { const v = mt.votes[id]; const w = v ? RANK_KEYS.reduce((a, k) => (v[k] > v[a] ? k : a), "xs" as RankKey) : null; return [i + 1, nm(id), v?.xs ?? 0, v?.tot ?? 0, v?.ht ?? 0, v?.kht ?? 0, v?.invalid ?? 0, v && w ? RANK[w].short : ""]; }) }, text: ["Kết quả biểu quyết là căn cứ tham khảo, không thay thế quyết định xếp loại của cấp có thẩm quyền."] }], signs: ["Thư ký", "Chủ trì"] };
}
function Meetings() {
  const db = useDb(); const meS = useMe();
  const [cur, setCur] = useState<string | null>(null); const [add, setAdd] = useState(false);
  const [v, setV] = useState({ name: "", unit: meS.orgId, time: "2026-12-28T08:30", place: "" }); const [err, setErr] = useState("");
  const mt = db.meetings.find((x) => x.id === cur);
  const nm = (id: string) => db.staff.find((s) => s.id === id)?.name ?? "";
  const ok = can(db, "meeting");
  const patch = (fn: (x: Meeting) => void) => update((d) => { const x = d.meetings.find((y) => y.id === cur); if (x) fn(x as Meeting); });
  const create = () => {
    if (v.name.trim().length < 8) return setErr("Tên cuộc họp tối thiểu 8 ký tự"); if (!v.place.trim()) return setErr("Nhập địa điểm họp");
    const list = db.staff.filter((s) => s.orgId === v.unit || s.unitId === v.unit); const head = list.find((s) => s.isHead) ?? list[0]; if (!head) return setErr("Đơn vị không có nhân sự");
    update((d) => { d.meetings.unshift({ id: uid("h"), name: v.name.trim(), unitId: v.unit, time: v.time, place: v.place.trim(), chairId: head.id, secretaryId: list[1]?.id ?? head.id, attendeeIds: list.filter((s) => s.isManager).map((s) => s.id), evaluateeIds: list.filter((s) => !s.isHead).map((s) => s.id), comments: "", party: "", docs: [], eligible: Math.max(1, list.filter((s) => s.isManager).length), votes: {}, status: "du_kien", minutes: "" }); audit(d, "Tạo cuộc họp đánh giá", v.name.trim()); notify(d, { type: "Lịch họp đánh giá", title: v.name.trim(), body: `${fmtDate(v.time)} tại ${v.place.trim()}`, roles: ["tv_hop", "cap_uy", "dung_dau"], link: "/to-chuc/hop-danh-gia" }); });
    toast.success("Đã tạo cuộc họp và gửi thông báo lịch họp"); setAdd(false); setErr("");
  };
  const MS: Record<string, { name: string; cls: string }> = { du_kien: { name: "Dự kiến", cls: "bg-muted text-muted-foreground border-border" }, dang_hop: { name: "Đang họp", cls: "bg-warning/15 text-warning border-warning/30" }, da_lap_bb: { name: "Đã lập biên bản", cls: "bg-info/10 text-info border-info/20" }, da_chuyen: { name: "Đã chuyển cấp có thẩm quyền", cls: "bg-primary/10 text-primary border-primary/20" } };
  return (
    <Panel title="Các phiên họp nhận xét, đánh giá" actions={<Button size="sm" disabled={!ok} onClick={() => setAdd(true)}><Plus />Tạo cuộc họp</Button>}>
      <DataTable rows={db.meetings} rowKey={(x) => x.id} onRowClick={(x) => setCur(x.id)} doc={{ org: "Sở Y tế", title: "Danh sách cuộc họp nhận xét, đánh giá", subtitle: "Năm 2026" }} cols={[
        { key: "n", header: "Tên cuộc họp", value: (x) => x.name, cell: (x) => <span className="font-medium text-info">{x.name}</span> }, { key: "u", header: "Đơn vị tổ chức", value: (x) => unitName(db, x.unitId) }, { key: "t", header: "Thời gian", value: (x) => x.time, cell: (x) => fmtDate(x.time) },
        { key: "p", header: "Địa điểm", value: (x) => x.place }, { key: "c", header: "Chủ trì", value: (x) => nm(x.chairId) }, { key: "e", header: "Số người được đánh giá", value: (x) => x.evaluateeIds.length, align: "right" },
        { key: "s", header: "Trạng thái", value: (x) => MS[x.status]?.name ?? "", cell: (x) => <StatusPill map={MS} k={x.status} /> }]} />
      <Sheet open={!!mt} onOpenChange={(o) => !o && setCur(null)}><SheetContent className="w-full overflow-y-auto sm:max-w-3xl">{mt ? <>
        <SheetHeader><SheetTitle>{mt.name}</SheetTitle><SheetDescription>{unitName(db, mt.unitId)} · Kỳ xếp loại năm 2026</SheetDescription></SheetHeader>
        <div className="mt-4 space-y-4">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3"><Info label="Thời gian">{fmtDate(mt.time)}</Info><Info label="Địa điểm">{mt.place}</Info><Info label="Trạng thái"><StatusPill map={MS} k={mt.status} /></Info><Info label="Chủ trì">{nm(mt.chairId)}</Info><Info label="Thư ký">{nm(mt.secretaryId)}</Info><Info label="Biên bản">{mt.minutes || "Chưa lập"}</Info></dl>
          <div><h3 className="mb-1 text-sm font-semibold">Thành viên tham dự ({mt.attendeeIds.length})</h3><p className="text-xs text-muted-foreground">{mt.attendeeIds.map(nm).join(", ")}</p></div>
          <div><h3 className="mb-1 text-sm font-semibold">Danh sách cá nhân được đánh giá ({mt.evaluateeIds.length})</h3><div className="flex flex-wrap gap-1">{mt.evaluateeIds.map((id) => <button key={id} type="button" className="cursor-pointer" onClick={() => openStaff(id)}><Pill>{nm(id)}</Pill></button>)}</div></div>
          <Field label="Nội dung nhận xét"><Textarea rows={3} disabled={!ok || mt.status === "da_chuyen"} value={mt.comments} onChange={(e) => patch((x) => { x.comments = e.target.value; })} /></Field>
          <Field label="Ý kiến cấp ủy (nếu áp dụng)" hint="Áp dụng theo đối tượng và quy định của cấp ủy có thẩm quyền"><Textarea rows={2} disabled={!(ok || db.ui.role === "cap_uy") || mt.status === "da_chuyen"} value={mt.party} onChange={(e) => patch((x) => { x.party = e.target.value; })} /></Field>
          <div><h3 className="mb-1 text-sm font-semibold">Tài liệu cuộc họp</h3><div className="flex flex-wrap items-center gap-1.5">{mt.docs.map((f) => <EvidenceLink key={f} file={f} />)}{ok ? <EvidenceInput className="h-8 w-56 text-xs" onChange={(f) => patch((x) => { x.docs.push(f); })} /> : null}</div></div>
          <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
            <Button size="sm" variant="outline" disabled={!ok || mt.status !== "du_kien"} onClick={() => patch((x) => { x.status = "dang_hop"; })}><Play />Bắt đầu họp</Button>
            <Button size="sm" variant="outline" disabled={!ok || mt.status === "da_chuyen" || !mt.comments.trim()} onClick={() => { patch((x) => { x.status = "da_lap_bb"; x.minutes = `Biên bản số ${Math.floor(10 + (x.name.length % 80))}/BB ngày ${fmtDate(DEMO_TODAY)}`; }); update((d) => audit(d, "Lập biên bản họp", mt.name)); toast.success("Đã lập biên bản cuộc họp"); }}><Gavel />Lập biên bản</Button>
            <Button size="sm" variant="outline" onClick={() => toast.promise(pdfDoc(meetingDoc(db, mt), "bien-ban-hop-danh-gia"), { loading: "Đang tạo biên bản...", success: "Đã xuất biên bản (PDF)", error: "Lỗi tạo tệp" })}><FileText />Xuất biên bản</Button>
            <Button size="sm" variant="outline" onClick={() => printDoc(meetingDoc(db, mt))}><Printer />In</Button>
            <Button size="sm" disabled={!ok || mt.status !== "da_lap_bb"} onClick={() => { patch((x) => { x.status = "da_chuyen"; }); update((d) => { audit(d, "Chuyển biên bản họp tới cấp có thẩm quyền", mt.name); notify(d, { type: "Có yêu cầu tổng hợp", title: "Biên bản họp đánh giá đã chuyển", body: mt.name, roles: ["tham_quyen", "tccb"], link: "/to-chuc/phe-duyet" }); }); toast.success("Đã chuyển cấp có thẩm quyền"); }}><Send />Chuyển cấp có thẩm quyền</Button>
          </div>
        </div></> : null}</SheetContent></Sheet>
      <Dialog open={add} onOpenChange={setAdd}><DialogContent><DialogHeader><DialogTitle>Tạo cuộc họp nhận xét, đánh giá</DialogTitle><DialogDescription>Thành phần và danh sách được đánh giá lấy theo đơn vị tổ chức, có thể điều chỉnh sau.</DialogDescription></DialogHeader>
        <div className="space-y-3"><Field label="Tên cuộc họp" required><Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} maxLength={200} /></Field>
          <Field label="Đơn vị tổ chức"><Sel value={v.unit} onChange={(x) => setV({ ...v, unit: x })} className="h-9" options={db.units.filter((u) => u.id !== "tinh").map((u) => ({ v: u.id, l: u.name }))} /></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Thời gian"><Input type="datetime-local" value={v.time} onChange={(e) => setV({ ...v, time: e.target.value })} /></Field><Field label="Địa điểm" required><Input value={v.place} onChange={(e) => setV({ ...v, place: e.target.value })} /></Field></div>
          {err ? <p className="text-xs text-destructive">{err}</p> : null}</div>
        <DialogFooter><Button variant="outline" onClick={() => setAdd(false)}>Hủy</Button><Button onClick={create}>Tạo cuộc họp</Button></DialogFooter></DialogContent></Dialog>
    </Panel>
  );
}

function Voting() {
  const db = useDb();
  const [mid, setMid] = useState(db.meetings[0]?.id ?? ""); const [run, setRun] = useState(false);
  const mt = db.meetings.find((x) => x.id === mid);
  const ok = can(db, "meeting") && mt?.status !== "da_chuyen";
  useEffect(() => {
    if (!run || !mt) return;
    const t = setInterval(() => {
      let more = false;
      update((d) => { const x = d.meetings.find((y) => y.id === mid); if (!x) return; if (x.status === "du_kien") x.status = "dang_hop";
        for (const id of x.evaluateeIds) { const v = (x.votes[id] ??= { xs: 0, tot: 0, ht: 0, kht: 0, invalid: 0 }); const n = v.xs + v.tot + v.ht + v.kht + v.invalid; if (n >= x.eligible) continue; more = true; const p = d.ranks.find((r) => r.staffId === id)?.pHr ?? "tot"; const r = Math.random(); const k: keyof typeof v = r < 0.8 ? p : r < 0.93 ? (p === "xs" ? "tot" : p === "tot" ? "ht" : "tot") : r < 0.98 ? "tot" : "invalid"; v[k] += 1; } });
      if (!more) { setRun(false); toast.success("Phiên biểu quyết mô phỏng đã kết thúc"); }
    }, 450);
    return () => clearInterval(t);
  }, [run, mid, mt]);
  if (!mt) return <Panel><Empty title="Chưa có cuộc họp" desc="Tạo cuộc họp tại màn hình Họp nhận xét và đánh giá." /></Panel>;
  const nm = (id: string) => db.staff.find((s) => s.id === id)?.name ?? "";
  const tot = RANK_KEYS.map((k) => ({ name: RANK[k].short, value: sum(mt.evaluateeIds.map((id) => mt.votes[id]?.[k] ?? 0)), k }));
  const setVote = (id: string, k: "xs" | "tot" | "ht" | "kht" | "invalid", n: number) => update((d) => { const x = d.meetings.find((y) => y.id === mid); if (!x) return; const v = (x.votes[id] ??= { xs: 0, tot: 0, ht: 0, kht: 0, invalid: 0 }); v[k] = Math.max(0, n || 0); });
  const saveResult = () => {
    const badRow = mt.evaluateeIds.find((id) => { const v = mt.votes[id]; return v && v.xs + v.tot + v.ht + v.kht + v.invalid > mt.eligible; });
    if (badRow) return void toast.error(`Số phiếu của ${nm(badRow)} vượt số người có quyền biểu quyết (${mt.eligible})`);
    update((d) => { for (const id of mt.evaluateeIds) { const v = mt.votes[id]; if (!v || v.xs + v.tot + v.ht + v.kht === 0) continue; const w = RANK_KEYS.reduce((a, k) => (v[k] > v[a] ? k : a), "xs" as RankKey); const r = d.ranks.find((x) => x.staffId === id); if (r && r.status !== "da_qd" && r.status !== "da_cb") r.pGroup = w; } audit(d, "Lưu kết quả biểu quyết", mt.name); });
    toast.success("Đã lưu kết quả – cập nhật “mức tập thể đề xuất” trong hồ sơ xếp loại");
  };
  return (
    <div className="space-y-4">
      <DemoNote>Biểu quyết chỉ thực hiện khi quy chế của cơ quan, đơn vị có quy định; kết quả biểu quyết <b>không thay thế</b> quyết định xếp loại của cấp có thẩm quyền.</DemoNote>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Panel title="Phiếu biểu quyết theo từng cá nhân" actions={<>
          <Sel value={mid} onChange={(x) => { setRun(false); setMid(x); }} className="w-72" options={db.meetings.map((x) => ({ v: x.id, l: x.name }))} />
          <Button size="sm" variant="outline" disabled={!ok} onClick={() => setRun(!run)}>{run ? <><Square />Dừng</> : <><Play />Mô phỏng biểu quyết</>}</Button>
          <Button size="sm" variant="outline" disabled={!ok || run} onClick={() => askConfirm({ title: "Xóa toàn bộ phiếu của phiên này?", danger: true, onOk: () => update((d) => { const x = d.meetings.find((y) => y.id === mid); if (x) x.votes = {}; }) })}>Đặt lại</Button>
          <Button size="sm" disabled={!ok || run} onClick={saveResult}><Save />Lưu kết quả</Button></>}>
          <DataTable rows={mt.evaluateeIds} rowKey={(id) => id} pageSize={12} dense doc={{ org: unitName(db, mt.unitId), title: "Kết quả biểu quyết", subtitle: mt.name }} cols={[
            { key: "n", header: "Người được biểu quyết", value: (id) => nm(id), sticky: true, cell: (id) => <span className="whitespace-nowrap font-medium">{nm(id)}</span> },
            ...(["xs", "tot", "ht", "kht", "invalid"] as const).map((k): Col<string> => ({ key: k, header: k === "invalid" ? "Không hợp lệ" : RANK[k].short, value: (id) => mt.votes[id]?.[k] ?? 0, align: "right", cell: (id) => <Input type="number" min={0} max={mt.eligible} disabled={!ok || run} aria-label={`${k} ${nm(id)}`} value={mt.votes[id]?.[k] ?? 0} onChange={(e) => setVote(id, k, Number(e.target.value))} className="ml-auto h-6 w-14 px-1 text-right text-xs" /> })),
            { key: "v", header: "Hợp lệ", value: (id) => { const v = mt.votes[id]; return v ? v.xs + v.tot + v.ht + v.kht : 0; }, align: "right" },
            { key: "p", header: "Tỷ lệ mức cao nhất", value: (id) => { const v = mt.votes[id]; const n = v ? v.xs + v.tot + v.ht + v.kht : 0; return v && n ? Math.round((Math.max(v.xs, v.tot, v.ht, v.kht) / n) * 100) : 0; }, align: "right", cell: (id) => { const v = mt.votes[id]; const n = v ? v.xs + v.tot + v.ht + v.kht : 0; return v && n ? `${Math.round((Math.max(v.xs, v.tot, v.ht, v.kht) / n) * 100)}%` : "—"; } },
            { key: "r", header: "Kết quả đề xuất", value: (id) => { const v = mt.votes[id]; return v && v.xs + v.tot + v.ht + v.kht ? RANK[RANK_KEYS.reduce((a, k) => (v[k] > v[a] ? k : a), "xs" as RankKey)].short : ""; }, cell: (id) => { const v = mt.votes[id]; return v && v.xs + v.tot + v.ht + v.kht ? <RankPill k={RANK_KEYS.reduce((a, k) => (v[k] > v[a] ? k : a), "xs" as RankKey)} /> : "—"; } }]} />
        </Panel>
        <Panel title="Kết quả theo thời gian thực" className="self-start">
          <dl className="mb-3 grid grid-cols-2 gap-2"><Info label="Có quyền biểu quyết">{mt.eligible}</Info><Info label="Người được biểu quyết">{mt.evaluateeIds.length}</Info><Info label="Tổng phiếu hợp lệ">{sum(tot.map((x) => x.value))}</Info><Info label="Phiếu không hợp lệ">{sum(mt.evaluateeIds.map((id) => mt.votes[id]?.invalid ?? 0))}</Info></dl>
          <Chart h={200}><BarChart data={tot} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} /><XAxis dataKey="name" {...AX} interval={0} /><YAxis {...AX} allowDecimals={false} /><Tooltip {...TT} cursor={{ fill: "var(--accent)" }} /><RBar isAnimationActive={false} dataKey="value" name="Số phiếu" radius={[4, 4, 0, 0]}>{tot.map((x) => <Cell key={x.k} fill={RANK[x.k].color} />)}</RBar></BarChart></Chart>
        </Panel>
      </div>
    </div>
  );
}

interface RRow { s: Staff; r: YearRank; y: number | null; band: RankKey | null; cond: ReturnType<typeof conditions> }
function useRankRows(filter: (r: YearRank) => boolean): RRow[] {
  const db = useDb(); const ix = useIx();
  return useMemo(() => db.ranks.filter(filter).map((r) => { const s = db.staff.find((x) => x.id === r.staffId)!; const y = yearAvg(ix, s.id); return { s, r, y, band: y == null ? null : bandOf(y, db.config), cond: conditions(db, s, ix) }; }), // eslint-disable-next-line react-hooks/exhaustive-deps
    [db, ix]);
}
function rankCols(db: ReturnType<typeof useDb>): Col<RRow>[] {
  return [
    { key: "n", header: "Họ và tên", value: (x) => x.s.name, sticky: true, cell: (x) => <button type="button" className="cursor-pointer whitespace-nowrap font-medium text-info hover:underline" onClick={(e) => { e.stopPropagation(); openStaff(x.s.id); }}>{x.s.name}</button> },
    { key: "t", header: "Chức danh", value: (x) => titleName(db, x.s), className: "whitespace-nowrap" }, { key: "u", header: "Đơn vị", value: (x) => `${unitName(db, x.s.unitId)} – ${db.units.find((u) => u.id === x.s.orgId)?.short}`, className: "whitespace-nowrap" },
    { key: "y", header: "Điểm tổng hợp năm", value: (x) => x.y, align: "right", cell: (x) => <ScoreText v={x.y} d={2} /> }, { key: "b", header: "Mức tương ứng theo điểm", value: (x) => (x.band ? RANK[x.band].short : ""), cell: (x) => <RankPill k={x.band} /> },
    { key: "ps", header: "Cá nhân tự đề xuất", value: (x) => (x.r.pSelf ? RANK[x.r.pSelf].short : ""), cell: (x) => <RankPill k={x.r.pSelf} /> }, { key: "pg", header: "Tập thể đề xuất", value: (x) => (x.r.pGroup ? RANK[x.r.pGroup].short : ""), cell: (x) => <RankPill k={x.r.pGroup} /> },
    { key: "ph", header: "Cơ quan tổng hợp đề xuất", value: (x) => (x.r.pHr ? RANK[x.r.pHr].short : ""), cell: (x) => <RankPill k={x.r.pHr} /> }, { key: "pa", header: "Ý kiến cấp ủy", value: (x) => x.r.party || "—" },
    { key: "c", header: "Điều kiện pháp lý", value: (x) => (x.cond.notes.length ? x.cond.notes.join("; ") : "Đủ điều kiện"), cell: (x) => (x.cond.notes.length ? <span title={x.cond.notes.join("\n")}><Pill cls={x.cond.ok ? "bg-warning/15 text-warning border-warning/30" : "bg-destructive/10 text-destructive border-destructive/20"}>{x.cond.ok ? "Cần lưu ý" : "Không đủ điều kiện"}</Pill></span> : <Pill cls="bg-primary/10 text-primary border-primary/20">Đủ điều kiện</Pill>) },
    { key: "f", header: "Mức xếp loại cuối cùng", value: (x) => (x.r.final ? RANK[x.r.final].short : ""), cell: (x) => <RankPill k={x.r.final} /> }, { key: "s", header: "Trạng thái", value: (x) => R_STATUS[x.r.status]?.name ?? "", cell: (x) => <StatusPill map={R_STATUS} k={x.r.status} /> },
  ];
}
function Approval() {
  const db = useDb(); const ix = useIx();
  const [st, setSt] = useState("cho_qd"); const [org, setOrg] = useState("all");
  const [cur, setCur] = useState<RRow | null>(null); const [v, setV] = useState({ final: "tot", note: "", reason: "" }); const [err, setErr] = useState("");
  const all = useRankRows(() => true);
  const rows = all.filter((x) => (st === "all" || x.r.status === st) && (org === "all" || x.s.orgId === org));
  const over = useMemo(() => capStats(db, ix).filter((c) => c.over > 0), [db, ix]);
  const ok = can(db, "decide");
  const isOver = (x: RRow) => over.some((c) => c.orgId === x.s.orgId && c.group === x.s.taskGroup);
  const save = () => {
    if (!cur) return;
    if (v.final !== cur.r.pHr && v.reason.trim().length < 5) return setErr("Mức quyết định khác mức đề xuất – bắt buộc nhập lý do");
    if (cur.cond.forced === "kht" && v.final !== "kht") return setErr("Trường hợp bị kỷ luật thuộc diện xếp loại không hoàn thành nhiệm vụ theo quy định");
    const res = decideRank([cur.s.id], v.final as RankKey, v.final !== cur.r.pHr ? v.reason.trim() : "", v.note.trim());
    if (!res.done) return setErr(res.skipped[0]?.reasons.join("; ") ?? "Không có thẩm quyền quyết định mức xếp loại");
    toast.success("Đã quyết định mức xếp loại"); setCur(null);
  };
  const decisionDoc = (): DocSpec => ({ org: "Sở Y tế", parent: "UBND tỉnh", title: "Danh sách kết quả xếp loại chất lượng năm 2026", subtitle: "(Kèm theo quyết định của cấp có thẩm quyền – bản mô phỏng)", sections: [{ table: { head: ["TT", "Họ và tên", "Chức danh", "Đơn vị", "Điểm năm", "Mức xếp loại", "Ghi chú"], body: all.filter((x) => x.r.final && (org === "all" || x.s.orgId === org)).map((x, i) => [i + 1, x.s.name, titleName(db, x.s), unitName(db, x.s.unitId), x.y, RANK[x.r.final!].name, x.r.reason]) } }], signs: ["Cơ quan tham mưu tổ chức cán bộ", "Cấp có thẩm quyền"] });
  return (
    <div className="space-y-4">
      {over.length ? <DemoNote><b>Cảnh báo tỷ lệ xuất sắc:</b> {over.map((c) => `${unitName(db, c.orgId)} – ${c.group}: đề xuất ${c.nXs}, hạn mức ${c.cap}`).join("; ")}. Các hồ sơ thuộc nhóm vượt hạn mức không được phê duyệt theo lô.</DemoNote> : null}
      <Panel title="Hồ sơ xếp loại chất lượng năm 2026" desc={ok ? "Chọn hồ sơ để quyết định; phê duyệt theo lô với hồ sơ đủ điều kiện" : "Vai trò hiện tại chỉ xem – quyền quyết định thuộc cấp có thẩm quyền xếp loại"} actions={<>
        <Sel value={org} onChange={setOrg} className="w-52" options={[{ v: "all", l: "Đơn vị: Tất cả" }, ...db.units.filter((u) => u.id === u.orgId && u.id !== "tinh").map((u) => ({ v: u.id, l: u.name }))]} />
        <Sel value={st} onChange={setSt} className="w-44" options={[{ v: "all", l: "Tất cả trạng thái" }, ...Object.keys(R_STATUS).map((k) => ({ v: k, l: R_STATUS[k]?.name ?? k }))]} />
        <Button size="sm" variant="outline" onClick={() => toast.promise(pdfDoc(decisionDoc(), "danh-sach-xep-loai-2026"), { loading: "Đang tạo quyết định...", success: "Đã tạo danh sách kèm quyết định (PDF)", error: "Lỗi tạo tệp" })}><FileText />Tạo quyết định</Button></>}>
        <DataTable rows={rows} rowKey={(x) => x.s.id} selectable doc={{ org: "Sở Y tế", title: "Hồ sơ trình quyết định xếp loại chất lượng", subtitle: "Năm 2026" }} empty="Không có hồ sơ ở trạng thái này"
          cols={[...rankCols(db), { key: "a", header: "Thao tác", value: () => "", noSort: true, noExport: true, cell: (x) => (x.r.status === "cho_qd" || x.r.status === "da_qd" ? <Button size="sm" className="h-6" disabled={!ok} onClick={() => { setCur(x); setV({ final: x.r.final ?? (x.r.pHr && x.y != null ? worse(x.r.pHr, bandOf(x.y)) : x.r.pHr ?? "tot"), note: x.r.note, reason: x.r.reason }); setErr(""); }}>Quyết định</Button> : null) }]}
          bulk={(sel, clear) => <Button size="sm" className="h-6" disabled={!ok} onClick={() => { const good = sel.filter((x) => x.r.status === "cho_qd" && x.cond.ok && x.r.pHr && !(x.r.pHr === "xs" && isOver(x))); if (!good.length) return void toast.error("Không có hồ sơ đủ điều kiện phê duyệt theo lô"); askConfirm({ title: `Phê duyệt theo lô ${good.length}/${sel.length} hồ sơ đủ điều kiện?`, desc: "Mức xếp loại lấy theo mức cơ quan tổng hợp đề xuất. Hồ sơ không đủ điều kiện hoặc thuộc nhóm vượt hạn mức xuất sắc phải quyết định từng trường hợp.", onOk: () => { const res = decideRank(good.map((x) => x.s.id), null, "", ""); if (res.done) toast.success(`Đã phê duyệt ${res.done} hồ sơ`); if (res.skipped.length) toast.error(`${res.skipped.length} hồ sơ không được phê duyệt: ${res.skipped[0]?.name} – ${res.skipped[0]?.reasons[0]}`); clear(); } }); }}>Phê duyệt theo lô</Button>} />
      </Panel>
      <Dialog open={cur != null} onOpenChange={(o) => !o && setCur(null)}><DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>Quyết định mức xếp loại</DialogTitle><DialogDescription>{cur?.s.name} · {cur ? titleName(db, cur.s) : ""} · {cur ? unitName(db, cur.s.unitId) : ""}</DialogDescription></DialogHeader>
        {cur ? <div className="space-y-3">
          <dl className="grid grid-cols-2 gap-3 rounded-md bg-muted p-3 sm:grid-cols-3"><Info label="Điểm tổng hợp năm"><ScoreText v={cur.y} d={2} /></Info><Info label="Mức tương ứng theo điểm"><RankPill k={cur.band} /></Info><Info label="Cá nhân tự đề xuất"><RankPill k={cur.r.pSelf} /></Info><Info label="Tập thể đề xuất"><RankPill k={cur.r.pGroup} /></Info><Info label="Cơ quan tổng hợp đề xuất"><RankPill k={cur.r.pHr} /></Info><Info label="Ý kiến cấp ủy">{cur.r.party || "—"}</Info></dl>
          <div className="text-xs"><b>Kiểm tra điều kiện pháp lý:</b>{cur.cond.notes.length ? <ul className="list-disc pl-5">{cur.cond.notes.map((n) => <li key={n}>{n}</li>)}</ul> : " Đủ điều kiện."}{isOver(cur) ? <p className="mt-1 text-destructive">Nhóm “{cur.s.taskGroup}” của {unitName(db, cur.s.orgId)} đang vượt hạn mức xếp loại xuất sắc.</p> : null}</div>
          <Field label="Mức xếp loại" required><Sel value={v.final} onChange={(x) => setV({ ...v, final: x })} options={RANK_OPTS} className="h-9" /></Field>
          <Field label="Lý do khi khác mức đề xuất" required={v.final !== cur.r.pHr} error={err}><Textarea rows={2} value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} maxLength={500} /></Field>
          <Field label="Nhận xét"><Textarea rows={2} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} maxLength={500} /></Field>
        </div> : null}
        <DialogFooter><Button variant="outline" onClick={() => setCur(null)}>Hủy</Button><Button onClick={save}><Gavel />Xác nhận quyết định</Button></DialogFooter></DialogContent></Dialog>
    </div>
  );
}

function Publish() {
  const db = useDb();
  const rows = useRankRows(() => true).filter((x) => x.r.status === "da_qd" || x.r.status === "da_cb");
  const ok = can(db, "publish");
  return (
    <Panel title="Công bố kết quả xếp loại chất lượng năm 2026" desc="Sau khi công bố, hồ sơ được khóa; mọi thay đổi phải qua quy trình đánh giá, xếp loại lại">
      <DataTable rows={rows} rowKey={(x) => x.s.id} selectable doc={{ org: "Sở Y tế", title: "Kết quả xếp loại chất lượng", subtitle: "Năm 2026", signs: ["Cơ quan tham mưu tổ chức cán bộ", "Thủ trưởng cơ quan"] }} empty="Chưa có hồ sơ đã quyết định"
        cols={[...rankCols(db).filter((c) => !["ps", "pg", "pa"].includes(c.key)), { key: "d", header: "Ngày quyết định", value: (x) => x.r.decidedAt, cell: (x) => fmtDate(x.r.decidedAt) }, { key: "l", header: "Khóa hồ sơ", value: (x) => (x.r.status === "da_cb" ? "Đã khóa" : "Chưa"), cell: (x) => (x.r.status === "da_cb" ? <span className="inline-flex items-center gap-1 text-muted-foreground"><Lock className="h-3 w-3" />Đã khóa</span> : "—") }]}
        bulk={(sel, clear) => <Button size="sm" className="h-6" disabled={!ok} onClick={() => { const list = sel.filter((x) => x.r.status === "da_qd"); if (!list.length) return void toast.error("Các hồ sơ đã chọn đều đã công bố"); askConfirm({ title: `Công bố kết quả của ${list.length} cá nhân?`, desc: "Hệ thống gửi thông báo đến từng cá nhân, cập nhật lịch sử xếp loại và khóa hồ sơ.", okText: "Công bố", onOk: () => { publishRanks(list.map((x) => x.s.id)); toast.success(`Đã công bố và gửi thông báo tới ${list.length} cá nhân`); clear(); } }); }}><Megaphone />Công bố</Button>} />
    </Panel>
  );
}

function Petitions() {
  const db = useDb(); const meS = useMe();
  const reply = can(db, "petition_reply");
  const [add, setAdd] = useState(false); const [text, setText] = useState(""); const [cur, setCur] = useState<Petition | null>(null); const [v, setV] = useState({ st: "da_ph", res: "" }); const [err, setErr] = useState("");
  const list = reply || db.ui.role === "giam_sat" ? db.petitions : db.petitions.filter((p) => p.staffId === meS.id);
  const PS: Record<string, { name: string; cls: string }> = { moi: { name: "Mới tiếp nhận", cls: "bg-warning/15 text-warning border-warning/30" }, dang_xl: { name: "Đang xem xét", cls: "bg-info/10 text-info border-info/20" }, da_ph: { name: "Đã phản hồi", cls: "bg-primary/10 text-primary border-primary/20" }, danh_gia_lai: { name: "Chuyển đánh giá lại", cls: "bg-chart-6/10 text-chart-6 border-chart-6/20" } };
  return (
    <Panel title="Kiến nghị về kết quả đánh giá, xếp loại" actions={!reply ? <Button size="sm" onClick={() => setAdd(true)}><Plus />Gửi kiến nghị</Button> : null}>
      <DataTable rows={list} rowKey={(p) => p.id} doc={{ org: "Sở Y tế", title: "Danh sách kiến nghị và phản hồi" }} empty="Chưa có kiến nghị" cols={[
        { key: "d", header: "Ngày gửi", value: (p) => p.date, cell: (p) => fmtDate(p.date) }, { key: "s", header: "Người kiến nghị", value: (p) => db.staff.find((s) => s.id === p.staffId)?.name ?? "", cell: (p) => <span className="font-medium">{db.staff.find((s) => s.id === p.staffId)?.name}</span> },
        { key: "u", header: "Đơn vị", value: (p) => unitName(db, db.staff.find((s) => s.id === p.staffId)?.unitId ?? "") }, { key: "c", header: "Nội dung", value: (p) => p.content }, { key: "r", header: "Phản hồi", value: (p) => p.response || "—" },
        { key: "st", header: "Trạng thái", value: (p) => PS[p.status]?.name ?? "", cell: (p) => <StatusPill map={PS} k={p.status} /> },
        { key: "a", header: "Thao tác", value: () => "", noSort: true, noExport: true, cell: (p) => (reply ? <Button size="sm" className="h-6" variant={p.status === "da_ph" ? "outline" : "default"} onClick={() => { setCur(p); setV({ st: p.status === "moi" ? "da_ph" : p.status, res: p.response }); setErr(""); }}>Xử lý</Button> : null) }]} />
      <Dialog open={add} onOpenChange={setAdd}><DialogContent><DialogHeader><DialogTitle>Gửi kiến nghị</DialogTitle><DialogDescription>Kiến nghị được chuyển tới bộ phận tổ chức cán bộ và cấp có thẩm quyền.</DialogDescription></DialogHeader>
        <Field label="Nội dung kiến nghị" required error={err}><Textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} /></Field>
        <DialogFooter><Button variant="outline" onClick={() => setAdd(false)}>Hủy</Button><Button onClick={() => { if (text.trim().length < 15) return setErr("Nội dung kiến nghị tối thiểu 15 ký tự"); update((d) => { d.petitions.unshift({ id: uid("kn"), staffId: meS.id, date: DEMO_TODAY, content: text.trim(), status: "moi", response: "", respondedBy: null }); audit(d, "Gửi kiến nghị", text.trim().slice(0, 60)); notify(d, { type: "Kiến nghị được phản hồi", title: "Có kiến nghị mới cần xử lý", body: `${meS.name}: ${text.trim().slice(0, 80)}`, roles: ["tccb", "tham_quyen"], link: "/to-chuc/kien-nghi" }); }); toast.success("Đã gửi kiến nghị"); setAdd(false); setText(""); setErr(""); }}>Gửi kiến nghị</Button></DialogFooter></DialogContent></Dialog>
      <Dialog open={cur != null} onOpenChange={(o) => !o && setCur(null)}><DialogContent><DialogHeader><DialogTitle>Xử lý kiến nghị</DialogTitle><DialogDescription>{cur?.content}</DialogDescription></DialogHeader>
        <div className="space-y-3"><Field label="Kết quả xử lý"><Sel value={v.st} onChange={(x) => setV({ ...v, st: x })} className="h-9" options={[{ v: "dang_xl", l: "Đang xem xét, xác minh" }, { v: "da_ph", l: "Phản hồi, giữ nguyên kết quả" }, { v: "danh_gia_lai", l: "Chuyển đánh giá lại theo quy trình" }]} /></Field>
          <Field label="Nội dung phản hồi" required error={err}><Textarea rows={3} value={v.res} onChange={(e) => setV({ ...v, res: e.target.value })} maxLength={1000} /></Field>
          <p className="text-xs text-muted-foreground">Kết quả đã khóa không sửa trực tiếp; đánh giá lại thực hiện qua mở lại kỳ có lý do hoặc quy trình xếp loại lại.</p></div>
        <DialogFooter><Button variant="outline" onClick={() => setCur(null)}>Hủy</Button><Button onClick={() => { if (!cur) return; if (v.res.trim().length < 10) return setErr("Nội dung phản hồi tối thiểu 10 ký tự"); update((d) => { const p = d.petitions.find((x) => x.id === cur.id); if (!p) return; p.status = v.st as Petition["status"]; p.response = v.res.trim(); p.respondedBy = d.personas[d.ui.role]; audit(d, "Phản hồi kiến nghị", p.content.slice(0, 60)); notify(d, { type: "Kiến nghị được phản hồi", title: "Kiến nghị của bạn đã được phản hồi", body: v.res.trim().slice(0, 120), to: p.staffId, link: "/to-chuc/kien-nghi" }); }); toast.success("Đã ghi nhận phản hồi và thông báo cho cá nhân"); setCur(null); }}>Ghi nhận</Button></DialogFooter></DialogContent></Dialog>
    </Panel>
  );
}

export const HR: Record<string, ComponentType> = {
  "/to-chuc/tien-do-danh-gia": EvalProgress, "/to-chuc/tong-hop-ky": () => <Matrix mode="ky" />, "/to-chuc/tong-hop-nam": () => <Matrix mode="nam" />, "/to-chuc/danh-gia-to-chuc": OrgEvalScreen,
  "/to-chuc/ty-le-xuat-sac": ExcellentRate, "/to-chuc/hop-danh-gia": Meetings, "/to-chuc/bieu-quyet": Voting, "/to-chuc/phe-duyet": Approval, "/to-chuc/cong-bo": Publish, "/to-chuc/kien-nghi": Petitions,
};
