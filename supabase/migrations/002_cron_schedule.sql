-- Schedule automated festival campaign generation & Meta publishing every hour.
-- Replace <CRON_SECRET> with the exact CRON_SECRET you set via `supabase secrets set`.
-- Run once in Supabase SQL Editor after deploying the Edge Functions.

SELECT cron.schedule(
  'marketos-hourly-festival-automation',
  '0 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://guvrnkwnqmpimirhplou.supabase.co/functions/v1/run-festival-automation',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', '<CRON_SECRET>'
    ),
    body := '{"source":"pg_cron"}'::jsonb
  );
  $$
);
