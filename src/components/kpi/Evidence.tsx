import { useState } from "react";
import { Download, Paperclip } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { useCloud } from "@/lib/kpi/cloud";
import { downloadEvidence } from "@/lib/kpi/cloud.functions";

export function EvidenceInput({ value, onChange, className }: { value?: string; onChange: (v: string) => void; className?: string }) {
  const [busy, setBusy] = useState(false); const cloud = useCloud();
  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) return void toast.error("Tệp tối đa 20 MB");
    if (cloud.readOnly) return void toast.warning("Chế độ xem thử không tải tệp lên");
    setBusy(true);
    try {
      const { data } = await supabase.auth.getUser();
      if (!data.user) throw new Error();
      const path = `${data.user.id}/${crypto.randomUUID()}/${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      const { error } = await supabase.storage.from("kpi-evidence").upload(path, file);
      if (error) throw error;
      onChange(`kpi-file:${path}`);
      toast.success("Đã tải tệp lên Lovable Cloud");
    } catch { toast.error("Không tải được tệp. Chỉ nhận PDF, ảnh, Word, Excel, CSV hoặc văn bản, tối đa 20 MB."); }
    finally { setBusy(false); }
  };
  return <div className="min-w-0"><Input type="file" disabled={busy || cloud.readOnly} className={className} onChange={(e) => void upload(e.target.files?.[0])} />{busy ? <p className="mt-1 text-xs text-muted-foreground">Đang tải tệp...</p> : value ? <p className="mt-1 truncate text-xs text-primary">{value.split("/").at(-1)}</p> : null}</div>;
}

export function EvidenceLink({ file }: { file: string }) {
  const download = useServerFn(downloadEvidence);
  if (!file.startsWith("kpi-file:")) return <span className="inline-flex items-center gap-1 text-xs"><Paperclip className="h-3 w-3" />{file}</span>;
  const open = async () => {
    try {
      const r = await download({ data: { file } });
      if (!r.ok) return void toast.error(r.error);
      const a = document.createElement("a"); a.href = r.url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.click();
    } catch { toast.error("Không tải được tệp minh chứng"); }
  };
  return <Button variant="link" size="sm" className="h-auto max-w-full p-0 text-xs" onClick={() => void open()}><Download className="h-3 w-3" /><span className="truncate">{file.split("/").at(-1)}</span></Button>;
}
