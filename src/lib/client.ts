// 브라우저 공용 도우미: 데이터 불러오기, 카드 그리기, 찜 버튼, 알림 토스트, .ics 내려받기
import type { IndexItem, DataMeta } from './types.ts';
import { trackEvent, EVENTS } from './analytics.ts';
import { todayKST, daysLeft, deadlineClass, deadlineLabel } from './deadline.ts';
import { HOUSING } from './flag.ts';
import { getSaved, toggleSaved, statusLabel, isHousing, type SavedItem } from './store.ts';
import { buildIcs, type IcsEvent } from './ics.ts';
import { fieldSlug } from './fields.ts';

export const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
export const u = (p: string) => BASE + p;
export const today = () => todayKST();

let idxP: Promise<IndexItem[]> | null = null;
export function loadIndex(): Promise<IndexItem[]> {
  idxP ??= fetch(u('/index.json')).then((r) => {
    if (!r.ok) throw new Error('목록을 불러오지 못했어요.');
    return r.json();
  });
  return idxP;
}

/** 첫 화면용: 앞으로 2주 안에 마감되는 지원금만 (index.json 의 일부) */
export function loadSoon(): Promise<IndexItem[]> {
  return fetch(u('/soon.json')).then((r) => {
    if (!r.ok) throw new Error('마감 목록을 불러오지 못했어요.');
    return r.json();
  });
}

let searchP: Promise<Record<string, string>> | null = null;
export function loadSearch(): Promise<Record<string, string>> {
  searchP ??= fetch(u('/search.json'))
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({}));
  return searchP;
}

export function loadMeta(): Promise<DataMeta | null> {
  return fetch(u('/meta.json'))
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
}

export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function isNew(created: string, t = today()): boolean {
  return !!created && daysLeft(created, t) >= -7 && daysLeft(created, t) <= 0;
}

export function deadlineTag(kind: string, end: string | undefined, t = today()): string {
  const label = deadlineLabel(kind, end, t);
  if (kind === 'range' && end) {
    const n = daysLeft(end, t);
    const full = n < 0 ? `마감됨 (${end})` : `마감 ${end}, ${label}`;
    return `<span class="${deadlineClass(n)}" title="${esc(full)}"><span class="sr-only">${esc(full)}</span><span aria-hidden="true">${esc(label)}</span></span>`;
  }
  return `<span class="tag">${esc(label)}</span>`;
}

const BOOKMARK =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h12a1 1 0 0 1 1 1V21l-7-4.5L5 21V4.5a1 1 0 0 1 1-1Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';

export function saveButton(it: { i: string; n: string; a: string; dk: string; de?: string }, saved: boolean): string {
  return `<button type="button" class="save-btn svc-save" data-save="${esc(it.i)}" data-name="${esc(it.n)}" data-agency="${esc(
    it.a,
  )}" data-kind="${esc(it.dk)}" data-end="${esc(it.de ?? '')}" aria-pressed="${saved}" aria-label="${esc(it.n)} ${
    saved ? '찜 해제' : '찜하기'
  }">${BOOKMARK}</button>`;
}

export function cardHTML(it: IndexItem, opts: { check?: boolean; saved?: Record<string, SavedItem> } = {}): string {
  const mine = (opts.saved ?? getSaved())[it.i];
  const saved = !!mine;
  const tags = [
    mine ? `<span class="tag tag-mine">내 진행: ${esc(statusLabel(it.i, mine.status))}</span>` : '',
    deadlineTag(it.dk, it.de),
    it.t ? `<span class="tag">${esc(it.t)}</span>` : '',
    it.f ? `<span class="tag fld f-${fieldSlug(it.f)}">${esc(it.f)}</span>` : '',
    isNew(it.cr) ? '<span class="tag tag-new">NEW</span>' : '',
    opts.check ? '<span class="tag tag-check">조건 확인 필요</span>' : '',
  ].join('');
  return `<li class="card svc">
    <div>
      <h3 class="svc-title"><a href="${u(`/s/${encodeURIComponent(it.i)}/`)}">${esc(it.n)}</a></h3>
      <div class="svc-meta">${esc(it.a)}</div>
    </div>
    ${saveButton(it, saved)}
    ${it.s ? `<p class="svc-sum">${esc(it.s)}</p>` : ''}
    <div class="svc-tags">${tags}</div>
  </li>`;
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function toast(msg: string) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el!.classList.remove('show'), 2400);
}

/** 페이지 어디서든 data-save 버튼을 누르면 찜을 토글한다 */
export function wireSaveButtons(onChange?: () => void) {
  document.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-save]');
    if (!btn) return;
    e.preventDefault();
    const d = btn.dataset;
    const now = toggleSaved({ id: d.save!, name: d.name ?? '', agency: d.agency ?? '', kind: d.kind ?? 'unknown', end: d.end || undefined });
    document.querySelectorAll<HTMLElement>(`[data-save="${CSS.escape(d.save!)}"]`).forEach((b) => {
      b.setAttribute('aria-pressed', String(now));
      if (b.classList.contains('save-btn')) b.setAttribute('aria-label', `${d.name} ${now ? '찜 해제' : '찜하기'}`);
      const label = b.querySelector('[data-save-label]');
      if (label) label.textContent = now ? '찜함' : '찜하기';
    });
    if (now) trackEvent(EVENTS.save);
    toast(now ? '찜했어요. 내 진행 관리에서 서류 준비부터 챙길 수 있어요.' : '찜을 해제했어요.');
    onChange?.();
  });
}

export function downloadIcs(events: IcsEvent[], filename: string, calName?: string) {
  const ics = buildIcs(events, { domain: location.host || 'localhost', calName });
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
}

export function detailUrl(id: string) {
  return `${location.origin}${pathOf(id)}`;
}

/** 찜한 항목의 상세 화면 경로 */
export const pathOf = (id: string) => u(`/${HOUSING && isHousing(id) ? 'housing' : 's'}/${encodeURIComponent(id)}/`);
