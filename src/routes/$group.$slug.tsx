import { createFileRoute } from "@tanstack/react-router";
import { ScreenHost } from "@/components/kpi/screens/registry";
import { findItem } from "@/lib/kpi/menu";

export const Route = createFileRoute("/$group/$slug")({
  head: ({ params }) => {
    const item = findItem(`/${params.group}/${params.slug}`);
    const title = `${item?.label ?? "Không tìm thấy chức năng"} – KPI 360`;
    const desc = item?.desc ?? "Hệ thống quản lý hiệu suất và đánh giá chất lượng KPI 360.";
    return { meta: [{ title }, { name: "description", content: desc }, { property: "og:title", content: title }, { property: "og:description", content: desc }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, ...(item ? [] : [{ name: "robots", content: "noindex" }])] };
  },
  component: Page,
});

function Page() {
  const { group, slug } = Route.useParams();
  return <ScreenHost path={`/${group}/${slug}`} />;
}
