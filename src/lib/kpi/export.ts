import fontR from "@/assets/font-regular.asset.json";
import fontB from "@/assets/font-bold.asset.json";
import { DEMO_TODAY, fmtDate } from "./format";

export type CellV = string | number | null;
export interface DocTable { head: string[]; body: CellV[][] }
export interface DocSpec {
  org: string; parent?: string; title: string; subtitle?: string; meta?: [string, string][];
  sections: { heading?: string; text?: string[]; table?: DocTable }[];
  signs?: string[]; landscape?: boolean; note?: string;
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const cell = (v: CellV) => (v == null ? "" : typeof v === "number" ? (Number.isInteger(v) ? String(v) : v.toLocaleString("vi-VN", { maximumFractionDigits: 2 })) : v);

export function exportCsv(name: string, head: string[], rows: CellV[][]): void {
  const esc = (v: CellV) => `"${cell(v).replace(/"/g, '""')}"`;
  const text = [head, ...rows].map((r) => r.map(esc).join(",")).join("\r\n");
  download(new Blob(["\ufeff" + text], { type: "text/csv;charset=utf-8" }), `${name}.csv`);
}

export async function exportXlsx(name: string, head: string[], rows: CellV[][], title?: string): Promise<void> {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const data = [
    ...(title ? [[{ value: title, fontWeight: "bold" as const, fontSize: 13 }], []] : []),
    head.map((h) => ({ value: h, fontWeight: "bold" as const, backgroundColor: "#DCEEF0", wrap: true })),
    ...rows.map((r) => r.map((v) => (v == null ? null : typeof v === "number" ? { value: v, type: Number } : { value: v, type: String }))),
  ];
  const columns = head.map((h, i) => ({ width: Math.min(46, Math.max(h.length + 2, ...rows.slice(0, 60).map((r) => cell(r[i] ?? null).length + 2), 8)) }));
  const blob = await writeXlsxFile(data, { columns, sheet: "Dữ liệu" }).toBlob();
  download(blob, `${name}.xlsx`);
}

const escH = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const dateLine = () => { const [y, m, d] = DEMO_TODAY.split("-"); return `ngày ${d} tháng ${m} năm ${y}`; };

export function docHtml(s: DocSpec): string {
  const sec = s.sections.map((x) => `
    ${x.heading ? `<h3>${escH(x.heading)}</h3>` : ""}
    ${(x.text ?? []).map((t) => `<p>${escH(t)}</p>`).join("")}
    ${x.table ? `<table><thead><tr>${x.table.head.map((h) => `<th>${escH(h)}</th>`).join("")}</tr></thead><tbody>${x.table.body.map((r) => `<tr>${r.map((v) => `<td class="${typeof v === "number" ? "n" : ""}">${escH(cell(v))}</td>`).join("")}</tr>`).join("")}</tbody></table>` : ""}`).join("");
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${escH(s.title)}</title>
  <link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;600&display=swap" rel="stylesheet">
  <style>
    @page { size: A4 ${s.landscape ? "landscape" : "portrait"}; margin: 16mm 14mm 16mm 18mm; }
    * { box-sizing: border-box; } body { font-family: "Be Vietnam Pro", Arial, sans-serif; font-size: 10.5pt; color: #111; line-height: 1.45; margin: 0; }
    .hd { display: flex; justify-content: space-between; gap: 24px; text-align: center; font-size: 10pt; }
    .hd b { display: block; } .hd .u { text-decoration: underline; text-underline-offset: 3px; }
    h1 { text-align: center; font-size: 14pt; margin: 18px 0 2px; text-transform: uppercase; } .sub { text-align: center; margin: 0 0 12px; font-style: italic; }
    h3 { font-size: 11pt; margin: 14px 0 6px; } p { margin: 3px 0; }
    .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 24px; margin: 8px 0; }
    table { width: 100%; border-collapse: collapse; margin: 6px 0; font-size: ${s.landscape ? "8.5pt" : "9.5pt"}; }
    th, td { border: 1px solid #555; padding: 3px 5px; vertical-align: top; } th { background: #eef3f5; text-align: center; } td.n { text-align: right; white-space: nowrap; }
    thead { display: table-header-group; } tr { page-break-inside: avoid; }
    .signs { display: flex; justify-content: space-around; gap: 24px; margin-top: 22px; text-align: center; page-break-inside: avoid; } .signs div { flex: 1; } .signs i { display: block; font-size: 9pt; margin-bottom: 64px; }
    .date { text-align: right; font-style: italic; margin-top: 16px; } .note { font-size: 8.5pt; color: #555; margin-top: 14px; border-top: 1px dashed #999; padding-top: 6px; }
  </style></head><body>
  <div class="hd"><div>${s.parent ? `${escH(s.parent.toUpperCase())}<br>` : ""}<b class="u">${escH(s.org.toUpperCase())}</b></div><div><b>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</b><b class="u">Độc lập - Tự do - Hạnh phúc</b></div></div>
  <h1>${escH(s.title)}</h1>${s.subtitle ? `<p class="sub">${escH(s.subtitle)}</p>` : ""}
  ${s.meta?.length ? `<div class="meta">${s.meta.map((m) => `<div><b>${escH(m[0])}:</b> ${escH(m[1])}</div>`).join("")}</div>` : ""}
  ${sec}
  <p class="date">Ngày lập: ${dateLine()}</p>
  ${s.signs?.length ? `<div class="signs">${s.signs.map((x) => `<div><b>${escH(x.toUpperCase())}</b><i>(Ký, ghi rõ họ tên)</i></div>`).join("")}</div>` : ""}
  <p class="note">${escH(s.note ?? "Dữ liệu mô phỏng phục vụ trình diễn hệ thống KPI 360. Quy chế, trọng số minh họa chưa được cơ quan có thẩm quyền phê duyệt.")}</p>
  </body></html>`;
}

export function printDoc(s: DocSpec): void {
  const f = document.createElement("iframe");
  f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(f);
  const d = f.contentDocument;
  if (!d) return;
  d.open(); d.write(docHtml(s)); d.close();
  const go = () => { f.contentWindow?.focus(); f.contentWindow?.print(); setTimeout(() => f.remove(), 60000); };
  setTimeout(go, 700);
}

async function b64(url: string): Promise<string> {
  const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}
let fontCache: Promise<[string, string]> | null = null;

export async function pdfDoc(s: DocSpec, name: string): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  fontCache ??= Promise.all([b64(fontR.url), b64(fontB.url)]);
  const [r, b] = await fontCache;
  const doc = new jsPDF({ orientation: s.landscape ? "landscape" : "portrait", unit: "mm", format: "a4" });
  doc.addFileToVFS("BVP-R.ttf", r); doc.addFont("BVP-R.ttf", "BVP", "normal");
  doc.addFileToVFS("BVP-B.ttf", b); doc.addFont("BVP-B.ttf", "BVP", "bold");
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), L = 18, R = 14;
  let y = 16;
  const need = (h: number) => { if (y + h > H - 16) { doc.addPage(); y = 16; } };
  doc.setFont("BVP", "normal"); doc.setFontSize(9.5);
  if (s.parent) doc.text(s.parent.toUpperCase(), L + 35, y, { align: "center", maxWidth: 80 });
  doc.setFont("BVP", "bold");
  doc.text(s.org.toUpperCase(), L + 35, y + (s.parent ? 5 : 0), { align: "center", maxWidth: 80 });
  doc.text("CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", W - R - 45, y, { align: "center" });
  doc.text("Độc lập - Tự do - Hạnh phúc", W - R - 45, y + 5, { align: "center" });
  doc.line(W - R - 68, y + 6.5, W - R - 22, y + 6.5);
  y += 18;
  doc.setFontSize(13);
  const tl = doc.splitTextToSize(s.title.toUpperCase(), W - L - R) as string[];
  doc.text(tl, W / 2, y, { align: "center" }); y += tl.length * 6;
  doc.setFont("BVP", "normal"); doc.setFontSize(10);
  if (s.subtitle) { doc.text(s.subtitle, W / 2, y, { align: "center", maxWidth: W - L - R }); y += 7; }
  if (s.meta) {
    const half = (W - L - R) / 2;
    s.meta.forEach((m, i) => { const col = i % 2; if (col === 0) need(6); const lines = doc.splitTextToSize(`${m[0]}: ${m[1]}`, half - 4) as string[]; doc.text(lines, L + col * half, y); if (col === 1 || i === s.meta!.length - 1) y += 5.5 * Math.max(1, lines.length); });
    y += 2;
  }
  for (const x of s.sections) {
    if (x.heading) { need(10); doc.setFont("BVP", "bold"); doc.setFontSize(10.5); doc.text(x.heading, L, y + 3); y += 8; doc.setFont("BVP", "normal"); doc.setFontSize(10); }
    for (const t of x.text ?? []) { const lines = doc.splitTextToSize(t, W - L - R) as string[]; need(lines.length * 5); doc.text(lines, L, y + 3); y += lines.length * 5 + 1; }
    if (x.table) {
      autoTable(doc, {
        head: [x.table.head], body: x.table.body.map((row) => row.map(cell)), startY: y + 1, margin: { left: L, right: R, top: 16, bottom: 16 },
        styles: { font: "BVP", fontSize: s.landscape ? 7.5 : 8.5, cellPadding: 1.4, lineColor: [90, 90, 90], lineWidth: 0.15, textColor: [20, 20, 20], overflow: "linebreak" },
        headStyles: { font: "BVP", fontStyle: "bold", fillColor: [232, 240, 243], textColor: [20, 20, 20], halign: "center" }, theme: "grid",
      });
      y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 4;
    }
  }
  need(12);
  doc.setFontSize(10); doc.text(`Ngày lập: ${dateLine()}`, W - R, y + 6, { align: "right" }); y += 12;
  if (s.signs?.length) {
    need(36); const wcol = (W - L - R) / s.signs.length;
    s.signs.forEach((sg, i) => { doc.setFont("BVP", "bold"); doc.text(sg.toUpperCase(), L + wcol * i + wcol / 2, y + 4, { align: "center", maxWidth: wcol - 4 }); doc.setFont("BVP", "normal"); doc.setFontSize(8.5); doc.text("(Ký, ghi rõ họ tên)", L + wcol * i + wcol / 2, y + 14, { align: "center" }); doc.setFontSize(10); });
  }
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); doc.setFontSize(8); doc.setTextColor(110);
    doc.text(`KPI 360 – Dữ liệu mô phỏng – In ngày ${fmtDate(DEMO_TODAY)}`, L, H - 8);
    doc.text(`Trang ${i}/${pages}`, W - R, H - 8, { align: "right" }); doc.setTextColor(20);
  }
  doc.save(`${name}.pdf`);
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let cur: string[] = [], val = "", q = false;
  const t = text.replace(/^\ufeff/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!;
    if (q) { if (c === '"') { if (t[i + 1] === '"') { val += '"'; i++; } else q = false; } else val += c; }
    else if (c === '"') q = true;
    else if (c === "," || c === ";") { cur.push(val.trim()); val = ""; }
    else if (c === "\n") { cur.push(val.trim()); rows.push(cur); cur = []; val = ""; }
    else if (c !== "\r") val += c;
  }
  if (val !== "" || cur.length) { cur.push(val.trim()); rows.push(cur); }
  return rows.filter((r) => r.some((x) => x !== ""));
}
