// 빌드 시점에만 쓰는 데이터 로더 (브라우저 번들에 들어가지 않는다)
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Service, DataMeta } from './types.ts';

let cache: { services: Service[]; meta: DataMeta } | null = null;

export function getData() {
  if (cache) return cache;
  const dir = resolve(process.cwd(), 'data');
  if (!existsSync(resolve(dir, 'services.json'))) {
    throw new Error('data/services.json 이 없습니다. 먼저 npm run sample 또는 npm run fetch 를 실행하세요.');
  }
  const services = JSON.parse(readFileSync(resolve(dir, 'services.json'), 'utf8')) as Service[];
  const meta = JSON.parse(readFileSync(resolve(dir, 'meta.json'), 'utf8')) as DataMeta;
  cache = { services, meta };
  return cache;
}

export function getCalendars(): { all: number; fields: Array<{ field: string; slug: string; count: number }> } {
  const p = resolve(process.cwd(), 'public/calendar/calendars.json');
  if (!existsSync(p)) return { all: 0, fields: [] };
  return JSON.parse(readFileSync(p, 'utf8'));
}


let byId: Map<string, Service> | null = null;
export function getService(id: string): Service | undefined {
  byId ??= new Map(getData().services.map((s) => [s.id, s]));
  return byId.get(id);
}
