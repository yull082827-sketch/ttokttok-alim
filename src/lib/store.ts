// localStorage 래퍼. 조건·찜·진행 상태·체크리스트·메모는 브라우저 밖으로 나가지 않는다.
import type { Profile } from './match.ts';
import { HOUSING } from './flag.ts';
import { isHousingId } from './housing.ts';

export type SaveStatus = 'interest' | 'docs' | 'applied' | 'paid';

export const STATUS_LABEL: Record<SaveStatus, string> = {
  interest: '관심',
  docs: '서류 준비',
  applied: '신청 완료',
  paid: '지급 완료',
};
export const STATUS_ORDER: SaveStatus[] = ['interest', 'docs', 'applied', 'paid'];

/** 각 단계에서 사용자가 다음에 할 일 */
export const NEXT_ACTION: Record<SaveStatus, string> = {
  interest: '지원 대상과 선정 기준을 읽고 해당되면 서류 준비를 시작하세요',
  docs: '체크리스트의 서류를 모은 뒤 공식 사이트에서 신청하세요',
  applied: '결과를 기다리는 중이에요. 지급되면 "지급 완료"로 바꾸세요',
  paid: '끝났어요. 받은 금액이나 다음 신청 시기를 메모해 두면 좋아요',
};
export const NEXT_BUTTON: Record<SaveStatus, string> = {
  interest: '서류 준비 시작',
  docs: '신청 완료로 표시',
  applied: '지급 완료로 표시',
  paid: '',
};

// 청약 공고는 같은 네 단계를 다른 말로 부른다: 관심 → 서류 준비 → 청약 신청 → 당첨 발표 확인
const H_LABEL: Record<SaveStatus, string> = { interest: '관심', docs: '서류 준비', applied: '청약 신청', paid: '당첨 발표 확인' };
const H_ACTION: Record<SaveStatus, string> = {
  interest: '공고 원문에서 신청 자격과 일정을 읽고, 신청하려면 서류 준비를 시작하세요',
  docs: '공고 원문의 제출 서류를 적어 두고, 접수 기간에 공식 사이트에서 청약하세요',
  applied: '당첨자 발표일에 공식 사이트에서 결과를 확인하세요',
  paid: '발표를 확인했어요. 당첨됐다면 서류 제출과 계약 일정을 원문에서 확인하세요',
};
const H_BUTTON: Record<SaveStatus, string> = { interest: '서류 준비 시작', docs: '청약 신청으로 표시', applied: '당첨 발표 확인으로 표시', paid: '' };
/** 찜한 것이 청약 공고인지 (기능이 꺼져 있으면 늘 아님) */
export const isHousing = (id: string): boolean => !!HOUSING && isHousingId(id);
export const statusLabel = (id: string, s: SaveStatus) => (HOUSING && isHousingId(id) ? H_LABEL : STATUS_LABEL)[s];
export const nextAction = (id: string, s: SaveStatus) => (HOUSING && isHousingId(id) ? H_ACTION : NEXT_ACTION)[s];
export const nextButton = (id: string, s: SaveStatus) => (HOUSING && isHousingId(id) ? H_BUTTON : NEXT_BUTTON)[s];
/** 지원금과 청약이 섞인 묶음의 단계 이름 */
export const groupLabel = (ids: string[], s: SaveStatus) => (HOUSING && s === 'paid' && ids.some(isHousingId) ? '지급·발표 확인' : STATUS_LABEL[s]);

/** 본인확인필요 구비서류는 행정정보 공동이용에 동의하면 따로 안 내도 돼서 한 줄로 묶는다 */
export const CONSENT_TODO = (n: number) => `행정정보 공동이용 동의하기 (안 하면 확인 서류 ${n}개를 직접 제출)`;

export interface Todo {
  id: string;
  text: string;
  done: boolean;
  custom?: boolean; // 사용자가 직접 추가한 항목
}

export interface SavedItem {
  id: string;
  name: string; // 데이터에서 사라져도 목록에 보이도록 함께 저장
  agency: string;
  end?: string;
  kind: string;
  status: SaveStatus;
  memo: string;
  savedAt: string;
  /** 단계별로 처음 들어간 날짜 (YYYY-MM-DD) */
  dates: Partial<Record<SaveStatus, string>>;
  /** 서류·할 일 체크리스트. 처음 "서류 준비"로 갈 때 지원금 구비서류로 채운다. */
  todos: Todo[];
  todosSeeded: boolean;
}

const K_PROFILE = 'jm.profile.v1';
const K_SAVED = 'jm.saved.v1';
const K_BACKUP = 'jm.lastBackup.v1';

const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    // 저장 공간이 꽉 찼거나 사파리 개인정보 보호 모드
    window.dispatchEvent(new CustomEvent('jm:storage-error'));
    return;
  }
  window.dispatchEvent(new CustomEvent('jm:change', { detail: key }));
}

export function getProfile(): Profile | null {
  const p = read<Profile | null>(K_PROFILE, null);
  if (!p) return null;
  return { ...p, chips: Array.isArray(p.chips) ? p.chips : [] };
}

export function setProfile(p: Profile | null) {
  if (p === null) {
    localStorage.removeItem(K_PROFILE);
    window.dispatchEvent(new CustomEvent('jm:change', { detail: K_PROFILE }));
  } else write(K_PROFILE, p);
}

/** 예전 형식(체크리스트·날짜 없음)으로 저장된 항목도 읽을 수 있게 채운다 */
function upgrade(v: Partial<SavedItem> & { id: string }): SavedItem {
  const status: SaveStatus = v.status && v.status in STATUS_LABEL ? v.status : 'interest';
  // savedAt 은 UTC ISO 라서 한국 날짜로 바꿔야 한다 (자정~오전 9시 사이 찜하면 하루 밀린다)
  const t = Date.parse(v.savedAt ?? '');
  const savedDay = Number.isFinite(t) ? new Date(t + 9 * 3600e3).toISOString().slice(0, 10) : today();
  return {
    id: v.id,
    name: String(v.name ?? ''),
    agency: String(v.agency ?? ''),
    end: v.end || undefined,
    kind: v.kind ?? 'unknown',
    status,
    memo: String(v.memo ?? ''),
    savedAt: v.savedAt ?? new Date().toISOString(),
    dates: v.dates && typeof v.dates === 'object' ? v.dates : { interest: savedDay },
    todos: Array.isArray(v.todos)
      ? v.todos.filter((t) => t && typeof t.text === 'string').map((t) => ({ id: String(t.id), text: t.text.slice(0, 300), done: !!t.done, custom: !!t.custom }))
      : [],
    todosSeeded: !!v.todosSeeded,
  };
}

export function getSaved(): Record<string, SavedItem> {
  const raw = read<Record<string, Partial<SavedItem> & { id: string }>>(K_SAVED, {});
  const out: Record<string, SavedItem> = {};
  for (const [id, v] of Object.entries(raw)) if (v && typeof v === 'object') out[id] = upgrade({ ...v, id });
  return out;
}

export function isSaved(id: string) {
  return !!getSaved()[id];
}

export function toggleSaved(item: Pick<SavedItem, 'id' | 'name' | 'agency' | 'kind' | 'end'>): boolean {
  const all = getSaved();
  if (all[item.id]) {
    delete all[item.id];
    write(K_SAVED, all);
    return false;
  }
  all[item.id] = upgrade({ ...item, status: 'interest', savedAt: new Date().toISOString() });
  write(K_SAVED, all);
  return true;
}

export function setStatus(id: string, status: SaveStatus) {
  const all = getSaved();
  const s = all[id];
  if (!s) return;
  s.status = status;
  s.dates[status] ??= today();
  // 앞 단계로 되돌리면 뒤 단계 날짜는 지운다
  for (const k of STATUS_ORDER.slice(STATUS_ORDER.indexOf(status) + 1)) delete s.dates[k];
  write(K_SAVED, all);
}

export function nextStatus(s: SaveStatus): SaveStatus | null {
  const i = STATUS_ORDER.indexOf(s);
  return i < STATUS_ORDER.length - 1 ? STATUS_ORDER[i + 1] : null;
}

export function updateSaved(id: string, patch: Partial<Pick<SavedItem, 'memo'>>) {
  const all = getSaved();
  if (!all[id]) return;
  all[id] = { ...all[id], ...patch };
  write(K_SAVED, all);
}

const tid = () => Math.random().toString(36).slice(2, 9);

/** 지원금 구비서류로 체크리스트를 처음 한 번 채운다 (이미 채웠으면 그대로) */
export function seedTodos(id: string, docs: string[]) {
  const all = getSaved();
  const s = all[id];
  if (!s || s.todosSeeded) return;
  const have = new Set(s.todos.map((t) => t.text));
  for (const d of docs) if (d && !have.has(d)) s.todos.push({ id: tid(), text: d.slice(0, 300), done: false });
  s.todosSeeded = true;
  write(K_SAVED, all);
}

export function addTodo(id: string, text: string) {
  const all = getSaved();
  const s = all[id];
  const t = text.trim().slice(0, 300);
  if (!s || !t) return;
  s.todos.push({ id: tid(), text: t, done: false, custom: true });
  write(K_SAVED, all);
}

export function toggleTodo(id: string, todoId: string) {
  const all = getSaved();
  const t = all[id]?.todos.find((x) => x.id === todoId);
  if (!t) return;
  t.done = !t.done;
  write(K_SAVED, all);
}

export function removeTodo(id: string, todoId: string) {
  const all = getSaved();
  const s = all[id];
  if (!s) return;
  s.todos = s.todos.filter((x) => x.id !== todoId);
  write(K_SAVED, all);
}

export function removeSaved(id: string) {
  const all = getSaved();
  delete all[id];
  write(K_SAVED, all);
}

// ── 백업 (F-13) ─────────────────────────────────────────────
export function exportJson(): string {
  localStorage.setItem(K_BACKUP, today());
  return JSON.stringify(
    { app: 'jiwon-magam-note', version: 2, exportedAt: new Date().toISOString(), profile: getProfile(), saved: getSaved() },
    null,
    2,
  );
}

/** 찜이 3개 이상인데 30일 넘게 백업하지 않았으면 true */
export function backupDue(): boolean {
  const n = Object.keys(getSaved()).length;
  if (n < 3) return false;
  const last = localStorage.getItem(K_BACKUP);
  if (!last) return true;
  return (Date.parse(today()) - Date.parse(last)) / 86400e3 > 30;
}

export function importJson(text: string): { saved: number } {
  const data = JSON.parse(text);
  if (!data || data.app !== 'jiwon-magam-note') throw new Error('이 사이트에서 내보낸 파일이 아니에요.');
  if (data.profile) setProfile({ ...data.profile, chips: Array.isArray(data.profile.chips) ? data.profile.chips : [] });
  const cur = getSaved();
  let n = 0;
  for (const [id, v] of Object.entries<any>(data.saved ?? {})) {
    if (!v || typeof v.name !== 'string') continue;
    cur[id] = upgrade({ ...v, id });
    n++;
  }
  write(K_SAVED, cur);
  return { saved: n };
}
