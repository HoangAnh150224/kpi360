// Nạp dữ liệu mẫu KPI 360 vào Lovable Cloud (chạy một lần): bun scripts/seed-cloud.ts
// Từ chối chạy khi cơ sở dữ liệu đã có dữ liệu, để không ghi đè dữ liệu thật.
import { createClient } from "@supabase/supabase-js";
import { seedDb } from "../src/lib/kpi/seed";
import { explode } from "../src/lib/kpi/sync";

const url = process.env["SUPABASE_URL"], key = process.env["SUPABASE_SERVICE_ROLE_KEY"];
if (!url || !key) throw new Error("Thiếu SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY");
const sb = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: (input, init) => { const h = new Headers(init?.headers); if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization"); h.set("apikey", key); return fetch(input, { ...init, headers: h }); } },
});
const { count, error } = await sb.from("kpi_docs").select("id", { count: "exact", head: true });
if (error) throw new Error(error.message);
if (count) { console.log(`Đã có ${count} bản ghi – không nạp lại.`); process.exit(0); }
const rows = explode(seedDb()).map((c) => ({ collection: c.c, id: c.id, data: c.data }));
for (let i = 0; i < rows.length; i += 400) {
  const r = await sb.from("kpi_docs").insert(rows.slice(i, i + 400));
  if (r.error) throw new Error(`${i}: ${r.error.message}`);
}
console.log(`Đã nạp ${rows.length} bản ghi.`);
