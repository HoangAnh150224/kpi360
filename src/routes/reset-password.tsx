import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { AuthFrame } from "@/components/kpi/AuthGate";
import { Field } from "@/components/kpi/common";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Đặt lại mật khẩu – KPI 360" },
      { name: "description", content: "Đặt mật khẩu mới cho tài khoản KPI 360." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Đặt lại mật khẩu – KPI 360" },
      { property: "og:description", content: "Đặt mật khẩu mới cho tài khoản KPI 360." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPassword,
});

function ResetPassword() {
  const navigate = useNavigate();
  const [ready, setReady] = useState<boolean | null>(null);
  const [a, setA] = useState(""); const [b, setB] = useState(""); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => {
    const recovery = window.location.hash.includes("type=recovery");
    const { data: sub } = supabase.auth.onAuthStateChange((ev, session) => { if (ev === "PASSWORD_RECOVERY" || (recovery && session)) setReady(true); });
    void supabase.auth.getSession().then(({ data }) => setReady((r) => r ?? (recovery && data.session ? true : recovery ? null : false)));
    const t = setTimeout(() => setReady((r) => r ?? false), 6000);
    return () => { sub.subscription.unsubscribe(); clearTimeout(t); };
  }, []);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr("");
    if (a.length < 8) return setErr("Mật khẩu mới tối thiểu 8 ký tự");
    if (a !== b) return setErr("Mật khẩu nhập lại không khớp");
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: a });
    setBusy(false);
    if (error) return setErr("Không đặt được mật khẩu mới. Hãy chọn mật khẩu khác hoặc yêu cầu liên kết mới.");
    toast.success("Đã đặt mật khẩu mới");
    void navigate({ to: "/", replace: true });
  };
  if (ready === false) return (
    <AuthFrame title="Liên kết không còn hiệu lực" desc="Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn. Hãy yêu cầu liên kết mới từ màn hình đăng nhập.">
      <Button onClick={() => void navigate({ to: "/", replace: true })}>Về màn hình đăng nhập</Button>
    </AuthFrame>
  );
  return (
    <AuthFrame title="Đặt lại mật khẩu" desc="Nhập mật khẩu mới cho tài khoản của bạn.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Mật khẩu mới" required><Input type="password" autoComplete="new-password" value={a} onChange={(e) => setA(e.target.value)} /></Field>
        <Field label="Nhập lại mật khẩu mới" required><Input type="password" autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} /></Field>
        {err ? <p role="alert" className="text-sm text-destructive">{err}</p> : null}
        <Button type="submit" className="w-full" disabled={busy || ready !== true}>{busy ? "Đang lưu..." : "Lưu mật khẩu mới"}</Button>
      </form>
    </AuthFrame>
  );
}
