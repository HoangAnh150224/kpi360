import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { useLocation } from "@tanstack/react-router";
import { Bell, CheckCheck, ChevronRight, CircleHelp, Database, Eye, KeyRound, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Search, User } from "lucide-react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { update, useDb, useIx, useMe } from "@/lib/kpi/store";
import { loadCloud, signOut, useCloud } from "@/lib/kpi/cloud";
import { supabase } from "@/integrations/supabase/client";
import { CloudGate, Spinner } from "./AuthGate";
import { ALL_ITEMS, MENU, allowed, findItem, groupOf, noticesFor, pendingCounts } from "@/lib/kpi/menu";
import { ROLES, roleName, unitName } from "@/lib/kpi/roles";
import { fmtDate, initials, match } from "@/lib/kpi/format";
import { askConfirm, openHelp, openStaff, useUi } from "@/lib/kpi/ui";
import { GUIDES } from "@/lib/kpi/guides";
import type { RoleKey } from "@/lib/kpi/types";
import { Field, Sel } from "./common";
import { AppLink, useGo } from "./nav";
import { StaffSheet } from "./StaffProfile";
import { TaskSheet } from "./TaskSheet";

function useHydrated() { return useSyncExternalStore(() => () => {}, () => true, () => false); }

function Logo({ small }: { small?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <svg viewBox="0 0 64 64" className="h-9 w-9 shrink-0" aria-hidden><rect width="64" height="64" rx="14" className="fill-navy-soft" /><path d="M32 12a20 20 0 1 0 20 20" fill="none" className="stroke-primary" strokeWidth="7" strokeLinecap="round" /><path d="M22 40V30m10 10V22m10 18v-6" className="stroke-navy-foreground" strokeWidth="6" strokeLinecap="round" /></svg>
      {small ? null : <div className="min-w-0 leading-tight"><div className="text-base font-semibold text-navy-foreground">KPI 360</div><div className="truncate text-[11px] text-navy-foreground/70">Quản lý hiệu suất và đánh giá chất lượng</div></div>}
    </div>
  );
}

function SideNav({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const db = useDb(); const ix = useIx();
  const { pathname } = useLocation();
  const counts = useMemo(() => pendingCounts(db, ix), [db, ix]);
  return (
    <nav aria-label="Menu chức năng" className="flex-1 space-y-3 overflow-y-auto px-2 py-3">
      {MENU.map((g) => {
        const items = g.items.filter((i) => allowed(i, db.ui.role));
        if (!items.length) return null;
        return (
          <div key={g.title}>
            {collapsed ? <div className="mx-2 mb-1 border-t border-sidebar-border" /> : <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-navy-foreground/55">{g.title}</div>}
            <ul className="space-y-0.5">
              {items.map((it) => {
                const active = pathname === it.path;
                const n = it.badge ? counts[it.badge] ?? 0 : 0;
                return (
                  <li key={it.path}>
                    <AppLink href={it.path} title={it.label} {...(onNavigate ? { onClick: onNavigate } : {})} className={cn("relative flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[13px] transition-colors", active ? "bg-primary font-medium text-primary-foreground" : "text-navy-foreground/85 hover:bg-navy-soft hover:text-navy-foreground", collapsed && "justify-center")}>
                      <it.icon className="h-4 w-4 shrink-0" />
                      {collapsed ? null : <span className="min-w-0 flex-1 truncate">{it.label}</span>}
                      {n > 0 ? <span className={cn("rounded-full px-1.5 text-[10px] font-semibold leading-4", active ? "bg-primary-foreground text-primary" : "bg-warning text-navy", collapsed && "absolute right-0.5 top-0.5")}>{n > 99 ? "99+" : n}</span> : null}
                    </AppLink>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

function GlobalSearch() {
  const db = useDb(); const go = useGo();
  const [q, setQ] = useState(""); const [open, setOpen] = useState(false);
  const res = useMemo(() => {
    if (q.trim().length < 2) return { staff: [], menu: [], tpl: [] };
    return {
      staff: db.staff.filter((s) => match(`${s.name} ${s.code}`, q)).slice(0, 6),
      menu: ALL_ITEMS.filter((i) => allowed(i, db.ui.role) && match(i.label, q)).slice(0, 5),
      tpl: ALL_ITEMS.some((i) => i.path === "/danh-muc/nhiem-vu" && allowed(i, db.ui.role)) ? db.templates.filter((t) => match(`${t.id} ${t.name}`, q)).slice(0, 4) : [],
    };
  }, [q, db]);
  const none = !res.staff.length && !res.menu.length && !res.tpl.length;
  return (
    <Popover open={open && q.trim().length >= 2} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <div className="relative hidden w-56 lg:block xl:w-72">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
          <Input value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} placeholder="Tìm cán bộ, chức năng, nhiệm vụ..." aria-label="Tìm kiếm toàn hệ thống" className="h-8 bg-background pl-8 text-xs" />
        </div>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-1" onOpenAutoFocus={(e) => e.preventDefault()}>
        {none ? <p className="p-3 text-center text-xs text-muted-foreground">Không tìm thấy kết quả</p> : null}
        {res.staff.length ? <p className="px-2 pt-1 text-[11px] font-semibold uppercase text-muted-foreground">Cán bộ</p> : null}
        {res.staff.map((s) => <button key={s.id} type="button" className="flex w-full cursor-pointer flex-col rounded px-2 py-1.5 text-left text-xs hover:bg-accent" onClick={() => { openStaff(s.id); setOpen(false); }}><span className="font-medium">{s.name}</span><span className="text-muted-foreground">{s.code} · {unitName(db, s.unitId)}</span></button>)}
        {res.menu.length ? <p className="px-2 pt-1 text-[11px] font-semibold uppercase text-muted-foreground">Chức năng</p> : null}
        {res.menu.map((i) => <button key={i.path} type="button" className="flex w-full cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-accent" onClick={() => { go(i.path); setOpen(false); setQ(""); }}><i.icon className="h-3.5 w-3.5" />{i.label}</button>)}
        {res.tpl.length ? <p className="px-2 pt-1 text-[11px] font-semibold uppercase text-muted-foreground">Danh mục nhiệm vụ</p> : null}
        {res.tpl.map((t) => <button key={t.id} type="button" className="flex w-full cursor-pointer rounded px-2 py-1.5 text-left text-xs hover:bg-accent" onClick={() => { go("/danh-muc/nhiem-vu"); setOpen(false); setQ(""); }}>{t.id} – {t.name}</button>)}
      </PopoverContent>
    </Popover>
  );
}

function NoticeBell() {
  const db = useDb(); const go = useGo();
  const list = useMemo(() => noticesFor(db), [db]);
  const unread = list.filter((n) => !n.read).length;
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative h-8 w-8" aria-label={`Thông báo, ${unread} chưa đọc`}>
          <Bell />{unread ? <span className="absolute -right-0.5 -top-0.5 rounded-full bg-destructive px-1 text-[10px] font-semibold leading-4 text-destructive-foreground">{unread}</span> : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <span className="text-sm font-semibold">Thông báo</span>
          <Button variant="ghost" size="sm" className="h-7" onClick={() => update((d) => { const id = d.personas[d.ui.role]; d.notices.forEach((n) => { if (n.to === id || n.roles.includes(d.ui.role)) n.read = true; }); })}><CheckCheck />Đánh dấu tất cả đã đọc</Button>
        </div>
        <ul className="max-h-96 overflow-y-auto">
          {list.slice(0, 12).map((n) => (
            <li key={n.id}>
              <button type="button" className={cn("flex w-full cursor-pointer flex-col gap-0.5 border-b px-3 py-2 text-left hover:bg-accent/60", !n.read && "bg-accent/40")} onClick={() => { update((d) => { const x = d.notices.find((y) => y.id === n.id); if (x) x.read = true; }); setOpen(false); go(n.link); }}>
                <span className="flex items-center gap-1.5 text-xs font-medium">{!n.read ? <span className="h-1.5 w-1.5 rounded-full bg-primary" /> : null}{n.title}</span>
                <span className="line-clamp-2 text-xs text-muted-foreground">{n.body}</span>
                <span className="text-[11px] text-muted-foreground">{n.type} · {fmtDate(n.date)}</span>
              </button>
            </li>
          ))}
          {list.length === 0 ? <li className="p-4 text-center text-xs text-muted-foreground">Không có thông báo</li> : null}
        </ul>
        <div className="p-2"><Button variant="outline" size="sm" className="w-full" onClick={() => { setOpen(false); go("/tong-quan/thong-bao"); }}>Xem toàn bộ</Button></div>
      </PopoverContent>
    </Popover>
  );
}

function PasswordDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [v, setV] = useState({ old: "", a: "", b: "" });
  const [err, setErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const e: Record<string, string> = {};
    if (!v.old) e["old"] = "Nhập mật khẩu hiện tại";
    if (v.a.length < 8) e["a"] = "Mật khẩu mới tối thiểu 8 ký tự";
    if (v.a !== v.b) e["b"] = "Mật khẩu nhập lại không khớp";
    setErr(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: v.a, current_password: v.old });
    setBusy(false);
    if (error) return setErr({ old: /current|invalid|credential/i.test(error.message) ? "Mật khẩu hiện tại không đúng" : "Không đổi được mật khẩu. Hãy chọn mật khẩu khác." });
    toast.success("Đã đổi mật khẩu");
    setV({ old: "", a: "", b: "" }); onClose();
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Đổi mật khẩu</DialogTitle><DialogDescription>Mật khẩu mới có hiệu lực ngay cho lần đăng nhập sau.</DialogDescription></DialogHeader>
        <div className="space-y-3">
          <Field label="Mật khẩu hiện tại" required error={err["old"]}><Input type="password" value={v.old} onChange={(e) => setV({ ...v, old: e.target.value })} /></Field>
          <Field label="Mật khẩu mới" required error={err["a"]}><Input type="password" value={v.a} onChange={(e) => setV({ ...v, a: e.target.value })} /></Field>
          <Field label="Nhập lại mật khẩu mới" required error={err["b"]}><Input type="password" value={v.b} onChange={(e) => setV({ ...v, b: e.target.value })} /></Field>
        </div>
        <DialogFooter><Button variant="outline" onClick={onClose}>Hủy</Button><Button onClick={() => void save()} disabled={busy}>{busy ? "Đang lưu..." : "Lưu thay đổi"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function HelpDrawer() {
  const ui = useUi();
  const g = GUIDES.find((x) => x.id === ui.help) ?? GUIDES.find((x) => x.id === "chung");
  return (
    <Sheet open={ui.help != null} onOpenChange={(o) => !o && openHelp(null)}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        {g ? (
          <>
            <SheetHeader><SheetTitle>{g.title}</SheetTitle><SheetDescription>{g.audience}</SheetDescription></SheetHeader>
            <div className="mt-4 space-y-4 text-sm">
              <div><h3 className="mb-1 font-semibold">Mục đích</h3><p className="text-muted-foreground">{g.purpose}</p></div>
              <div><h3 className="mb-1 font-semibold">Các bước thực hiện</h3><ol className="list-decimal space-y-1 pl-5 text-muted-foreground">{g.steps.map((s) => <li key={s}>{s}</li>)}</ol></div>
              {g.fields.length ? <div><h3 className="mb-1 font-semibold">Giải thích các trường</h3><dl className="space-y-1.5">{g.fields.map((f) => <div key={f[0]}><dt className="font-medium">{f[0]}</dt><dd className="text-muted-foreground">{f[1]}</dd></div>)}</dl></div> : null}
              {g.notes.length ? <div><h3 className="mb-1 font-semibold">Lưu ý nghiệp vụ</h3><ul className="list-disc space-y-1 pl-5 text-muted-foreground">{g.notes.map((s) => <li key={s}>{s}</li>)}</ul></div> : null}
              {g.faq.length ? <div><h3 className="mb-1 font-semibold">Câu hỏi thường gặp</h3>{g.faq.map((f) => <div key={f[0]} className="mb-2"><p className="font-medium">{f[0]}</p><p className="text-muted-foreground">{f[1]}</p></div>)}</div> : null}
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function ConfirmHost() {
  const ui = useUi(); const c = ui.confirm;
  return (
    <AlertDialog open={c != null} onOpenChange={(o) => !o && askConfirm(null)}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>{c?.title}</AlertDialogTitle><AlertDialogDescription>{c?.desc ?? "Vui lòng xác nhận để tiếp tục."}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Hủy</AlertDialogCancel>
          <AlertDialogAction className={c?.danger ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : ""} onClick={() => { c?.onOk(); askConfirm(null); }}>{c?.okText ?? "Xác nhận"}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const db = useDb(); const meS = useMe(); const go = useGo();
  const { pathname } = useLocation();
  const [mobile, setMobile] = useState(false);
  const [pw, setPw] = useState(false);
  const collapsed = db.ui.collapsed;
  const item = findItem(pathname);
  const crumbs = pathname.startsWith("/can-bo/") ? ["Danh mục", "Danh mục cán bộ", "Hồ sơ cán bộ"] : item ? [groupOf(item.path), item.label] : ["Tổng quan"];
  const cloud = useCloud();
  const canSwitch = cloud.role === "qt_he_thong";
  const setRole = (r: string) => {
    void loadCloud(r as RoleKey).then((res) => {
      if (!res.ok) return void toast.error(res.error);
      const cur = findItem(pathname);
      if (cur && !allowed(cur, r as RoleKey)) go("/");
      toast.info(r === cloud.role ? "Đã trở về vai trò của bạn" : `Đang xem thử vai trò: ${roleName(r as RoleKey)} – chỉ xem, không ghi dữ liệu`);
    }).catch(() => toast.error("Không tải được dữ liệu của vai trò này"));
  };
  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <aside className={cn("sticky top-0 hidden h-screen shrink-0 flex-col bg-navy transition-[width] duration-200 md:flex", collapsed ? "w-14" : "w-64")}>
        <div className={cn("flex h-14 items-center border-b border-sidebar-border px-3", collapsed && "justify-center px-0")}><Logo small={collapsed} /></div>
        <SideNav collapsed={collapsed} />
        <button type="button" onClick={() => update((d) => { d.ui.collapsed = !d.ui.collapsed; })} className="flex h-10 cursor-pointer items-center justify-center gap-2 border-t border-sidebar-border text-xs text-navy-foreground/75 hover:bg-navy-soft" aria-label={collapsed ? "Mở rộng menu" : "Thu gọn menu"}>
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <><PanelLeftClose className="h-4 w-4" />Thu gọn menu</>}
        </button>
      </aside>
      <Sheet open={mobile} onOpenChange={setMobile}>
        <SheetContent side="left" className="flex w-72 flex-col border-0 bg-navy p-0">
          <SheetHeader className="border-b border-sidebar-border p-3 text-left"><SheetTitle className="sr-only">Menu</SheetTitle><SheetDescription className="sr-only">Menu chức năng</SheetDescription><Logo /></SheetHeader>
          <SideNav collapsed={false} onNavigate={() => setMobile(false)} />
        </SheetContent>
      </Sheet>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 border-b bg-card">
          <div className="flex h-14 items-center gap-2 px-3 md:px-4">
            <Button variant="ghost" size="icon" className="h-8 w-8 md:hidden" onClick={() => setMobile(true)} aria-label="Mở menu"><Menu /></Button>
            <div className="min-w-0 flex-1">
              <nav aria-label="Breadcrumb" className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                {crumbs.map((c, i) => <span key={c} className="flex items-center gap-1">{i > 0 ? <ChevronRight className="h-3 w-3" /> : null}<span className={i === crumbs.length - 1 ? "font-medium text-foreground" : ""}>{c}</span></span>)}
              </nav>
              <p className="truncate text-xs font-medium text-navy">{unitName(db, meS.orgId)}{meS.unitId !== meS.orgId ? ` · ${unitName(db, meS.unitId)}` : ""}</p>
            </div>
            <GlobalSearch />
            <div className="hidden items-center gap-2 sm:flex">
              {canSwitch ? <Sel value={db.ui.role} onChange={setRole} options={ROLES.map((r) => ({ v: r.key, l: r.name }))} className="w-48" label="Xem thử vai trò" /> : null}
              <Sel value={db.ui.periodId} onChange={(v) => update((d) => { d.ui.periodId = v; })} options={db.periods.map((p) => ({ v: p.id, l: p.name }))} className="w-44" label="Kỳ đánh giá" />
            </div>
            <NoticeBell />
            <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Hướng dẫn sử dụng" onClick={() => openHelp(item?.guide ?? "chung")}><CircleHelp /></Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 hover:bg-accent" aria-label="Tài khoản">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-navy text-xs font-semibold text-navy-foreground">{initials(meS.name)}</span>
                  <span className="hidden min-w-0 text-left leading-tight xl:block"><span className="block truncate text-xs font-semibold">{meS.name}</span><span className="block max-w-40 truncate text-[11px] text-muted-foreground">{db.titles.find((t) => t.id === meS.titleId)?.name}</span></span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel><span className="block">{meS.name}</span><span className="block text-xs font-normal text-muted-foreground">{roleName(db.ui.role)}</span></DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => openStaff(meS.id)}><User />Thông tin cá nhân</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setPw(true)}><KeyRound />Đổi mật khẩu</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => void signOut()}><LogOut />Đăng xuất</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <div className="flex items-center gap-2 border-t px-3 py-1.5 sm:hidden">
            {canSwitch ? <Sel value={db.ui.role} onChange={setRole} options={ROLES.map((r) => ({ v: r.key, l: r.name }))} className="min-w-0 flex-1" label="Xem thử vai trò" /> : null}
            <Sel value={db.ui.periodId} onChange={(v) => update((d) => { d.ui.periodId = v; })} options={db.periods.map((p) => ({ v: p.id, l: p.name }))} className="min-w-0 flex-1" label="Kỳ đánh giá" />
          </div>
        </header>
        {cloud.readOnly ? <div role="status" className="flex flex-wrap items-center gap-2 border-b border-warning/30 bg-warning/10 px-4 py-1.5 text-xs text-foreground"><Eye className="h-3.5 w-3.5 text-warning" /><span>Đang xem thử vai trò <b>{roleName(db.ui.role)}</b> với hồ sơ {meS.name}. Chế độ chỉ xem – mọi thao tác không được ghi vào dữ liệu.</span><button type="button" className="cursor-pointer font-medium text-primary hover:underline" onClick={() => setRole("qt_he_thong")}>Trở về vai trò của tôi</button></div> : null}
        <main className="min-w-0 flex-1 p-3 md:p-5">{children}</main>
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t bg-card px-4 py-2 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5"><Database className="h-3.5 w-3.5 text-warning" />Dữ liệu lưu trên Lovable Cloud{cloud.saving ? " · đang lưu..." : ""} – dữ liệu mẫu, ngày làm việc giả lập 24/12/2026. Quy chế, trọng số minh họa chưa được cơ quan có thẩm quyền phê duyệt.</span>
          <span>KPI 360 · Căn cứ NĐ 335/2025/NĐ-CP và NĐ 233/2026/NĐ-CP</span>
        </footer>
      </div>
      <StaffSheet /><TaskSheet /><HelpDrawer /><ConfirmHost />
      <PasswordDialog open={pw} onClose={() => setPw(false)} />
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const hydrated = useHydrated();
  const { pathname } = useLocation();
  // Trang đặt lại mật khẩu mở từ email, không nằm sau cổng đăng nhập.
  if (pathname === "/reset-password") return <>{children}</>;
  if (!hydrated) return <Spinner text="Đang tải dữ liệu KPI 360..." />;
  return <CloudGate><Shell>{children}</Shell></CloudGate>;
}
