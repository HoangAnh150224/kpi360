import type {
  Action, Assignment, AStatus, Audit, Config, Criterion, Db, Evaluation, EvalStatus, Meeting, Notice, OrgEval,
  Period, Petition, Plan, RankKey, RoleKey, Source, Staff, TaskTemplate, Title, Unit, UnitType, Decree, Workflow,
  WorkflowStep, YearRank,
} from "./types";
import { bandOf, computeScore, excellentCap, worse } from "./calc";
import { iso, norm, round2 } from "./format";

export const SEED_VERSION = 5;

function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));

const UNITS: [string, string, string, string, string | null, UnitType, Decree, string][] = [
  ["tinh", "UBT", "UBND tỉnh", "UBND tỉnh", null, "ubnd_tinh", "335", "tinh"],
  ["so", "SYT", "Sở Y tế", "Sở Y tế", "tinh", "so", "335", "so"],
  ["so-vp", "SYT-VP", "Văn phòng Sở", "VP Sở", "so", "phong_so", "335", "so"],
  ["so-tccb", "SYT-TCCB", "Phòng Tổ chức cán bộ", "P.TCCB", "so", "phong_so", "335", "so"],
  ["so-khtc", "SYT-KHTC", "Phòng Kế hoạch – Tài chính", "P.KHTC", "so", "phong_so", "335", "so"],
  ["so-nvy", "SYT-NVY", "Phòng Nghiệp vụ Y", "P.NVY", "so", "phong_so", "335", "so"],
  ["so-nvd", "SYT-NVD", "Phòng Nghiệp vụ Dược", "P.NVD", "so", "phong_so", "335", "so"],
  ["bv", "BVDK", "Bệnh viện Đa khoa tỉnh", "BVĐK tỉnh", "so", "dvsn", "233", "bv"],
  ["bv-khth", "BV-KHTH", "Phòng Kế hoạch tổng hợp", "P.KHTH", "bv", "cau_thanh", "233", "bv"],
  ["bv-dd", "BV-DD", "Phòng Điều dưỡng", "P.ĐD", "bv", "cau_thanh", "233", "bv"],
  ["bv-tccb", "BV-TCCB", "Phòng Tổ chức cán bộ (BV)", "P.TCCB BV", "bv", "cau_thanh", "233", "bv"],
  ["bv-tckt", "BV-TCKT", "Phòng Tài chính kế toán", "P.TCKT", "bv", "cau_thanh", "233", "bv"],
  ["bv-kb", "BV-KB", "Khoa Khám bệnh", "K.Khám bệnh", "bv", "cau_thanh", "233", "bv"],
  ["bv-noi", "BV-NOI", "Khoa Nội", "K.Nội", "bv", "cau_thanh", "233", "bv"],
  ["bv-ngoai", "BV-NGOAI", "Khoa Ngoại", "K.Ngoại", "bv", "cau_thanh", "233", "bv"],
  ["bv-cc", "BV-CC", "Khoa Cấp cứu", "K.Cấp cứu", "bv", "cau_thanh", "233", "bv"],
  ["bv-duoc", "BV-DUOC", "Khoa Dược", "K.Dược", "bv", "cau_thanh", "233", "bv"],
  ["bv-xn", "BV-XN", "Khoa Xét nghiệm", "K.Xét nghiệm", "bv", "cau_thanh", "233", "bv"],
  ["bv-san", "BV-SAN", "Khoa Sản", "K.Sản", "bv", "cau_thanh", "233", "bv"],
  ["bv-nhi", "BV-NHI", "Khoa Nhi", "K.Nhi", "bv", "cau_thanh", "233", "bv"],
  ["cdc", "CDC", "Trung tâm Kiểm soát bệnh tật", "CDC", "so", "dvsn", "233", "cdc"],
  ["cdc-tchc", "CDC-TCHC", "Phòng Tổ chức – Hành chính", "P.TCHC", "cdc", "cau_thanh", "233", "cdc"],
  ["cdc-tn", "CDC-TN", "Khoa Phòng chống bệnh truyền nhiễm", "K.PCBTN", "cdc", "cau_thanh", "233", "cdc"],
  ["cdc-skss", "CDC-SKSS", "Khoa Sức khỏe sinh sản", "K.SKSS", "cdc", "cau_thanh", "233", "cdc"],
  ["cdc-xn", "CDC-XN", "Khoa Xét nghiệm – Chẩn đoán hình ảnh", "K.XN-CĐHA", "cdc", "cau_thanh", "233", "cdc"],
  ["xa", "UBX", "UBND xã An Bình", "UBND xã", "tinh", "ubnd_xa", "335", "xa"],
  ["xa-vhxh", "UBX-VHXH", "Phòng Văn hóa – Xã hội", "P.VHXH", "xa", "phong_xa", "335", "xa"],
  ["tyt", "TYT", "Trạm Y tế xã An Bình", "Trạm Y tế", "xa", "dvsn", "233", "tyt"],
];

const G = { ld: "Lãnh đạo, quản lý", hc: "Hành chính – tổng hợp", bs: "Bác sĩ", dd: "Điều dưỡng – Hộ sinh", ds: "Dược", kt: "Kỹ thuật y", ht: "Hỗ trợ, phục vụ" };
const TITLES: [string, string, string, string, boolean, boolean, string][] = [
  ["gd_so", "Giám đốc Sở", G.ld, "Sở Y tế", true, true, "Lãnh đạo Sở"],
  ["pgd_so", "Phó Giám đốc Sở", G.ld, "Sở Y tế", true, false, "Lãnh đạo Sở"],
  ["chanh_vp", "Chánh Văn phòng", G.ld, "Sở Y tế", true, true, "Lãnh đạo cấp phòng"],
  ["truong_phong", "Trưởng phòng", G.ld, "Sở, đơn vị sự nghiệp, UBND xã", true, true, "Lãnh đạo cấp phòng"],
  ["pho_tp", "Phó Trưởng phòng", G.ld, "Sở, đơn vị sự nghiệp", true, false, "Lãnh đạo cấp phòng"],
  ["chuyen_vien", "Chuyên viên", G.hc, "Sở, đơn vị sự nghiệp, UBND xã", false, false, "Chuyên viên nghiệp vụ"],
  ["gd_bv", "Giám đốc bệnh viện", G.ld, "Bệnh viện", true, true, "Lãnh đạo đơn vị sự nghiệp"],
  ["pgd_bv", "Phó Giám đốc bệnh viện", G.ld, "Bệnh viện", true, false, "Lãnh đạo đơn vị sự nghiệp"],
  ["gd_tt", "Giám đốc trung tâm", G.ld, "Trung tâm KSBT", true, true, "Lãnh đạo đơn vị sự nghiệp"],
  ["pgd_tt", "Phó Giám đốc trung tâm", G.ld, "Trung tâm KSBT", true, false, "Lãnh đạo đơn vị sự nghiệp"],
  ["truong_khoa", "Trưởng khoa", G.ld, "Bệnh viện, Trung tâm", true, true, "Lãnh đạo khoa"],
  ["pho_tk", "Phó Trưởng khoa", G.ld, "Bệnh viện, Trung tâm", true, false, "Lãnh đạo khoa"],
  ["dd_truong", "Trưởng phòng Điều dưỡng", G.ld, "Bệnh viện", true, true, "Lãnh đạo cấp phòng"],
  ["bac_si", "Bác sĩ", G.bs, "Bệnh viện, Trung tâm, Trạm Y tế", false, false, "Bác sĩ điều trị"],
  ["dieu_duong", "Điều dưỡng", G.dd, "Bệnh viện, Trạm Y tế", false, false, "Điều dưỡng chăm sóc"],
  ["duoc_si", "Dược sĩ", G.ds, "Bệnh viện", false, false, "Dược sĩ bệnh viện"],
  ["ky_thuat_y", "Kỹ thuật y", G.kt, "Bệnh viện, Trung tâm", false, false, "Kỹ thuật viên xét nghiệm"],
  ["ho_sinh", "Hộ sinh", G.dd, "Bệnh viện, Trung tâm, Trạm Y tế", false, false, "Hộ sinh"],
  ["truong_tram", "Trưởng trạm Y tế", G.ld, "Trạm Y tế xã", true, true, "Lãnh đạo trạm y tế"],
  ["ke_toan", "Kế toán", G.ht, "Tất cả đơn vị", false, false, "Kế toán viên"],
  ["van_thu", "Văn thư", G.ht, "Tất cả đơn vị", false, false, "Văn thư – lưu trữ"],
  ["cntt", "Nhân viên công nghệ thông tin", G.ht, "Tất cả đơn vị", false, false, "Quản trị công nghệ thông tin"],
];

const COMP: [string, string, number][] = [
  ["so", "gd_so", 1], ["so", "pgd_so", 2],
  ["so-vp", "chanh_vp", 1], ["so-vp", "pho_tp", 1], ["so-vp", "chuyen_vien", 2], ["so-vp", "ke_toan", 1], ["so-vp", "van_thu", 1], ["so-vp", "cntt", 1],
  ["so-tccb", "truong_phong", 1], ["so-tccb", "pho_tp", 1], ["so-tccb", "chuyen_vien", 3],
  ["so-khtc", "truong_phong", 1], ["so-khtc", "pho_tp", 1], ["so-khtc", "chuyen_vien", 2], ["so-khtc", "ke_toan", 1],
  ["so-nvy", "truong_phong", 1], ["so-nvy", "pho_tp", 1], ["so-nvy", "chuyen_vien", 4],
  ["so-nvd", "truong_phong", 1], ["so-nvd", "pho_tp", 1], ["so-nvd", "chuyen_vien", 3],
  ["bv", "gd_bv", 1], ["bv", "pgd_bv", 2],
  ["bv-khth", "truong_phong", 1], ["bv-khth", "chuyen_vien", 2], ["bv-khth", "cntt", 2],
  ["bv-dd", "dd_truong", 1], ["bv-dd", "dieu_duong", 3],
  ["bv-tccb", "truong_phong", 1], ["bv-tccb", "chuyen_vien", 2],
  ["bv-tckt", "truong_phong", 1], ["bv-tckt", "ke_toan", 3],
  ["bv-kb", "truong_khoa", 1], ["bv-kb", "pho_tk", 1], ["bv-kb", "bac_si", 4], ["bv-kb", "dieu_duong", 4],
  ["bv-noi", "truong_khoa", 1], ["bv-noi", "pho_tk", 1], ["bv-noi", "bac_si", 5], ["bv-noi", "dieu_duong", 6],
  ["bv-ngoai", "truong_khoa", 1], ["bv-ngoai", "pho_tk", 1], ["bv-ngoai", "bac_si", 4], ["bv-ngoai", "dieu_duong", 5],
  ["bv-cc", "truong_khoa", 1], ["bv-cc", "pho_tk", 1], ["bv-cc", "bac_si", 4], ["bv-cc", "dieu_duong", 4],
  ["bv-duoc", "truong_khoa", 1], ["bv-duoc", "pho_tk", 1], ["bv-duoc", "duoc_si", 5],
  ["bv-xn", "truong_khoa", 1], ["bv-xn", "pho_tk", 1], ["bv-xn", "ky_thuat_y", 5],
  ["bv-san", "truong_khoa", 1], ["bv-san", "bac_si", 3], ["bv-san", "ho_sinh", 4],
  ["bv-nhi", "truong_khoa", 1], ["bv-nhi", "bac_si", 3], ["bv-nhi", "dieu_duong", 4],
  ["cdc", "gd_tt", 1], ["cdc", "pgd_tt", 1],
  ["cdc-tchc", "truong_phong", 1], ["cdc-tchc", "ke_toan", 1], ["cdc-tchc", "van_thu", 1],
  ["cdc-tn", "truong_khoa", 1], ["cdc-tn", "bac_si", 2], ["cdc-tn", "ky_thuat_y", 2],
  ["cdc-skss", "truong_khoa", 1], ["cdc-skss", "bac_si", 1], ["cdc-skss", "ho_sinh", 2],
  ["cdc-xn", "truong_khoa", 1], ["cdc-xn", "ky_thuat_y", 3],
  ["xa-vhxh", "truong_phong", 1], ["xa-vhxh", "chuyen_vien", 2],
  ["tyt", "truong_tram", 1], ["tyt", "bac_si", 1], ["tyt", "dieu_duong", 2], ["tyt", "ho_sinh", 1],
];

const HO = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Huỳnh", "Phan", "Vũ", "Võ", "Đặng", "Bùi", "Đỗ", "Hồ", "Ngô", "Dương", "Lý", "Đinh", "Trịnh", "Mai", "Tạ"];
const DEM_NAM = ["Văn", "Hữu", "Đức", "Minh", "Quốc", "Thanh", "Công", "Xuân", "Ngọc", "Anh"];
const DEM_NU = ["Thị", "Thị Thu", "Thị Minh", "Ngọc", "Thị Thanh", "Thị Hồng", "Thị Kim", "Thùy", "Phương", "Thị Bích"];
const TEN_NAM = ["An", "Bình", "Cường", "Dũng", "Đạt", "Hải", "Hiếu", "Hùng", "Khánh", "Long", "Nam", "Phong", "Quân", "Sơn", "Tâm", "Thắng", "Toàn", "Trung", "Tuấn", "Vinh", "Khoa", "Lâm", "Phúc", "Tùng"];
const TEN_NU = ["Anh", "Chi", "Dung", "Giang", "Hà", "Hạnh", "Hoa", "Hương", "Lan", "Linh", "Mai", "Nga", "Ngân", "Nhung", "Oanh", "Phượng", "Quyên", "Thảo", "Trang", "Uyên", "Vân", "Yến", "Hiền", "Thủy"];

export const WORK_TYPES: [string, string][] = [
  ["hc", "Hành chính, tổng hợp"], ["tm", "Tham mưu chính sách"], ["tthc", "Giải quyết thủ tục hành chính"],
  ["ql", "Quản lý, chỉ đạo, điều hành"], ["kcb", "Khám bệnh, chữa bệnh"], ["cs", "Chăm sóc người bệnh"],
  ["duoc", "Dược"], ["xn", "Xét nghiệm, cận lâm sàng"], ["dp", "Y tế dự phòng"], ["cd", "Y tế cộng đồng"],
  ["tc", "Tài chính, kế toán"], ["dt", "Đào tạo, nghiên cứu khoa học"], ["kt", "Kiểm tra, giám sát chất lượng"],
  ["cntt", "Công nghệ thông tin, chuyển đổi số"],
];

// [mã, tên, loại, đvt, trọng số, định mức tháng, sản phẩm đầu ra]
const TPL: [string, string, string, string, number, number, string][] = [
  ["C01", "Xử lý văn bản thông thường", "hc", "Văn bản", 1, 40, "Văn bản đã xử lý"],
  ["C02", "Soạn thảo công văn", "hc", "Công văn", 2, 12, "Công văn ban hành"],
  ["C03", "Lập báo cáo định kỳ", "hc", "Báo cáo", 3, 3, "Báo cáo được duyệt"],
  ["C04", "Tổng hợp số liệu", "hc", "Bộ số liệu", 2, 4, "Bộ số liệu tổng hợp"],
  ["C05", "Xây dựng kế hoạch công tác", "tm", "Kế hoạch", 5, 1, "Kế hoạch được phê duyệt"],
  ["C06", "Kiểm tra, giám sát", "kt", "Biên bản", 3, 2, "Biên bản kiểm tra"],
  ["C07", "Xây dựng đề án", "tm", "Đề án", 8, 1, "Đề án trình duyệt"],
  ["C08", "Tiếp nhận, xử lý phản ánh kiến nghị", "tthc", "Vụ việc", 2, 6, "Văn bản trả lời"],
  ["C09", "Tổ chức hội nghị, cuộc họp", "hc", "Cuộc", 3, 2, "Biên bản, kết luận cuộc họp"],
  ["C10", "Lưu trữ, số hóa hồ sơ", "hc", "Hồ sơ", 1, 30, "Hồ sơ lưu trữ"],
  ["SY01", "Thẩm định hồ sơ hành nghề y", "tthc", "Hồ sơ", 3, 10, "Kết quả thẩm định"],
  ["SY02", "Thẩm định hồ sơ cơ sở khám chữa bệnh", "tthc", "Hồ sơ", 5, 3, "Biên bản thẩm định"],
  ["SY03", "Tổng hợp báo cáo khám chữa bệnh", "hc", "Báo cáo", 3, 2, "Báo cáo tổng hợp"],
  ["SY04", "Xây dựng kế hoạch phòng chống dịch", "tm", "Kế hoạch", 5, 1, "Kế hoạch ban hành"],
  ["SD01", "Thẩm định hồ sơ hành nghề dược", "tthc", "Hồ sơ", 3, 8, "Kết quả thẩm định"],
  ["SD02", "Kiểm tra cơ sở kinh doanh dược", "kt", "Biên bản", 3, 3, "Biên bản kiểm tra"],
  ["SD03", "Tổng hợp nhu cầu thuốc đấu thầu", "duoc", "Bộ số liệu", 5, 1, "Bảng tổng hợp nhu cầu"],
  ["NS01", "Thẩm định hồ sơ tuyển dụng, bổ nhiệm", "tm", "Hồ sơ", 3, 4, "Tờ trình thẩm định"],
  ["NS02", "Tổng hợp đánh giá, xếp loại chất lượng", "hc", "Báo cáo", 5, 1, "Báo cáo tổng hợp"],
  ["NS03", "Giải quyết chế độ nâng lương, phụ cấp", "tthc", "Hồ sơ", 2, 8, "Quyết định"],
  ["TC01", "Lập dự toán ngân sách", "tc", "Dự toán", 5, 1, "Dự toán được duyệt"],
  ["TC02", "Thẩm tra quyết toán", "tc", "Hồ sơ", 5, 2, "Biên bản thẩm tra"],
  ["TC03", "Kiểm soát, thanh toán chứng từ", "tc", "Chứng từ", 1, 60, "Chứng từ thanh toán"],
  ["TC04", "Lập báo cáo tài chính", "tc", "Báo cáo", 3, 1, "Báo cáo tài chính"],
  ["BS01", "Khám bệnh ngoại trú", "kcb", "Lượt", 1, 220, "Phiếu khám, đơn thuốc"],
  ["BS02", "Theo dõi điều trị nội trú", "kcb", "Ngày/người bệnh", 2, 90, "Hồ sơ bệnh án"],
  ["BS03", "Thực hiện thủ thuật", "kcb", "Ca", 3, 14, "Phiếu thủ thuật"],
  ["BS04", "Tham gia hội chẩn", "kcb", "Ca", 3, 5, "Biên bản hội chẩn"],
  ["BS05", "Thực hiện phẫu thuật phức tạp", "kcb", "Ca", 8, 4, "Biên bản phẫu thuật"],
  ["BS06", "Khám, xử trí cấp cứu", "kcb", "Ca", 3, 40, "Phiếu cấp cứu"],
  ["BS07", "Trực chuyên môn", "kcb", "Ca trực", 2, 6, "Sổ giao ban trực"],
  ["BS08", "Bình bệnh án, kiểm tra hồ sơ bệnh án", "kt", "Buổi", 3, 2, "Biên bản bình bệnh án"],
  ["DD01", "Chăm sóc người bệnh", "cs", "Ngày/người bệnh", 2, 110, "Phiếu chăm sóc"],
  ["DD02", "Thực hiện y lệnh", "cs", "Lượt", 1, 320, "Phiếu thực hiện y lệnh"],
  ["DD03", "Hoàn thiện hồ sơ chăm sóc", "cs", "Hồ sơ", 1, 60, "Hồ sơ chăm sóc"],
  ["DD04", "Tư vấn, giáo dục sức khỏe", "cs", "Buổi", 2, 4, "Sổ tư vấn"],
  ["DD05", "Giám sát kiểm soát nhiễm khuẩn", "kt", "Đợt", 3, 2, "Phiếu giám sát"],
  ["DS01", "Kiểm tra và cấp phát thuốc", "duoc", "Đơn", 1, 450, "Đơn đã cấp phát"],
  ["DS02", "Kiểm kê thuốc, vật tư", "duoc", "Đợt", 3, 1, "Biên bản kiểm kê"],
  ["DS03", "Thông tin thuốc, dược lâm sàng", "duoc", "Bản tin", 3, 2, "Bản tin thông tin thuốc"],
  ["DS04", "Giám sát kê đơn, sử dụng thuốc", "duoc", "Đợt", 3, 2, "Báo cáo giám sát"],
  ["XN01", "Thực hiện xét nghiệm thường quy", "xn", "Lượt", 1, 500, "Phiếu kết quả"],
  ["XN02", "Thực hiện xét nghiệm chuyên sâu", "xn", "Lượt", 3, 40, "Phiếu kết quả"],
  ["XN03", "Nội kiểm, ngoại kiểm chất lượng", "kt", "Đợt", 3, 2, "Hồ sơ nội kiểm"],
  ["XN04", "Bảo dưỡng, hiệu chuẩn thiết bị", "xn", "Thiết bị", 2, 4, "Biên bản bảo dưỡng"],
  ["HS01", "Khám thai, quản lý thai nghén", "cs", "Lượt", 1, 80, "Sổ khám thai"],
  ["HS02", "Đỡ đẻ thường, chăm sóc sau sinh", "cs", "Ca", 3, 10, "Hồ sơ sản khoa"],
  ["TY01", "Tổ chức buổi tiêm chủng", "cd", "Buổi", 3, 4, "Báo cáo buổi tiêm"],
  ["TY02", "Quản lý hồ sơ sức khỏe", "cd", "Hồ sơ", 1, 120, "Hồ sơ cập nhật"],
  ["TY03", "Giám sát dịch bệnh cộng đồng", "dp", "Đợt", 3, 2, "Báo cáo giám sát"],
  ["TY04", "Xử lý ổ dịch phát sinh", "dp", "Đợt", 8, 1, "Báo cáo xử lý ổ dịch"],
  ["DP01", "Điều tra ca bệnh truyền nhiễm", "dp", "Ca", 3, 8, "Phiếu điều tra"],
  ["DP02", "Truyền thông phòng bệnh", "cd", "Buổi", 2, 4, "Báo cáo truyền thông"],
  ["DP03", "Giám sát chất lượng nước, vệ sinh môi trường", "dp", "Mẫu", 2, 12, "Phiếu kết quả giám sát"],
  ["CN01", "Vận hành hệ thống thông tin bệnh viện", "cntt", "Tuần", 3, 4, "Nhật ký vận hành"],
  ["CN02", "Hỗ trợ người dùng, xử lý sự cố", "cntt", "Yêu cầu", 1, 45, "Phiếu hỗ trợ"],
  ["CN03", "Triển khai bệnh án điện tử, chuyển đổi số", "cntt", "Hạng mục", 5, 1, "Biên bản nghiệm thu"],
  ["DT01", "Đào tạo liên tục, tập huấn chuyên môn", "dt", "Lớp", 3, 1, "Hồ sơ lớp tập huấn"],
  ["DT02", "Thực hiện đề tài nghiên cứu cấp cơ sở", "dt", "Đề tài", 8, 1, "Báo cáo tiến độ đề tài"],
  ["KT01", "Kiểm tra chất lượng bệnh viện", "kt", "Đợt", 5, 1, "Báo cáo kiểm tra chất lượng"],
  ["LD01", "Xây dựng kế hoạch hoạt động", "ql", "Kế hoạch", 5, 1, "Kế hoạch được phê duyệt"],
  ["LD02", "Phân công và điều phối công việc", "ql", "Phương án", 3, 2, "Bảng phân công"],
  ["LD03", "Chỉ đạo xử lý nhiệm vụ phát sinh", "ql", "Kết quả", 5, 2, "Báo cáo kết quả xử lý"],
  ["LD04", "Chủ trì giao ban, kiểm tra chuyên môn", "ql", "Buổi", 2, 8, "Biên bản giao ban"],
];

const CPLX = [
  { level: 1, name: "Nhóm 1 – Đơn giản", weight: 1 }, { level: 2, name: "Nhóm 2 – Thông thường", weight: 2 },
  { level: 3, name: "Nhóm 3 – Trung bình", weight: 3 }, { level: 4, name: "Nhóm 4 – Phức tạp", weight: 5 },
  { level: 5, name: "Nhóm 5 – Rất phức tạp", weight: 8 },
];

function tplCodes(titleId: string, unitId: string): string[] {
  if (["gd_so", "pgd_so", "chanh_vp", "truong_phong", "pho_tp"].includes(titleId)) return ["LD01", "LD02", "LD03", "LD04", "C06", "C03"];
  if (["gd_bv", "pgd_bv", "gd_tt", "pgd_tt", "dd_truong"].includes(titleId)) return ["LD01", "LD02", "LD03", "LD04", "KT01", "BS08"];
  if (titleId === "truong_tram") return ["LD01", "LD02", "TY01", "TY03", "BS01"];
  if (titleId === "truong_khoa" || titleId === "pho_tk") {
    if (unitId === "bv-duoc") return ["LD02", "LD04", "DS02", "DS04", "DS03"];
    if (unitId.endsWith("-xn")) return ["LD02", "LD04", "XN02", "XN03"];
    if (unitId.startsWith("cdc")) return ["LD02", "LD04", "TY03", "DP01", "LD01"];
    return ["LD02", "LD04", "BS04", "BS08", "BS03"];
  }
  if (titleId === "chuyen_vien") {
    if (unitId.endsWith("tccb")) return ["NS01", "NS02", "NS03", "C02", "C03"];
    if (unitId === "so-khtc") return ["TC01", "TC02", "C04", "C03", "C05"];
    if (unitId === "so-nvy") return ["SY01", "SY02", "SY03", "SY04", "C02"];
    if (unitId === "so-nvd") return ["SD01", "SD02", "SD03", "C02", "C03"];
    if (unitId === "xa-vhxh") return ["C01", "C08", "C03", "TY02", "C09"];
    return ["C01", "C02", "C03", "C04", "C09", "C08"];
  }
  if (titleId === "bac_si") {
    if (unitId === "bv-kb") return ["BS01", "BS03", "BS04", "BS07"];
    if (unitId === "bv-ngoai") return ["BS02", "BS03", "BS05", "BS07"];
    if (unitId === "bv-cc") return ["BS06", "BS03", "BS07", "BS04"];
    if (unitId.startsWith("cdc")) return ["DP01", "TY03", "TY04", "DP02"];
    if (unitId === "tyt") return ["BS01", "TY01", "TY03", "TY02"];
    return ["BS02", "BS01", "BS04", "BS07", "BS03"];
  }
  if (titleId === "dieu_duong") return unitId === "tyt" ? ["TY02", "TY01", "DD02", "DD04"] : ["DD01", "DD02", "DD03", "DD04", "DD05"];
  if (titleId === "duoc_si") return ["DS01", "DS02", "DS03", "DS04"];
  if (titleId === "ky_thuat_y") return unitId.startsWith("cdc") ? ["XN01", "DP03", "XN03", "XN04"] : ["XN01", "XN02", "XN03", "XN04"];
  if (titleId === "ho_sinh") return ["HS01", "HS02", "DD04", "DD03"];
  if (titleId === "ke_toan") return ["TC03", "TC04", "TC01", "C04"];
  if (titleId === "van_thu") return ["C01", "C10", "C09"];
  if (titleId === "cntt") return ["CN01", "CN02", "CN03", "C04"];
  return ["C01", "C02", "C03"];
}

const CRIT_335: [string, string, string, number][] = [
  ["I", "Phẩm chất chính trị, phẩm chất đạo đức, văn hóa thực thi công vụ và ý thức kỷ luật, kỷ cương trong thực thi công vụ", "Phẩm chất chính trị, phẩm chất đạo đức, văn hóa thực thi công vụ", 5],
  ["I", "", "Ý thức kỷ luật, kỷ cương trong thực thi công vụ", 5],
  ["II", "Năng lực chuyên môn, nghiệp vụ; khả năng đáp ứng yêu cầu nhiệm vụ; tinh thần trách nhiệm; thái độ phục vụ và khả năng phối hợp", "Năng lực chuyên môn, nghiệp vụ theo yêu cầu của vị trí việc làm", 2.5],
  ["II", "", "Khả năng đáp ứng yêu cầu thực thi nhiệm vụ được giao thường xuyên, đột xuất", 2.5],
  ["II", "", "Tinh thần trách nhiệm trong thực thi công vụ", 2.5],
  ["II", "", "Thái độ phục vụ người dân, doanh nghiệp và khả năng phối hợp với đồng nghiệp", 2.5],
  ["III", "Năng lực đổi mới, sáng tạo, dám nghĩ, dám làm, dám chịu trách nhiệm vì lợi ích chung trong thực thi công vụ", "Có sản phẩm, giải pháp đột phá, sáng tạo đem lại giá trị, hiệu quả thiết thực", 2.5],
  ["III", "", "Sẵn sàng tham gia thực hiện nhiệm vụ đặc biệt quan trọng, đột xuất, phức tạp hoặc trong điều kiện khó khăn", 2.5],
  ["III", "", "Có tinh thần chịu trách nhiệm trước kết quả công việc; chủ động nhận trách nhiệm khi có sai sót và có biện pháp khắc phục", 2.5],
  ["III", "", "Chủ động đưa ra quyết định trong phạm vi thẩm quyền, không né tránh; tiên phong thực hiện nhiệm vụ mới", 2.5],
];
const CRIT_233: [string, string, string, number][] = [
  ["1", "Phẩm chất chính trị, phẩm chất đạo đức và ý thức kỷ luật, kỷ cương trong thực thi nhiệm vụ", "Chấp hành chủ trương, chính sách, pháp luật và quy định của đơn vị; lập trường chính trị, đạo đức, lối sống", 4],
  ["1", "", "Thực hiện chuẩn mực đạo đức nghề nghiệp; trung thực, khách quan; không tham nhũng, tiêu cực, lãng phí", 3],
  ["1", "", "Đoàn kết, hợp tác; tự phê bình và phê bình; chấp hành sự phân công, nội quy, quy chế; báo cáo trung thực", 3],
  ["2", "Năng lực chuyên môn, nghiệp vụ; tinh thần trách nhiệm; thái độ phục vụ Nhân dân; khả năng phối hợp trong công tác", "Năng lực chuyên môn, nghiệp vụ theo yêu cầu của vị trí việc làm", 3],
  ["2", "", "Khả năng đáp ứng yêu cầu thực thi nhiệm vụ được giao thường xuyên, đột xuất", 3],
  ["2", "", "Tinh thần trách nhiệm trong thực hiện nhiệm vụ", 2],
  ["2", "", "Thái độ phục vụ Nhân dân, người bệnh và khả năng phối hợp trong công tác", 2],
  ["3", "Năng lực đổi mới, sáng tạo, dám nghĩ, dám làm, dám chịu trách nhiệm vì lợi ích chung", "Có sáng kiến, giải pháp cải tiến chuyên môn, kỹ thuật mang lại hiệu quả", 4],
  ["3", "", "Sẵn sàng nhận nhiệm vụ khó, đột xuất, phức tạp", 3],
  ["3", "", "Chịu trách nhiệm trước kết quả công việc; chủ động khắc phục sai sót", 3],
];
function crit(dec: Decree, src: [string, string, string, number][]): Criterion[] {
  let gname = "";
  return src.map((c, i) => {
    if (c[1]) gname = c[1];
    return { id: `${dec}-${i + 1}`, group: c[0], groupName: gname, name: c[2], max: c[3] };
  });
}

export const DEFAULT_PERMS: Record<RoleKey, Action[]> = {
  can_bo: [], quan_ly: ["assign", "confirm", "evaluate"], cap_pho: ["assign", "confirm", "evaluate"],
  dung_dau: ["assign", "confirm", "evaluate", "org_eval", "meeting"],
  tccb: ["synthesize", "propose", "meeting", "petition_reply", "catalog", "org_eval"],
  tv_hop: ["meeting"], cap_uy: ["meeting"], tham_quyen: ["decide", "publish", "petition_reply", "org_recognize"],
  giam_sat: [], qt_don_vi: ["catalog"], qt_he_thong: ["catalog", "config"],
};

function wfSteps(names: [string, string, string, number][]): WorkflowStep[] {
  return names.map((n, i) => ({
    id: `s${i + 1}`, name: n[0], handler: n[1], role: n[2], days: n[3],
    cond: i === 0 ? "Kỳ đánh giá đã mở" : "Hoàn thành bước trước", back: i === 0 ? "—" : `Bước ${i}`, notify: true,
  }));
}
const S1: [string, string, string, number] = ["Xác lập nhiệm vụ", "Lãnh đạo giao, cán bộ đăng ký, lãnh đạo duyệt", "Quản lý trực tiếp", 5];
const S2: [string, string, string, number] = ["Thực hiện nhiệm vụ", "Cán bộ cập nhật kết quả, minh chứng; lãnh đạo xác nhận", "Cán bộ / Quản lý trực tiếp", 20];
const S3: [string, string, string, number] = ["Cá nhân tự đánh giá", "Tự chấm tiêu chí chung, hệ thống tính điểm nhiệm vụ", "Cán bộ, công chức, viên chức", 3];
const S4: [string, string, string, number] = ["Lãnh đạo đánh giá", "Xem xét, kiểm tra minh chứng, xác nhận hoặc điều chỉnh có giải trình", "Người có thẩm quyền đánh giá", 3];
const S5: [string, string, string, number] = ["Cơ quan tổng hợp", "Tổng hợp, rà soát hồ sơ, kiểm tra điều kiện", "Bộ phận tổ chức cán bộ", 3];
const S6: [string, string, string, number] = ["Tập thể họp nhận xét, đánh giá", "Họp, ghi nhận ý kiến, lấy ý kiến cấp ủy (nếu áp dụng), biểu quyết (nếu quy chế quy định)", "Thành viên cuộc họp", 5];
const S7: [string, string, string, number] = ["Cấp có thẩm quyền quyết định xếp loại", "Kiểm tra điều kiện, tỷ lệ xuất sắc, quyết định mức xếp loại", "Cấp có thẩm quyền xếp loại", 5];
const S8: [string, string, string, number] = ["Công bố kết quả và lưu hồ sơ", "Thông báo, xuất phiếu, lưu hồ sơ, tiếp nhận kiến nghị", "Bộ phận tổ chức cán bộ", 5];

export function seedDb(): Db {
  const r = rng(20261224);
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(r() * arr.length)] as T;

  const titles: Title[] = TITLES.map((t, i) => ({
    id: t[0], code: `CD${String(i + 1).padStart(2, "0")}`, name: t[1], group: t[2], scope: t[3], position: t[6],
    taskGroup: t[2], isManager: t[4], isHead: t[5], desc: `Thực hiện chức trách ${t[1].toLowerCase()} theo vị trí việc làm được phê duyệt.`, active: true,
  }));
  const titleMap = new Map(titles.map((t) => [t.id, t]));
  const units: Unit[] = UNITS.map((u) => ({
    id: u[0], code: u[1], name: u[2], short: u[3], parentId: u[4], type: u[5], decree: u[6], orgId: u[7], headId: null,
    active: true, effectiveDate: "2026-01-01", history: [{ t: "2026-01-02T08:00", by: "Quản trị hệ thống", text: "Khởi tạo đơn vị" }],
  }));
  const unitMap = new Map(units.map((u) => [u.id, u]));

  // ---- Cán bộ
  const staff: Staff[] = [];
  const skill = new Map<string, number>();
  const used = new Set<string>();
  let idx = 0;
  for (const [unitId, titleId, n] of COMP) {
    const u = unitMap.get(unitId)!;
    const t = titleMap.get(titleId)!;
    for (let k = 0; k < n; k++) {
      idx++;
      const female = ["dieu_duong", "ho_sinh", "van_thu", "ke_toan"].includes(titleId) ? r() < 0.82 : r() < 0.38;
      let name = "";
      do { name = `${pick(HO)} ${pick(female ? DEM_NU : DEM_NAM)} ${pick(female ? TEN_NU : TEN_NAM)}`; } while (used.has(name));
      used.add(name);
      const id = `s${String(idx).padStart(3, "0")}`;
      const kind = u.decree === "335" ? "cc" : "vc";
      const x = r();
      const sk = x < 0.04 ? 0.3 + r() * 0.12 : x < 0.17 ? 0.5 + r() * 0.14 : x < 0.78 ? 0.72 + r() * 0.14 : 0.9 + r() * 0.08;
      skill.set(id, t.isManager ? Math.max(sk, 0.74) : sk);
      const slug = norm(name).split(" ");
      const prof = titleId === "bac_si" || (t.isManager && u.decree === "233" && !["truong_phong"].includes(titleId)) ? "Bác sĩ" : titleId === "dieu_duong" || titleId === "dd_truong" ? "Điều dưỡng" : titleId === "duoc_si" ? "Dược sĩ" : titleId === "ky_thuat_y" ? "Kỹ thuật y" : titleId === "ho_sinh" ? "Hộ sinh" : titleId === "ke_toan" ? "Kế toán viên" : kind === "cc" ? "Chuyên viên" : "Chuyên viên (viên chức)";
      staff.push({
        id, code: `${u.code.split("-")[0]}${String(idx).padStart(4, "0")}`, name, gender: female ? "Nữ" : "Nam",
        email: `${slug[slug.length - 1]}.${slug[0]}${idx}@yte-demo.gov.vn`, phone: `09${String(10000000 + Math.floor(r() * 89999999))}`,
        unitId, orgId: u.orgId, titleId, profTitle: prof, position: t.position, taskGroup: t.taskGroup, kind,
        managerId: null, isManager: t.isManager, isHead: t.isHead, role: t.isHead ? (unitId === u.orgId ? "dung_dau" : "quan_ly") : t.isManager ? "cap_pho" : "can_bo",
        startDate: iso(2005 + Math.floor(r() * 19), 1 + Math.floor(r() * 12), 1 + Math.floor(r() * 27)),
        status: "Đang công tác", discipline: null, monthsWorked: 12, locked: false,
      });
    }
  }
  const headOf = (unitId: string) => staff.find((s) => s.unitId === unitId && s.isHead) ?? null;
  for (const u of units) u.headId = headOf(u.id)?.id ?? null;
  for (const s of staff) {
    const h = headOf(s.unitId);
    if (h && h.id !== s.id) { s.managerId = h.id; continue; }
    const u = unitMap.get(s.unitId)!;
    const parent = u.id === u.orgId ? (u.parentId === "so" ? "so" : u.id === "tyt" ? "xa-vhxh" : null) : u.orgId === "xa" ? null : u.orgId;
    s.managerId = parent ? headOf(parent)?.id ?? null : null;
  }
  const find = (unitId: string, titleId: string, nth = 0) => staff.filter((s) => s.unitId === unitId && s.titleId === titleId)[nth]!;
  const personas: Record<RoleKey, string> = {
    can_bo: find("bv-noi", "dieu_duong").id, quan_ly: find("bv-noi", "truong_khoa").id, cap_pho: find("bv", "pgd_bv").id,
    dung_dau: find("bv", "gd_bv").id, tccb: find("so-tccb", "chuyen_vien").id, tv_hop: find("bv-dd", "dd_truong").id,
    cap_uy: find("so", "pgd_so").id, tham_quyen: find("so", "gd_so").id, giam_sat: find("so-vp", "chuyen_vien").id,
    qt_don_vi: find("bv-khth", "cntt").id, qt_he_thong: find("so-vp", "cntt").id,
  };
  (Object.keys(personas) as RoleKey[]).forEach((k) => { const s = staff.find((x) => x.id === personas[k]); if (s) s.role = k; });
  skill.set(personas.can_bo, 0.86);
  // Trường hợp đặc biệt minh họa
  const sp = (unitId: string, titleId: string, nth: number) => find(unitId, titleId, nth);
  sp("bv-ngoai", "dieu_duong", 1).status = "Nghỉ thai sản (từ 09/2026)";
  sp("bv-kb", "dieu_duong", 2).status = "Nghỉ ốm dài ngày";
  const newbie = sp("bv-nhi", "dieu_duong", 3); newbie.startDate = "2026-08-15"; newbie.monthsWorked = 4;
  const disc = sp("bv-cc", "bac_si", 2); disc.discipline = "Khiển trách (QĐ số 112/QĐ-BV ngày 14/7/2026) – vi phạm quy trình chuyên môn";
  skill.set(disc.id, 0.8);

  const config: Config = {
    criteria: { "335": crit("335", CRIT_335), "233": crit("233", CRIT_233) },
    weights: { cc: [100 / 3, 100 / 3, 100 / 3, 0, 0, 0], cc_ql: [100 / 6, 100 / 6, 100 / 6, 100 / 6, 100 / 6, 100 / 6], vc: [30, 50, 20, 0, 0, 0], vc_ql: [15, 25, 10, 25, 15, 10] },
    penalty: { cc: true, vc: false }, penaltyRate: 25, capRatio: true, extraOutside: { cc: true, vc: true }, rounding: 2, complexity: CPLX,
    bands: [
      { key: "xs", min: 90, name: "Hoàn thành xuất sắc nhiệm vụ" }, { key: "tot", min: 70, name: "Hoàn thành tốt nhiệm vụ" },
      { key: "ht", min: 50, name: "Hoàn thành nhiệm vụ" }, { key: "kht", min: 0, name: "Không hoàn thành nhiệm vụ" },
    ],
    rateNormal: 20, rateSpecial: 25,
    notifyTypes: { "Nhiệm vụ mới": true, "Nhiệm vụ sắp đến hạn": true, "Nhiệm vụ quá hạn": true, "Nhiệm vụ được duyệt": true, "Nhiệm vụ bị trả lại": true, "Đến hạn tự đánh giá": true, "Có hồ sơ cần đánh giá": true, "Kết quả đánh giá đã xác nhận": true, "Có yêu cầu tổng hợp": true, "Lịch họp đánh giá": true, "Kết quả xếp loại được công bố": true, "Kiến nghị được phản hồi": true },
    perms: DEFAULT_PERMS,
    regulations: [
      { id: "qc335", name: "Quy chế theo dõi, đánh giá công chức Sở Y tế (minh họa)", decree: "335", version: "1.0", effective: "2026-01-01", status: "hieu_luc", note: "Áp dụng công thức Điều 16 Nghị định 335/2025/NĐ-CP" },
      { id: "qc233", name: "Quy chế đánh giá viên chức đơn vị sự nghiệp y tế (minh họa)", decree: "233", version: "1.0", effective: "2026-07-01", status: "hieu_luc", note: "Trọng số số lượng 30% – chất lượng 50% – tiến độ 20% (đề xuất, chưa được phê duyệt chính thức)" },
      { id: "qc233b", name: "Quy chế đánh giá viên chức – dự thảo sửa đổi", decree: "233", version: "1.1", effective: "2027-01-01", status: "du_thao", note: "Dự thảo điều chỉnh trọng số cho khối cận lâm sàng" },
    ],
    positions: [...new Set(titles.map((t) => t.position))].map((p, i) => ({ id: `vt${i + 1}`, name: p, group: titles.find((t) => t.position === p)!.group, active: true })),
    taskGroups: Object.values(G).map((g, i) => ({ id: `ng${i + 1}`, name: g, desc: "Nhóm nhân sự có nhiệm vụ tương đồng, dùng để kiểm soát tỷ lệ xếp loại xuất sắc", active: true })),
    integrations: [
      { id: "csdl", name: "CSDL quốc gia về cán bộ, công chức, viên chức", desc: "Đồng bộ hồ sơ nhân sự và kết quả xếp loại", status: "chua_ket_noi", last: "" },
      { id: "qlvb", name: "Hệ thống quản lý văn bản và điều hành", desc: "Nhận nhiệm vụ từ văn bản chỉ đạo", status: "da_ket_noi", last: "2026-12-23T22:00" },
      { id: "his", name: "Hệ thống thông tin bệnh viện (HIS)", desc: "Nhận số liệu khối lượng chuyên môn theo lô (không gồm thông tin người bệnh)", status: "da_ket_noi", last: "2026-12-24T01:00" },
      { id: "sso", name: "Xác thực tập trung (SSO)", desc: "Đăng nhập một lần", status: "chua_ket_noi", last: "" },
    ],
  };

  const templates: TaskTemplate[] = TPL.map((t) => ({
    id: t[0], name: t[1], typeId: t[2], unitScope: t[0].startsWith("C") && !t[0].startsWith("CN") ? "Tất cả đơn vị" : t[0].startsWith("S") || t[0].startsWith("NS") || t[0].startsWith("TC") ? "Sở Y tế, phòng chức năng" : "Đơn vị sự nghiệp y tế",
    titleScope: "Theo vị trí việc làm", output: t[6], unit: t[3], complexity: CPLX.find((c) => c.weight === t[4])?.level ?? 1, base: 1, weight: t[4], norm: t[5],
    quality: ["kcb", "cs", "duoc", "xn"].includes(t[2]) ? "Đúng quy trình chuyên môn, bảo đảm an toàn người bệnh, đạo đức nghề nghiệp" : "Đúng thể thức, nội dung đạt yêu cầu, không phải sửa lại nhiều lần",
    timing: "Hoàn thành trong thời hạn được giao", evidence: "Sản phẩm đầu ra hoặc số liệu tổng hợp theo lô có xác nhận",
    legal: t[0].startsWith("C") || t[0].startsWith("S") || t[0].startsWith("NS") || t[0].startsWith("TC") ? "Điều 13 NĐ 335/2025/NĐ-CP" : "Quy chế đánh giá của đơn vị (NĐ 233/2026/NĐ-CP)",
    version: 1, effectiveDate: "2026-01-01", active: true, history: [{ t: "2026-01-02T08:00", by: "Quản trị hệ thống", text: "Ban hành phiên bản 1" }],
  }));
  const tplMap = new Map(templates.map((t) => [t.id, t]));

  // ---- Kỳ đánh giá
  const periods: Period[] = [];
  const last = (m: number) => new Date(2026, m, 0).getDate();
  for (let m = 1; m <= 12; m++) {
    const nm = m === 12 ? 12 : m + 1; const ny = 2026;
    periods.push({
      id: `M${String(m).padStart(2, "0")}`, name: `Tháng ${String(m).padStart(2, "0")}/2026`, year: 2026, type: "thang", months: [m],
      start: iso(2026, m, 1), end: iso(2026, m, last(m)), dReg: iso(2026, m, 5), dSelf: iso(2026, m, 26), dLeader: m === 12 ? iso(2026, 12, 28) : iso(ny, nm, 3),
      dSum: m === 12 ? iso(2026, 12, 29) : iso(ny, nm, 5), dRank: "", dPublish: m === 12 ? iso(2026, 12, 31) : iso(ny, nm, 8),
      status: m <= 10 ? "da_khoa" : m === 11 ? "hoan_thanh" : "tu_danh_gia", history: [],
    });
  }
  for (let q = 1; q <= 4; q++) periods.push({ id: `Q${q}`, name: `Quý ${["I", "II", "III", "IV"][q - 1]}/2026`, year: 2026, type: "quy", months: [q * 3 - 2, q * 3 - 1, q * 3], start: iso(2026, q * 3 - 2, 1), end: iso(2026, q * 3, last(q * 3)), dReg: "", dSelf: "", dLeader: "", dSum: iso(2026, Math.min(12, q * 3 + 1), q === 4 ? 29 : 8), dRank: "", dPublish: "", status: q <= 3 ? "da_khoa" : "tong_hop", history: [] });
  periods.push({ id: "H1", name: "6 tháng đầu năm 2026", year: 2026, type: "6thang", months: [1, 2, 3, 4, 5, 6], start: "2026-01-01", end: "2026-06-30", dReg: "", dSelf: "", dLeader: "", dSum: "2026-07-10", dRank: "", dPublish: "", status: "da_khoa", history: [] });
  periods.push({ id: "H2", name: "6 tháng cuối năm 2026", year: 2026, type: "6thang", months: [7, 8, 9, 10, 11, 12], start: "2026-07-01", end: "2026-12-31", dReg: "", dSelf: "", dLeader: "", dSum: "2026-12-29", dRank: "", dPublish: "", status: "tong_hop", history: [] });
  periods.push({ id: "Y2026", name: "Năm 2026 (xếp loại cuối năm)", year: 2026, type: "nam", months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], start: "2026-01-01", end: "2026-12-31", dReg: "", dSelf: "", dLeader: "", dSum: "2026-12-20", dRank: "2026-12-28", dPublish: "2026-12-31", status: "danh_gia", history: [] });

  // ---- Nhiệm vụ và phiếu đánh giá
  const assignments: Assignment[] = [];
  const evals: Evaluation[] = [];
  let aid = 0;
  const TODAY_D = 24;
  const trend = new Map<string, number>();
  staff.forEach((s, i) => { if (i % 23 === 7) trend.set(s.id, -0.16); });
  const roundQ = (x: number) => Math.round(x * 4) / 4;

  for (const s of staff) {
    const sk = skill.get(s.id)!;
    const codes = tplCodes(s.titleId, s.unitId);
    const startM = s.monthsWorked < 12 ? 13 - s.monthsWorked : 1;
    const crits = config.criteria[s.kind === "cc" ? "335" : "233"];
    for (let m = startM; m <= 12; m++) {
      const mk = clamp(sk + (r() - 0.5) * 0.06 + (m >= 11 ? trend.get(s.id) ?? 0 : 0), 0.15, 0.995);
      const n = m === 12 ? 3 + (r() < 0.4 ? 1 : 0) : r() < 0.45 ? 1 : 2;
      let status: EvalStatus = "khoa";
      if (m === 12) { const x = r(); status = x < 0.24 ? "chua" : x < 0.32 ? "nhap" : x < 0.62 ? "cho_ld" : x < 0.67 ? "tra_lai" : x < 0.93 ? "da_dg" : "da_th"; }
      const submitted = status !== "chua" && status !== "nhap";
      const list: Assignment[] = [];
      const usedCodes = new Set<string>();
      for (let k = 0; k < n; k++) {
        let code = pick(codes);
        if (usedCodes.has(code)) code = codes[(codes.indexOf(code) + 1) % codes.length]!;
        usedCodes.add(code);
        const t = tplMap.get(code)!;
        const qty = Math.max(1, Math.round((t.norm * (0.8 + r() * 0.4)) / (m === 12 ? 1.6 : 1)));
        const sx = r();
        const source: Source = sx < 0.74 ? "chung" : sx < 0.9 ? "dot_xuat" : "tu_dang_ky";
        const dueD = Math.min(last(m), 8 + Math.floor(r() * 21));
        const rate = clamp(mk + 0.04 + (r() - 0.5) * 0.06);
        let accepted = qty <= 3 ? (r() < Math.sqrt(rate) ? qty : Math.max(0, qty - 1)) : rate > 0.965 ? qty : Math.round(qty * rate);
        let quality = Math.round(accepted * clamp(0.9 + 0.1 * mk + (r() - 0.5) * 0.04));
        let onTime = Math.round(accepted * clamp(0.86 + 0.14 * mk + (r() - 0.5) * 0.05));
        if (qty <= 3) { quality = r() < 0.9 + 0.1 * mk ? accepted : Math.max(0, accepted - 1); onTime = r() < 0.86 + 0.14 * mk ? accepted : Math.max(0, accepted - 1); }
        const fails = r() < 0.03 ? 1 : 0;
        const lateDone = onTime < accepted && qty <= 3;
        let st: AStatus = "hoan_thanh";
        let done = accepted;
        let doneAt: string | null = iso(2026, m, Math.min(last(m), Math.max(2, dueD + (lateDone ? 1 + Math.floor(r() * 3) : -Math.floor(r() * 4)))));
        if (m === 12) {
          const x = r();
          const past = dueD <= TODAY_D;
          st = submitted
            ? (x < (past ? 0.93 : 0.85) ? "hoan_thanh" : x < 0.97 ? "cho_xac_nhan" : "dang_thuc_hien")
            : past ? (x < 0.5 ? "hoan_thanh" : x < 0.72 ? "cho_xac_nhan" : x < 0.84 ? "yeu_cau_bo_sung" : "dang_thuc_hien") : x < 0.15 ? "hoan_thanh" : x < 0.35 ? "cho_xac_nhan" : x < 0.88 ? "dang_thuc_hien" : "da_giao";
          if (st !== "hoan_thanh") {
            done = st === "cho_xac_nhan" ? accepted : st === "da_giao" ? 0 : Math.round(qty * (0.3 + r() * 0.5));
            accepted = 0; quality = 0; onTime = 0;
            doneAt = st === "cho_xac_nhan" ? iso(2026, 12, Math.min(TODAY_D, Math.max(3, dueD - 1 + (past && r() < 0.3 ? 2 : 0)))) : null;
          } else doneAt = iso(2026, 12, Math.min(TODAY_D - 1, Math.max(2, dueD - Math.floor(r() * 3))));
        } else if (r() < 0.012) { st = "chuyen_giao"; accepted = 0; quality = 0; onTime = 0; done = 0; doneAt = null; }
        aid++;
        const a: Assignment = {
          id: `a${aid}`, staffId: s.id, tplId: code, name: t.name, unit: t.unit, month: m, source, w: t.base * t.weight, qty, done,
          accepted, quality, onTime, fails: st === "hoan_thanh" ? fails : 0, lates: st === "hoan_thanh" && lateDone ? 1 : 0,
          objective: false, status: st, reg: source === "tu_dang_ky" ? "da_duyet" : null, assignedAt: iso(2026, m, 1 + Math.floor(r() * 3)),
          start: iso(2026, m, 2 + Math.floor(r() * 3)), due: iso(2026, m, dueD), doneAt, assignerId: s.managerId ?? s.id, note: "", result: (st === "hoan_thanh" && m >= 11) || st === "cho_xac_nhan" ? "Đã hoàn thành theo yêu cầu, số liệu tổng hợp theo lô." : "",
          evidence: st === "hoan_thanh" || st === "cho_xac_nhan" ? [`${code}_T${m}_tong-hop.pdf`] : [], log: [],
        };
        list.push(a); assignments.push(a);
      }
      const g = clamp(0.6 + 0.38 * mk + (r() - 0.5) * 0.04, 0.3, 1);
      const self = crits.map((c) => Math.min(c.max, roundQ(c.max * clamp(g + (r() - 0.5) * 0.1))));
      const pm = clamp((0.92 - mk) * 2.2, 0.04, 0.6);
      const mg = (p: number) => (s.isManager ? (r() < p * pm * 4 ? 50 : 100) : 100);
      const e: Evaluation = {
        id: `${s.id}-${m}`, staffId: s.id, month: m, self: status === "chua" ? null : self,
        mgr: status === "da_dg" || status === "da_th" ? self.map((v, i) => (r() < 0.12 ? Math.max(0, v - 0.25) : Math.min(crits[i]!.max, v))) : null,
        mgmt: { d: mg(0.25), e: mg(0.3), f: mg(0.2) }, status,
        strengths: status === "chua" || m < 10 ? "" : "Chấp hành tốt nội quy, hoàn thành nhiệm vụ được giao.", weaknesses: status === "chua" || m < 10 ? "" : "Một số nhiệm vụ còn chậm so với tiến độ.",
        explain: "", plan: status === "chua" || m < 10 ? "" : "Chủ động sắp xếp công việc, cập nhật kết quả kịp thời.", mgrNote: status === "tra_lai" ? "Đề nghị bổ sung minh chứng cho tiêu chí đổi mới, sáng tạo." : "", adjustReason: "", frozen: null, log: [],
      };
      if (m <= 11) e.frozen = computeScore(list, e, s, config);
      evals.push(e);
    }
  }
  // Kịch bản cho các vai trò trình diễn
  const me = personas.can_bo;
  const myT12 = assignments.filter((a) => a.staffId === me && a.month === 12);
  const set = (a: Assignment | undefined, st: AStatus, due: number) => {
    if (!a) return;
    a.status = st; a.due = iso(2026, 12, due); a.accepted = 0; a.quality = 0; a.onTime = 0; a.fails = 0; a.lates = 0;
    a.done = st === "da_giao" ? 0 : Math.round(a.qty * (st === "cho_xac_nhan" ? 1 : 0.6));
    a.doneAt = st === "cho_xac_nhan" ? "2026-12-22" : null; a.evidence = st === "cho_xac_nhan" ? ["bang-tong-hop-T12.xlsx"] : []; a.result = "";
  };
  set(myT12[1], "dang_thuc_hien", 27); set(myT12[2], "cho_xac_nhan", 23); set(myT12[3] ?? myT12[0], "dang_thuc_hien", 20);
  const myEval = evals.find((e) => e.id === `${me}-12`)!; myEval.status = "chua"; myEval.self = null; myEval.mgr = null;
  staff.filter((s) => s.unitId === "bv-noi" && !s.isHead && s.id !== me).slice(0, 4).forEach((s) => { const e = evals.find((x) => x.id === `${s.id}-12`)!; e.status = "cho_ld"; e.mgr = null; if (!e.self) e.self = config.criteria["233"].map((c) => c.max - 0.25); });
  // Đăng ký nhiệm vụ đang chờ duyệt
  const regStaff = staff.filter((s) => !s.isManager && (s.unitId === "bv-noi" || s.unitId === "bv-kb" || s.unitId === "so-nvy" || s.unitId === "cdc-tn"));
  regStaff.slice(0, 14).forEach((s, i) => {
    const t = tplMap.get(i % 3 === 0 ? "DT01" : i % 3 === 1 ? "DD04" : "C03")!;
    aid++;
    const reg = i < 9 ? "cho_duyet" : i < 11 ? "bo_sung" : i < 13 ? "du_thao" : "tu_choi";
    assignments.push({
      id: `a${aid}`, staffId: s.id, tplId: t.id, name: t.name, unit: t.unit, month: 12, source: "tu_dang_ky", w: t.weight, qty: Math.max(1, Math.round(t.norm / 2)), done: 0, accepted: 0, quality: 0, onTime: 0, fails: 0, lates: 0, objective: false,
      status: reg === "du_thao" ? "du_thao" : reg === "tu_choi" ? "huy_bo" : "cho_duyet", reg, assignedAt: "2026-12-18", start: "2026-12-20", due: "2026-12-30", doneAt: null, assignerId: s.managerId ?? s.id,
      note: "Đăng ký bổ sung để hỗ trợ khoa/phòng trong đợt cao điểm cuối năm.", result: "", evidence: [], log: [{ t: "2026-12-18T09:10", by: s.name, text: "Gửi đăng ký nhiệm vụ" }],
    });
  });
  // Bản đăng ký riêng của cán bộ trình diễn
  aid++;
  assignments.push({ id: `a${aid}`, staffId: me, tplId: "DD04", name: "Tư vấn, giáo dục sức khỏe", unit: "Buổi", month: 12, source: "tu_dang_ky", w: 2, qty: 2, done: 0, accepted: 0, quality: 0, onTime: 0, fails: 0, lates: 0, objective: false, status: "cho_duyet", reg: "cho_duyet", assignedAt: "2026-12-19", start: "2026-12-22", due: "2026-12-30", doneAt: null, assignerId: personas.quan_ly, note: "Tổ chức 2 buổi tư vấn cho người bệnh tăng huyết áp.", result: "", evidence: [], log: [{ t: "2026-12-19T14:20", by: "Cá nhân", text: "Gửi đăng ký nhiệm vụ" }] });

  // ---- Xếp loại cuối năm (minh họa, tạm tính theo các tháng đã chốt)
  const yearAvg = new Map<string, number>();
  for (const s of staff) {
    const fr = evals.filter((e) => e.staffId === s.id && e.frozen).map((e) => e.frozen!.total);
    if (fr.length) yearAvg.set(s.id, round2(fr.reduce((a, b) => a + b, 0) / fr.length));
  }
  const orgStatus: Record<string, YearRank["status"]> = { tyt: "da_cb", cdc: "da_qd", bv: "cho_qd", so: "da_dx", xa: "cho_th" };
  const ranks: YearRank[] = [];
  const groups = new Map<string, Staff[]>();
  for (const s of staff) { const k = `${s.orgId}|${s.taskGroup}`; groups.set(k, [...(groups.get(k) ?? []), s]); }
  const hrProp = new Map<string, RankKey>();
  for (const [k, list] of groups) {
    const org = k.split("|")[0]!;
    const good = list.filter((s) => (yearAvg.get(s.id) ?? 0) >= 70 && !s.discipline);
    const cap = Math.max(excellentCap(good.length, 20), 0);
    const sorted = [...list].sort((a, b) => (yearAvg.get(b.id) ?? 0) - (yearAvg.get(a.id) ?? 0));
    let nx = 0;
    for (const s of sorted) {
      const v = yearAvg.get(s.id) ?? 0;
      let b = bandOf(v, config);
      if (s.discipline) b = "kht";
      // Bệnh viện: giữ nguyên đề xuất theo điểm để minh họa cảnh báo vượt tỷ lệ
      if (b === "xs" && org !== "bv") { if (nx < cap) nx++; else b = "tot"; }
      hrProp.set(s.id, b);
    }
  }
  for (const s of staff) {
    const st = orgStatus[s.orgId] ?? "cho_th";
    const v = yearAvg.get(s.id);
    if (v == null || s.monthsWorked < 6) { ranks.push({ staffId: s.id, pSelf: null, pGroup: null, pHr: null, party: "", final: null, status: "cho_th", reason: "", note: "Thời gian công tác trong năm chưa đủ 06 tháng – không xếp loại", decidedAt: null }); continue; }
    const byScore = bandOf(v, config);
    const hr = hrProp.get(s.id) ?? byScore;
    const done = st === "da_qd" || st === "da_cb";
    ranks.push({
      staffId: s.id, pSelf: st === "cho_th" ? null : byScore, pGroup: st === "cho_th" || st === "da_dx" ? null : hr, pHr: st === "cho_th" ? null : hr,
      party: s.isManager && st !== "cho_th" ? "Thống nhất với mức đề xuất" : "", final: done ? hr : null, status: st,
      reason: done && hr !== byScore ? "Điều chỉnh theo hạn mức tỷ lệ xếp loại xuất sắc / điều kiện xếp loại" : "", note: "", decidedAt: done ? "2026-12-22" : null,
    });
  }

  // ---- Đánh giá tổ chức
  const orgEvals: OrgEval[] = units.filter((u) => u.type !== "ubnd_tinh").map((u) => {
    const base = 0.78 + r() * 0.2;
    const maxT = u.decree === "335" ? [10, 15, 10, 5, 10, 5, 10, 5] : [25, 25, 10, 10];
    const st = orgStatus[u.orgId] ?? "tu_dg";
    const status: OrgEval["status"] = st === "da_cb" ? "da_cb" : st === "da_qd" ? "da_cn" : st === "cho_qd" ? (u.type === "cau_thanh" ? "da_cn" : "cho_xx") : st === "da_dx" ? (u.type === "phong_so" ? "cho_xx" : "tu_dg") : "tu_dg";
    const general = [0, 1, 2].map(() => roundQ(10 * clamp(base + (r() - 0.5) * 0.12)));
    const task = maxT.map((mx) => roundQ(mx * clamp(base + (r() - 0.5) * 0.14)));
    const tot = general.reduce((a, b) => a + b, 0) + task.reduce((a, b) => a + b, 0);
    const b = bandOf(tot, config);
    return {
      unitId: u.id, general, task, status, proposed: b, final: status === "da_cn" || status === "da_cb" ? (b === "xs" && r() < 0.5 ? "tot" : b) : null, note: "", special: false,
      targets: u.decree === "233"
        ? [{ name: "Lượt khám, điều trị / phục vụ", plan: 12000, actual: Math.round(12000 * (base + 0.08)), unit: "lượt" }, { name: "Tỷ lệ hài lòng của người bệnh", plan: 90, actual: Math.round(86 + base * 10), unit: "%" }, { name: "Tỷ lệ giải ngân, sử dụng nguồn lực", plan: 95, actual: Math.round(85 + base * 12), unit: "%" }]
        : [{ name: "Nhiệm vụ trong chương trình công tác năm", plan: 48, actual: Math.round(48 * Math.min(1, base + 0.1)), unit: "nhiệm vụ" }, { name: "Hồ sơ TTHC giải quyết đúng hạn", plan: 98, actual: Math.round(88 + base * 11), unit: "%" }, { name: "Tỷ lệ hồ sơ trực tuyến", plan: 80, actual: Math.round(60 + base * 30), unit: "%" }],
      evidence: ["bao-cao-tong-ket-2026.pdf", "bang-chi-tieu-ke-hoach.xlsx"],
    };
  });
  // Người đứng đầu không được xếp loại cao hơn mức xếp loại của tổ chức, đơn vị mình.
  for (const rk of ranks) {
    const s = staff.find((x) => x.id === rk.staffId);
    const oe = s?.isHead ? orgEvals.find((o) => o.unitId === s.unitId) : undefined;
    const lim = oe?.final ?? oe?.proposed;
    if (!lim) continue;
    if (rk.pHr) rk.pHr = worse(rk.pHr, lim);
    if (rk.pGroup) rk.pGroup = worse(rk.pGroup, lim);
    if (rk.final) rk.final = worse(rk.final, lim);
  }

  // ---- Họp, kiến nghị, kế hoạch
  const noiStaff = staff.filter((s) => s.unitId === "bv-noi");
  const votes = (ids: string[], n: number) => Object.fromEntries(ids.map((id) => { const b = hrProp.get(id) ?? "tot"; const main = n - 2; return [id, { xs: b === "xs" ? main : 1, tot: b === "tot" ? main : b === "xs" ? 1 : 0, ht: b === "ht" ? main : 0, kht: b === "kht" ? main : 0, invalid: 0 }]; }));
  const meetings: Meeting[] = [
    { id: "h1", name: "Họp nhận xét, đánh giá viên chức Khoa Nội năm 2026", unitId: "bv-noi", time: "2026-12-18T14:00", place: "Phòng giao ban Khoa Nội", chairId: personas.quan_ly, secretaryId: noiStaff[2]!.id, attendeeIds: noiStaff.map((s) => s.id), evaluateeIds: noiStaff.filter((s) => !s.isHead).map((s) => s.id), comments: "Tập thể khoa thống nhất cao với kết quả theo dõi, đánh giá các tháng trong năm.", party: "Chi bộ thống nhất với đề xuất của khoa.", docs: ["bang-tong-hop-diem-2026.xlsx"], eligible: noiStaff.length, votes: votes(noiStaff.filter((s) => !s.isHead).map((s) => s.id), noiStaff.length), status: "da_lap_bb", minutes: "Biên bản số 15/BB-KN ngày 18/12/2026" },
    { id: "h2", name: "Họp Hội đồng đánh giá, xếp loại viên chức quản lý Bệnh viện năm 2026", unitId: "bv", time: "2026-12-26T08:30", place: "Hội trường tầng 3", chairId: personas.dung_dau, secretaryId: find("bv-tccb", "truong_phong").id, attendeeIds: staff.filter((s) => s.orgId === "bv" && s.isManager).map((s) => s.id), evaluateeIds: staff.filter((s) => s.orgId === "bv" && s.isHead && s.unitId !== "bv").map((s) => s.id), comments: "", party: "", docs: [], eligible: staff.filter((s) => s.orgId === "bv" && s.isManager).length, votes: {}, status: "du_kien", minutes: "" },
    { id: "h3", name: "Họp nhận xét, đánh giá viên chức Trung tâm Kiểm soát bệnh tật năm 2026", unitId: "cdc", time: "2026-12-15T09:00", place: "Phòng họp CDC", chairId: find("cdc", "gd_tt").id, secretaryId: find("cdc-tchc", "van_thu").id, attendeeIds: staff.filter((s) => s.orgId === "cdc").map((s) => s.id), evaluateeIds: staff.filter((s) => s.orgId === "cdc" && !s.isHead).map((s) => s.id), comments: "Đã thông qua kết quả.", party: "Thống nhất.", docs: ["bien-ban-hop-cdc.pdf"], eligible: 18, votes: votes(staff.filter((s) => s.orgId === "cdc" && !s.isHead).map((s) => s.id), 18), status: "da_chuyen", minutes: "Biên bản số 31/BB-KSBT ngày 15/12/2026" },
  ];
  const petitions: Petition[] = [
    { id: "kn1", staffId: find("cdc-tn", "ky_thuat_y").id, date: "2026-12-23", content: "Đề nghị xem xét lại điểm tiến độ tháng 11 do thiết bị xét nghiệm hỏng (nguyên nhân khách quan).", status: "moi", response: "", respondedBy: null },
    { id: "kn2", staffId: find("tyt", "dieu_duong").id, date: "2026-12-22", content: "Đề nghị làm rõ căn cứ điều chỉnh mức đề xuất từ xuất sắc xuống hoàn thành tốt.", status: "da_ph", response: "Mức xếp loại được điều chỉnh do hạn mức tỷ lệ xuất sắc trong nhóm nhiệm vụ tương đồng theo khoản 6 Điều 12 NĐ 233/2026/NĐ-CP.", respondedBy: personas.tccb },
    { id: "kn3", staffId: find("bv-kb", "bac_si", 1).id, date: "2026-12-20", content: "Kiến nghị ghi nhận bổ sung nhiệm vụ đột xuất hỗ trợ khám sức khỏe tuyển quân trong tháng 11.", status: "dang_xl", response: "", respondedBy: null },
    { id: "kn4", staffId: find("so-nvy", "chuyen_vien", 1).id, date: "2026-11-12", content: "Đề nghị đánh giá lại chất lượng hồ sơ thẩm định SY02 tháng 10.", status: "danh_gia_lai", response: "Đã chuyển lãnh đạo phòng tổ chức đánh giá lại theo quy trình.", respondedBy: personas.tccb },
  ];
  const plans: Plan[] = [
    ["bv-noi", "Kiểm tra hồ sơ bệnh án quý IV", "BS08", 2], ["bv-noi", "Tập huấn chăm sóc người bệnh toàn diện", "DT01", 1], ["bv-noi", "Giám sát kiểm soát nhiễm khuẩn tháng 12", "DD05", 2],
    ["bv", "Kiểm tra chất lượng bệnh viện cuối năm", "KT01", 1], ["bv", "Triển khai bệnh án điện tử giai đoạn 2", "CN03", 2], ["bv-duoc", "Kiểm kê thuốc, vật tư cuối năm", "DS02", 1],
    ["so-nvy", "Kế hoạch phòng chống dịch mùa đông – xuân", "SY04", 1], ["so-tccb", "Tổng hợp đánh giá, xếp loại năm 2026", "NS02", 1], ["cdc-tn", "Giám sát dịch bệnh cộng đồng đợt cuối năm", "TY03", 2], ["tyt", "Tổ chức tiêm chủng mở rộng tháng 12", "TY01", 4],
  ].map((p, i) => ({ id: `kh${i + 1}`, unitId: p[0] as string, name: p[1] as string, tplId: p[2] as string, month: 12, qty: p[3] as number, owner: headOf(p[0] as string)?.name ?? "", status: i % 3 === 0 ? "da_giao" : "moi" }));

  const workflows: Workflow[] = [
    { id: "wf1", name: "Công chức không giữ chức vụ lãnh đạo, quản lý", target: "Công chức", note: "Đánh giá định kỳ tháng/quý – thực hiện bước 1 đến 5", steps: wfSteps([S1, S2, S3, S4, S5]) },
    { id: "wf2", name: "Công chức lãnh đạo, quản lý", target: "Công chức quản lý", note: "Bổ sung tiêu chí theo Điều 15 Nghị định 335", steps: wfSteps([S1, S2, S3, ["Cấp trên trực tiếp đánh giá", "Đánh giá tiêu chí chung và tiêu chí quản lý (d, đ, e)", "Người đứng đầu cấp trên", 3], S5]) },
    { id: "wf3", name: "Viên chức không giữ chức vụ quản lý", target: "Viên chức", note: "Theo quy chế đánh giá của đơn vị sự nghiệp công lập", steps: wfSteps([S1, S2, S3, S4, S5]) },
    { id: "wf4", name: "Viên chức quản lý", target: "Viên chức quản lý", note: "Bổ sung tiêu chí kết quả hoạt động đơn vị, tổ chức triển khai, đoàn kết", steps: wfSteps([S1, S2, S3, S4, S5]) },
    { id: "wf5", name: "Đánh giá cơ quan hành chính", target: "Tổ chức (NĐ 335)", note: "Tự đánh giá → cấp trên xem xét → công nhận → công bố", steps: wfSteps([["Tổ chức tự đánh giá", "Chấm điểm tiêu chí Điều 6, Điều 7", "Người đứng đầu tổ chức", 5], ["Đề xuất mức xếp loại", "Tập thể lãnh đạo thống nhất đề xuất", "Người đứng đầu tổ chức", 2], ["Cấp trên xem xét", "Thẩm định hồ sơ, kiểm tra tỷ lệ xuất sắc", "Cơ quan tham mưu tổ chức cán bộ", 5], ["Công nhận kết quả", "Quyết định công nhận", "Cấp có thẩm quyền", 3], ["Công bố", "Công khai kết quả", "Cơ quan tham mưu tổ chức cán bộ", 2]]) },
    { id: "wf6", name: "Đánh giá đơn vị sự nghiệp công lập", target: "Tổ chức (NĐ 233)", note: "Đánh giá đơn vị cấu thành trước, sau đó đánh giá đơn vị sự nghiệp", steps: wfSteps([["Đánh giá đơn vị cấu thành", "Khoa, phòng tự đánh giá; người đứng đầu đơn vị công nhận", "Người đứng đầu đơn vị sự nghiệp", 5], ["Đơn vị tự đánh giá", "Chấm điểm khung tiêu chí Điều 5, Điều 6", "Người đứng đầu đơn vị sự nghiệp", 5], ["Cấp trên xem xét", "Thẩm định, kiểm tra tỷ lệ", "Cơ quan quản lý", 5], ["Công nhận kết quả", "Quyết định công nhận", "Cấp có thẩm quyền", 3], ["Công bố", "Công khai kết quả", "Cơ quan quản lý", 2]]) },
    { id: "wf7", name: "Xếp loại chất lượng cuối năm", target: "Cá nhân", note: "Biểu quyết chỉ thực hiện khi quy chế có quy định; không thay thế quyết định của cấp có thẩm quyền", steps: wfSteps([S5, S6, S7, S8]) },
    { id: "wf8", name: "Giải quyết kiến nghị và đánh giá lại", target: "Cá nhân", note: "Không chỉnh sửa trực tiếp kết quả đã khóa", steps: wfSteps([["Tiếp nhận kiến nghị", "Ghi nhận, phân loại kiến nghị", "Bộ phận tổ chức cán bộ", 2], ["Xem xét, xác minh", "Kiểm tra hồ sơ, minh chứng", "Người có thẩm quyền đánh giá", 5], ["Đánh giá lại (nếu có căn cứ)", "Mở lại hồ sơ theo quyết định của cấp có thẩm quyền", "Cấp có thẩm quyền", 5], ["Phản hồi kết quả", "Thông báo cho cá nhân", "Bộ phận tổ chức cán bộ", 2]]) },
  ];

  // ---- Thông báo
  const N: [string, string, string, string | null, RoleKey[], string, string][] = [
    ["Nhiệm vụ mới", "Bạn được giao nhiệm vụ mới", "Trưởng khoa giao nhiệm vụ “Chăm sóc người bệnh” kỳ Tháng 12/2026.", me, [], "/cong-viec/nhiem-vu", "2026-12-24T08:05"],
    ["Nhiệm vụ sắp đến hạn", "Nhiệm vụ sắp đến hạn", "Có nhiệm vụ đến hạn ngày 27/12/2026, vui lòng cập nhật kết quả.", me, [], "/cong-viec/cap-nhat-ket-qua", "2026-12-24T07:30"],
    ["Nhiệm vụ quá hạn", "Nhiệm vụ đã quá hạn", "Một nhiệm vụ đã quá hạn từ 20/12/2026.", me, [], "/cong-viec/nhiem-vu", "2026-12-21T07:30"],
    ["Đến hạn tự đánh giá", "Đến hạn tự đánh giá Tháng 12/2026", "Hạn tự đánh giá: 26/12/2026.", null, ["can_bo", "quan_ly", "cap_pho", "tv_hop", "tccb"], "/cong-viec/tu-danh-gia", "2026-12-23T08:00"],
    ["Nhiệm vụ được duyệt", "Đăng ký nhiệm vụ đang chờ duyệt", "Đăng ký “Tư vấn, giáo dục sức khỏe” đã gửi tới Trưởng khoa.", me, [], "/cong-viec/dang-ky", "2026-12-19T14:21"],
    ["Kết quả đánh giá đã xác nhận", "Kết quả đánh giá Tháng 11/2026 đã được xác nhận", "Lãnh đạo đã hoàn thành đánh giá, xem chi tiết tại Kết quả đánh giá của tôi.", null, ["can_bo", "quan_ly", "cap_pho", "tv_hop"], "/cong-viec/ket-qua", "2026-12-04T16:40"],
    ["Có hồ sơ cần đánh giá", "Có phiếu tự đánh giá chờ đánh giá", "Cán bộ thuộc phạm vi phụ trách đã gửi phiếu tự đánh giá Tháng 12/2026.", null, ["quan_ly", "cap_pho", "dung_dau"], "/quan-ly/danh-gia", "2026-12-24T09:10"],
    ["Có hồ sơ cần đánh giá", "Nhiệm vụ chờ xác nhận kết quả", "Có nhiệm vụ cán bộ báo cáo hoàn thành đang chờ xác nhận.", null, ["quan_ly", "cap_pho", "dung_dau"], "/quan-ly/xac-nhan", "2026-12-23T15:20"],
    ["Nhiệm vụ mới", "Có đăng ký nhiệm vụ chờ duyệt", "Cán bộ gửi đăng ký nhiệm vụ mới, đề nghị xem xét.", null, ["quan_ly", "cap_pho", "dung_dau"], "/quan-ly/duyet-dang-ky", "2026-12-19T14:25"],
    ["Lịch họp đánh giá", "Lịch họp Hội đồng đánh giá ngày 26/12/2026", "08:30 tại Hội trường tầng 3 – Bệnh viện Đa khoa tỉnh.", null, ["dung_dau", "cap_pho", "tv_hop", "cap_uy", "quan_ly"], "/to-chuc/hop-danh-gia", "2026-12-22T10:00"],
    ["Có yêu cầu tổng hợp", "Đến hạn tổng hợp kết quả Tháng 12/2026", "Hạn tổng hợp: 29/12/2026. Còn đơn vị chưa hoàn thành đánh giá.", null, ["tccb"], "/to-chuc/tong-hop-ky", "2026-12-24T08:00"],
    ["Có yêu cầu tổng hợp", "Cảnh báo vượt tỷ lệ xếp loại xuất sắc", "Bệnh viện Đa khoa tỉnh có nhóm vượt hạn mức 20%.", null, ["tccb", "tham_quyen", "giam_sat", "dung_dau"], "/to-chuc/ty-le-xuat-sac", "2026-12-23T11:00"],
    ["Có yêu cầu tổng hợp", "Hồ sơ xếp loại chờ quyết định", "Bệnh viện Đa khoa tỉnh đã trình hồ sơ xếp loại năm 2026.", null, ["tham_quyen"], "/to-chuc/phe-duyet", "2026-12-23T16:30"],
    ["Kết quả xếp loại được công bố", "Công bố kết quả xếp loại Trạm Y tế xã An Bình", "Kết quả xếp loại chất lượng năm 2026 đã được công bố.", null, ["tccb", "tham_quyen", "giam_sat"], "/to-chuc/cong-bo", "2026-12-22T17:00"],
    ["Kiến nghị được phản hồi", "Có kiến nghị mới cần xử lý", "01 kiến nghị về điểm tiến độ tháng 11.", null, ["tccb", "tham_quyen"], "/to-chuc/kien-nghi", "2026-12-23T09:45"],
    ["Có yêu cầu tổng hợp", "Kỳ Tháng 12/2026 sắp khóa", "Kỳ đánh giá dự kiến khóa ngày 31/12/2026.", null, ["tccb", "quan_ly", "dung_dau", "qt_don_vi", "qt_he_thong"], "/danh-muc/ky-danh-gia", "2026-12-24T07:00"],
    ["Có yêu cầu tổng hợp", "Nhật ký: mở lại kỳ Tháng 11/2026", "Có yêu cầu mở lại kỳ để đánh giá lại theo kiến nghị.", null, ["qt_he_thong", "qt_don_vi", "giam_sat"], "/quan-tri/nhat-ky", "2026-12-20T10:15"],
    ["Có yêu cầu tổng hợp", "Dự thảo quy chế phiên bản 1.1 chờ ban hành", "Quy chế đánh giá viên chức – dự thảo sửa đổi.", null, ["qt_he_thong", "tccb"], "/quan-tri/quy-che", "2026-12-18T09:00"],
  ];
  const extra = ["Nhiệm vụ mới", "Nhiệm vụ sắp đến hạn", "Nhiệm vụ được duyệt", "Nhiệm vụ bị trả lại", "Kết quả đánh giá đã xác nhận", "Lịch họp đánh giá"];
  const notices: Notice[] = N.map((n, i) => ({ id: `n${i + 1}`, type: n[0], title: n[1], body: n[2], date: n[6], read: i % 4 === 3, to: n[3], roles: n[4], link: n[5] }));
  for (let i = 0; i < 16; i++) {
    const tp = extra[i % extra.length]!;
    notices.push({ id: `n${N.length + i + 1}`, type: tp, title: `${tp} – Tháng ${String(11 - (i % 3)).padStart(2, "0")}/2026`, body: "Thông báo hệ thống tự động theo cấu hình quy trình đánh giá.", date: iso(2026, 12 - (i % 3 === 0 ? 0 : 1), 3 + i) + "T08:00", read: true, to: null, roles: i % 2 ? ["can_bo", "quan_ly", "cap_pho", "tv_hop"] : ["quan_ly", "dung_dau", "tccb", "tham_quyen", "cap_uy", "giam_sat", "qt_don_vi", "qt_he_thong"], link: i % 2 ? "/cong-viec/nhiem-vu" : "/tong-quan/trung-tam-cong-viec" });
  }
  notices.sort((a, b) => b.date.localeCompare(a.date));

  const AUD: [string, RoleKey, string, string][] = [
    ["2026-12-24T08:05", "quan_ly", "Giao nhiệm vụ", "Chăm sóc người bệnh – Tháng 12/2026"], ["2026-12-23T16:30", "tccb", "Trình cấp có thẩm quyền", "Hồ sơ xếp loại năm 2026 – Bệnh viện Đa khoa tỉnh"],
    ["2026-12-23T15:12", "quan_ly", "Xác nhận kết quả nhiệm vụ", "Thực hiện y lệnh – đạt"], ["2026-12-22T17:00", "tham_quyen", "Công bố kết quả xếp loại", "Trạm Y tế xã An Bình"],
    ["2026-12-22T10:00", "tccb", "Tạo cuộc họp đánh giá", "Hội đồng đánh giá Bệnh viện – 26/12/2026"], ["2026-12-20T10:15", "qt_he_thong", "Mở lại kỳ đánh giá có lý do", "Tháng 11/2026 – đánh giá lại theo kiến nghị"],
    ["2026-12-20T10:40", "qt_he_thong", "Đóng lại kỳ đánh giá", "Tháng 11/2026"], ["2026-12-18T09:00", "qt_he_thong", "Tạo dự thảo quy chế", "Quy chế đánh giá viên chức v1.1"],
    ["2026-12-15T09:30", "tccb", "Lập biên bản họp", "Họp đánh giá CDC"], ["2026-12-08T08:20", "tccb", "Khóa kết quả kỳ", "Tháng 10/2026"],
    ["2026-12-05T14:00", "tccb", "Tổng hợp tự động", "Tháng 11/2026 – 150 hồ sơ"], ["2026-12-03T16:45", "dung_dau", "Hoàn thành đánh giá", "Viên chức quản lý Bệnh viện – Tháng 11/2026"],
    ["2026-12-01T08:00", "qt_don_vi", "Mở kỳ đánh giá", "Tháng 12/2026"], ["2026-11-28T10:10", "qt_he_thong", "Cập nhật trọng số nhiệm vụ", "XN02 – trọng số 3 (phiên bản 1)"],
  ];
  const audit: Audit[] = AUD.map((a, i) => ({ id: `l${i + 1}`, t: a[0], by: staff.find((s) => s.id === personas[a[1]])?.name ?? "", role: a[1], action: a[2], target: a[3] }));

  return {
    version: SEED_VERSION, units, titles, staff, workTypes: WORK_TYPES.map((w) => ({ id: w[0], name: w[1], desc: "", active: true })),
    templates, periods, assignments, evals, ranks, orgEvals, meetings, petitions, notices, audit, plans, workflows, config, personas,
    ui: { role: "tccb", periodId: "M12", collapsed: false },
  };
}
