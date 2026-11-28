import { useMemo } from "react";
import { CartesianGrid, Legend, Line, LineChart, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";
import { ExternalLink, FileText, Paperclip, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDb, useIx } from "@/lib/kpi/store";
import { openStaff, openTask, useUi } from "@/lib/kpi/ui";
import { A_STATUS, E_STATUS, RANK, R_STATUS, SOURCE, decreeName, roleName, unitName } from "@/lib/kpi/roles";
import { avg, fmt, fmtDate, initials, pct } from "@/lib/kpi/format";
import { bandOf, isCounted, isOverdue, periodScore } from "@/lib/kpi/calc";
import { ALL_MONTHS, conditions, monthName, periodOf, workMonth, yearAvg } from "@/lib/kpi/actions";
import { critCode, decreeOf, evalDoc, historyRows, parentOrg, titleName } from "@/lib/kpi/docs";
import { pdfDoc, printDoc } from "@/lib/kpi/export";
import { AX, Chart, LG, TT } from "./charts";
import { DataTable, type Col } from "./DataTable";
import { Empty, Info, Pill, RankPill, ScoreText, StatusPill } from "./common";
import { useGo } from "./nav";
import type { Assignment } from "@/lib/kpi/types";

export function StaffProfile({ staffId }: { staffId: string }) {
  const db = useDb(); const ix = useIx();
  const s = db.staff.find((x) => x.id === staffId);
  const month = workMonth(db);
  const per = periodOf(db);
  const data = useMemo(() => {
    if (!s) return null;
    const peers = db.staff.filter((x) => x.titleId === s.titleId);
    const trend = ALL_MONTHS.map((m) => {
      const x = ix.metrics.get(`${s.id}-${m}`);
      const g = avg(peers.map((p) => ix.metrics.get(`${p.id}-${m}`)).filter((y) => y?.has && !y.provisional).map((y) => y!.total));
      return { name: `T${m}`, diem: x?.has && !x.provisional ? x.total : null, nhom: g == null ? null : Math.round(g * 10) / 10 };
    });
    const cur = periodScore(ix, s.id, per.months);
    const idx = db.periods.filter((p) => p.type === per.type).findIndex((p) => p.id === per.id);
    const prevP = idx > 0 ? db.periods.filter((p) => p.type === per.type)[idx - 1] : undefined;
    const prev = prevP ? periodScore(ix, s.id, prevP.months) : null;
    const grp = peers.map((p) => periodScore(ix, p.id, per.months));
    const ga = (f: (x: (typeof grp)[number]) => number | null) => avg(grp.map(f).filter((v): v is number => v != null)) ?? 0;
    const radar = [
      { k: "Số lượng", v: (cur.a ?? 0) * 100, g: ga((x) => x.a) * 100 }, { k: "Chất lượng", v: (cur.b ?? 0) * 100, g: ga((x) => x.b) * 100 },
      { k: "Tiến độ", v: (cur.c ?? 0) * 100, g: ga((x) => x.c) * 100 }, { k: "Tiêu chí chung", v: ((cur.general ?? 0) / 30) * 100, g: (ga((x) => x.general) / 30) * 100 },
      { k: "Nhiệm vụ", v: ((cur.task ?? 0) / 70) * 100, g: (ga((x) => x.task) / 70) * 100 },
    ].map((r) => ({ ...r, v: Math.round(r.v * 10) / 10, g: Math.round(r.g * 10) / 10 }));
    const tasks = db.assignments.filter((a) => a.staffId === s.id && per.months.includes(a.month));
    return { trend, cur, prev, radar, tasks, groupAvg: ga((x) => x.total), rank: db.ranks.find((r) => r.staffId === s.id), cond: conditions(db, s, ix), year: yearAvg(ix, s.id) };
  }, [db, ix, s, per]);
  if (!s || !data) return <Empty title="Không tìm thấy hồ sơ cán bộ" />;
  const { cur, prev } = data;
  const e = ix.evals.get(`${s.id}-${month}`);
  const crits = db.config.criteria[decreeOf(s)];
  const mgrS = db.staff.find((x) => x.id === s.managerId);
  const taskCols: Col<Assignment>[] = [
    { key: "name", header: "Nhiệm vụ", value: (a) => a.name, cell: (a) => <span className="font-medium text-info">{a.name}</span> },
    { key: "m", header: "Kỳ", value: (a) => a.month, cell: (a) => `T${a.month}` },
    { key: "src", header: "Nguồn", value: (a) => SOURCE[a.source] ?? "" },
    { key: "qty", header: "Giao", value: (a) => a.qty, align: "right" }, { key: "acc", header: "Công nhận", value: (a) => a.accepted, align: "right" },
    { key: "q", header: "Quy đổi", value: (a) => a.qty * a.w, align: "right" },
    { key: "due", header: "Hạn", value: (a) => a.due, cell: (a) => fmtDate(a.due) },
    { key: "st", header: "Trạng thái", value: (a) => A_STATUS[a.status]?.name ?? "", cell: (a) => <span className="flex gap-1"><StatusPill map={A_STATUS} k={a.status} />{isOverdue(a) ? <Pill cls="bg-destructive/10 text-destructive border-destructive/20">Quá hạn</Pill> : null}</span> },
  ];
  const evid = data.tasks.flatMap((a) => a.evidence.map((f) => ({ f, a })));
  const logs = [...data.tasks.flatMap((a) => a.log.map((l) => ({ ...l, text: `${a.name}: ${l.text}` }))), ...(e?.log ?? []).map((l) => ({ ...l, text: `Phiếu đánh giá ${monthName(month)}: ${l.text}` }))].sort((a, b) => b.t.localeCompare(a.t));
  const doc = () => evalDoc(db, ix, s, month);
  const printProfile = () => printDoc({ org: unitName(db, s.orgId), parent: parentOrg(db, s.orgId), title: "Hồ sơ kết quả theo dõi, đánh giá KPI cá nhân", subtitle: `Năm 2026 – ${s.name} (${s.code})`, meta: [["Chức vụ, chức danh", titleName(db, s)], ["Đơn vị", unitName(db, s.unitId)], ["Văn bản áp dụng", decreeName(decreeOf(s))], ["Điểm trung bình năm", fmt(data.year, 2)]], sections: [{ heading: "Kết quả các kỳ", table: { head: ["Kỳ", "Số NV", "Hoàn thành", "% Số lượng", "% Chất lượng", "% Tiến độ", "Điểm chung", "Điểm NV", "Tổng điểm", "Mức theo điểm"], body: historyRows(db, ix, s) } }], signs: ["Người lập", "Thủ trưởng đơn vị"] });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-navy text-sm font-semibold text-navy-foreground">{initials(s.name)}</span>
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold">{s.name} <span className="text-xs font-normal text-muted-foreground">· {s.code}</span></p>
          <p className="text-xs text-muted-foreground">{titleName(db, s)} · {unitName(db, s.unitId)} · {s.kind === "cc" ? "Công chức" : "Viên chức"} · {decreeName(decreeOf(s))}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => toast.promise(pdfDoc(doc(), `phieu-danh-gia-${s.code}-T${month}`), { loading: "Đang tạo phiếu...", success: "Đã xuất phiếu đánh giá (PDF)", error: "Không tạo được tệp" })}><FileText />Xuất phiếu đánh giá</Button>
          <Button variant="outline" size="sm" onClick={printProfile}><Printer />In hồ sơ</Button>
        </div>
      </div>
      <Tabs defaultValue="tq">
        <TabsList className="h-auto flex-wrap justify-start">
          {[["tq", "Tổng quan"], ["tt", "Thông tin chung"], ["nv", "Kết quả nhiệm vụ"], ["tc", "Tiêu chí chung"], ["ql", "Tiêu chí quản lý"], ["ls", "Lịch sử điểm"], ["xl", "Xếp loại"], ["mc", "Minh chứng"], ["nk", "Nhật ký xử lý"]].map((t) => <TabsTrigger key={t[0]} value={t[0]!} className="text-xs">{t[1]}</TabsTrigger>)}
        </TabsList>
        <TabsContent value="tq" className="space-y-4">
          <p className="text-xs text-muted-foreground">Kỳ đang xem: <b className="text-foreground">{per.name}</b></p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[["Điểm tiêu chí chung", cur.general, "/30"], ["Điểm nhiệm vụ", cur.task, "/70"], ["Tổng điểm KPI", cur.total, "/100"]].map((x) => <div key={x[0] as string} className="rounded-md border p-2.5"><p className="text-xs text-muted-foreground">{x[0]}</p><p className="text-xl font-semibold">{x[0] === "Tổng điểm KPI" ? <ScoreText v={x[1] as number | null} d={2} /> : fmt(x[1] as number | null, 2)}<span className="text-xs font-normal text-muted-foreground"> {x[2]}</span></p></div>)}
            <div className="rounded-md border p-2.5"><p className="text-xs text-muted-foreground">Mức tương ứng theo điểm</p><div className="pt-1.5">{cur.total != null ? <RankPill k={bandOf(cur.total, db.config)} /> : <Pill>Chưa có kết quả</Pill>}</div></div>
          </div>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <Info label="So với kỳ trước">{cur.total != null && prev?.total != null ? `${cur.total - prev.total >= 0 ? "+" : ""}${fmt(cur.total - prev.total, 2)}` : "—"}</Info>
            <Info label="TB nhóm chức danh">{fmt(data.groupAvg, 2)}</Info>
            <Info label="Tỷ lệ hoàn thành NV">{cur.n ? pct(cur.nDone / cur.n) : "—"}</Info><Info label="Tỷ lệ đúng hạn">{pct(cur.c)}</Info><Info label="Tỷ lệ đạt chất lượng">{pct(cur.b)}</Info>
          </dl>
          <div className="grid gap-4 lg:grid-cols-2">
            <div><h3 className="mb-1 text-sm font-semibold">Điểm KPI 12 tháng năm 2026</h3>
              <Chart h={220}><LineChart data={data.trend} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)" /><XAxis dataKey="name" {...AX} /><YAxis domain={[40, 100]} {...AX} /><Tooltip {...TT} /><Legend {...LG} /><ReferenceLine y={90} stroke="var(--chart-1)" strokeDasharray="4 4" /><ReferenceLine y={70} stroke="var(--chart-2)" strokeDasharray="4 4" /><Line isAnimationActive={false} type="monotone" dataKey="diem" name="Điểm cá nhân" stroke="var(--chart-1)" strokeWidth={2} dot={{ r: 2.5 }} connectNulls /><Line isAnimationActive={false} type="monotone" dataKey="nhom" name="TB nhóm chức danh" stroke="var(--chart-5)" strokeWidth={1.5} strokeDasharray="5 4" dot={false} /></LineChart></Chart></div>
            <div><h3 className="mb-1 text-sm font-semibold">Năng lực và kết quả (thang 100)</h3>
              <Chart h={220}><RadarChart data={data.radar} outerRadius="72%"><PolarGrid stroke="var(--border)" /><PolarAngleAxis dataKey="k" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} /><PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} /><Tooltip {...TT} /><Legend {...LG} /><Radar isAnimationActive={false} name="Cá nhân" dataKey="v" stroke="var(--chart-1)" fill="var(--chart-1)" fillOpacity={0.3} /><Radar isAnimationActive={false} name="TB nhóm chức danh" dataKey="g" stroke="var(--chart-2)" fill="var(--chart-2)" fillOpacity={0.08} /></RadarChart></Chart></div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><h3 className="mb-1 text-sm font-semibold">Nhiệm vụ nổi bật</h3><ul className="space-y-1 text-xs">{[...data.tasks].filter((a) => a.status === "hoan_thanh").sort((a, b) => b.accepted * b.w - a.accepted * a.w).slice(0, 3).map((a) => <li key={a.id}><button type="button" className="cursor-pointer text-info hover:underline" onClick={() => openTask(a.id)}>{a.name}</button> – {fmt(a.accepted * a.w)} điểm quy đổi</li>)}{!data.tasks.some((a) => a.status === "hoan_thanh") ? <li className="text-muted-foreground">Chưa có</li> : null}</ul></div>
            <div><h3 className="mb-1 text-sm font-semibold">Nhiệm vụ còn tồn đọng</h3><ul className="space-y-1 text-xs">{data.tasks.filter((a) => ["da_giao", "dang_thuc_hien", "yeu_cau_bo_sung"].includes(a.status)).slice(0, 4).map((a) => <li key={a.id}><button type="button" className="cursor-pointer text-info hover:underline" onClick={() => openTask(a.id)}>{a.name}</button> – hạn {fmtDate(a.due)}{isOverdue(a) ? <span className="text-destructive"> (quá hạn)</span> : null}</li>)}{!data.tasks.some((a) => ["da_giao", "dang_thuc_hien", "yeu_cau_bo_sung"].includes(a.status)) ? <li className="text-muted-foreground">Không có</li> : null}</ul></div>
          </div>
        </TabsContent>
        <TabsContent value="tt" className="space-y-4">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Info label="Mã cán bộ">{s.code}</Info><Info label="Giới tính">{s.gender}</Info><Info label="Email">{s.email}</Info><Info label="Điện thoại (giả lập)">{s.phone}</Info>
            <Info label="Đơn vị công tác">{unitName(db, s.orgId)}</Info><Info label="Phòng, khoa">{unitName(db, s.unitId)}</Info><Info label="Chức vụ">{s.isManager ? titleName(db, s) : "Không giữ chức vụ"}</Info>
            <Info label="Chức danh nghề nghiệp">{s.profTitle}</Info><Info label="Vị trí việc làm">{s.position}</Info><Info label="Nhóm nhiệm vụ tương đồng">{s.taskGroup}</Info>
            <Info label="Đối tượng">{s.kind === "cc" ? "Công chức" : "Viên chức"}</Info><Info label="Người quản lý trực tiếp">{mgrS?.name ?? "—"}</Info><Info label="Người có thẩm quyền đánh giá">{mgrS?.name ?? "Cấp trên trực tiếp"}</Info>
            <Info label="Người có thẩm quyền xếp loại">{db.staff.find((x) => x.unitId === s.orgId && x.isHead)?.name ?? "—"}</Info><Info label="Quy chế đánh giá">{db.config.regulations.find((r) => r.decree === decreeOf(s) && r.status === "hieu_luc")?.name ?? "—"}</Info>
            <Info label="Ngày bắt đầu công tác">{fmtDate(s.startDate)}</Info><Info label="Trạng thái công tác">{s.status}</Info><Info label="Vai trò hệ thống">{roleName(s.role)}</Info>
          </dl>
          <div><h3 className="mb-1 text-sm font-semibold">Quá trình công tác</h3><ol className="space-y-1.5 border-l pl-4 text-xs"><li>{fmtDate(s.startDate)} – Tuyển dụng, phân công về {unitName(db, s.unitId)}</li>{s.isManager ? <li>01/03/2022 – Bổ nhiệm {titleName(db, s)}</li> : null}<li>01/01/2026 – Áp dụng theo dõi, đánh giá theo {decreeName(decreeOf(s))}</li></ol></div>
          <div><h3 className="mb-1 text-sm font-semibold">Vai trò và phân quyền</h3><p className="text-xs text-muted-foreground">{roleName(s.role)} – quyền nghiệp vụ: {db.config.perms[s.role].length ? db.config.perms[s.role].join(", ") : "chỉ thao tác dữ liệu cá nhân"}. Tài khoản: {s.locked ? "đang khóa" : "đang hoạt động"}.</p></div>
        </TabsContent>
        <TabsContent value="nv"><DataTable rows={data.tasks} cols={taskCols} rowKey={(a) => a.id} onRowClick={(a) => openTask(a.id)} pageSize={10} dense doc={{ org: unitName(db, s.orgId), title: `Kết quả thực hiện nhiệm vụ – ${s.name}`, subtitle: per.name }} empty="Chưa có nhiệm vụ trong kỳ" /></TabsContent>
        <TabsContent value="tc">
          <p className="mb-2 text-xs text-muted-foreground">Phiếu {monthName(month)} · <StatusPill map={E_STATUS} k={e?.status ?? "chua"} /></p>
          <div className="overflow-auto rounded-md border"><table className="w-full text-xs"><thead className="bg-secondary"><tr><th className="px-2 py-1.5 text-left">Tiêu chí</th><th className="px-2 py-1.5 text-right">Tối đa</th><th className="px-2 py-1.5 text-right">Tự chấm</th><th className="px-2 py-1.5 text-right">Lãnh đạo</th></tr></thead>
            <tbody>{crits.map((c, i) => <tr key={c.id} className="border-t"><td className="px-2 py-1.5">{critCode(crits, i)} {c.name}</td><td className="px-2 py-1.5 text-right">{fmt(c.max, 2)}</td><td className="px-2 py-1.5 text-right">{fmt(e?.self?.[i], 2)}</td><td className="px-2 py-1.5 text-right">{fmt(e?.mgr?.[i], 2)}</td></tr>)}</tbody></table></div>
        </TabsContent>
        <TabsContent value="ql">{s.isManager ? (
          <div className="space-y-2 text-sm">
            {[["Kết quả hoạt động của đơn vị hoặc lĩnh vực phụ trách", e?.mgmt.d], ["Khả năng tổ chức triển khai thực hiện nhiệm vụ", e?.mgmt.e], ["Năng lực tập hợp, đoàn kết nhân sự thuộc phạm vi quản lý", e?.mgmt.f]].map((x) => <div key={x[0] as string} className="flex items-center justify-between rounded-md border p-2.5"><span>{x[0]}</span><Pill cls={(x[1] ?? 100) === 100 ? "bg-primary/10 text-primary border-primary/20" : "bg-warning/15 text-warning border-warning/30"}>Đạt tỷ lệ {x[1] ?? 100}%</Pill></div>)}
            <p className="text-xs text-muted-foreground">{s.kind === "cc" ? "Mức tỷ lệ 100% hoặc 50% theo các trường hợp tại khoản 3 Điều 15 Nghị định 335/2025/NĐ-CP." : "Theo khoản 3 Điều 11 Nghị định 233/2026/NĐ-CP và quy chế của đơn vị (cấu hình minh họa)."}</p>
          </div>) : <Empty title="Không áp dụng" desc="Tiêu chí quản lý chỉ áp dụng đối với lãnh đạo, quản lý." />}
        </TabsContent>
        <TabsContent value="ls">
          <div className="overflow-auto rounded-md border"><table className="w-full text-xs"><thead className="bg-secondary"><tr>{["Kỳ", "Số NV", "Hoàn thành", "% SL", "% CL", "% TĐ", "Điểm chung", "Điểm NV", "Tổng", "Mức theo điểm", "Trạng thái"].map((h) => <th key={h} className="px-2 py-1.5 text-left">{h}</th>)}</tr></thead>
            <tbody>{ALL_MONTHS.map((m) => { const x = ix.metrics.get(`${s.id}-${m}`); if (!x?.has) return null; return <tr key={m} className="border-t"><td className="px-2 py-1.5">{monthName(m)}</td><td className="px-2 py-1.5">{x.n}</td><td className="px-2 py-1.5">{x.nDone}</td><td className="px-2 py-1.5">{pct(x.a)}</td><td className="px-2 py-1.5">{pct(x.b)}</td><td className="px-2 py-1.5">{pct(x.c)}</td><td className="px-2 py-1.5">{fmt(x.general, 2)}</td><td className="px-2 py-1.5">{fmt(x.task, 2)}</td><td className="px-2 py-1.5">{x.provisional ? "—" : <ScoreText v={x.total} d={2} />}</td><td className="px-2 py-1.5">{x.provisional ? "—" : <RankPill k={bandOf(x.total, db.config)} />}</td><td className="px-2 py-1.5"><StatusPill map={E_STATUS} k={x.status} /></td></tr>; })}</tbody></table></div>
        </TabsContent>
        <TabsContent value="xl" className="space-y-3">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Info label="Điểm trung bình năm 2026">{fmt(data.year, 2)}</Info><Info label="Mức tương ứng theo điểm"><RankPill k={data.year != null ? bandOf(data.year, db.config) : null} /></Info>
            <Info label="Mức đề xuất xếp loại"><RankPill k={data.rank?.pHr} /></Info><Info label="Mức xếp loại chính thức">{data.rank?.status === "da_cb" ? <RankPill k={data.rank.final} short={false} /> : <span className="text-xs text-muted-foreground">Chưa công bố</span>}</Info>
            <Info label="Trạng thái hồ sơ"><StatusPill map={R_STATUS} k={data.rank?.status ?? "cho_th"} /></Info>
          </dl>
          <div><h3 className="mb-1 text-sm font-semibold">Kiểm tra điều kiện</h3>{data.cond.notes.length ? <ul className="list-disc space-y-1 pl-5 text-xs">{data.cond.notes.map((n) => <li key={n}>{n}</li>)}</ul> : <p className="text-xs text-muted-foreground">Không có điều kiện đặc biệt cần lưu ý.</p>}</div>
          <div><h3 className="mb-1 text-sm font-semibold">Lịch sử xếp loại</h3><table className="w-full text-xs"><tbody><tr className="border-t"><td className="py-1.5">Năm 2026</td><td>{data.rank?.status === "da_cb" && data.rank.final ? RANK[data.rank.final].name : "Đang thực hiện quy trình"}</td></tr><tr className="border-t"><td className="py-1.5">Năm 2025</td><td>Hoàn thành tốt nhiệm vụ (dữ liệu chuyển đổi, minh họa)</td></tr></tbody></table></div>
          <p className="text-xs text-muted-foreground">Đạt từ 90 điểm chưa mặc nhiên được xếp loại xuất sắc: còn phải xét điều kiện và hạn mức tỷ lệ theo đơn vị, nhóm nhiệm vụ tương đồng.</p>
        </TabsContent>
        <TabsContent value="mc">{evid.length ? <ul className="space-y-1.5">{evid.map(({ f, a }, i) => <li key={i} className="flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-xs"><span className="flex min-w-0 items-center gap-1.5"><Paperclip className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{f}</span></span><button type="button" className="shrink-0 cursor-pointer text-info hover:underline" onClick={() => openTask(a.id)}>{a.name} · T{a.month}</button></li>)}</ul> : <Empty title="Chưa có minh chứng trong kỳ" />}</TabsContent>
        <TabsContent value="nk">{logs.length ? <ol className="space-y-2 border-l pl-4">{logs.slice(0, 40).map((l, i) => <li key={i} className="text-xs"><p className="font-medium">{l.text}</p><p className="text-muted-foreground">{l.by} · {fmtDate(l.t)}</p></li>)}</ol> : <Empty title="Chưa có nhật ký xử lý trong kỳ" desc="Nhật ký được ghi khi có thao tác giao việc, cập nhật, xác nhận, đánh giá." />}</TabsContent>
      </Tabs>
    </div>
  );
}

export function StaffSheet() {
  const ui = useUi(); const go = useGo();
  return (
    <Sheet open={ui.staffId != null} onOpenChange={(o) => !o && openStaff(null)}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-4xl">
        <SheetHeader className="mb-3 flex-row items-center justify-between space-y-0 pr-6">
          <div><SheetTitle>Hồ sơ đánh giá KPI cá nhân</SheetTitle><SheetDescription>Dữ liệu tổng hợp từ nhiệm vụ và phiếu đánh giá</SheetDescription></div>
          {ui.staffId ? <Button variant="ghost" size="sm" onClick={() => { const id = ui.staffId; openStaff(null); if (id) go(`/can-bo/${id}`); }}><ExternalLink />Mở trang đầy đủ</Button> : null}
        </SheetHeader>
        {ui.staffId ? <StaffProfile staffId={ui.staffId} /> : null}
      </SheetContent>
    </Sheet>
  );
}
