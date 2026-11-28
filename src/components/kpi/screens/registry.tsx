import type { ComponentType } from "react";
import { useDb } from "@/lib/kpi/store";
import { allowed, findItem } from "@/lib/kpi/menu";
import { Empty, NoAccess, PageHeader } from "../common";
import { WORK } from "./work";
import { MANAGE } from "./manage";
import { HR } from "./hr";
import { REPORTS } from "./reports";
import { CATALOGS } from "./catalogs";
import { ADMIN } from "./admin";
import { SUPPORT } from "./support";

const SCREENS: Record<string, ComponentType> = { ...WORK, ...MANAGE, ...HR, ...REPORTS, ...CATALOGS, ...ADMIN, ...SUPPORT };

export function ScreenHost({ path }: { path: string }) {
  const db = useDb();
  const item = findItem(path);
  const Comp = SCREENS[path];
  if (!item || !Comp) return <div className="rounded-[10px] border bg-card shadow-card"><Empty title="Không tìm thấy chức năng" desc="Đường dẫn không tồn tại. Hãy chọn chức năng từ menu bên trái." /></div>;
  return (
    <div>
      <PageHeader title={item.label} desc={item.desc} guide={item.guide} />
      {allowed(item, db.ui.role) ? <Comp key={`${path}-${db.ui.role}`} /> : <NoAccess />}
    </div>
  );
}
