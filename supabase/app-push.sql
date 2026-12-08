-- Trattoria 57: offer notifications to the customer app, sent from the till (⭐ Manager → 📣 App & website).
-- Paste into Supabase → SQL Editor → Run, once. Safe to run again.
--
-- The till saves the message in "apppush" with status "send". This asks the order service (t57-takeway) to send it
-- to every phone that allowed notifications. Only the id is passed: the service reads the message itself, sends it
-- once, and writes back how many phones it reached. The call is queued (pg_net), so it never slows the till.
create extension if not exists pg_net;

create or replace function public.t57_app_push() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    perform net.http_post(
      url := 'https://uzrkewizkqdnqpovwune.supabase.co/functions/v1/t57-takeway',
      body := jsonb_build_object('a', 'push', 'id', new.id),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 60000);
  exception when others then null;   -- a notification problem must never stop the till saving
  end;
  return new;
end $$;

revoke all on function public.t57_app_push() from public, anon, authenticated;
drop trigger if exists t57_app_push on public.t57_docs;
create trigger t57_app_push after insert or update on public.t57_docs
  for each row when (new.coll = 'apppush' and new.data ->> 'status' = 'send')
  execute function public.t57_app_push();

select 'App notifications ready ✓' as result;
