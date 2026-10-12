import 'dotenv/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

export function adminClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SECRET_KEY. Copy .env.example to .env and fill it in.');
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

/** Reads every row of a query, page by page (the API returns at most 1000 rows per request). */
export async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const size = 1000;
  const rows: T[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < size) return rows;
  }
}

/** Upserts in chunks so large imports stay under request limits. */
export async function upsertChunked(client: SupabaseClient, table: string, rows: object[], onConflict: string): Promise<void> {
  const size = 500;
  for (let i = 0; i < rows.length; i += size) {
    const { error } = await client.from(table).upsert(rows.slice(i, i + size), { onConflict });
    if (error) throw new Error(`${table}: ${error.message}`);
  }
}
