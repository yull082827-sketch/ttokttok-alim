import type { APIRoute } from 'astro';
import { getHousing } from '../lib/housing.server.ts';
import { toItem } from '../lib/housing.ts';

export const GET: APIRoute = () => new Response(JSON.stringify(getHousing().listed.map(toItem)), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
