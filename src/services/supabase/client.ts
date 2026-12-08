import { createClient, SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;
let cachedConfigKey = '';

export function getSupabaseConfig(): { url: string; anonKey: string } {
  const envUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

  const localUrl =
    typeof window !== 'undefined' ? localStorage.getItem('marketos_supabase_url') || '' : '';
  const localKey =
    typeof window !== 'undefined' ? localStorage.getItem('marketos_supabase_key') || '' : '';

  const url = (envUrl && !envUrl.includes('your-project-ref') ? envUrl : localUrl).trim();
  const anonKey = (envKey && !envKey.includes('your-supabase-anon-key') ? envKey : localKey).trim();

  return { url, anonKey };
}

export function isSupabaseConfigured(): boolean {
  const { url, anonKey } = getSupabaseConfig();
  return Boolean(url.startsWith('https://') && anonKey.length > 20);
}

export function getSupabaseClient(): SupabaseClient | null {
  const { url, anonKey } = getSupabaseConfig();
  if (!url.startsWith('https://') || anonKey.length <= 20) {
    return null;
  }
  const key = `${url}::${anonKey}`;
  if (!cachedClient || cachedConfigKey !== key) {
    cachedClient = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
    cachedConfigKey = key;
  }
  return cachedClient;
}

export function refreshSupabaseClient(): SupabaseClient | null {
  cachedClient = null;
  cachedConfigKey = '';
  return getSupabaseClient();
}
