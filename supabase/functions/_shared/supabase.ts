import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

declare const EdgeRuntime:
  | {
      waitUntil?: (promise: Promise<unknown>) => void;
    }
  | undefined;

export function getServiceClient() {
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY secret');
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function getAuthenticatedUser(req: Request) {
  const authHeader = req.headers.get('Authorization') || req.headers.get('authorization');
  if (!authHeader) return null;

  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const jwt = match?.[1]?.trim();
  if (!jwt || jwt.split('.').length !== 3) {
    return null;
  }

  const serviceClient = getServiceClient();
  const { data, error } = await serviceClient.auth.getUser(jwt);
  if (error || !data?.user) return null;
  return data.user;
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function triggerAutomationReliably(
  userId: string,
  source: string
): Promise<{ triggered: boolean; error?: string }> {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const cronSecret = Deno.env.get('CRON_SECRET');
  if (!supabaseUrl || !cronSecret) {
    return {
      triggered: false,
      error: 'Missing SUPABASE_URL or CRON_SECRET for automation trigger',
    };
  }

  const runPromise = fetch(`${supabaseUrl}/functions/v1/run-festival-automation`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-cron-secret': cronSecret,
    },
    body: JSON.stringify({ userId, source }),
    signal: AbortSignal.timeout(10000),
  })
    .then(async (res) => {
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        console.error(`Automation trigger HTTP ${res.status}: ${text}`);
      }
    })
    .catch((err) => {
      console.error('Automation trigger fetch failed:', err);
    });

  if (typeof EdgeRuntime !== 'undefined' && typeof EdgeRuntime.waitUntil === 'function') {
    EdgeRuntime.waitUntil(runPromise);
    return { triggered: true };
  }

  await runPromise;
  return { triggered: true };
}
