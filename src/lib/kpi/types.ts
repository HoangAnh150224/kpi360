export type Decree = "335" | "233";
export type Kind = "cc" | "vc";
export type RankKey = "xs" | "tot" | "ht" | "kht";
export type RoleKey =
  | "can_bo" | "quan_ly" | "cap_pho" | "dung_dau" | "tccb" | "tv_hop"
  | "cap_uy" | "tham_quyen" | "giam_sat" | "qt_don_vi" | "qt_he_thong";
export type UnitType = "ubnd_tinh" | "so" | "phong_so" | "dvsn" | "cau_thanh" | "ubnd_xa" | "phong_xa";
export type Source = "chung" | "dot_xuat" | "tu_dang_ky";
export type AStatus =
  | "du_thao" | "cho_duyet" | "da_giao" | "dang_thuc_hien" | "cho_xac_nhan"
  | "yeu_cau_bo_sung" | "hoan_thanh" | "tam_dung" | "chuyen_giao" | "huy_bo";
export type RegStatus = "du_thao" | "cho_duyet" | "da_duyet" | "bo_sung" | "tu_choi";
export type EvalStatus = "chua" | "nhap" | "cho_ld" | "tra_lai" | "da_dg" | "da_th" | "khoa";
export type RankStatus = "cho_th" | "da_dx" | "cho_qd" | "da_qd" | "da_cb";
export type PeriodType = "thang" | "quy" | "6thang" | "nam";
export type PeriodStatus = "chua_mo" | "xac_lap" | "thuc_hien" | "tu_danh_gia" | "danh_gia" | "tong_hop" | "hoan_thanh" | "da_khoa";
export type FKey = "cc" | "cc_ql" | "vc" | "vc_ql";
export type Action =
  | "assign" | "confirm" | "evaluate" | "synthesize" | "propose" | "decide"
  | "publish" | "catalog" | "config" | "meeting" | "petition_reply" | "org_eval" | "org_recognize";

export interface HistoryItem { t: string; by: string; text: string }

export interface Unit {
  id: string; code: string; name: string; short: string; parentId: string | null;
  type: UnitType; decree: Decree; orgId: string; headId: string | null;
  active: boolean; effectiveDate: string; history: HistoryItem[];
}
export interface Title {
  id: string; code: string; name: string; group: string; scope: string; position: string;
  taskGroup: string; isManager: boolean; isHead: boolean; desc: string; active: boolean;
}
export interface Staff {
  id: string; code: string; name: string; gender: "Nam" | "Nữ"; email: string; phone: string;
  unitId: string; orgId: string; titleId: string; profTitle: string; position: string;
  taskGroup: string; kind: Kind; managerId: string | null; isManager: boolean; isHead: boolean;
  role: RoleKey; startDate: string; status: string; discipline: string | null; monthsWorked: number;
  locked: boolean;
}
export interface WorkType { id: string; name: string; desc: string; active: boolean }
export interface TaskTemplate {
  id: string; name: string; typeId: string; unitScope: string; titleScope: string; output: string;
  unit: string; complexity: number; base: number; weight: number; norm: number; quality: string;
  timing: string; evidence: string; legal: string; version: number; effectiveDate: string;
  active: boolean; history: HistoryItem[];
}
export interface Period {
  id: string; name: string; year: number; type: PeriodType; months: number[]; start: string; end: string;
  dReg: string; dSelf: string; dLeader: string; dSum: string; dRank: string; dPublish: string;
  status: PeriodStatus; history: HistoryItem[];
}
export interface Assignment {
  id: string; staffId: string; tplId: string; name: string; unit: string; month: number; source: Source;
  w: number; qty: number; done: number; accepted: number; quality: number; onTime: number;
  fails: number; lates: number; objective: boolean; status: AStatus; reg: RegStatus | null;
  assignedAt: string; start: string; due: string; doneAt: string | null; assignerId: string;
  note: string; result: string; evidence: string[]; log: HistoryItem[];
}
export interface Score {
  a: number; b: number; c: number; d: number; e: number; f: number;
  general: number; task: number; total: number;
}
export interface Evaluation {
  id: string; staffId: string; month: number; self: number[] | null; mgr: number[] | null;
  mgmt: { d: number; e: number; f: number }; status: EvalStatus; strengths: string; weaknesses: string;
  explain: string; plan: string; mgrNote: string; adjustReason: string; frozen: Score | null; log: HistoryItem[]; cNotes?: string[];
}
export interface YearRank {
  staffId: string; pSelf: RankKey | null; pGroup: RankKey | null; pHr: RankKey | null; party: string;
  final: RankKey | null; status: RankStatus; reason: string; note: string; decidedAt: string | null;
}
export interface OrgEval {
  unitId: string; general: number[]; task: number[]; status: "tu_dg" | "cho_xx" | "da_cn" | "da_cb";
  proposed: RankKey | null; final: RankKey | null; note: string; special: boolean;
  targets: { name: string; plan: number; actual: number; unit: string }[]; evidence: string[];
}
export interface Meeting {
  id: string; name: string; unitId: string; time: string; place: string; chairId: string; secretaryId: string;
  attendeeIds: string[]; evaluateeIds: string[]; comments: string; party: string; docs: string[];
  eligible: number; votes: Record<string, { xs: number; tot: number; ht: number; kht: number; invalid: number }>;
  status: "du_kien" | "dang_hop" | "da_lap_bb" | "da_chuyen"; minutes: string;
}
export interface Petition {
  id: string; staffId: string; date: string; content: string; status: "moi" | "dang_xl" | "da_ph" | "danh_gia_lai";
  response: string; respondedBy: string | null;
}
export interface Notice {
  id: string; type: string; title: string; body: string; date: string; read: boolean;
  to: string | null; roles: RoleKey[]; link: string;
}
export interface Audit { id: string; t: string; by: string; role: RoleKey; action: string; target: string }
export interface Plan { id: string; unitId: string; name: string; tplId: string; month: number; qty: number; owner: string; status: "moi" | "da_giao" | "hoan_thanh" }
export interface WorkflowStep { id: string; name: string; handler: string; role: string; days: number; cond: string; back: string; notify: boolean }
export interface Workflow { id: string; name: string; target: string; note: string; steps: WorkflowStep[] }
export interface Criterion { id: string; group: string; groupName: string; name: string; max: number }
export interface Regulation { id: string; name: string; decree: Decree; version: string; effective: string; status: "du_thao" | "hieu_luc" | "het_hieu_luc"; note: string }
export interface Config {
  criteria: Record<Decree, Criterion[]>;
  weights: Record<FKey, number[]>;
  penalty: Record<Kind, boolean>;
  penaltyRate: number;
  capRatio: boolean;
  /** Nhiệm vụ đột xuất tính ngoài tổng giao ban đầu (công chức: luôn bật theo NĐ 335). */
  extraOutside: Record<Kind, boolean>;
  rounding: number;
  complexity: { level: number; name: string; weight: number }[];
  bands: { key: RankKey; min: number; name: string }[];
  rateNormal: number;
  rateSpecial: number;
  notifyTypes: Record<string, boolean>;
  perms: Record<RoleKey, Action[]>;
  regulations: Regulation[];
  positions: { id: string; name: string; group: string; active: boolean }[];
  taskGroups: { id: string; name: string; desc: string; active: boolean }[];
  integrations: { id: string; name: string; desc: string; status: "chua_ket_noi" | "da_ket_noi" | "loi"; last: string }[];
}
export interface Db {
  version: number;
  units: Unit[]; titles: Title[]; staff: Staff[]; workTypes: WorkType[]; templates: TaskTemplate[];
  periods: Period[]; assignments: Assignment[]; evals: Evaluation[]; ranks: YearRank[]; orgEvals: OrgEval[];
  meetings: Meeting[]; petitions: Petition[]; notices: Notice[]; audit: Audit[]; plans: Plan[];
  workflows: Workflow[]; config: Config; personas: Record<RoleKey, string>;
  ui: { role: RoleKey; periodId: string; collapsed: boolean };
}
