import { useSyncExternalStore } from "react";

export interface ConfirmOpts { title: string; desc?: string; okText?: string; danger?: boolean; onOk: () => void }
interface UiState { staffId: string | null; taskId: string | null; help: string | null; confirm: ConfirmOpts | null }
let ui: UiState = { staffId: null, taskId: null, help: null, confirm: null };
const subs = new Set<() => void>();
function set(p: Partial<UiState>) { ui = { ...ui, ...p }; subs.forEach((f) => f()); }
export function useUi(): UiState {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => ui);
}
export const openStaff = (id: string | null) => set({ staffId: id });
export const openTask = (id: string | null) => set({ taskId: id });
export const openHelp = (key: string | null) => set({ help: key });
export const askConfirm = (c: ConfirmOpts | null) => set({ confirm: c });
