import type { LucideIcon } from "lucide-react";
import {
  Activity, AlarmClock, Award, BadgeCheck, BarChart3, Bell, BookOpen, Building2, CalendarDays, CalendarRange, ClipboardCheck, ClipboardList,
  ClipboardPen, Cog, FileBarChart, FileCheck2, FileClock, FilePlus2, FileSearch, GitBranch, Gauge, Headset, History, Inbox, KeyRound, Landmark,
  Layers, LayoutDashboard, ListChecks, ListTodo, Megaphone, MessageSquareWarning, Network, Percent, PlugZap, Scale, ScrollText, Send, Settings2,
  ShieldCheck, SlidersHorizontal, Sigma, Star, Tags, Target, TrendingUp, UserCheck, UserCog, Users, Vote, Workflow, CircleHelp, Zap, Briefcase,
} from "lucide-react";
import type { Db, RoleKey } from "./types";
import type { Ix } from "./calc";
import { directReports, managed } from "./roles";
import { openMonth } from "./actions";

export interface MenuItem { path: string; label: string; icon: LucideIcon; roles: RoleKey[] | "all"; badge?: string; desc: string; guide?: string }
const MY: RoleKey[] = ["can_bo", "quan_ly", "cap_pho", "dung_dau", "tccb", "tv_hop", "cap_uy"];
const MGR: RoleKey[] = ["quan_ly", "cap_pho", "dung_dau"];
const HR: RoleKey[] = ["tccb", "tham_quyen", "giam_sat"];
const HRX: RoleKey[] = ["tccb", "tham_quyen", "giam_sat", "dung_dau"];
const MEET: RoleKey[] = ["tccb", "tv_hop", "cap_uy", "dung_dau", "tham_quyen"];
const REP: RoleKey[] = ["quan_ly", "cap_pho", "dung_dau", "tccb", "tv_hop", "cap_uy", "tham_quyen", "giam_sat", "qt_don_vi", "qt_he_thong"];
const CAT: RoleKey[] = ["tccb", "qt_don_vi", "qt_he_thong", "giam_sat"];
const ADM: RoleKey[] = ["qt_he_thong"];
const ADM2: RoleKey[] = ["qt_he_thong", "qt_don_vi", "giam_sat"];

export const MENU: { title: string; items: MenuItem[] }[] = [
  { title: "Tổng quan", items: [
    { path: "/", label: "Dashboard báo cáo KPI", icon: LayoutDashboard, roles: "all", desc: "Tổng hợp, phân tích kết quả đánh giá KPI theo phạm vi dữ liệu của vai trò", guide: "dashboard" },
    { path: "/tong-quan/trung-tam-cong-viec", label: "Trung tâm công việc", icon: Inbox, roles: "all", badge: "todo", desc: "Các tác vụ cần xử lý theo vai trò và thời hạn" },
    { path: "/tong-quan/thong-bao", label: "Thông báo", icon: Bell, roles: "all", badge: "notice", desc: "Thông báo nghiệp vụ gửi tới vai trò đang chọn" },
  ] },
  { title: "Công việc của tôi", items: [
    { path: "/cong-viec/nhiem-vu", label: "Nhiệm vụ được giao", icon: ListTodo, roles: MY, badge: "myTasks", desc: "Danh sách nhiệm vụ được giao trong kỳ", guide: "canbo-nhiemvu" },
    { path: "/cong-viec/dang-ky", label: "Đăng ký nhiệm vụ", icon: FilePlus2, roles: MY, desc: "Đăng ký nhiệm vụ từ danh mục hoặc đề xuất nhiệm vụ mới", guide: "canbo-dangky" },
    { path: "/cong-viec/cap-nhat-ket-qua", label: "Cập nhật kết quả thực hiện", icon: ClipboardPen, roles: MY, desc: "Cập nhật khối lượng, sản phẩm, minh chứng và gửi xác nhận hoàn thành", guide: "canbo-nhiemvu" },
    { path: "/cong-viec/tu-danh-gia", label: "Tự đánh giá KPI", icon: ClipboardCheck, roles: MY, badge: "self", desc: "Phiếu tự đánh giá điện tử theo kỳ", guide: "canbo-tudanhgia" },
    { path: "/cong-viec/ket-qua", label: "Kết quả đánh giá của tôi", icon: Award, roles: MY, desc: "Hồ sơ KPI cá nhân", guide: "canbo-tudanhgia" },
    { path: "/cong-viec/lich-su", label: "Lịch sử đánh giá", icon: History, roles: MY, desc: "Điểm theo dõi, đánh giá các kỳ và kết quả xếp loại" },
  ] },
  { title: "Quản lý và điều hành", items: [
    { path: "/quan-ly/ke-hoach", label: "Kế hoạch nhiệm vụ", icon: CalendarRange, roles: MGR, desc: "Kế hoạch công tác làm căn cứ giao nhiệm vụ", guide: "lanhdao-giao" },
    { path: "/quan-ly/giao-nhiem-vu", label: "Giao nhiệm vụ", icon: Send, roles: MGR, desc: "Giao nhiệm vụ cho cá nhân, theo chức danh, theo đơn vị", guide: "lanhdao-giao" },
    { path: "/quan-ly/duyet-dang-ky", label: "Duyệt nhiệm vụ đăng ký", icon: FileCheck2, roles: MGR, badge: "reg", desc: "Xem xét, phê duyệt nhiệm vụ cán bộ tự đăng ký", guide: "lanhdao-giao" },
    { path: "/quan-ly/tien-do", label: "Theo dõi tiến độ thực hiện", icon: Activity, roles: MGR, desc: "Tiến độ nhiệm vụ của cán bộ thuộc phạm vi phụ trách" },
    { path: "/quan-ly/xac-nhan", label: "Xác nhận kết quả nhiệm vụ", icon: BadgeCheck, roles: MGR, badge: "confirm", desc: "Xác nhận khối lượng, chất lượng, tiến độ", guide: "lanhdao-xacnhan" },
    { path: "/quan-ly/danh-gia", label: "Đánh giá cán bộ cấp dưới", icon: UserCheck, roles: MGR, badge: "eval", desc: "Xem xét phiếu tự đánh giá và đánh giá cán bộ", guide: "lanhdao-danhgia" },
    { path: "/quan-ly/tong-hop-don-vi", label: "Tổng hợp kết quả đơn vị", icon: Sigma, roles: [...MGR, "tccb"], desc: "Kết quả đánh giá của đơn vị trong kỳ" },
  ] },
  { title: "Tổ chức cán bộ", items: [
    { path: "/to-chuc/tien-do-danh-gia", label: "Theo dõi tiến độ đánh giá", icon: Gauge, roles: HRX, desc: "Tiến độ quy trình đánh giá theo đơn vị", guide: "tccb-tonghop" },
    { path: "/to-chuc/tong-hop-ky", label: "Tổng hợp kết quả tháng, quý", icon: CalendarDays, roles: HR, badge: "sum", desc: "Bảng ma trận điểm theo cán bộ và kỳ đánh giá", guide: "tccb-tonghop" },
    { path: "/to-chuc/tong-hop-nam", label: "Tổng hợp kết quả năm", icon: CalendarRange, roles: HR, desc: "Tổng hợp năm, kiểm tra điều kiện và đề xuất xếp loại", guide: "tccb-tonghop" },
    { path: "/to-chuc/danh-gia-to-chuc", label: "Đánh giá tổ chức", icon: Landmark, roles: [...HRX, "cap_pho"], desc: "Đánh giá, xếp loại cơ quan hành chính và đơn vị sự nghiệp công lập", guide: "tochuc" },
    { path: "/to-chuc/ty-le-xuat-sac", label: "Kiểm soát tỷ lệ xếp loại xuất sắc", icon: Percent, roles: HRX, desc: "Đối chiếu số đề xuất xuất sắc với hạn mức pháp lý", guide: "tccb-tonghop" },
    { path: "/to-chuc/hop-danh-gia", label: "Họp nhận xét và đánh giá", icon: Users, roles: MEET, desc: "Quản lý phiên họp nhận xét, đánh giá", guide: "hop" },
    { path: "/to-chuc/bieu-quyet", label: "Biểu quyết tập thể", icon: Vote, roles: MEET, desc: "Ghi nhận kết quả biểu quyết khi quy chế có quy định", guide: "hop" },
    { path: "/to-chuc/phe-duyet", label: "Trình phê duyệt xếp loại", icon: Scale, roles: HRX, badge: "decide", desc: "Cấp có thẩm quyền xem xét, quyết định mức xếp loại", guide: "thamquyen" },
    { path: "/to-chuc/cong-bo", label: "Công bố kết quả", icon: Megaphone, roles: HRX, badge: "publish", desc: "Công bố kết quả xếp loại và khóa hồ sơ", guide: "thamquyen" },
    { path: "/to-chuc/kien-nghi", label: "Kiến nghị và phản hồi", icon: MessageSquareWarning, roles: [...HRX, "can_bo", "quan_ly", "cap_pho", "tv_hop"], badge: "petition", desc: "Tiếp nhận, giải quyết kiến nghị về kết quả đánh giá" },
  ] },
  { title: "Báo cáo, thống kê", items: [
    { path: "/bao-cao/toan-nganh", label: "Báo cáo KPI toàn ngành", icon: BarChart3, roles: REP, desc: "So sánh kết quả giữa các cơ quan, đơn vị" },
    { path: "/bao-cao/don-vi", label: "Báo cáo KPI theo đơn vị", icon: Building2, roles: REP, desc: "Kết quả theo từng đơn vị" },
    { path: "/bao-cao/phong-khoa", label: "Báo cáo KPI theo phòng, khoa", icon: Network, roles: REP, desc: "Kết quả theo phòng, khoa, bộ phận" },
    { path: "/bao-cao/ca-nhan", label: "Báo cáo KPI cá nhân", icon: UserCog, roles: [...REP, "can_bo"], desc: "Kết quả chi tiết từng cá nhân" },
    { path: "/bao-cao/chuc-danh", label: "Báo cáo theo chức danh", icon: Briefcase, roles: REP, desc: "Kết quả theo chức vụ, chức danh" },
    { path: "/bao-cao/khoi-luong", label: "Báo cáo khối lượng công việc", icon: Layers, roles: REP, desc: "Khối lượng giao và hoàn thành đã quy đổi" },
    { path: "/bao-cao/chat-luong-tien-do", label: "Báo cáo chất lượng và tiến độ", icon: Target, roles: REP, desc: "Tỷ lệ số lượng, chất lượng, tiến độ" },
    { path: "/bao-cao/qua-han", label: "Báo cáo nhiệm vụ quá hạn", icon: AlarmClock, roles: REP, desc: "Danh sách nhiệm vụ quá hạn trong kỳ" },
    { path: "/bao-cao/dot-xuat", label: "Báo cáo nhiệm vụ đột xuất", icon: Zap, roles: REP, desc: "Nhiệm vụ đột xuất, phát sinh trong kỳ" },
    { path: "/bao-cao/xep-loai-cuoi-nam", label: "Báo cáo xếp loại cuối năm", icon: Star, roles: REP, desc: "Kết quả xếp loại chất lượng theo đơn vị" },
    { path: "/bao-cao/so-sanh-ky", label: "Báo cáo so sánh giữa các kỳ", icon: TrendingUp, roles: REP, desc: "So sánh kết quả giữa hai kỳ đánh giá" },
  ] },
  { title: "Danh mục", items: [
    { path: "/danh-muc/don-vi", label: "Danh mục đơn vị", icon: Building2, roles: CAT, desc: "Cây tổ chức cơ quan, đơn vị (cơ cấu giả lập)", guide: "quantri" },
    { path: "/danh-muc/chuc-danh", label: "Danh mục chức vụ, chức danh", icon: Tags, roles: CAT, desc: "Chức vụ, chức danh và bộ tiêu chí áp dụng" },
    { path: "/danh-muc/vi-tri-viec-lam", label: "Danh mục vị trí việc làm", icon: Briefcase, roles: CAT, desc: "Vị trí việc làm theo nhóm" },
    { path: "/danh-muc/can-bo", label: "Danh mục cán bộ", icon: Users, roles: CAT, desc: "Hồ sơ cán bộ, công chức, viên chức (giả lập)" },
    { path: "/danh-muc/vai-tro", label: "Danh mục vai trò", icon: ShieldCheck, roles: CAT, desc: "Vai trò hệ thống và phạm vi dữ liệu" },
    { path: "/danh-muc/loai-cong-viec", label: "Danh mục loại công việc", icon: ListChecks, roles: CAT, desc: "Loại công việc, nguồn nhiệm vụ, trạng thái xử lý" },
    { path: "/danh-muc/nhom-nhiem-vu", label: "Danh mục nhóm nhiệm vụ", icon: Layers, roles: CAT, desc: "Nhóm nhân sự có nhiệm vụ tương đồng" },
    { path: "/danh-muc/muc-do-phuc-tap", label: "Danh mục mức độ phức tạp", icon: SlidersHorizontal, roles: CAT, desc: "Tối đa 05 nhóm theo cấp độ phức tạp (trọng số minh họa)" },
    { path: "/danh-muc/nhiem-vu", label: "Danh mục nhiệm vụ và sản phẩm đầu ra", icon: ClipboardList, roles: CAT, desc: "Danh mục sản phẩm/công việc và quy đổi", guide: "quantri" },
    { path: "/danh-muc/ky-danh-gia", label: "Danh mục kỳ đánh giá", icon: CalendarDays, roles: CAT, desc: "Kỳ tháng, quý, 6 tháng, năm" },
    { path: "/danh-muc/quy-trinh", label: "Danh mục quy trình đánh giá", icon: Workflow, roles: CAT, desc: "Các mẫu quy trình theo đối tượng" },
    { path: "/danh-muc/tieu-chi", label: "Danh mục tiêu chí đánh giá", icon: FileSearch, roles: CAT, desc: "Bộ tiêu chí chung theo từng nghị định" },
    { path: "/danh-muc/muc-xep-loai", label: "Danh mục mức xếp loại", icon: Award, roles: CAT, desc: "Mức xếp loại chất lượng và khoảng điểm" },
  ] },
  { title: "Quản trị hệ thống", items: [
    { path: "/quan-tri/tai-khoan", label: "Quản lý tài khoản", icon: KeyRound, roles: ADM2, desc: "Cấp, khóa tài khoản đăng nhập và vai trò" },
    { path: "/quan-tri/phan-quyen", label: "Quản lý phân quyền", icon: ShieldCheck, roles: ADM, desc: "Ma trận vai trò – quyền nghiệp vụ" },
    { path: "/quan-tri/quy-che", label: "Cấu hình quy chế đánh giá", icon: ScrollText, roles: ADM, desc: "Quản lý quy chế theo phiên bản và thời gian hiệu lực", guide: "quantri" },
    { path: "/quan-tri/cong-thuc", label: "Cấu hình công thức tính KPI", icon: Sigma, roles: ADM, desc: "Công thức theo từng đối tượng và mô phỏng tính điểm", guide: "quantri" },
    { path: "/quan-tri/trong-so", label: "Cấu hình trọng số", icon: SlidersHorizontal, roles: ADM, desc: "Trọng số nhóm tiêu chí và hệ số quy đổi" },
    { path: "/quan-tri/quy-trinh", label: "Cấu hình quy trình", icon: GitBranch, roles: ADM, desc: "Cấu hình các bước quy trình đánh giá" },
    { path: "/quan-tri/thong-bao", label: "Cấu hình thông báo", icon: Settings2, roles: ADM, desc: "Bật/tắt các loại thông báo tự động" },
    { path: "/quan-tri/nhat-ky", label: "Nhật ký hệ thống", icon: FileClock, roles: ADM2, desc: "Nhật ký thao tác của người dùng" },
    { path: "/quan-tri/tich-hop", label: "Tích hợp dữ liệu", icon: PlugZap, roles: ADM, desc: "Kết nối với các hệ thống liên quan" },
  ] },
  { title: "Hỗ trợ", items: [
    { path: "/ho-tro/huong-dan", label: "Hướng dẫn sử dụng", icon: BookOpen, roles: "all", desc: "Hướng dẫn theo từng nhóm người dùng" },
    { path: "/ho-tro/cau-hoi", label: "Câu hỏi thường gặp", icon: CircleHelp, roles: "all", desc: "Giải đáp các câu hỏi phổ biến" },
    { path: "/ho-tro/lien-he", label: "Liên hệ hỗ trợ", icon: Headset, roles: "all", desc: "Gửi yêu cầu hỗ trợ tới bộ phận quản trị" },
  ] },
];
export const ALL_ITEMS: MenuItem[] = MENU.flatMap((g) => g.items);
export function findItem(path: string): MenuItem | undefined { return ALL_ITEMS.find((i) => i.path === path); }
export function groupOf(path: string): string { return MENU.find((g) => g.items.some((i) => i.path === path))?.title ?? ""; }
export function allowed(item: MenuItem, role: RoleKey): boolean { return item.roles === "all" || item.roles.includes(role); }

export function noticesFor(db: Db) {
  const id = db.personas[db.ui.role];
  return db.notices.filter((n) => n.to === id || n.roles.includes(db.ui.role));
}
/** Số tác vụ chờ xử lý theo vai trò – hiển thị cạnh menu. */
export function pendingCounts(db: Db, _ix: Ix): Record<string, number> {
  const id = db.personas[db.ui.role];
  const m = openMonth(db);
  const mine = db.assignments.filter((a) => a.staffId === id && a.month === m);
  const mg = new Set(managed(db).map((s) => s.id));
  const dr = new Set(directReports(db).map((s) => s.id));
  const ev = db.evals.find((e) => e.id === `${id}-${m}`);
  const c: Record<string, number> = {
    myTasks: mine.filter((a) => ["da_giao", "dang_thuc_hien", "yeu_cau_bo_sung"].includes(a.status)).length,
    self: !ev || ["chua", "nhap", "tra_lai"].includes(ev.status) ? 1 : 0,
    reg: db.assignments.filter((a) => mg.has(a.staffId) && a.reg === "cho_duyet").length,
    confirm: db.assignments.filter((a) => mg.has(a.staffId) && a.status === "cho_xac_nhan").length,
    eval: db.evals.filter((e) => e.month === m && e.status === "cho_ld" && dr.has(e.staffId)).length,
    sum: db.evals.filter((e) => e.month === m && e.status === "da_dg").length,
    decide: db.ranks.filter((r) => r.status === "cho_qd").length,
    publish: db.ranks.filter((r) => r.status === "da_qd").length,
    petition: db.petitions.filter((p) => p.status === "moi" || p.status === "dang_xl").length,
    notice: noticesFor(db).filter((n) => !n.read).length,
  };
  c["todo"] = 0;
  for (const g of MENU) for (const it of g.items) if (it.badge && it.badge !== "todo" && it.badge !== "notice" && allowed(it, db.ui.role)) c["todo"] = (c["todo"] ?? 0) + (c[it.badge] ?? 0);
  return c;
}
