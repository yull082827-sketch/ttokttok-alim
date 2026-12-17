import { housingEvents, HOUSING_NOTICE, type HousingEvent, type Schedule } from './housing.ts';
import type { IcsEvent } from './ics.ts';

/** 공고 하나의 캘린더 일정. 일정마다 UID 가 달라야 서로 덮어쓰지 않고, 날짜가 바뀌면 같은 일정이 옮겨진다 */
export function housingIcsEvents(h: { id: string; name: string; agency?: string; url: string; schedule?: Schedule; events?: HousingEvent[] }): IcsEvent[] {
  const ev = h.events ?? housingEvents(h.schedule ?? {});
  const count = new Map<string, number>();
  return ev.map((e) => {
    const n = (count.get(e.type) ?? 0) + 1;
    count.set(e.type, n);
    return { id: `${h.id}-${e.type}${n > 1 ? n : ''}`, name: h.name + (e.part ? ` (${e.part})` : ''), end: e.date, label: e.label, summary: h.agency, url: h.url, notice: `${HOUSING_NOTICE}.` };
  });
}
