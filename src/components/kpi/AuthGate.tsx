import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { leaveCloud, loadCloud, refreshIfIdle, signOut } from "@/lib/kpi/cloud";
import { setupAdmin, setupStatus } from "@/lib/kpi/cloud.functions";
import { Field } from "./common";

type State = { k: "boot" } | { k: "out"; setup: boolean } | { k: "load" } | { k: "ready" } | { k: "err"; msg: string };

export function Spinner({ text }: { text: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background" role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-3 text-sm text-muted-foreground">
        <span className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        {text}
      </div>
    </div>
  );
}

export function AuthFrame({ title, desc, children }: { title: string; desc: string; children: ReactNode }) {
  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="hidden flex-col justify-between bg-navy p-10 text-navy-foreground lg:flex">
        <div className="flex items-center gap-3">
          <svg viewBox="0 0 64 64" className="h-11 w-11 shrink-0" aria-hidden><rect width="64" height="64" rx="14" className="fill-navy-soft" /><path d="M32 12a20 20 0 1 0 20 20" fill="none" className="stroke-primary" strokeWidth="7" strokeLinecap="round" /><path d="M22 40V30m10 10V22m10 18v-6" className="stroke-navy-foreground" strokeWidth="6" strokeLinecap="round" /></svg>
          <div className="leading-tight"><div className="text-xl font-semibold">KPI 360</div><div className="text-xs text-navy-foreground/70">Quản lý hiệu suất và đánh giá chất lượng</div></div>
        </div>
        <div>
          <p className="max-w-md text-2xl font-semibold leading-snug">Theo dõi, đánh giá và xếp loại chất lượng cán bộ, công chức, viên chức trên một hệ thống thống nhất.</p>
          <p className="mt-4 max-w-md text-sm text-navy-foreground/70">Căn cứ Nghị định 335/2025/NĐ-CP và Nghị định 233/2026/NĐ-CP.</p>
        </div>
        <p className="flex items-center gap-2 text-xs text-navy-foreground/70"><ShieldCheck className="h-4 w-4 text-primary" />Mỗi tài khoản chỉ thấy dữ liệu trong phạm vi được phân quyền.</p>
      </aside>
      <main className="flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-sm">
          <div className="mb-6 text-lg font-semibold text-navy lg:hidden">KPI 360</div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">{desc}</p>
          <div className="mt-6">{children}</div>
        </div>
      </main>
    </div>
  );
}

function SignIn({ setup }: { setup: boolean }) {
  const [mode, setMode] = useState<"in" | "forgot">("in");
  const [email, setEmail] = useState(""); const [pw, setPw] = useState(""); const [pw2, setPw2] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [setupCode, setSetupCode] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr("");
    const mail = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(mail)) return setErr("Nhập địa chỉ email hợp lệ");
    setBusy(true);
    try {
      if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(mail, { redirectTo: `${window.location.origin}/reset-password` });
        if (error) return setErr("Không gửi được email đặt lại mật khẩu. Hãy thử lại sau ít phút.");
        toast.success("Nếu email có tài khoản, hướng dẫn đặt lại mật khẩu đã được gửi.");
        return setMode("in");
      }
      if (setup) {
        if (pw.length < 8) return setErr("Mật khẩu tối thiểu 8 ký tự");
        if (pw !== pw2) return setErr("Mật khẩu nhập lại không khớp");
        const r = await setupAdmin({ data: { email: mail, password: pw, setupCode } });
        if (!r.ok) return setErr(r.error);
      }
      const { error } = await supabase.auth.signInWithPassword({ email: mail, password: pw });
      if (error) setErr(/banned/i.test(error.message) ? "Tài khoản đã bị khóa. Hãy liên hệ quản trị hệ thống." : "Email hoặc mật khẩu không đúng");
    } catch { setErr("Không kết nối được máy chủ. Hãy thử lại."); } finally { setBusy(false); }
  };
  const title = mode === "forgot" ? "Quên mật khẩu" : setup ? "Thiết lập quản trị hệ thống" : "Đăng nhập";
  const desc = mode === "forgot" ? "Nhập email đăng nhập, hệ thống sẽ gửi liên kết đặt lại mật khẩu." : setup ? "Hệ thống chưa có tài khoản nào. Tạo tài khoản quản trị đầu tiên để cấp tài khoản cho cán bộ." : "Dùng tài khoản do quản trị hệ thống cấp.";
  return (
    <AuthFrame title={title} desc={desc}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {setup ? <Field label="Mã thiết lập" required><Input type="password" autoComplete="off" value={setupCode} onChange={(e) => setSetupCode(e.target.value)} /></Field> : null}
        <Field label="Email" required><Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        {mode === "in" ? <Field label="Mật khẩu" required><Input type="password" autoComplete={setup ? "new-password" : "current-password"} value={pw} onChange={(e) => setPw(e.target.value)} /></Field> : null}
        {mode === "in" && setup ? <Field label="Nhập lại mật khẩu" required><Input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field> : null}
        {err ? <p role="alert" className="text-sm text-destructive">{err}</p> : null}
        <Button type="submit" className="w-full" disabled={busy}>{busy ? "Đang xử lý..." : mode === "forgot" ? "Gửi liên kết đặt lại" : setup ? "Tạo tài khoản quản trị" : "Đăng nhập"}</Button>
        {setup ? null : <button type="button" className="block w-full cursor-pointer text-center text-sm text-primary hover:underline" onClick={() => { setErr(""); setMode(mode === "in" ? "forgot" : "in"); }}>{mode === "in" ? "Quên mật khẩu?" : "Quay lại đăng nhập"}</button>}
      </form>
    </AuthFrame>
  );
}

/** Cổng đăng nhập: chỉ hiển thị ứng dụng khi đã đăng nhập và đã tải dữ liệu theo phạm vi của tài khoản. */
export function CloudGate({ children }: { children: ReactNode }) {
  const [st, setSt] = useState<State>({ k: "boot" });
  useEffect(() => {
    let alive = true; let uid: string | null = null;
    const enter = async (id: string) => {
      if (uid === id) return;
      uid = id; setSt({ k: "load" });
      const r = await loadCloud().catch(() => ({ ok: false as const, error: "Không tải được dữ liệu từ máy chủ. Hãy thử lại." }));
      if (alive && uid === id) setSt(r.ok ? { k: "ready" } : { k: "err", msg: r.error });
    };
    const leave = async () => {
      uid = null; leaveCloud();
      const s = await setupStatus().catch(() => ({ needsSetup: false }));
      if (alive && uid === null) setSt({ k: "out", setup: s.needsSetup });
    };
    void supabase.auth.getSession().then(({ data }) => (data.session ? enter(data.session.user.id) : leave()));
    const { data: sub } = supabase.auth.onAuthStateChange((ev, session) => {
      // Hoãn sang lượt sau: không gọi máy chủ trong lúc thư viện xác thực đang giữ khóa phiên.
      if (ev === "SIGNED_IN" && session) setTimeout(() => void enter(session.user.id), 0);
      if (ev === "SIGNED_OUT") setTimeout(() => void leave(), 0);
    });
    const onFocus = () => refreshIfIdle();
    window.addEventListener("focus", onFocus);
    return () => { alive = false; sub.subscription.unsubscribe(); window.removeEventListener("focus", onFocus); };
  }, []);
  if (st.k === "boot") return <Spinner text="Đang kiểm tra phiên đăng nhập..." />;
  if (st.k === "load") return <Spinner text="Đang tải dữ liệu KPI 360..." />;
  if (st.k === "out") return <SignIn setup={st.setup} />;
  if (st.k === "err") return (
    <AuthFrame title="Chưa vào được hệ thống" desc={st.msg}>
      <div className="flex gap-2"><Button onClick={() => window.location.reload()}>Thử lại</Button><Button variant="outline" onClick={() => void signOut()}>Đăng xuất</Button></div>
    </AuthFrame>
  );
  return <>{children}</>;
}
