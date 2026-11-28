import type { ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";

export function AppLink({ href, className, children, onClick, title }: { href: string; className?: string; children: ReactNode; onClick?: () => void; title?: string }) {
  const p = { ...(className ? { className } : {}), ...(onClick ? { onClick } : {}), ...(title ? { title } : {}) };
  const [, a, b] = href.split("/");
  if (!a || !b) return <Link to="/" {...p}>{children}</Link>;
  if (a === "can-bo") return <Link to="/can-bo/$id" params={{ id: b }} {...p}>{children}</Link>;
  return <Link to="/$group/$slug" params={{ group: a, slug: b }} {...p}>{children}</Link>;
}
export function useGo(): (href: string) => void {
  const nav = useNavigate();
  return (href: string) => {
    const [, a, b] = href.split("/");
    if (!a || !b) void nav({ to: "/" });
    else if (a === "can-bo") void nav({ to: "/can-bo/$id", params: { id: b } });
    else void nav({ to: "/$group/$slug", params: { group: a, slug: b } });
  };
}
