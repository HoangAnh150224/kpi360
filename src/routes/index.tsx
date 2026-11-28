import { createFileRoute } from "@tanstack/react-router";
import { Dashboard } from "@/components/kpi/screens/Dashboard";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Dashboard báo cáo KPI – KPI 360" },
      { name: "description", content: "Dashboard báo cáo đánh giá KPI công chức, viên chức và tổ chức ngành Y tế: điểm KPI, tiến độ nhiệm vụ, quy trình đánh giá và xếp loại." },
      { property: "og:title", content: "Dashboard báo cáo KPI – KPI 360" },
      { property: "og:description", content: "Theo dõi, phân tích kết quả đánh giá KPI theo đơn vị, phòng khoa và cá nhân." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Dashboard,
});
