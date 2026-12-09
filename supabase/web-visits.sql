-- Trattoria 57: HOW MANY DIFFERENT PEOPLE VISIT THE WEBSITE EACH DAY.   Safe to run more than once.
-- GitHub runs this on Supabase by itself whenever it changes on main (.github/workflows/deploy-web-bookings.yml).
--
-- Each time a page of trattoria57.co.uk opens, the order service (t57-takeway, POST {a:"hit"}) calls t57_visit with a
-- fingerprint of the visitor's internet address and browser, already scrambled (SHA-256) by the service. Here it is
-- scrambled again with a random "salt" that changes every day and is thrown away the next day, then kept only for
-- today, just to tell whether this visitor has already been counted today. So:
--   - no cookies and nothing saved on visitors' phones or computers (no cookie banner needed),
--   - no internet address is ever stored, and yesterday's scrambled fingerprints are deleted,
--   - nobody (us included) can tell who visited, or link one day's visitor to the next day's.
-- What's kept: one number per day, in t57_docs (coll "webstats", id "days"): {"d": {"2026-12-09": 57, ...}}.
-- The till shows it in ⭐ Manager → 🌐 Website manager → 👥 Visitors. The last 400 days are kept.
--
-- The owner's own visits: opening trattoria57.co.uk/?notme once on a phone or computer stops that device being counted
-- (and takes off today's count if it was already counted). The website sends {a:"hit", me:1}, which calls t57_visit(k, true).

create table if not exists public.t57_visits (
  d date not null,          -- the day (UK time)
  h text not null,          -- scrambled fingerprint, only meaningful for that one day
  primary key (d, h)
);
alter table public.t57_visits enable row level security;   -- no policies: only the order service (service role) can touch it
revoke all on public.t57_visits from anon, authenticated;

create table if not exists public.t57_visit_salt (
  d date primary key,
  s text not null default (md5(random()::text || clock_timestamp()::text) || md5(random()::text))
);
alter table public.t57_visit_salt enable row level security;
revoke all on public.t57_visit_salt from anon, authenticated;

-- k: the visitor's fingerprint from the order service (a SHA-256 hex string). me: true = this is the owner, don't count them.
-- Returns today's count.
create or replace function public.t57_visit(k text, me boolean default false) returns integer
language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Europe/London')::date;
  salt text;
  hh text;
  n integer;
  added integer := 0;
  days jsonb;
begin
  if k is null or k !~ '^[0-9a-f]{64}$' then return null; end if;
  -- forget everything older than yesterday (yesterday is kept a little while for visits just after midnight)
  delete from public.t57_visits where d < today - 1;
  delete from public.t57_visit_salt where d < today - 1;
  insert into public.t57_visit_salt (d) values (today) on conflict (d) do nothing;
  select s into salt from public.t57_visit_salt where d = today;
  hh := md5(salt || k) || md5(k || salt);
  if me then
    delete from public.t57_visits where d = today and h = hh;
    get diagnostics added = row_count;
    added := -added;
  else
    insert into public.t57_visits (d, h) values (today, hh) on conflict do nothing;
    get diagnostics added = row_count;
  end if;
  if added <> 0 then
    perform pg_advisory_xact_lock(5757);   -- one visitor at a time here, so two at once can't save an older number
  end if;
  select count(*) into n from public.t57_visits where d = today;
  if added <> 0 then
    -- one number per day for the till; keep the last 400 days
    select coalesce(data->'d', '{}'::jsonb) into days from public.t57_docs where coll = 'webstats' and id = 'days';
    days := coalesce(days, '{}'::jsonb) || jsonb_build_object(to_char(today, 'YYYY-MM-DD'), n);
    select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into days
      from jsonb_each(days) where key >= to_char(today - 400, 'YYYY-MM-DD');
    insert into public.t57_docs (coll, id, data, updated_at)
      values ('webstats', 'days', jsonb_build_object('d', days, 'at', (extract(epoch from now()) * 1000)::bigint), now())
      on conflict (coll, id) do update set data = excluded.data, updated_at = now();
  end if;
  return n;
end $$;

revoke all on function public.t57_visit(text, boolean) from public, anon, authenticated;
grant execute on function public.t57_visit(text, boolean) to service_role;

select 'Website visitor numbers ready ✓' as result;
