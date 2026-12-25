-- Every 5 minutes, while a recent badge payment is unfinished, have nuron-badge ask Paystack about it.
-- The key is the app's public (anon) key, the same one shipped in the web app.
alter table public.nuron_badge_payments add column if not exists checked_at timestamptz;
create extension if not exists pg_net;
select cron.schedule('nuron-badge-sweep', '*/5 * * * *', $job$
  select net.http_post(
    url := 'https://nrtvvddlnreqskzqksss.supabase.co/functions/v1/nuron-badge',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5ydHZ2ZGRsbnJlcXNrenFrc3NzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU2NDU5MzUsImV4cCI6MjExMTIyMTkzNX0.Z6MFpPUTTnoL_hRrHXL6rnyZqogyrz7YNLPTiwof9tA'),
    body := jsonb_build_object('action', 'sweep'),
    timeout_milliseconds := 30000)
  where exists (select 1 from public.nuron_badge_payments where status = 'pending' and created_at > now() - interval '7 days');
$job$);
