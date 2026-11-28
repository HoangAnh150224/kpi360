import { useMemo, useState, type ReactNode } from "react";
import { CircleAlert, CircleCheck, Play, Plus, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDb, useIx } from "@/lib/kpi/store";
import { LEGAL, bandOf, capRate, excellentCap, extraOutside, formulaKey, generalOf, meanScores, mgmtRatio, orgRank, orgScore, penaltyOf, rankByRules, ratios, rowCalc, taskScore, weightsOf } from "@/lib/kpi/calc";
import { configIssues, dataIssues, type Issue } from "@/lib/kpi/checks";
import { RULES, SUBJECTS, type Rule, type RuleType, type Subject } from "@/lib/kpi/legal";
import { CASES, mkTask, runCase, type Case, type SimLoad } from "@/lib/kpi/testcases";
import { seedDb } from "@/lib/kpi/seed";
import { fmt, pct } from "@/lib/kpi/format";
import { A_STATUS, RANK, RANK_KEYS, SOURCE, unitName } from "@/lib/kpi/roles";
import { monthName } from "@/lib/kpi/actions";
import type { AStatus, Assignment, Config, FKey, Kind, RankKey, Source } from "@/lib/kpi/types";
import { DataTable, ExportMenu, runExport } from "../DataTable";
import { DemoNote, Field, Info, Panel, Pill, RankPill, ScoreText, Sel } from "../common";

const TYPE: Record<RuleType, { name: string; cls: string }> = {
  bat_buoc: { name: "Bắt buộc theo nghị định", cls: "bg-navy/10 text-navy border-navy/20" },
  don_vi: { name: "Đơn vị tự cấu hình", cls: "bg-warning/15 text-warning border-warning/30" },
};
function TypePill({ t, short }: { t: RuleType; short?: boolean }) { return <Pill cls={TYPE[t].cls}>{short ? (t === "bat_buoc" ? "Bắt buộc" : "Tự cấu hình") : TYPE[t].name}</Pill>; }

const FKEYS: { v: FKey; l: string }[] = [
  { v: "cc", l: "Công chức không giữ chức vụ lãnh đạo, quản lý" }, { v: "cc_ql", l: "Công chức lãnh đạo, quản lý" },
  { v: "vc", l: "Viên chức không giữ chức vụ quản lý" }, { v: "vc_ql", l: "Viên chức quản lý" },
];
const kindOf = (k: FKey): Kind => (k === "cc" || k === "cc_ql" ? "cc" : "vc");
const SIM_STATUS: AStatus[] = ["hoan_thanh", "cho_xac_nhan", "dang_thuc_hien", "chuyen_giao", "huy_bo"];
const show = (v: string | number) => (typeof v === "number" ? fmt(v, 2) : v);
const LETTER = ["a", "b", "c", "d", "đ", "e"];

interface SimRow { key: number; name: string; source: Source; status: AStatus; w: number; qty: number; accepted: number; quality: number; onTime: number; fails: number; lates: number; objective: boolean }
export interface SimState {
  fkey: FKey; general: number; mgmt: { d: number; e: number; f: number }; rows: SimRow[];
  others: string; months: number; leave: boolean; discipline: boolean; head: boolean; orgRank: string;
  nGood: number; special: boolean; orgXs: boolean; from: string; sys: number | null;
}
let seq = 0;
const toRow = (a: Partial<Assignment>, i: number): SimRow => {
  const t = mkTask(a, i);
  return { key: ++seq, name: a.name ?? `Nhiệm vụ ${i + 1}`, source: t.source, status: t.status, w: t.w, qty: t.qty, accepted: t.accepted, quality: t.quality, onTime: t.onTime, fails: t.fails, lates: t.lates, objective: t.objective };
};
export const simDefault = (): SimState => ({
  fkey: "cc", general: 27, mgmt: { d: 100, e: 100, f: 100 },
  rows: [
    toRow({ name: "Thẩm định hồ sơ", w: 2, qty: 10, accepted: 9, quality: 9, onTime: 8 }, 0),
    toRow({ name: "Xây dựng báo cáo chuyên đề", w: 5, qty: 2, accepted: 2, quality: 2, onTime: 2, fails: 1 }, 1),
    toRow({ name: "Tham mưu văn bản đột xuất", source: "dot_xuat", w: 3, qty: 1, accepted: 1, quality: 1, onTime: 1 }, 2),
  ],
  others: "", months: 12, leave: false, discipline: false, head: false, orgRank: "none", nGood: 14, special: false, orgXs: false, from: "Dữ liệu nhập tay", sys: null,
});
export const simFromLoad = (l: SimLoad, from: string): SimState => ({ ...simDefault(), fkey: l.fkey, general: l.general ?? 27, mgmt: l.mgmt ?? { d: 100, e: 100, f: 100 }, rows: l.rows.map(toRow), from });

function Num({ value, onChange, label, step = 1, max, className }: { value: number; onChange: (n: number) => void; label: string; step?: number; max?: number; className?: string }) {
  return <Input type="number" min={0} max={max} step={step} aria-label={label} value={Number.isFinite(value) ? value : ""} onChange={(e) => onChange(e.target.value === "" ? 0 : Number(e.target.value))} className={className ?? "h-7 w-14 px-1.5 text-right text-xs"} />;
}
function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (b: boolean) => void }) {
  return <label className="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm"><span>{label}</span><Switch checked={checked} onCheckedChange={onChange} aria-label={label} /></label>;
}

interface Step { title: string; type: RuleType; basis: string; calc: string; result: string }

function Simulator({ s, set }: { s: SimState; set: (p: Partial<SimState>) => void }) {
  const db = useDb(); const ix = useIx(); const cfg: Config = db.config;
  const [pick, setPick] = useState(db.staff[0]?.id ?? ""); const [pm, setPm] = useState("12");
  const kind = kindOf(s.fkey); const isMgr = s.fkey.endsWith("_ql");
  const tasks = s.rows.map((r, i) => mkTask({ ...r, id: `r${r.key}` }, i));
  const calc = tasks.map((t) => rowCalc(t, kind, cfg));
  const r = ratios(tasks, kind, cfg);
  const sumOf = (k: "acc" | "ql" | "ot") => calc.reduce((a, x) => a + x[k], 0);
  const v = [r.a, r.b, r.c, mgmtRatio(s.mgmt.d, kind), mgmtRatio(s.mgmt.e, kind), mgmtRatio(s.mgmt.f, kind)];
  const w = weightsOf(s.fkey, cfg); const n = isMgr ? 6 : 3;
  const task = taskScore(v, s.fkey, cfg);
  const general = Math.min(LEGAL.general, Math.max(0, s.general || 0));
  const total = Math.min(100, Math.round((general + task) * 100) / 100);
  const others = s.others.split(/[;\s]+/).map((x) => Number(x.replace(",", "."))).filter((x) => Number.isFinite(x) && x > 0 && x <= 100);
  const period = meanScores([total, ...others]) ?? total;
  const rk = rankByRules({ avg: period, monthsWorked: s.months, leave: s.leave, discipline: s.discipline, isHead: s.head, orgRank: s.orgRank === "none" ? null : (s.orgRank as RankKey) });
  const rate = capRate(cfg, kind === "cc" ? "335" : "233", s.special, s.orgXs ? "xs" : null);
  const cap = excellentCap(s.nGood, rate);
  const pen = penaltyOf(kind, cfg);
  const mand: RuleType = kind === "cc" ? "bat_buoc" : "don_vi";
  const f2 = (x: number) => fmt(x, 2);
  const capNote = cfg.capRatio ? " (không vượt 100%)" : "";

  const steps: Step[] = [
    { title: "Tổng khối lượng giao ban đầu đã quy đổi", type: "bat_buoc", basis: kind === "cc" ? "NĐ 335 – khoản 6 Điều 3, khoản 1 Điều 14, điểm d khoản 1 Điều 18" : "NĐ 233 – khoản 2 Điều 11; cách quy đổi theo quy chế đơn vị", calc: `Σ (số lượng giao × hệ số quy đổi) của các nhiệm vụ giao ban đầu = ${f2(r.base)}${r.extraQ > 0 && r.base !== r.extraQ ? ` · đột xuất tính ngoài tổng giao: ${f2(r.extraQ)}` : ""}${r.base > 0 && r.base === r.extraQ ? " (kỳ chỉ có nhiệm vụ đột xuất: lấy khối lượng đột xuất làm tổng giao)" : ""}`, result: f2(r.base) },
    { title: "a – Tỷ lệ số lượng", type: mand, basis: kind === "cc" ? "NĐ 335 – điểm a khoản 2 Điều 14" : "NĐ 233 – điểm a khoản 2 Điều 11", calc: `Hoàn thành đã quy đổi / tổng giao = ${f2(sumOf("acc"))} / ${f2(r.base)}${capNote}`, result: pct(r.a, 2) },
    { title: "b – Tỷ lệ chất lượng", type: mand, basis: kind === "cc" ? "NĐ 335 – điểm b khoản 2 Điều 14" : "NĐ 233 – điểm b khoản 2 Điều 11", calc: `Đạt chất lượng sau trừ điểm / tổng giao = ${f2(sumOf("ql"))} / ${f2(r.base)}${capNote} · ${pen.on ? `mỗi lần chưa đạt trừ ${pen.rate}% của sản phẩm đó` : "quy chế đơn vị không áp dụng trừ điểm"}`, result: pct(r.b, 2) },
    { title: "c – Tỷ lệ tiến độ", type: mand, basis: kind === "cc" ? "NĐ 335 – điểm c khoản 2 Điều 14" : "NĐ 233 – điểm c khoản 2 Điều 11", calc: `Đúng tiến độ sau trừ điểm / tổng giao = ${f2(sumOf("ot"))} / ${f2(r.base)}${capNote} · ${pen.on ? `mỗi lần chậm trừ ${pen.rate}% của sản phẩm đó` : "quy chế đơn vị không áp dụng trừ điểm"}`, result: pct(r.c, 2) },
    ...(isMgr ? [{ title: "d, đ, e – Tiêu chí lãnh đạo, quản lý", type: mand, basis: kind === "cc" ? "NĐ 335 – khoản 3, khoản 4 Điều 15" : "NĐ 233 – khoản 3 Điều 11", calc: `Kết quả hoạt động của đơn vị: ${pct(v[3], 0)} · Tổ chức triển khai: ${pct(v[4], 0)} · Tập hợp, đoàn kết: ${pct(v[5], 0)}${kind === "cc" ? " (chỉ nhận 100% hoặc 50%)" : ""}`, result: `${pct(v[3], 0)} · ${pct(v[4], 0)} · ${pct(v[5], 0)}` }] : []),
    { title: "Điểm kết quả thực hiện nhiệm vụ (tối đa 70)", type: mand, basis: kind === "cc" ? `NĐ 335 – khoản ${isMgr ? 2 : 1} Điều 16` : "NĐ 233 – khoản 1 Điều 11, khoản 5 Điều 12; trọng số theo quy chế đơn vị", calc: kind === "cc" ? `(${LETTER.slice(0, n).join(" + ")}) / ${n} × 70 = (${v.slice(0, n).map((x) => pct(x, 2)).join(" + ")}) / ${n} × 70` : `70 × (${w.slice(0, n).map((x, i) => `${f2(x)}% × ${pct(v[i], 2)}`).join(" + ")})`, result: `${f2(task)} / 70` },
    { title: "Điểm tiêu chí chung (tối đa 30)", type: "bat_buoc", basis: kind === "cc" ? "NĐ 335 – khoản 2 Điều 12, Phụ lục I" : "NĐ 233 – Điều 10, Phụ lục I", calc: s.general > LEGAL.general ? `Nhập ${f2(s.general)} vượt mức tối đa: chỉ tính 30` : `Tổng điểm các tiêu chí chung do người có thẩm quyền chấm = ${f2(general)}`, result: `${f2(general)} / 30` },
    { title: "Điểm theo dõi, đánh giá của tháng", type: "bat_buoc", basis: kind === "cc" ? "NĐ 335 – khoản 1 Điều 17" : "NĐ 233 – Điều 10, Điều 11", calc: `Điểm tiêu chí chung + điểm kết quả nhiệm vụ = ${f2(general)} + ${f2(task)}`, result: `${f2(total)} / 100` },
    { title: "Điểm của kỳ đánh giá", type: mand, basis: kind === "cc" ? "NĐ 335 – khoản 3 Điều 17, khoản 2 Điều 11" : "NĐ 233 – khoản 5 Điều 12", calc: others.length ? `Trung bình cộng ${others.length + 1} tháng làm việc thực tế = (${[total, ...others].map(f2).join(" + ")}) / ${others.length + 1}` : "Chỉ có một tháng: điểm kỳ bằng điểm tháng (nhập điểm các tháng khác để tính quý, 6 tháng, năm)", result: f2(period) },
    { title: "Mức xếp loại sau khi xét trường hợp đặc biệt", type: "bat_buoc", basis: kind === "cc" ? "NĐ 335 – Điều 11, Điều 20" : "NĐ 233 – Điều 12, Điều 14", calc: `Mức tương ứng theo điểm: ${rk.band ? RANK[rk.band].name : "—"}. ${rk.notes.join(". ")}`, result: rk.rank ? RANK[rk.rank].short : "Không xếp loại" },
    { title: "Hạn mức xếp loại xuất sắc của nhóm", type: "bat_buoc", basis: kind === "cc" ? "NĐ 335 – khoản 5 Điều 20" : "NĐ 233 – khoản 6 Điều 12", calc: `${s.nGood} người đạt hoàn thành tốt trở lên × ${rate}% = ${f2((s.nGood * rate) / 100)}, làm tròn xuống${s.special && rate === LEGAL.rateNormal ? " · viên chức chỉ được 25% khi đơn vị được công nhận xuất sắc" : ""}`, result: `Tối đa ${cap} người` },
  ];

  const row = (key: number, p: Partial<SimRow>) => set({ rows: s.rows.map((x) => (x.key === key ? { ...x, ...p } : x)), sys: null });
  const loadStaff = () => {
    const st = db.staff.find((x) => x.id === pick); if (!st) return;
    const m = Number(pm); const k = `${st.id}-${m}`;
    const list = ix.byStaffMonth.get(k) ?? []; const e = ix.evals.get(k);
    if (!list.length) return void toast.error(`${st.name} không có nhiệm vụ trong ${monthName(m)}`);
    seq += 1000;
    set({ ...simFromLoad({ fkey: formulaKey(st.kind, st.isManager), general: generalOf(e, cfg.criteria[st.kind === "cc" ? "335" : "233"]), mgmt: e?.mgmt ?? { d: 100, e: 100, f: 100 }, rows: list }, `${st.name} – ${monthName(m)}`), months: st.monthsWorked, discipline: !!st.discipline, head: st.isHead, sys: ix.metrics.get(k)?.total ?? null });
    toast.success(`Đã nạp ${list.length} nhiệm vụ của ${st.name}`);
  };
  const exportSteps = (kind2: "xlsx" | "csv" | "pdf" | "print") => runExport(kind2, { org: "Sở Y tế", title: "Bảng mô phỏng tính điểm KPI", subtitle: `${FKEYS.find((x) => x.v === s.fkey)?.l} · ${s.from}` }, ["Bước", "Nội dung", "Loại quy định", "Căn cứ", "Cách tính", "Kết quả"], steps.map((x, i) => [i + 1, x.title, TYPE[x.type].name, x.basis, x.calc, x.result]));

  return <div className="space-y-4">
    <Panel title="Thông số đầu vào" desc={`Nguồn dữ liệu: ${s.from}`} actions={<Button size="sm" variant="outline" onClick={() => { set(simDefault()); toast.info("Đã đặt lại thông số mẫu"); }}>Đặt lại</Button>}>
      <div className="grid gap-3 md:grid-cols-4">
        <Field label="Đối tượng đánh giá" className="md:col-span-2"><Sel value={s.fkey} onChange={(x) => set({ fkey: x as FKey, sys: null })} options={FKEYS} className="h-9" label="Đối tượng đánh giá" /></Field>
        <Field label="Điểm tiêu chí chung (0–30)"><Num value={s.general} onChange={(x) => set({ general: x, sys: null })} step={0.25} label="Điểm tiêu chí chung" className="h-9" /></Field>
        <div />
        {isMgr ? (["d", "e", "f"] as const).map((k, i) => <Field key={k} label={["d – Kết quả hoạt động của đơn vị", "đ – Tổ chức triển khai nhiệm vụ", "e – Tập hợp, đoàn kết"][i] ?? k}><Sel value={String(s.mgmt[k])} onChange={(x) => set({ mgmt: { ...s.mgmt, [k]: Number(x) }, sys: null })} options={[{ v: "100", l: "Đạt tỷ lệ 100%" }, { v: "50", l: "Đạt tỷ lệ 50%" }]} className="h-9" label={`Tiêu chí ${k}`} /></Field>) : null}
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-2 rounded-md bg-muted p-3">
        <Field label="Nạp nhiệm vụ từ hồ sơ cán bộ" className="min-w-64 flex-1"><Sel value={pick} onChange={setPick} options={db.staff.map((x) => ({ v: x.id, l: `${x.name} – ${unitName(db, x.unitId)}` }))} className="h-9" label="Cán bộ" /></Field>
        <Field label="Tháng"><Sel value={pm} onChange={setPm} options={Array.from({ length: 12 }, (_, i) => ({ v: String(i + 1), l: monthName(i + 1) }))} className="h-9 w-40" label="Tháng" /></Field>
        <Button size="sm" className="h-9" onClick={loadStaff}>Nạp dữ liệu</Button>
        {s.sys != null ? <span className="text-xs text-muted-foreground">Điểm hệ thống đang ghi nhận cho hồ sơ này: <b className="text-foreground">{f2(s.sys)}</b> {Math.abs(s.sys - total) < 0.005 ? "– khớp với kết quả mô phỏng" : "– khác kết quả mô phỏng vì kỳ đã khóa giữ điểm đã chốt"}</span> : null}
      </div>
      <div className="mt-3 overflow-auto rounded-md border">
        <table className="w-full text-xs">
          <thead className="bg-secondary text-left"><tr>{["Nhiệm vụ", "Nguồn", "Trạng thái", "Hệ số quy đổi", "SL giao", "Công nhận", "Đạt chất lượng", "Đúng tiến độ", "Lần chưa đạt", "Lần chậm", "Khách quan", ""].map((h) => <th key={h} className="px-1.5 py-1.5 align-bottom font-medium leading-tight">{h}</th>)}</tr></thead>
          <tbody>{s.rows.map((x, i) => <tr key={x.key} className="border-t">
            <td className="px-1.5 py-1"><Input value={x.name} aria-label={`Tên nhiệm vụ ${i + 1}`} onChange={(e) => row(x.key, { name: e.target.value })} className="h-7 min-w-32 text-xs" /></td>
            <td className="px-1.5 py-1"><Sel value={x.source} onChange={(val) => row(x.key, { source: val as Source })} options={Object.entries(SOURCE).map(([k, l]) => ({ v: k, l }))} className="h-7 w-36" label={`Nguồn nhiệm vụ ${i + 1}`} /></td>
            <td className="px-1.5 py-1"><Sel value={x.status} onChange={(val) => row(x.key, { status: val as AStatus })} options={SIM_STATUS.map((k) => ({ v: k, l: A_STATUS[k]?.name ?? k }))} className="h-7 w-32" label={`Trạng thái nhiệm vụ ${i + 1}`} /></td>
            {(["w", "qty", "accepted", "quality", "onTime", "fails", "lates"] as const).map((k) => <td key={k} className="px-1.5 py-1"><Num value={x[k]} onChange={(val) => row(x.key, { [k]: val })} step={k === "w" ? 0.5 : 1} label={`${k} nhiệm vụ ${i + 1}`} /></td>)}
            <td className="px-2 py-1 text-center"><Checkbox checked={x.objective} aria-label={`Nguyên nhân khách quan nhiệm vụ ${i + 1}`} onCheckedChange={(c) => row(x.key, { objective: c === true })} /></td>
            <td className="px-1.5 py-1"><Button size="icon" variant="ghost" className="size-7" aria-label={`Xóa nhiệm vụ ${i + 1}`} onClick={() => set({ rows: s.rows.filter((y) => y.key !== x.key), sys: null })}><Trash2 /></Button></td>
          </tr>)}</tbody>
        </table>
      </div>
      <Button size="sm" variant="outline" className="mt-2" onClick={() => set({ rows: [...s.rows, toRow({ name: `Nhiệm vụ ${s.rows.length + 1}` }, s.rows.length)], sys: null })}><Plus />Thêm nhiệm vụ</Button>
    </Panel>

    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <div className="rounded-[10px] border bg-card p-3 shadow-card"><p className="text-xs text-muted-foreground">Điểm tiêu chí chung</p><p className="text-xl font-semibold tabular-nums">{f2(general)}<span className="text-sm font-normal text-muted-foreground"> / 30</span></p></div>
      <div className="rounded-[10px] border bg-card p-3 shadow-card"><p className="text-xs text-muted-foreground">Điểm kết quả nhiệm vụ</p><p className="text-xl font-semibold tabular-nums">{f2(task)}<span className="text-sm font-normal text-muted-foreground"> / 70</span></p></div>
      <div className="rounded-[10px] border bg-card p-3 shadow-card"><p className="text-xs text-muted-foreground">Tổng điểm tháng</p><p className="text-xl"><ScoreText v={total} d={2} /></p></div>
      <div className="rounded-[10px] border bg-card p-3 shadow-card"><p className="text-xs text-muted-foreground">Mức tương ứng theo điểm</p><div className="pt-1"><RankPill k={bandOf(total)} short={false} /></div></div>
    </div>

    <Panel title="Bước 1 – Quy đổi từng nhiệm vụ" desc="Khối lượng quy đổi = số lượng × hệ số quy đổi; quy tắc trừ điểm áp dụng riêng cho từng sản phẩm">
      <div className="overflow-auto rounded-md border"><table className="w-full text-xs">
        <thead className="bg-secondary text-left"><tr>{["Nhiệm vụ", "Giao quy đổi", "Tính vào tổng giao", "Hoàn thành", "Chất lượng sau trừ", "Tiến độ sau trừ", "Cách xử lý"].map((h) => <th key={h} className="whitespace-nowrap px-2 py-1.5 font-medium">{h}</th>)}</tr></thead>
        <tbody>{s.rows.map((x, i) => { const c = calc[i]; if (!c) return null; return <tr key={x.key} className={`border-t ${c.counted ? "" : "text-muted-foreground"}`}>
          <td className="px-2 py-1.5 font-medium">{x.name}</td><td className="px-2 py-1.5 text-right tabular-nums">{f2(c.given)}</td><td className="px-2 py-1.5 text-right tabular-nums">{f2(c.den)}</td>
          <td className="px-2 py-1.5 text-right tabular-nums">{f2(c.acc)}</td><td className="px-2 py-1.5 text-right tabular-nums">{f2(c.ql)}</td><td className="px-2 py-1.5 text-right tabular-nums">{f2(c.ot)}</td>
          <td className="px-2 py-1.5">{c.notes.length ? c.notes.join("; ") : "Tính đủ theo số liệu được xác nhận"}</td></tr>; })}
          <tr className="border-t bg-muted font-semibold"><td className="px-2 py-1.5">Cộng</td><td className="px-2 py-1.5 text-right tabular-nums">{f2(r.q)}</td><td className="px-2 py-1.5 text-right tabular-nums">{f2(r.base === r.extraQ ? 0 : r.base)}</td><td className="px-2 py-1.5 text-right tabular-nums">{f2(sumOf("acc"))}</td><td className="px-2 py-1.5 text-right tabular-nums">{f2(sumOf("ql"))}</td><td className="px-2 py-1.5 text-right tabular-nums">{f2(sumOf("ot"))}</td><td className="px-2 py-1.5 font-normal text-muted-foreground">{extraOutside(kind, cfg) ? "Nhiệm vụ đột xuất không cộng vào tổng giao" : "Quy chế đơn vị: đột xuất tính như nhiệm vụ thường"}</td></tr>
        </tbody></table></div>
    </Panel>

    <Panel title="Các bước tính điểm" desc="Mỗi bước ghi rõ cách tính, căn cứ và loại quy định" actions={<ExportMenu onExport={exportSteps} label="Xuất bảng tính" />}>
      <ol className="space-y-2">{steps.map((x, i) => <li key={x.title} className="rounded-md border p-3">
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 sm:flex sm:flex-wrap">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{i + 2}</span>
          <h3 className="min-w-0 text-sm font-semibold">{x.title}</h3><TypePill t={x.type} />
          <span className="col-span-2 text-sm font-semibold tabular-nums text-primary sm:ml-auto" data-testid={`step-${i + 2}`}>{x.result}</span>
        </div>
        <p className="mt-1.5 text-xs">{x.calc}</p><p className="mt-0.5 text-xs text-muted-foreground">Căn cứ: {x.basis}</p>
      </li>)}</ol>
    </Panel>

    <Panel title="Thông số tổng hợp kỳ và xếp loại" desc="Dùng cho các bước điểm kỳ, trường hợp đặc biệt và hạn mức xuất sắc ở trên">
      <div className="grid gap-3 md:grid-cols-3">
        <Field label="Điểm các tháng khác trong kỳ" hint="Cách nhau bằng dấu cách hoặc dấu chấm phẩy, ví dụ: 88 91,5 79" className="md:col-span-2"><Input value={s.others} onChange={(e) => set({ others: e.target.value })} aria-label="Điểm các tháng khác trong kỳ" className="h-9" /></Field>
        <Field label="Số tháng công tác trong năm"><Num value={s.months} onChange={(x) => set({ months: x })} max={12} label="Số tháng công tác trong năm" className="h-9" /></Field>
        <Toggle label="Nghỉ ốm, thai sản theo quy định" checked={s.leave} onChange={(b) => set({ leave: b })} />
        <Toggle label="Bị xử lý kỷ luật trong năm đánh giá" checked={s.discipline} onChange={(b) => set({ discipline: b })} />
        <Toggle label="Là người đứng đầu tổ chức, đơn vị" checked={s.head} onChange={(b) => set({ head: b })} />
        <Field label="Mức xếp loại của tổ chức, đơn vị"><Sel value={s.orgRank} onChange={(x) => set({ orgRank: x })} disabled={!s.head} options={[{ v: "none", l: "Chưa có" }, ...RANK_KEYS.map((k) => ({ v: k, l: RANK[k].name }))]} className="h-9" label="Mức xếp loại của tổ chức" /></Field>
        <Field label="Số người đạt hoàn thành tốt trở lên trong nhóm"><Num value={s.nGood} onChange={(x) => set({ nGood: x })} label="Số người đạt hoàn thành tốt trở lên" className="h-9" /></Field>
        <div />
        <Toggle label="Cấp có thẩm quyền cho áp dụng tỷ lệ đặc biệt" checked={s.special} onChange={(b) => set({ special: b })} />
        <Toggle label="Đơn vị được công nhận hoàn thành xuất sắc" checked={s.orgXs} onChange={(b) => set({ orgXs: b })} />
      </div>
    </Panel>
    <OrgSim />
  </div>;
}

function OrgSim() {
  const [o, setO] = useState({ g: 27, t: 65, done: 100, late: 0, over: 30, subFail: false, fixed: true, misconduct: false });
  const sc = orgScore([o.g], [o.t]); const res = orgRank({ total: sc.total, donePct: o.done, latePct: o.late, overPct: o.over, subFail: o.subFail, fixed: o.fixed, misconduct: o.misconduct });
  const num = (k: "g" | "t" | "done" | "late" | "over", label: string, max: number) => <Field label={label}><Num value={o[k]} onChange={(x) => setO({ ...o, [k]: x })} max={max} label={label} className="h-9" /></Field>;
  return <Panel title="Mô phỏng xếp loại tổ chức, đơn vị" desc="Điểm tổ chức do cấp có thẩm quyền chấm theo tiêu chí, không lấy từ trung bình điểm cá nhân" actions={<TypePill t="bat_buoc" />}>
    <div className="grid gap-3 md:grid-cols-5">{num("g", "Điểm tiêu chí chung (0–30)", 30)}{num("t", "Điểm kết quả nhiệm vụ (0–70)", 70)}{num("done", "Nhiệm vụ hoàn thành (%)", 100)}{num("late", "Nhiệm vụ chậm tiến độ (%)", 100)}{num("over", "Nhiệm vụ vượt mức (%)", 100)}</div>
    <div className="mt-3 grid gap-3 md:grid-cols-3">
      <Toggle label="Có đơn vị cấp dưới không hoàn thành nhiệm vụ" checked={o.subFail} onChange={(b) => setO({ ...o, subFail: b })} />
      <Toggle label="Đã khắc phục toàn bộ hạn chế được chỉ ra" checked={o.fixed} onChange={(b) => setO({ ...o, fixed: b })} />
      <Toggle label="Bị kết luận sai phạm công tác cán bộ, mất đoàn kết" checked={o.misconduct} onChange={(b) => setO({ ...o, misconduct: b })} />
    </div>
    <dl className="mt-3 grid grid-cols-2 gap-3 rounded-md bg-muted p-3 md:grid-cols-4">
      <Info label="Tổng điểm">{fmt(sc.general, 2)} + {fmt(sc.task, 2)} = <ScoreText v={sc.total} d={2} /></Info><Info label="Mức tương ứng theo điểm"><RankPill k={res.band} /></Info>
      <Info label="Mức đủ điều kiện">{res.rank ? <RankPill k={res.rank} /> : "Cấp có thẩm quyền xem xét"}</Info><Info label="Căn cứ">Điều 8 NĐ 335 · Điều 7 NĐ 233</Info>
    </dl>
    <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">{res.notes.map((x) => <li key={x}>{x}</li>)}</ul>
  </Panel>;
}

function LegalMatrix() {
  const db = useDb(); const [sub, setSub] = useState("all"); const [type, setType] = useState("all");
  const rows = RULES.filter((r) => (sub === "all" || r.subjects.includes(sub as Subject)) && (type === "all" || r.type === type));
  const nB = rows.filter((r) => r.type === "bat_buoc").length;
  return <div className="space-y-4">
    <DemoNote>Bảng này tách <b>quy định bắt buộc của nghị định</b> (hệ thống cố định, không cho đổi qua cấu hình) với <b>nội dung cơ quan, đơn vị tự quy định</b> (trọng số, hệ số quy đổi, cách xử lý chưa được nghị định nêu). Phần đơn vị tự cấu hình là minh họa và chỉ có giá trị khi quy chế được cấp có thẩm quyền phê duyệt.</DemoNote>
    <Panel title={`Đối chiếu bộ máy tính điểm với nghị định (${rows.length} nội dung)`} desc={`${nB} quy định bắt buộc · ${rows.length - nB} nội dung đơn vị tự cấu hình`} actions={<>
      <Sel value={sub} onChange={setSub} className="w-52" label="Đối tượng" options={[{ v: "all", l: "Đối tượng: Tất cả" }, ...SUBJECTS.map((x) => ({ v: x.key, l: x.name }))]} />
      <Sel value={type} onChange={setType} className="w-56" label="Loại quy định" options={[{ v: "all", l: "Loại quy định: Tất cả" }, { v: "bat_buoc", l: TYPE.bat_buoc.name }, { v: "don_vi", l: TYPE.don_vi.name }]} /></>}>
      <DataTable<Rule> rows={rows} rowKey={(r) => r.id} pageSize={40} doc={{ org: "Sở Y tế", title: "Bảng đối chiếu bộ máy tính điểm KPI với Nghị định 335/2025/NĐ-CP và Nghị định 233/2026/NĐ-CP" }} cols={[
        { key: "t", header: "Nội dung", value: (r) => r.topic, cell: (r) => <span className="font-medium">{r.topic}</span>, className: "whitespace-nowrap" },
        { key: "s", header: "Đối tượng", value: (r) => r.subjects.map((x) => SUBJECTS.find((y) => y.key === x)?.name).join(", "), className: "min-w-28 whitespace-normal", hide: true },
        { key: "r", header: "Quy định", value: (r) => r.rule, className: "min-w-64 whitespace-normal" },
        { key: "b", header: "Căn cứ", value: (r) => r.basis, className: "min-w-36 whitespace-normal text-muted-foreground" },
        { key: "ty", header: "Loại", value: (r) => TYPE[r.type].name, cell: (r) => <TypePill t={r.type} short /> },
        { key: "sy", header: "Cách hệ thống xử lý", value: (r) => r.system, className: "min-w-56 whitespace-normal" },
        { key: "v", header: "Giá trị đang áp dụng", value: (r) => r.value?.(db.config) ?? "", className: "min-w-28 whitespace-normal font-medium" },
      ]} />
    </Panel>
  </div>;
}

function TestSuite({ onOpen }: { onOpen: (c: Case) => void }) {
  const db = useDb(); const ix = useIx(); const [run, setRun] = useState(0); const [grp, setGrp] = useState("all");
  const results = useMemo(() => { const clean = seedDb(); return CASES.map((c) => ({ c, ...runCase(c, clean) })); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [run]);
  const issues = useMemo(() => [...configIssues(db.config), ...dataIssues(db, ix)], [db, ix]);
  const pass = results.filter((x) => x.ok).length; const fail = results.length - pass;
  const groups = [...new Set(CASES.map((c) => c.group))];
  const rows = results.filter((x) => grp === "all" || x.c.group === grp);
  const nErr = issues.filter((x) => x.level === "loi").length;
  return <div className="space-y-4">
    <Panel title={`Bộ dữ liệu kiểm thử (${results.length} tình huống)`} desc="Chạy trên cấu hình minh họa gốc để giá trị mong đợi không phụ thuộc vào thay đổi cấu hình hiện tại" actions={<>
      <Pill cls={fail ? "bg-destructive/10 text-destructive border-destructive/20" : "bg-primary/10 text-primary border-primary/20"}>{fail ? <CircleAlert className="mr-1 size-3.5" /> : <CircleCheck className="mr-1 size-3.5" />}{pass}/{results.length} đạt</Pill>
      <Sel value={grp} onChange={setGrp} className="w-52" label="Nhóm tình huống" options={[{ v: "all", l: "Nhóm: Tất cả" }, ...groups.map((g) => ({ v: g, l: g }))]} />
      <Button size="sm" onClick={() => { setRun(run + 1); toast.success(`Đã chạy lại ${CASES.length} tình huống kiểm thử`); }}><Play />Chạy lại</Button></>}>
      <DataTable rows={rows} rowKey={(x) => x.c.id} pageSize={60} doc={{ org: "Sở Y tế", title: "Kết quả kiểm thử bộ máy tính điểm KPI" }} cols={[
        { key: "id", header: "Mã", value: (x) => x.c.id, className: "whitespace-nowrap font-medium" }, { key: "g", header: "Nhóm", value: (x) => x.c.group, className: "whitespace-nowrap" },
        { key: "n", header: "Tình huống", value: (x) => x.c.name, className: "min-w-64 whitespace-normal" }, { key: "b", header: "Căn cứ", value: (x) => x.c.basis, className: "min-w-40 whitespace-normal text-muted-foreground", hide: true },
        { key: "t", header: "Loại", value: (x) => TYPE[x.c.type].name, cell: (x) => <TypePill t={x.c.type} short /> },
        { key: "e", header: "Mong đợi", value: (x) => x.c.expected, cell: (x) => show(x.c.expected), className: "whitespace-nowrap" }, { key: "a", header: "Hệ thống tính", value: (x) => x.actual, cell: (x) => <span className="font-medium">{show(x.actual)}</span>, className: "whitespace-nowrap" },
        { key: "k", header: "Kết quả", value: (x) => (x.ok ? "Đạt" : "Sai"), cell: (x) => <Pill cls={x.ok ? "bg-primary/10 text-primary border-primary/20" : "bg-destructive/10 text-destructive border-destructive/20"}>{x.ok ? "Đạt" : "Sai"}</Pill> },
        { key: "o", header: "Thao tác", value: () => "", noSort: true, noExport: true, cell: (x) => (x.c.load ? <Button size="sm" variant="outline" className="h-6" onClick={() => onOpen(x.c)}>Mở trong mô phỏng</Button> : null) },
      ]} />
    </Panel>
    <Panel title={`Rà soát cấu hình và dữ liệu hiện tại (${issues.length})`} desc="Phát hiện tính trùng nhiệm vụ, sai trọng số, sai thẩm quyền, vượt giới hạn điểm và vượt tỷ lệ xuất sắc trên dữ liệu đang có" actions={<Pill cls={nErr ? "bg-destructive/10 text-destructive border-destructive/20" : "bg-primary/10 text-primary border-primary/20"}>{nErr} lỗi · {issues.length - nErr} cảnh báo</Pill>}>
      <DataTable<Issue & { i: number }> rows={issues.map((x, i) => ({ ...x, i }))} rowKey={(x) => String(x.i)} pageSize={20} empty="Không phát hiện vấn đề nào" doc={{ org: "Sở Y tế", title: "Kết quả rà soát cấu hình và dữ liệu tính điểm" }} cols={[
        { key: "l", header: "Mức độ", value: (x) => (x.level === "loi" ? "Lỗi" : "Cảnh báo"), cell: (x) => <Pill cls={x.level === "loi" ? "bg-destructive/10 text-destructive border-destructive/20" : "bg-warning/15 text-warning border-warning/30"}>{x.level === "loi" ? <CircleAlert className="mr-1 size-3.5" /> : <TriangleAlert className="mr-1 size-3.5" />}{x.level === "loi" ? "Lỗi" : "Cảnh báo"}</Pill> },
        { key: "g", header: "Nhóm", value: (x) => x.group, className: "whitespace-nowrap" }, { key: "t", header: "Nội dung", value: (x) => x.text, className: "min-w-96 whitespace-normal" },
      ]} />
    </Panel>
  </div>;
}

/** Màn hình Cấu hình công thức tính KPI: công thức, mô phỏng từng bước, đối chiếu nghị định và bộ dữ liệu kiểm thử. */
export function FormulaScreen({ weights }: { weights: ReactNode }) {
  const [tab, setTab] = useState("ct"); const [sim, setSim] = useState<SimState>(simDefault);
  return <Tabs value={tab} onValueChange={setTab} className="space-y-4">
    <TabsList className="h-auto flex-wrap justify-start">
      <TabsTrigger value="ct">Công thức và trọng số</TabsTrigger><TabsTrigger value="mp">Mô phỏng tính điểm</TabsTrigger>
      <TabsTrigger value="dc">Đối chiếu nghị định</TabsTrigger><TabsTrigger value="kt">Bộ dữ liệu kiểm thử</TabsTrigger>
    </TabsList>
    <TabsContent value="ct">{weights}</TabsContent>
    <TabsContent value="mp"><Simulator s={sim} set={(p) => setSim((x) => ({ ...x, ...p }))} /></TabsContent>
    <TabsContent value="dc"><LegalMatrix /></TabsContent>
    <TabsContent value="kt"><TestSuite onOpen={(c) => { if (c.load) { setSim(simFromLoad(c.load, `Tình huống ${c.id}`)); setTab("mp"); toast.success(`Đã mở tình huống ${c.id} trong mô phỏng`); } }} /></TabsContent>
  </Tabs>;
}
