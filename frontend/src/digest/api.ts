import sample from './sample-day.json';
import type { DayMeta, DigestDay } from './types';

const BASE = '';

async function getJSON<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return (await res.json()) as T;
}

export async function fetchDay(date?: string): Promise<{ day: DigestDay; offline: boolean }> {
  const path = date ? `/api/day/${date}` : '/api/day/latest';
  try {
    return { day: await getJSON<DigestDay>(path), offline: false };
  } catch {
    return { day: sample as unknown as DigestDay, offline: true };
  }
}

export async function fetchDays(): Promise<DayMeta[]> {
  try {
    const d = await getJSON<{ days: DayMeta[] }>('/api/days');
    return d.days ?? [];
  } catch {
    return [{
      date: (sample as unknown as DigestDay).date,
      headline: (sample as unknown as DigestDay).headline,
      item_count: (sample as unknown as DigestDay).items.length,
      generated_at: (sample as unknown as DigestDay).generated_at,
    }];
  }
}
