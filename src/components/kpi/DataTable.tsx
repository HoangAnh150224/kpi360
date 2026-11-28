import { useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Columns3, Download, FileSpreadsheet, FileText, Printer, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { norm } from "@/lib/kpi/format";
import { exportCsv, exportXlsx, pdfDoc, printDoc, type CellV, type DocSpec } from "@/lib/kpi/export";
import { Empty, Sel } from "./common";

export interface Col<T> {
  key: string; header: string; value: (row: T, i: number) => CellV; cell?: (row: T, i: number) => ReactNode;
  align?: "left" | "right" | "center"; sticky?: boolean; hide?: boolean; noExport?: boolean; noSort?: boolean; className?: string;
}
export interface TableDoc { org: string; parent?: string; title: string; subtitle?: string; signs?: string[] }

export function runExport(kind: "xlsx" | "csv" | "pdf" | "print", doc: TableDoc, head: string[], body: CellV[][]) {
  const name = norm(doc.title).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const spec: DocSpec = { org: doc.org, title: doc.title, sections: [{ table: { head, body } }], signs: doc.signs ?? ["Người lập biểu", "Thủ trưởng đơn vị"], landscape: head.length > 7, ...(doc.parent ? { parent: doc.parent } : {}), ...(doc.subtitle ? { subtitle: doc.subtitle } : {}) };
  if (kind === "csv") { exportCsv(name, head, body); toast.success(`Đã xuất ${body.length} dòng ra tệp CSV`); return; }
  if (kind === "print") { printDoc(spec); return; }
  const p = kind === "xlsx" ? exportXlsx(name, head, body, `${doc.title}${doc.subtitle ? ` – ${doc.subtitle}` : ""}`) : pdfDoc(spec, name);
  toast.promise(p, { loading: "Đang tạo tệp...", success: `Đã xuất ${body.length} dòng ra tệp ${kind === "xlsx" ? "Excel" : "PDF"}`, error: "Không tạo được tệp, vui lòng thử lại" });
}

export function ExportMenu({ onExport, label = "Xuất dữ liệu" }: { onExport: (kind: "xlsx" | "csv" | "pdf" | "print") => void; label?: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="outline" size="sm" className="bg-card"><Download />{label}</Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => onExport("xlsx")}><FileSpreadsheet />Xuất Excel (.xlsx)</DropdownMenuItem>
        <DropdownMenuItem onClick={() => onExport("csv")}><FileText />Xuất CSV</DropdownMenuItem>
        <DropdownMenuItem onClick={() => onExport("pdf")}><FileText />Xuất PDF</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => onExport("print")}><Printer />In báo cáo (A4)</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function DataTable<T>({ rows, cols, rowKey, doc, onRowClick, selectable, bulk, toolbar, pageSize = 15, searchable = true, maxHeight = "62vh", empty, dense, noExport }: {
  rows: T[]; cols: Col<T>[]; rowKey: (row: T) => string; doc?: TableDoc; onRowClick?: (row: T) => void; selectable?: boolean;
  bulk?: (selected: T[], clear: () => void) => ReactNode; toolbar?: ReactNode; pageSize?: number; searchable?: boolean; maxHeight?: string;
  empty?: string; dense?: boolean; noExport?: boolean;
}) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(pageSize);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set(cols.filter((c) => c.hide).map((c) => c.key)));
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const vis = cols.filter((c) => !hidden.has(c.key));

  const view = useMemo(() => {
    let out = rows.map((r, i) => ({ r, i }));
    const nq = norm(q.trim());
    if (nq) out = out.filter(({ r, i }) => cols.some((c) => norm(String(c.value(r, i) ?? "")).includes(nq)));
    if (sort) {
      const c = cols.find((x) => x.key === sort.key);
      if (c) out = [...out].sort((a, b) => {
        const x = c.value(a.r, a.i), y = c.value(b.r, b.i);
        if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
        return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "vi")) * sort.dir;
      });
    }
    return out;
  }, [rows, cols, q, sort]);

  const pages = Math.max(1, Math.ceil(view.length / size));
  const p = Math.min(page, pages - 1);
  const slice = view.slice(p * size, p * size + size);
  const selected = rows.filter((r) => picked.has(rowKey(r)));
  const allOn = slice.length > 0 && slice.every(({ r }) => picked.has(rowKey(r)));
  const doExport = (kind: "xlsx" | "csv" | "pdf" | "print") => {
    if (!doc) return;
    const ec = vis.filter((c) => !c.noExport);
    runExport(kind, doc, ec.map((c) => c.header), view.map(({ r, i }) => ec.map((c) => c.value(r, i))));
  };
  const pad = dense ? "px-2 py-1.5" : "px-3 py-2";

  return (
    <div className="min-w-0">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        {searchable ? (
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
            <Input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Tìm kiếm trong bảng..." aria-label="Tìm kiếm trong bảng" className="h-8 bg-card pl-8 text-xs" />
          </div>
        ) : null}
        {toolbar}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {selectable && selected.length > 0 && bulk ? <div className="flex items-center gap-2 rounded-md bg-accent px-2 py-1 text-xs text-accent-foreground"><span>Đã chọn {selected.length}</span>{bulk(selected, () => setPicked(new Set()))}</div> : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="outline" size="sm" className="bg-card"><Columns3 />Cột hiển thị</Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-80 overflow-y-auto">
              <DropdownMenuLabel>Ẩn/hiện cột</DropdownMenuLabel>
              {cols.filter((c) => !c.sticky && c.header).map((c) => (
                <DropdownMenuCheckboxItem key={c.key} checked={!hidden.has(c.key)} onSelect={(e) => e.preventDefault()} onCheckedChange={(on) => setHidden((h) => { const n = new Set(h); if (on) n.delete(c.key); else n.add(c.key); return n; })}>{c.header}</DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {doc && !noExport ? <ExportMenu onExport={doExport} /> : null}
        </div>
      </div>
      <div className="overflow-auto rounded-md border" style={{ maxHeight }}>
        <table className="w-full border-separate border-spacing-0 text-xs">
          <thead>
            <tr>
              {selectable ? <th className={cn("sticky top-0 z-20 w-8 border-b bg-secondary", pad)}><Checkbox checked={allOn} aria-label="Chọn tất cả trang này" onCheckedChange={(on) => setPicked((s) => { const n = new Set(s); slice.forEach(({ r }) => (on ? n.add(rowKey(r)) : n.delete(rowKey(r)))); return n; })} /></th> : null}
              {vis.map((c) => (
                <th key={c.key} scope="col" className={cn("sticky top-0 z-20 whitespace-nowrap border-b bg-secondary font-semibold text-secondary-foreground", pad, c.align === "right" ? "text-right" : c.align === "center" ? "text-center" : "text-left", c.sticky && "left-0 z-30 border-r")}>
                  {c.noSort ? c.header : (
                    <button type="button" className="inline-flex cursor-pointer items-center gap-1 hover:text-primary" onClick={() => setSort((s) => (s?.key === c.key ? (s.dir === 1 ? { key: c.key, dir: -1 } : null) : { key: c.key, dir: 1 }))}>
                      {c.header}{sort?.key === c.key ? (sort.dir === 1 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />) : null}
                    </button>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slice.map(({ r, i }) => {
              const k = rowKey(r);
              return (
                <tr key={k} className={cn("group", onRowClick && "cursor-pointer")} onClick={onRowClick ? () => onRowClick(r) : undefined}>
                  {selectable ? <td className={cn("border-b bg-card group-hover:bg-accent/40", pad)} onClick={(e) => e.stopPropagation()}><Checkbox checked={picked.has(k)} aria-label="Chọn dòng" onCheckedChange={(on) => setPicked((s) => { const n = new Set(s); if (on) n.add(k); else n.delete(k); return n; })} /></td> : null}
                  {vis.map((c) => (
                    <td key={c.key} className={cn("border-b bg-card align-middle group-hover:bg-accent/40", pad, c.align === "right" ? "text-right tabular-nums" : c.align === "center" ? "text-center" : "", c.sticky && "sticky left-0 z-10 border-r group-hover:bg-accent", c.className)}>
                      {c.cell ? c.cell(r, i) : (c.value(r, i) ?? "—")}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
        {view.length === 0 ? <Empty title={empty ?? "Không có dữ liệu phù hợp"} {...(q ? { desc: "Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc." } : {})} /> : null}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>Hiển thị {view.length === 0 ? 0 : p * size + 1}–{Math.min(view.length, p * size + size)} / {view.length} bản ghi</span>
        <div className="flex items-center gap-2">
          <Sel value={String(size)} onChange={(v) => { setSize(Number(v)); setPage(0); }} options={[10, 15, 25, 50, 100].map((n) => ({ v: String(n), l: `${n} dòng/trang` }))} className="w-32" label="Số dòng mỗi trang" />
          <Button variant="outline" size="icon" className="h-8 w-8 bg-card" disabled={p === 0} onClick={() => setPage(p - 1)} aria-label="Trang trước"><ChevronLeft /></Button>
          <span className="tabular-nums">Trang {p + 1}/{pages}</span>
          <Button variant="outline" size="icon" className="h-8 w-8 bg-card" disabled={p >= pages - 1} onClick={() => setPage(p + 1)} aria-label="Trang sau"><ChevronRight /></Button>
        </div>
      </div>
    </div>
  );
}
