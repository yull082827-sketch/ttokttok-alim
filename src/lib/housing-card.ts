// 청약 목록 카드. 빌드(첫 화면)와 브라우저(필터 뒤)가 같은 함수로 그린다
import { esc, saveButton, u } from './client.ts';
import { deadlineClass, daysLeft } from './deadline.ts';
import { dayText, housingStatus, rangeText, statusText, type HousingItem } from './housing.ts';
import { statusLabel, type SavedItem } from './store.ts';

export function statusTag(s: { start?: string; end?: string }, today: string): string {
  const st = housingStatus(s, today);
  const cls = st === '접수 중' ? deadlineClass(daysLeft(s.end!, today)) : st === '마감' ? 'tag tag-closed' : st === '접수 예정' ? 'tag tag-d' : 'tag';
  return `<span class="${cls}">${esc(statusText(s, today))}</span>`;
}

export function housingCard(it: HousingItem, today: string, opts: { saved?: Record<string, SavedItem>; mine?: boolean } = {}): string {
  const s = opts.saved?.[it.i];
  const region = it.r.length ? (it.r.length > 2 ? `${it.r.slice(0, 2).join(', ')} 외 ${it.r.length - 2}곳` : it.r.join(', ')) : '지역은 원문 확인';
  const when = `접수 ${rangeText({ start: it.st, end: it.de }, today)}`;
  return `<li class="card svc">
    <div>
      <h3 class="svc-title"><a href="${u(`/housing/${encodeURIComponent(it.i)}/`)}">${esc(it.n)}</a></h3>
      <div class="svc-meta">${esc(it.a)}</div>
    </div>
    ${saveButton({ i: it.i, n: it.n, a: it.a, dk: it.de ? 'range' : 'unknown', de: it.de }, !!s)}
    <p class="svc-sum">${esc(region)}<br />${esc(when)}${it.wd ? `<br />당첨자 발표 ${esc(dayText(it.wd, today))}` : ''}</p>
    <div class="svc-tags">${s ? `<span class="tag tag-mine">내 진행: ${esc(statusLabel(it.i, s.status))}</span>` : ''}${statusTag({ start: it.st, end: it.de }, today)}<span class="tag">${esc(it.k)}</span>${
      it.dk && it.dk !== it.k ? `<span class="tag">${esc(it.dk)}</span>` : ''
    }${opts.mine ? '<span class="tag tag-check">내 조건 관련</span>' : ''}</div>
  </li>`;
}
