import { createFileRoute } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/kpi/common";
import { StaffProfile } from "@/components/kpi/StaffProfile";

export const Route = createFileRoute("/can-bo/$id")({
  head: () => ({ meta: [{ title: "Hồ sơ đánh giá KPI cá nhân – KPI 360" }, { name: "description", content: "Hồ sơ kết quả theo dõi, đánh giá KPI của cán bộ, công chức, viên chức." }, { property: "og:title", content: "Hồ sơ đánh giá KPI cá nhân – KPI 360" }, { property: "og:description", content: "Hồ sơ kết quả theo dõi, đánh giá KPI cá nhân." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
  component: Page,
});

function Page() {
  const { id } = Route.useParams();
  return (
    <div className="space-y-3">
      <Button variant="ghost" size="sm" onClick={() => window.history.back()}><ArrowLeft />Quay lại</Button>
      <Panel title="Hồ sơ đánh giá KPI cá nhân"><StaffProfile staffId={id} /></Panel>
    </div>
  );
}
