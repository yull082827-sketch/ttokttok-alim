import { readFile } from 'node:fs/promises';
import type { Service, DataMeta } from '../src/lib/types.ts';

export const DATA_DIR = new URL('../data/', import.meta.url);
export const PUBLIC_DIR = new URL('../public/', import.meta.url);

export async function loadData(): Promise<{ services: Service[]; meta: DataMeta }> {
  const services = JSON.parse(await readFile(new URL('services.json', DATA_DIR), 'utf8')) as Service[];
  const meta = JSON.parse(await readFile(new URL('meta.json', DATA_DIR), 'utf8')) as DataMeta;
  return { services, meta };
}

export function siteDomain(): string {
  try {
    return new URL(process.env.SITE_URL || 'https://example.com').host;
  } catch {
    return 'example.com';
  }
}
