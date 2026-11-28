import { useState, type ComponentType } from "react";
import { Mail, Phone, Send } from "lucide-react";
import { toast } from "sonner";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { audit, update, useMe } from "@/lib/kpi/store";
import { AUDIENCES, FAQ, GUIDES } from "@/lib/kpi/guides";
import { match } from "@/lib/kpi/format";
import { Empty, Field, Panel, Sel } from "../common";

function Guide() {
  return <Panel bodyClass="p-3"><Tabs defaultValue={AUDIENCES[0]!}>
    <TabsList className="h-auto flex-wrap justify-start">{AUDIENCES.map((a) => <TabsTrigger key={a} value={a} className="text-xs">{a}</TabsTrigger>)}</TabsList>
    {AUDIENCES.map((a) => <TabsContent key={a} value={a}><Accordion type="single" collapsible defaultValue={GUIDES.find((g) => g.audience === a)?.id ?? ""}>
      {GUIDES.filter((g) => g.audience === a).map((g) => <AccordionItem key={g.id} value={g.id}><AccordionTrigger className="text-sm font-semibold">{g.title}</AccordionTrigger><AccordionContent>
        <div className="grid gap-4 text-sm md:grid-cols-2">
          <div className="space-y-3"><div><h3 className="font-semibold">Mục đích</h3><p className="text-muted-foreground">{g.purpose}</p></div><div><h3 className="font-semibold">Các bước thực hiện</h3><ol className="list-decimal space-y-1 pl-5 text-muted-foreground">{g.steps.map((s) => <li key={s}>{s}</li>)}</ol></div></div>
          <div className="space-y-3">{g.fields.length ? <div><h3 className="font-semibold">Giải thích các trường nhập liệu</h3><dl className="space-y-1">{g.fields.map((f) => <div key={f[0]}><dt className="font-medium">{f[0]}</dt><dd className="text-muted-foreground">{f[1]}</dd></div>)}</dl></div> : null}
            <div><h3 className="font-semibold">Lưu ý nghiệp vụ</h3><ul className="list-disc space-y-1 pl-5 text-muted-foreground">{g.notes.map((s) => <li key={s}>{s}</li>)}</ul></div>
            {g.faq.length ? <div><h3 className="font-semibold">Câu hỏi thường gặp</h3>{g.faq.map((f) => <p key={f[0]} className="mb-1"><span className="font-medium">{f[0]}</span> <span className="text-muted-foreground">{f[1]}</span></p>)}</div> : null}</div>
        </div></AccordionContent></AccordionItem>)}</Accordion></TabsContent>)}
  </Tabs></Panel>;
}
function Faq() {
  const [q, setQ] = useState("");
  const list = FAQ.filter((f) => match(`${f[0]} ${f[1]}`, q));
  return <Panel title="Câu hỏi thường gặp" actions={<Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm câu hỏi..." aria-label="Tìm câu hỏi" className="h-8 w-64 text-xs" />}>
    {list.length ? <Accordion type="multiple">{list.map((f) => <AccordionItem key={f[0]} value={f[0]}><AccordionTrigger className="text-left text-sm font-medium">{f[0]}</AccordionTrigger><AccordionContent className="text-sm text-muted-foreground">{f[1]}</AccordionContent></AccordionItem>)}</Accordion> : <Empty title="Không tìm thấy câu hỏi phù hợp" />}</Panel>;
}
function Contact() {
  const meS = useMe();
  const [v, setV] = useState({ type: "Hướng dẫn sử dụng", subject: "", body: "" }); const [err, setErr] = useState<Record<string, string>>({});
  const send = () => {
    const e: Record<string, string> = {};
    if (v.subject.trim().length < 5) e["subject"] = "Tiêu đề tối thiểu 5 ký tự"; if (v.body.trim().length < 20) e["body"] = "Nội dung tối thiểu 20 ký tự";
    setErr(e); if (Object.keys(e).length) return;
    update((d) => audit(d, "Gửi yêu cầu hỗ trợ", `${v.type}: ${v.subject.trim()}`));
    toast.success("Đã ghi nhận yêu cầu hỗ trợ (mô phỏng) – xem tại Nhật ký hệ thống"); setV({ type: v.type, subject: "", body: "" });
  };
  return <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
    <Panel title="Gửi yêu cầu hỗ trợ" desc={`Người gửi: ${meS.name} · ${meS.email}`}><div className="space-y-3">
      <Field label="Loại yêu cầu"><Sel value={v.type} onChange={(x) => setV({ ...v, type: x })} className="h-9" options={["Hướng dẫn sử dụng", "Lỗi hệ thống", "Sai lệch dữ liệu", "Đề xuất cải tiến"].map((x) => ({ v: x, l: x }))} /></Field>
      <Field label="Tiêu đề" required error={err["subject"]}><Input value={v.subject} onChange={(e) => setV({ ...v, subject: e.target.value })} maxLength={150} /></Field>
      <Field label="Nội dung" required error={err["body"]}><Textarea rows={5} value={v.body} onChange={(e) => setV({ ...v, body: e.target.value })} maxLength={2000} /></Field>
      <div className="flex justify-end"><Button onClick={send}><Send />Gửi yêu cầu</Button></div></div></Panel>
    <Panel title="Thông tin liên hệ (giả lập)" className="self-start" bodyClass="space-y-3 text-sm">
      <p className="flex items-center gap-2"><Phone className="h-4 w-4 text-primary" />Tổng đài hỗ trợ: 1900 0000 (giờ hành chính)</p><p className="flex items-center gap-2"><Mail className="h-4 w-4 text-primary" />hotro@kpi360-demo.gov.vn</p>
      <p className="text-xs text-muted-foreground">Đầu mối nghiệp vụ: Phòng Tổ chức cán bộ – Sở Y tế. Đầu mối kỹ thuật: Bộ phận công nghệ thông tin – Văn phòng Sở.</p></Panel></div>;
}
export const SUPPORT: Record<string, ComponentType> = { "/ho-tro/huong-dan": Guide, "/ho-tro/cau-hoi": Faq, "/ho-tro/lien-he": Contact };
