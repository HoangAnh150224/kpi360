import { useEffect, useState } from "react";
import { BadgeCheck, Paperclip, Send, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useDb } from "@/lib/kpi/store";
import { askConfirm, openStaff, openTask, useUi } from "@/lib/kpi/ui";
import { A_STATUS, SOURCE, can, managed, unitName } from "@/lib/kpi/roles";
import { DEMO_TODAY, fmt, fmtDate } from "@/lib/kpi/format";
import { isOverdue } from "@/lib/kpi/calc";
import { cancelTask, confirmResult, monthLocked, monthName, updateResult, type ConfirmInput } from "@/lib/kpi/actions";
import type { Assignment } from "@/lib/kpi/types";
import { Bar, Field, Info, Pill, Sel, StatusPill } from "./common";

export function ConfirmDialog({ a, onClose }: { a: Assignment | null; onClose: () => void }) {
  const db = useDb();
  const [v, setV] = useState<ConfirmInput>({ decision: "dat", accepted: 0, quality: 0, onTime: 0, objective: false, note: "" });
  const [err, setErr] = useState("");
  useEffect(() => { if (a) { const late = !!a.doneAt && a.doneAt.slice(0, 10) > a.due; setV({ decision: "dat", accepted: Math.min(a.done, a.qty), quality: Math.min(a.done, a.qty), onTime: late ? 0 : Math.min(a.done, a.qty), objective: false, note: "" }); setErr(""); } }, [a]);
  if (!a) return null;
  const s = db.staff.find((x) => x.id === a.staffId);
  const save = () => {
    if (v.decision === "dat" || v.decision === "mot_phan") {
      if (v.accepted < 0 || v.accepted > a.qty) return setErr("Khối lượng công nhận phải từ 0 đến khối lượng giao");
      if (v.quality > v.accepted || v.onTime > v.accepted) return setErr("Khối lượng đạt chất lượng/tiến độ không vượt khối lượng công nhận");
      if (v.accepted !== a.done && !v.note.trim()) return setErr("Điều chỉnh khối lượng so với báo cáo phải có giải trình");
    } else if (!v.note.trim()) return setErr("Vui lòng nhập nội dung yêu cầu / lý do");
    if (v.objective && !v.note.trim()) return setErr("Ghi nhận nguyên nhân khách quan phải có căn cứ");
    confirmResult(a.id, v);
    toast.success("Đã ghi nhận kết quả xác nhận – điểm KPI và dashboard đã cập nhật");
    onClose();
  };
  const num = (k: "accepted" | "quality" | "onTime") => <Input type="number" min={0} max={a.qty} value={v[k]} onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })} className="h-8" />;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>Xác nhận kết quả nhiệm vụ</DialogTitle><DialogDescription>{a.name} · {s?.name} · {monthName(a.month)}</DialogDescription></DialogHeader>
        <dl className="grid grid-cols-2 gap-3 rounded-md bg-muted p-3 sm:grid-cols-4">
          <Info label="Khối lượng giao">{fmt(a.qty)} {a.unit}</Info><Info label="Báo cáo hoàn thành">{fmt(a.done)} {a.unit}</Info>
          <Info label="Khối lượng quy đổi">{fmt(a.qty * a.w)}</Info><Info label="Hạn / hoàn thành">{fmtDate(a.due)} / {fmtDate(a.doneAt)}</Info>
          <Info label="Số lần chưa đạt">{a.fails}</Info><Info label="Số lần chậm">{a.lates}</Info>
          <div className="col-span-2"><dt className="text-xs text-muted-foreground">Minh chứng</dt><dd className="flex flex-wrap gap-1 text-xs">{a.evidence.length ? a.evidence.map((f) => <Pill key={f}><Paperclip className="mr-1 h-3 w-3" />{f}</Pill>) : "Chưa có"}</dd></div>
        </dl>
        {a.result ? <p className="text-xs text-muted-foreground">Kết quả báo cáo: {a.result}</p> : null}
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Kết luận" required className="sm:col-span-4"><Sel value={v.decision} onChange={(d) => setV({ ...v, decision: d as ConfirmInput["decision"] })} options={[{ v: "dat", l: "Xác nhận đạt" }, { v: "mot_phan", l: "Xác nhận một phần" }, { v: "bo_sung", l: "Yêu cầu bổ sung" }, { v: "chua_dat", l: "Xác nhận chưa đạt (ghi nhận 01 lần chưa đạt)" }]} className="h-9" /></Field>
          {v.decision === "dat" || v.decision === "mot_phan" ? <>
            <Field label="Được công nhận" required>{num("accepted")}</Field><Field label="Đạt chất lượng" required>{num("quality")}</Field><Field label="Đúng tiến độ" required>{num("onTime")}</Field>
            <Field label="Quy đổi công nhận"><Input readOnly value={fmt(v.accepted * a.w)} className="h-8 bg-muted" /></Field>
          </> : null}
          <label className="flex items-center gap-2 text-xs sm:col-span-4"><Checkbox checked={v.objective} onCheckedChange={(c) => setV({ ...v, objective: c === true })} />Ghi nhận nguyên nhân khách quan (không trừ điểm chất lượng/tiến độ của sản phẩm này)</label>
          <Field label="Nhận xét / giải trình" className="sm:col-span-4" error={err}><Textarea rows={2} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} /></Field>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Hủy</Button><Button onClick={save}><BadgeCheck />Ghi nhận</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function UpdateForm({ a }: { a: Assignment }) {
  const [v, setV] = useState({ done: a.done, result: a.result, file: "", quality: "Đạt", issue: "", lateReason: "", extend: "", doneAt: DEMO_TODAY });
  const [err, setErr] = useState<Record<string, string>>({});
  useEffect(() => { setV({ done: a.done, result: a.result, file: "", quality: "Đạt", issue: "", lateReason: "", extend: "", doneAt: DEMO_TODAY }); setErr({}); }, [a.id, a.done, a.result]);
  const late = DEMO_TODAY > a.due;
  const go = (submit: boolean) => {
    const e: Record<string, string> = {};
    if (Number.isNaN(v.done) || v.done < 0) e["done"] = "Khối lượng không hợp lệ";
    if (v.done > a.qty * 1.5) e["done"] = "Khối lượng vượt quá 150% khối lượng giao, vui lòng kiểm tra lại";
    if (submit && v.done <= 0) e["done"] = "Cần nhập khối lượng đã hoàn thành trước khi gửi xác nhận";
    if (submit && !v.result.trim()) e["result"] = "Nhập kết quả thực hiện";
    if (submit && a.evidence.length === 0 && !v.file) e["file"] = "Cần ít nhất một tệp minh chứng";
    if (submit && late && !v.lateReason.trim()) e["late"] = "Nhiệm vụ đã quá hạn, vui lòng nêu nguyên nhân chậm tiến độ";
    setErr(e);
    if (Object.keys(e).length) return;
    const run = () => { updateResult(a.id, v, submit); toast.success(submit ? "Đã gửi lãnh đạo xác nhận hoàn thành" : "Đã lưu cập nhật kết quả"); };
    if (submit) askConfirm({ title: "Gửi xác nhận hoàn thành?", desc: "Sau khi gửi, bạn không sửa được kết quả cho đến khi lãnh đạo xử lý.", onOk: run }); else run();
  };
  return (
    <div className="space-y-3 rounded-md border p-3">
      <h3 className="text-sm font-semibold">Cập nhật kết quả thực hiện</h3>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={`Đã hoàn thành (${a.unit})`} required error={err["done"]} hint="Nhập tổng theo lô"><Input type="number" min={0} value={v.done} onChange={(e) => setV({ ...v, done: Number(e.target.value) })} className="h-8" /></Field>
        <Field label="Còn lại"><Input readOnly value={fmt(Math.max(0, a.qty - v.done))} className="h-8 bg-muted" /></Field>
        <Field label="Tỷ lệ hoàn thành"><Input readOnly value={`${fmt(Math.min(100, (v.done / a.qty) * 100))}%`} className="h-8 bg-muted" /></Field>
        <Field label="Ngày hoàn thành thực tế"><Input type="date" value={v.doneAt} max={DEMO_TODAY} onChange={(e) => setV({ ...v, doneAt: e.target.value })} className="h-8" /></Field>
        <Field label="Đánh giá chất lượng sơ bộ"><Sel value={v.quality} onChange={(x) => setV({ ...v, quality: x })} options={["Đạt", "Đạt một phần", "Cần hoàn thiện"].map((x) => ({ v: x, l: x }))} /></Field>
        <Field label="Tệp minh chứng" error={err["file"]}><Input type="file" className="h-8 text-xs" onChange={(e) => setV({ ...v, file: e.target.files?.[0]?.name ?? "" })} /></Field>
        <Field label="Kết quả thực hiện, sản phẩm đầu ra" className="sm:col-span-3" error={err["result"]}><Textarea rows={2} value={v.result} onChange={(e) => setV({ ...v, result: e.target.value })} /></Field>
        <Field label="Khó khăn, vướng mắc" className="sm:col-span-3"><Input value={v.issue} onChange={(e) => setV({ ...v, issue: e.target.value })} className="h-8" /></Field>
        <Field label="Nguyên nhân chậm tiến độ" error={err["late"]} className="sm:col-span-2"><Input value={v.lateReason} onChange={(e) => setV({ ...v, lateReason: e.target.value })} className="h-8" /></Field>
        <Field label="Đề xuất điều chỉnh / gia hạn"><Input value={v.extend} onChange={(e) => setV({ ...v, extend: e.target.value })} className="h-8" /></Field>
      </div>
      <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" size="sm" onClick={() => go(false)}><Save />Lưu cập nhật</Button><Button size="sm" onClick={() => go(true)}><Send />Gửi xác nhận hoàn thành</Button></div>
    </div>
  );
}

export function TaskSheet() {
  const ui = useUi(); const db = useDb();
  const [cf, setCf] = useState<Assignment | null>(null);
  const a = db.assignments.find((x) => x.id === ui.taskId);
  const s = a ? db.staff.find((x) => x.id === a.staffId) : null;
  const meId = db.personas[db.ui.role];
  const locked = a ? monthLocked(db, a.month) : true;
  const mine = a?.staffId === meId;
  const mgr = a ? can(db, "confirm") && managed(db).some((x) => x.id === a.staffId) : false;
  const tpl = a ? db.templates.find((t) => t.id === a.tplId) : null;
  return (
    <>
      <Sheet open={!!a} onOpenChange={(o) => !o && openTask(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          {a && s ? (
            <>
              <SheetHeader><SheetTitle>{a.name}</SheetTitle><SheetDescription>Mã {a.tplId} · {monthName(a.month)} · {SOURCE[a.source]}</SheetDescription></SheetHeader>
              <div className="mt-4 space-y-4">
                <div className="flex flex-wrap items-center gap-2"><StatusPill map={A_STATUS} k={a.status} />{isOverdue(a) ? <Pill cls="bg-destructive/10 text-destructive border-destructive/20">Quá hạn</Pill> : null}{a.objective ? <Pill>Nguyên nhân khách quan</Pill> : null}</div>
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <Info label="Người thực hiện"><button type="button" className="cursor-pointer text-info hover:underline" onClick={() => openStaff(s.id)}>{s.name}</button></Info>
                  <Info label="Đơn vị">{unitName(db, s.unitId)}</Info><Info label="Người giao">{db.staff.find((x) => x.id === a.assignerId)?.name ?? "—"}</Info>
                  <Info label="Ngày giao">{fmtDate(a.assignedAt)}</Info><Info label="Ngày bắt đầu">{fmtDate(a.start)}</Info><Info label="Hạn hoàn thành">{fmtDate(a.due)}</Info>
                  <Info label="Số lượng giao">{fmt(a.qty)} {a.unit}</Info><Info label="Hệ số quy đổi">{fmt(a.w)}</Info><Info label="Khối lượng quy đổi">{fmt(a.qty * a.w)}</Info>
                  <Info label="Đã hoàn thành">{fmt(a.done)} {a.unit}</Info><Info label="Được công nhận">{fmt(a.accepted)}</Info><Info label="Đạt chất lượng / đúng tiến độ">{fmt(a.quality)} / {fmt(a.onTime)}</Info>
                </dl>
                <div><div className="mb-1 flex justify-between text-xs text-muted-foreground"><span>Tiến độ khối lượng</span><span>{fmt(Math.min(100, (a.done / a.qty) * 100))}%</span></div><Bar value={(a.done / a.qty) * 100} /></div>
                {tpl ? <div className="rounded-md bg-muted p-3 text-xs"><p><b>Sản phẩm đầu ra:</b> {tpl.output}</p><p><b>Tiêu chuẩn chất lượng:</b> {tpl.quality}</p><p><b>Yêu cầu tiến độ:</b> {tpl.timing}</p><p><b>Yêu cầu minh chứng:</b> {tpl.evidence}</p></div> : null}
                {a.note ? <p className="text-xs"><b>Ghi chú:</b> {a.note}</p> : null}
                {a.result ? <p className="text-xs"><b>Kết quả thực hiện:</b> {a.result}</p> : null}
                <div><h3 className="mb-1 text-sm font-semibold">Sản phẩm và minh chứng</h3><div className="flex flex-wrap gap-1.5">{a.evidence.length ? a.evidence.map((f) => <button key={f} type="button" className="cursor-pointer" onClick={() => toast.info(`Tệp “${f}” là minh chứng giả lập, không có nội dung để tải.`)}><Pill><Paperclip className="mr-1 h-3 w-3" />{f}</Pill></button>) : <span className="text-xs text-muted-foreground">Chưa có minh chứng</span>}</div></div>
                {mine && !locked && ["da_giao", "dang_thuc_hien", "yeu_cau_bo_sung"].includes(a.status) ? <UpdateForm a={a} /> : null}
                {mgr && !locked ? <div className="flex flex-wrap gap-2">
                  {a.status === "cho_xac_nhan" ? <Button size="sm" onClick={() => setCf(a)}><BadgeCheck />Xác nhận kết quả</Button> : null}
                  {["du_thao", "da_giao", "dang_thuc_hien"].includes(a.status) ? <Button size="sm" variant="outline" onClick={() => askConfirm({ title: "Hủy bỏ nhiệm vụ này?", desc: "Nhiệm vụ bị hủy không được tính vào khối lượng giao của kỳ.", danger: true, okText: "Hủy bỏ nhiệm vụ", onOk: () => { cancelTask(a.id, "Người giao hủy bỏ"); toast.success("Đã hủy bỏ nhiệm vụ"); } })}>Hủy bỏ nhiệm vụ</Button> : null}
                </div> : null}
                {locked ? <p className="text-xs text-muted-foreground">Kỳ đã khóa – chỉ xem, không chỉnh sửa.</p> : null}
                <div><h3 className="mb-2 text-sm font-semibold">Lịch sử cập nhật</h3>
                  {a.log.length ? <ol className="space-y-2 border-l pl-4">{[...a.log].reverse().map((l, i) => <li key={i} className="relative text-xs"><span className="absolute -left-[21px] top-1 h-2 w-2 rounded-full bg-primary" /><p className="font-medium">{l.text}</p><p className="text-muted-foreground">{l.by} · {fmtDate(l.t)}</p></li>)}</ol> : <p className="text-xs text-muted-foreground">Chưa có lịch sử cập nhật chi tiết (dữ liệu khởi tạo).</p>}
                </div>
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
      <ConfirmDialog a={cf} onClose={() => setCf(null)} />
    </>
  );
}
