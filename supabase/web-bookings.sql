-- Trattoria 57: TABLE BOOKINGS FROM THE PUBLIC WEBSITE (trattoria57.co.uk).   Safe to run more than once.
-- GitHub runs this on Supabase by itself whenever it changes on main (.github/workflows/deploy-web-bookings.yml),
-- so nobody has to paste it. It can still be pasted into Supabase → SQL Editor → New query → Run by hand.
--
-- When a customer books on the website, this looks at the till's floor plan for that day and puts the booking
-- on the smallest free DINING ROOM table (or joined table) that fits, already "Confirmed" (no staff tap needed, Dec 2026),
-- with "Website" in the notes.
-- A table can hold several bookings in a day, like on the tablets (v68): it counts as free at the asked time when
-- every other booking on it is at least one sitting away (Settings → sitting length, 1h30 unless changed).
-- On a table that already has a booking, the website one goes in as a later booking ("Next 19:00" on the floor plan)
-- and moves up by itself when the table frees, exactly as when staff add a later booking.
-- Today, a table with an open order counts as taken for one sitting from now. Bar 1, 2 and 3 are never booked online, nor is Bar 5 (owner, 31 Dec 2026).
-- Bar 8 and Bar 9 are offered online too (27 Dec 2026): each on its own for up to 4, or the two joined for 5 or 6. The join is
-- for that booking's time only. The bar is the last resort (owner, 28 Dec 2026): it's used only when no restaurant table that
-- fits is free at that time, whatever its size. Then Bar 8 and 9 go first, then Bar 7, 6 and 4 in that order, for 1 or 2 people.
-- If nothing fits, the website asks the customer to pick another time or call. It can never overbook.
--
-- The website can't read who has booked or change anything else. It only gets back the booking's reference (booked), "full" or "no",
-- and which times are still free for a party size (t57_free_times).

-- Booking references (Dec 2026): every booking gets a short reference, 4 letters and numbers such as KX4P (no 0, O, 1, I or L,
-- so it can be read out on the phone). The customer types it in the app to pre-order food. Each reference is claimed once
-- for good in coll "bkref" (id = the reference, data = the booking's day), so two bookings can never share one.
-- Website and app bookings get one here; bookings staff take on the till get one from the till (the same claim).
create or replace function public.t57_new_ref(d date) returns text
language plpgsql security definer set search_path = public as $$
declare abc text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; code text; i int; n int;
begin
  for i in 1..60 loop
    code := '';
    for n in 1..4 loop code := code || substr(abc, 1 + floor(random() * length(abc))::int, 1); end loop;
    insert into t57_docs (coll, id, data, updated_at) values ('bkref', code,
      jsonb_build_object('date', d::text, 'at', (extract(epoch from now()) * 1000)::bigint, 'by', 'Website'), now())
      on conflict do nothing;
    if found then return code; end if;
  end loop;
  return '';
end $$;
revoke all on function public.t57_new_ref(date) from public, anon, authenticated;

-- the days (today on) whose floor plan holds a booking with this reference: the order service finds a booking by its
-- reference even after staff moved it to another day. Only the order service (service role) can call it.
create or replace function public.t57_ref_days(code text) returns setof text
language sql stable security definer set search_path = public as $$
  select id from t57_docs where coll = 'plan23' and id ~ '^\d{4}-\d\d-\d\d$'
     and id >= to_char(now() at time zone 'Europe/London', 'YYYY-MM-DD')
     and code ~ '^[A-Z0-9]{4,6}$' and strpos(data::text, '"ref": "' || code || '"') > 0
   order by id limit 5;
$$;
revoke all on function public.t57_ref_days(text) from public, anon, authenticated;
grant execute on function public.t57_ref_days(text) to service_role;

-- the app saves a booking's pre-order (pre = null removes it). The order service checks and prices it first; this only
-- puts it on the booking, under the same "b:<table>" / "q:<id>" key the tablets use, so the tablets pick it up straight
-- away. The day's plan is locked while it's written, and nothing changes if the booking moved, its reference doesn't
-- match, or the kitchen already has its pre-order (printed or sent). Only the order service (service role) can call it.
-- c = "train_plan23" for a booking made in 🎓 Training on the till (the practice floor plan).
drop function if exists public.t57_pre_put(text, text, text, jsonb);
create or replace function public.t57_pre_put(d text, k text, code text, pre jsonb, c text default 'plan23') returns boolean
language plpgsql security definer set search_path = public as $$
declare plan jsonb; b jsonb;
begin
  if c not in ('plan23', 'train_plan23') then return false; end if;
  if d !~ '^\d{4}-\d\d-\d\d$' or k !~ '^(b:\d{1,2}|q:[A-Za-z0-9_-]{1,24})$' or coalesce(code, '') = '' then return false; end if;
  select data into plan from t57_docs where coll = c and id = d for update;
  if plan is null then return false; end if;
  if plan ? k then b := plan -> k;
  elsif k like 'b:%' then b := plan -> 'bookings' -> substr(k, 3);
  end if;
  if b is null or jsonb_typeof(b) <> 'object' or coalesce(b ->> 'ref', '') <> code then return false; end if;
  if jsonb_typeof(b -> 'pre') = 'object' and (coalesce(b -> 'pre' ->> 'sent', '0') not in ('0', '') or coalesce(b -> 'pre' ->> 'pv', '0') not in ('0', '')) then return false; end if;
  b := case when pre is null or jsonb_typeof(pre) <> 'object' then b - 'pre' else b || jsonb_build_object('pre', pre) end;
  update t57_docs set data = data || jsonb_build_object(k, b, 'updatedAt', (extract(epoch from now()) * 1000)::bigint), updated_at = now()
   where coll = c and id = d;
  return true;
end $$;
revoke all on function public.t57_pre_put(text, text, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.t57_pre_put(text, text, text, jsonb, text) to service_role;

-- 📅 Online bookings by date (Dec 2026, ⭐ Manager → Website manager → "Online bookings by date"): the till keeps
-- settings/web bk:[{d:"2026-12-24", off:true|false, t2:0, t4:0, t6:3, at:<ms when set>}]. off = no online bookings that day.
-- Otherwise t2 / t4 / t6 = how many more online bookings for 1-2, 3-4 and 5-6 people (a 2-, 4- or 6-seater) are taken
-- from the moment it was set ("at"); each website or app booking of that size placed on a table after that uses one up.
-- A size left out (null) has no limit. "left" (an older total for any size) still works. A day not in the list has no
-- limit at all (the floor plan still decides).
-- no:["19:00","19:30"] (v122) = booking times closed online that day, whatever the size.
-- Answers null (no limit), {"off":true} or {"left":n|null,"s2":n|null,"s4":n|null,"s6":n|null,"no":[times]}: how many still allowed.
create or replace function public.t57_bk_day(d date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare e jsonb; since bigint; out jsonb := '{}'::jsonb; k text; lim int; used int; lo int; hi int;
begin
  -- a day marked closed under "Special open & closed days" (settings/web days:[{d, open:false}]) takes no online bookings
  if exists (select 1 from t57_docs w,
       jsonb_array_elements(case when jsonb_typeof(w.data -> 'days') = 'array' then w.data -> 'days' else '[]'::jsonb end) as y
     where w.coll = 'settings' and w.id = 'web' and jsonb_typeof(y) = 'object' and y ->> 'd' = d::text and y ->> 'open' = 'false') then
    return '{"off":true}'::jsonb;
  end if;
  select x into e from t57_docs w,
    jsonb_array_elements(case when jsonb_typeof(w.data -> 'bk') = 'array' then w.data -> 'bk' else '[]'::jsonb end) as x
   where w.coll = 'settings' and w.id = 'web' and jsonb_typeof(x) = 'object' and x ->> 'd' = d::text limit 1;
  if e is null then return null; end if;
  if coalesce(e ->> 'off', 'false') = 'true' then return '{"off":true}'::jsonb; end if;
  since := case when coalesce(e ->> 'at', '') ~ '^\d{1,15}$' then (e ->> 'at')::bigint else 0 end;
  foreach k in array array['left', 't2', 't4', 't6'] loop
    if coalesce(e ->> k, '') !~ '^\d{1,3}$' then out := out || jsonb_build_object(case k when 'left' then 'left' else 's' || substr(k, 2) end, null); continue; end if;
    lim := (e ->> k)::int;
    lo := case k when 't2' then 1 when 't4' then 3 when 't6' then 5 else 1 end;
    hi := case k when 't2' then 2 when 't4' then 4 when 't6' then 6 else 99 end;
    select count(*) into used from t57_docs where coll = 'webbook' and data ->> 'date' = d::text and data ->> 'status' = 'placed'
       and coalesce(data ->> 'at', '') ~ '^\d{1,15}$' and (data ->> 'at')::bigint >= since
       and coalesce(data ->> 'size', '') ~ '^\d{1,2}$' and (data ->> 'size')::int between lo and hi;
    out := out || jsonb_build_object(case k when 'left' then 'left' else 's' || substr(k, 2) end, greatest(lim - used, 0));
  end loop;
  out := out || jsonb_build_object('no', coalesce((select jsonb_agg(distinct v) from jsonb_array_elements_text(
           case when jsonb_typeof(e -> 'no') = 'array' then e -> 'no' else '[]'::jsonb end) as v where v ~ '^([01]\d|2[0-3]):[0-5]\d$'), '[]'::jsonb));
  return out;
end $$;
revoke all on function public.t57_bk_day(date) from public, anon, authenticated;
grant execute on function public.t57_bk_day(date) to service_role;

-- is a party of n turned away online that day? (switched off, the day's total used up, or its table size used up)
create or replace function public.t57_bk_full(c jsonb, n int) returns boolean
language sql immutable set search_path = public as $$
  select c is not null and (c ->> 'off' = 'true' or c ->> 'left' = '0'
    or (n between 1 and 2 and c ->> 's2' = '0') or (n between 3 and 4 and c ->> 's4' = '0') or (n between 5 and 6 and c ->> 's6' = '0'));
$$;

-- the days (today on) the website should show as full for online booking, and for which party sizes:
-- [{"d":"2026-12-24","why":"","full":true}] (every size) or [{"d":"2026-12-24","why":"","sizes":[1,2,3,4],"times":["19:00"]}]
-- (only those sizes; "times" = booking times closed online that day).
-- Only that: nothing about how many bookings there are.
create or replace function public.t57_book_days() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(case when cardinality(z.sz) = 6 then jsonb_build_object('d', z.d, 'why', z.why, 'full', true)
                                 else jsonb_build_object('d', z.d, 'why', z.why, 'sizes', to_jsonb(z.sz), 'times', z.tms) end order by z.d), '[]'::jsonb)
    from (
      select y.d, y.why, array(select n from generate_series(1, 6) n where public.t57_bk_full(y.c, n)) as sz,
             coalesce(y.c -> 'no', '[]'::jsonb) as tms
        from (
          select x ->> 'd' as d, left(coalesce(x ->> 'why', ''), 60) as why, public.t57_bk_day((x ->> 'd')::date) as c
            from t57_docs w, jsonb_array_elements(case when jsonb_typeof(w.data -> 'bk') = 'array' then w.data -> 'bk' else '[]'::jsonb end) as x
           where w.coll = 'settings' and w.id = 'web' and jsonb_typeof(x) = 'object' and coalesce(x ->> 'd', '') ~ '^\d{4}-\d\d-\d\d$'
             and (x ->> 'd')::date >= (now() at time zone 'Europe/London')::date
        ) y
    ) z
   where cardinality(z.sz) > 0 or jsonb_array_length(z.tms) > 0;
$$;
revoke all on function public.t57_book_days() from public;
grant execute on function public.t57_book_days() to anon, authenticated;

-- a day's bookings as the tablets see them: {"bk": the booking on each table, "lt": the later ones in line}
create or replace function public.t57_plan_bookings(plan jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare bk jsonb; lt jsonb; k text; v jsonb;
begin
  -- the bookings as the tablets see them: "bookings" plus later "b:<table>" changes (null = removed),
  -- and the later bookings "q:<id>" (each knows its table)
  bk := case when jsonb_typeof(plan -> 'bookings') = 'object' then plan -> 'bookings' else '{}'::jsonb end;
  lt := '{}'::jsonb;
  for k, v in select * from jsonb_each(plan) loop
    if k like 'b:%' then
      if jsonb_typeof(v) = 'object' then bk := bk || jsonb_build_object(substr(k, 3), v); else bk := bk - substr(k, 3); end if;
    elsif k like 'q:%' then
      if jsonb_typeof(v) = 'object' then lt := lt || jsonb_build_object(substr(k, 3), v); else lt := lt - substr(k, 3); end if;
    end if;
  end loop;
  return jsonb_build_object('bk', bk, 'lt', lt);
end $$;
revoke all on function public.t57_plan_bookings(jsonb) from public, anon, authenticated;

-- the table a party of n gets at minute tm of day d, or null when nothing that fits is free: {"ids":[8,9],"rank":1}.
-- The one place that decides it: used to book (t57_web_book2) and to say which times are free (t57_free_times), so the two always agree.
create or replace function public.t57_pick_table(d date, tm int, n int, turn int, bk jsonb, lt jsonb, grp jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare
  today date := (now() at time zone 'Europe/London')::date;
  now_m int := extract(hour from now() at time zone 'Europe/London')::int * 60 + extract(minute from now() at time zone 'Europe/London')::int;
  dining int[] := array[10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25];   -- 4A,4B,3,2,1,5..9,10A,10B,11A,11B,12,13
  seats int[]  := array[2,2,2,4,2,2,2,4,4, 2,2,2,4,4,4,4,4,4,4, 4,2,4,2,4,4];  -- seats of tables 1..25 (as on the tablets)
  ulist jsonb; u jsonb; ids int[]; used int[] := '{}'; i int; s int; lead int;
  busy int[] := '{}';                       -- tables with an open order today
  bar8 constant int := 8; bar9 constant int := 9;   -- Bar 8 and Bar 9
  bar2s constant int[] := array[7,6,4];             -- the bar tables used after those, in this order, for 1 or 2 people only. Bar 5: staff only (owner, 31 Dec 2026)
  rank int; best_rank int := 0;                     -- 0 = restaurant, 1 = Bar 8 / 9, 2 and up = the rest of the bar in order
  best_lead int := 0; best_seats int := 999; best_ids int[];
begin
  -- today: tables with an open order count as taken for one sitting from now
  if d = today then
    select coalesce(array_agg(distinct x::int), '{}') into busy
      from t57_docs, jsonb_array_elements_text(case when jsonb_typeof(data -> 'tables') = 'array' then data -> 'tables' else '[]'::jsonb end) as x
     where coll = 'tickets' and data ->> 'date' = d::text and coalesce(data ->> 'closed', 'false') not in ('true')
       and x ~ '^\d{1,2}$';
  end if;

  -- every unit: each joined group, then every dining table not in a group
  ulist := '[]'::jsonb;
  for u in select * from jsonb_array_elements(grp) loop
    if jsonb_typeof(u) <> 'array' then continue; end if;
    select array_agg(distinct x::int order by x::int) into ids from jsonb_array_elements_text(u) as x
     where x ~ '^\d{1,2}$' and x::int between 1 and 25 and not (x::int = any(used));
    if ids is null or array_length(ids, 1) < 2 then continue; end if;
    used := used || ids;
    ulist := ulist || jsonb_build_array(to_jsonb(ids));
  end loop;
  foreach i in array dining loop
    if not (i = any(used)) then ulist := ulist || jsonb_build_array(jsonb_build_array(i)); end if;
  end loop;

  -- Bar 8, Bar 9, and the two joined: offered however they stand now, because a join belongs to one booking's time (the tablets
  -- join and split them by themselves). If staff joined either to any other table, both stay for staff.
  if not exists (select 1 from jsonb_array_elements(grp) as g where jsonb_typeof(g) = 'array'
                   and (g @> to_jsonb(bar8) or g @> to_jsonb(bar9)) and not g <@ jsonb_build_array(bar8, bar9)) then
    ulist := ulist || jsonb_build_array(jsonb_build_array(bar8), jsonb_build_array(bar9), jsonb_build_array(bar8, bar9));
  end if;

  -- then Bar 7, 6 and 4, each on its own. One that staff joined to another table stays for staff.
  foreach i in array bar2s loop
    if not (i = any(used)) then ulist := ulist || jsonb_build_array(jsonb_build_array(i)); end if;
  end loop;

  -- the smallest free restaurant unit that fits (ties: the lowest table number); the bar only when no restaurant one is free (by rank)
  for u in select * from jsonb_array_elements(ulist) loop
    select array_agg(x::int order by x::int) into ids from jsonb_array_elements_text(u) as x;
    if ids is null then continue; end if;
    rank := case when ids <@ dining then 0 when ids <@ array[bar8, bar9] then 1
                 when array_length(ids, 1) = 1 then 1 + array_position(bar2s, ids[1]) end;
    if rank is null then continue; end if;      -- a group with any other bar table in it stays for staff
    lead := ids[1];
    s := (select sum(seats[x]) from unnest(ids) as x);
    if rank = 1 and array_length(ids, 1) = 2 then s := 6; end if;    -- Bar 8 + 9 joined: up to 6 online (owner, 27 Dec 2026)
    if rank > 1 then s := 2; end if;                               -- Bar 7, 6, 4: bookings of 2 only (Bar 4 has 4 seats)
    if 16 = any(ids) and 17 = any(ids) then s := s + 2; end if;   -- tables 6 + 7 pushed together seat 10, not 8
    if s < n or (best_lead > 0 and (rank, s, lead) > (best_rank, best_seats, best_lead)) then continue; end if;
    -- open order on it today: taken for one sitting from now
    if ids && busy and tm < now_m + turn then continue; end if;
    -- any booking on it (on the table now, or later on) less than one sitting away.
    -- A booking on a joined table takes every table in the join, so Bar 9 is taken while a party is on Bar 8 + 9.
    if exists (
      select 1 from (
        select b from jsonb_each(bk) as e(kk, b) where kk ~ '^\d{1,2}$' and jsonb_typeof(b) = 'object'
          and (kk::int = any(ids) or exists (select 1 from jsonb_array_elements(grp) as g where jsonb_typeof(g) = 'array'
                 and g @> to_jsonb(kk::int) and exists (select 1 from unnest(ids) as x where g @> to_jsonb(x))))
        union all
        select b from jsonb_each(lt) as e(kk, b) where jsonb_typeof(b) = 'object' and ((b ->> 'table') ~ '^\d{1,2}$' and ((b ->> 'table')::int = any(ids)
            -- saved before bookings knew their own tables: it may need the whole join
            or not b ? 'tb' and exists (select 1 from jsonb_array_elements(grp) as g where jsonb_typeof(g) = 'array'
                 and g @> to_jsonb((b ->> 'table')::int) and exists (select 1 from unnest(ids) as x where g @> to_jsonb(x))))
          -- its own tables, joined just for that booking (till version 147 on)
          or exists (select 1 from jsonb_array_elements_text(case when jsonb_typeof(b -> 'tb') = 'array' then b -> 'tb' else '[]'::jsonb end) as x where x ~ '^\d{1,2}$' and x::int = any(ids)))
      ) z
      where coalesce(b ->> 'status', '') not in ('cancelled', 'noshow')
        and (coalesce(b ->> 'walkin', 'false') = 'true'                 -- a walk-in sat there today (no reliable time): treat as one sitting from now
               and (d <> today or tm < now_m + turn)
             or (b ->> 'time') !~ '^\d\d:\d\d$'                          -- a booking with no time blocks the whole day
             or abs(substr(b ->> 'time', 1, 2)::int * 60 + substr(b ->> 'time', 4, 2)::int - tm) < turn)
    ) then continue; end if;
    best_seats := s; best_lead := lead; best_rank := rank; best_ids := ids;
  end loop;
  return case when best_lead > 0 then jsonb_build_object('ids', to_jsonb(best_ids), 'rank', best_rank) end;
end $$;
revoke all on function public.t57_pick_table(date, int, int, int, jsonb, jsonb, jsonb) from public, anon, authenticated;

-- The booking itself. Answers {"r":"ok","ref":"KX4P"} (booked, confirmed on the till), {"r":"full"} or {"r":"no"} (refused).
-- t57_web_book below gives the old answer (true / null / false) to website pages and app versions from before references.
drop function if exists public.t57_web_book(jsonb);
drop function if exists public.t57_web_book2(jsonb);
create or replace function public.t57_web_book2(r jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  d date; t text; tm int; n int; nm text; ph text; em text; nt text; digits text;
  today date := (now() at time zone 'Europe/London')::date;
  now_m int := extract(hour from now() at time zone 'Europe/London')::int * 60 + extract(minute from now() at time zone 'Europe/London')::int;
  turn int; plan jsonb; bk jsonb; lt jsonb; grp jsonb; k text; v jsonb;
  names text[] := array['B1','B2','B3','B4','B5','B6','B7','B8','B9','4A','4B','3','2','1','5','6','7','8','9','10A','10B','11A','11B','12','13'];
  pick jsonb; best_rank int := 0;                   -- 0 = restaurant, 1 = Bar 8 / 9, 2 and up = the rest of the bar in order
  best_lead int := 0; best_name text; best_ids int[];
  booking jsonb; qid text; key text; code text := ''; dup text;
  refused constant jsonb := '{"r":"no"}';
  cap jsonb;
begin
  if r is null or jsonb_typeof(r) <> 'object' or length(r::text) > 2000 then return refused; end if;
  begin d := (r ->> 'date')::date; exception when others then return refused; end;
  t  := coalesce(r ->> 'time', '');
  n  := case when (r ->> 'size') ~ '^\d{1,2}$' then (r ->> 'size')::int else 0 end;
  nm := left(btrim(coalesce(r ->> 'name', '')), 60);
  ph := left(btrim(coalesce(r ->> 'phone', '')), 30);
  em := left(btrim(coalesce(r ->> 'email', '')), 80);
  nt := left(btrim(coalesce(r ->> 'notes', '')), 180);
  digits := regexp_replace(ph, '\D', '', 'g');

  -- sensible bookings only
  if d is null or d < today or d > today + 120 then return refused; end if;
  if t !~ '^([01]\d|2[0-3]):[0-5]\d$' then return refused; end if;
  tm := substr(t, 1, 2)::int * 60 + substr(t, 4, 2)::int;
  if d = today and tm < now_m then return refused; end if;
  if n < 1 or n > 20 or nm = '' or length(digits) < 10 then return refused; end if;
  if em <> '' and em !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then return refused; end if;

  -- stop floods: at most 3 bookings a day from one phone number, and 30 an hour in total
  if (select count(*) from t57_docs where coll = 'webbook' and data ->> 'digits' = digits and updated_at > now() - interval '1 day') >= 3 then return refused; end if;
  if (select count(*) from t57_docs where coll = 'webbook' and updated_at > now() - interval '1 hour') >= 30 then return refused; end if;

  -- one sitting, as set on the tablets (Settings), 1h30 unless changed
  select case when (data ->> 'turn') in ('60','90','120','150','180') then (data ->> 'turn')::int else 90 end
    into turn from t57_docs where coll = 'settings' and id = 'main';
  turn := coalesce(turn, 90);

  -- that day's floor plan, locked so two website bookings can't take the same table at once
  insert into t57_docs (coll, id, data, updated_at) values ('plan23', d::text, '{}'::jsonb, now()) on conflict do nothing;
  select data into plan from t57_docs where coll = 'plan23' and id = d::text for update;

  -- the bookings as the tablets see them
  v := public.t57_plan_bookings(plan); bk := v -> 'bk'; lt := v -> 'lt';

  -- the same booking sent twice (double tap, or the page re-sent it): only if it is still on the floor plan now,
  -- same phone, time and party size. A booking staff took off the table doesn't count, so booking again works.
  select coalesce(b ->> 'ref', '') into dup from (select b from jsonb_each(bk) as e(kk, b) union all select b from jsonb_each(lt) as e(kk, b)) z
     where jsonb_typeof(b) = 'object' and b ->> 'time' = t and b ->> 'size' = n::text
       and coalesce(b ->> 'status', '') not in ('cancelled', 'noshow')
       and regexp_replace(coalesce(b -> 'guests' -> 0 ->> 'phone', ''), '\D', '', 'g') = digits
     limit 1;
  if found then return jsonb_build_object('r', 'ok', 'ref', dup); end if;

  -- 📅 online bookings switched off for this day, or used up for this party size (Website manager). Checked while the
  -- day's floor plan is locked, so two bookings at once can't both take the last one.
  cap := public.t57_bk_day(d);
  if public.t57_bk_full(cap, n) then
    return jsonb_build_object('r', 'full', 'day', case when cap ->> 'off' = 'true' then 'off' else 'full' end);
  end if;
  -- that time closed online that day (v122): the customer picks another time
  if cap is not null and jsonb_typeof(cap -> 'no') = 'array' and cap -> 'no' ? t then
    return jsonb_build_object('r', 'full', 'time', t);
  end if;

  -- joined tables that day (4A+4B, 10A+10B and 11A+11B are joined unless staff split them)
  grp := case when jsonb_typeof(plan -> 'groups') = 'array' then plan -> 'groups' else '[[10,11],[20,21],[22,23]]'::jsonb end;

  -- the table for them, if one is free
  pick := public.t57_pick_table(d, tm, n, turn, bk, lt, grp);
  if pick is not null then
    select array_agg(x::int order by x::int) into best_ids from jsonb_array_elements_text(pick -> 'ids') as x;
    best_lead := best_ids[1]; best_rank := (pick ->> 'rank')::int;
  end if;

  if best_lead > 0 then
    best_name := case when best_rank > 0 then 'Bar ' || (select string_agg(x::text, ' + ' order by x) from unnest(best_ids) as x) else 'Table ' || replace(replace(replace(
      (select string_agg(names[x], '+' order by x) from unnest(best_ids) as x), '4A+4B', '4'), '10A+10B', '10'), '11A+11B', '11') end;
  end if;

  -- the booking's reference (KX4P), when it fits
  if best_lead > 0 then code := t57_new_ref(d); end if;

  -- keep a record (also used for the flood limits above)
  insert into t57_docs (coll, id, data, updated_at) values ('webbook',
    to_char(now() at time zone 'Europe/London', 'YYYYMMDD-HH24MISS') || '-' || substr(md5(random()::text), 1, 6),
    jsonb_build_object('date', d::text, 'time', t, 'size', n, 'name', nm, 'phone', ph, 'digits', digits,
                       'email', em, 'notes', nt, 'status', case when best_lead > 0 then 'placed' else 'full' end, 'auto', true,
                       'table', coalesce(best_name, ''), 'ref', code, 'at', (extract(epoch from now()) * 1000)::bigint),
    now());

  if best_lead = 0 then return '{"r":"full"}'::jsonb; end if;

  -- put it on the table, the same way a tablet saves a booking
  booking := jsonb_build_object('time', t, 'notes', left(case when r ->> 'from' = 'app' then 'App' else 'Website' end || case when nt <> '' then ': ' || nt else '' end, 200),
    'guests', jsonb_build_array(jsonb_build_object('name', nm, 'phone', ph)), 'email', em, 'size', n, 'walkin', false,
    'status', 'confirmed', 'sentOwner', 0, 'sentCustomer', 0, 'reminded', 0, 'web', true)
    || case when code <> '' then jsonb_build_object('ref', code) else '{}'::jsonb end
    || case when r ->> 'from' = 'app' then '{"app": true}'::jsonb else '{}'::jsonb end;   -- booked in the app: it's already there
  -- how the bar tables stand now: does this booking's table (or join) match it, with nobody on it yet?
  if best_rank > 0 and (exists (select 1 from unnest(best_ids) as x where jsonb_typeof(bk -> x::text) = 'object')
       or exists (select 1 from jsonb_array_elements(grp) as g where jsonb_typeof(g) = 'array' and exists (select 1 from unnest(best_ids) as x where g @> to_jsonb(x)))
          <> (array_length(best_ids, 1) = 2)) then
    -- no: it goes in line with its own tables ("tb"), and the tablets join or split them when its turn comes
    qid := 'w' || to_hex((extract(epoch from now()) * 1000)::bigint) || substr(md5(random()::text), 1, 4);
    key := 'q:' || qid;
    booking := booking || jsonb_build_object('table', best_lead, 'tb', to_jsonb(best_ids), 'id', qid);
  elsif bk ? best_lead::text and jsonb_typeof(bk -> best_lead::text) = 'object' then
    -- the table already has a booking today: this one goes in line after it ("Next 19:00"); the tablets move it up when the table frees
    qid := 'w' || to_hex((extract(epoch from now()) * 1000)::bigint) || substr(md5(random()::text), 1, 4);
    key := 'q:' || qid;
    booking := booking || jsonb_build_object('table', best_lead, 'id', qid);
  else
    key := 'b:' || best_lead;
  end if;
  update t57_docs set data = data || jsonb_build_object(key, booking, 'updatedAt', (extract(epoch from now()) * 1000)::bigint),
    updated_at = now() where coll = 'plan23' and id = d::text;
  return jsonb_build_object('r', 'ok', 'ref', code);
end $$;

revoke all on function public.t57_web_book2(jsonb) from public;
grant execute on function public.t57_web_book2(jsonb) to anon, authenticated;

-- Which of these times can a party of n (1 to 6) still book online that day? The website's booking page asks this and only
-- offers those times. ["18:30","20:00"], [] (none left) or null (the question doesn't make sense). It only reads, with the same
-- rules as a booking, and says nothing about who has booked or which tables. The booking is still checked again when it's sent.
create or replace function public.t57_free_times(d date, n int, ts text[]) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Europe/London')::date;
  now_m int := extract(hour from now() at time zone 'Europe/London')::int * 60 + extract(minute from now() at time zone 'Europe/London')::int;
  turn int; plan jsonb; v jsonb; grp jsonb; cap jsonb; t text; tm int; res jsonb := '[]'::jsonb;
begin
  if d is null or d < today or d > today + 120 or n is null or n < 1 or n > 6 or ts is null or cardinality(ts) > 60 then return null; end if;
  cap := public.t57_bk_day(d);
  if public.t57_bk_full(cap, n) then return res; end if;
  select case when (data ->> 'turn') in ('60','90','120','150','180') then (data ->> 'turn')::int else 90 end
    into turn from t57_docs where coll = 'settings' and id = 'main';
  turn := coalesce(turn, 90);
  select data into plan from t57_docs where coll = 'plan23' and id = d::text;
  plan := coalesce(plan, '{}'::jsonb);
  v := public.t57_plan_bookings(plan);
  -- joined tables that day (4A+4B, 10A+10B and 11A+11B are joined unless staff split them)
  grp := case when jsonb_typeof(plan -> 'groups') = 'array' then plan -> 'groups' else '[[10,11],[20,21],[22,23]]'::jsonb end;
  foreach t in array ts loop
    if t is null or t !~ '^([01]\d|2[0-3]):[0-5]\d$' then continue; end if;
    if cap is not null and jsonb_typeof(cap -> 'no') = 'array' and cap -> 'no' ? t then continue; end if;
    tm := substr(t, 1, 2)::int * 60 + substr(t, 4, 2)::int;
    if d = today and tm < now_m then continue; end if;
    if public.t57_pick_table(d, tm, n, turn, v -> 'bk', v -> 'lt', grp) is not null then res := res || to_jsonb(t); end if;
  end loop;
  return res;
end $$;
revoke all on function public.t57_free_times(date, int, text[]) from public;
grant execute on function public.t57_free_times(date, int, text[]) to anon, authenticated;

create or replace function public.t57_web_book(r jsonb) returns boolean
language sql security definer set search_path = public as $$
  select case x ->> 'r' when 'ok' then true when 'full' then null else false end from (select public.t57_web_book2(r) as x) z;
$$;
revoke all on function public.t57_web_book(jsonb) from public;
grant execute on function public.t57_web_book(jsonb) to anon, authenticated;

-- ---------- large party enquiries (7 to 20 guests) ----------
-- A big table can't be booked automatically (it needs tables pushed together and, usually, a deposit), so the website and
-- the app send it as an enquiry instead. It is only recorded (coll "webbook", status "enquiry") and nothing goes on the
-- floor plan. The owner gets an email straight away and it shows on the till (orange "Party enquiries" button). Staff call
-- the customer, then press Confirm or Decline on the till, and put the party on the floor plan by hand.
-- The customer gets "We've got your enquiry" (with the deposit policy), then "Your table is confirmed" only when staff
-- press Confirm, or "Sorry" when they press Decline (see t57_enq_mail below and mail.ts).
-- Returns true when recorded, false when the details aren't sensible (or too many from one phone number).
drop function if exists public.t57_web_enquiry(jsonb);
create or replace function public.t57_web_enquiry(r jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  d date; t text; tm int; n int; nm text; ph text; em text; nt text; digits text;
  today date := (now() at time zone 'Europe/London')::date;
  now_m int := extract(hour from now() at time zone 'Europe/London')::int * 60 + extract(minute from now() at time zone 'Europe/London')::int;
begin
  if r is null or jsonb_typeof(r) <> 'object' or length(r::text) > 2000 then return false; end if;
  begin d := (r ->> 'date')::date; exception when others then return false; end;
  t  := coalesce(r ->> 'time', '');
  n  := case when (r ->> 'size') ~ '^\d{1,2}$' then (r ->> 'size')::int else 0 end;
  nm := left(btrim(coalesce(r ->> 'name', '')), 60);
  ph := left(btrim(coalesce(r ->> 'phone', '')), 30);
  em := left(btrim(coalesce(r ->> 'email', '')), 80);
  nt := left(btrim(coalesce(r ->> 'notes', '')), 300);
  digits := regexp_replace(ph, '\D', '', 'g');

  if d is null or d < today or d > today + 180 then return false; end if;
  if t !~ '^([01]\d|2[0-3]):[0-5]\d$' then return false; end if;
  tm := substr(t, 1, 2)::int * 60 + substr(t, 4, 2)::int;
  if d = today and tm < now_m then return false; end if;
  if n < 7 or n > 20 or nm = '' or length(digits) < 10 then return false; end if;
  if em <> '' and em !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then return false; end if;

  -- 📅 online bookings switched off for this day (Website manager): no enquiries either, the website asks them to call
  if coalesce(public.t57_bk_day(d) ->> 'off', '') = 'true' then return false; end if;

  -- the same flood limits as bookings (they share the "webbook" record)
  if (select count(*) from t57_docs where coll = 'webbook' and data ->> 'digits' = digits and updated_at > now() - interval '1 day') >= 3 then return false; end if;
  if (select count(*) from t57_docs where coll = 'webbook' and updated_at > now() - interval '1 hour') >= 30 then return false; end if;

  -- the same enquiry sent twice (double tap): already recorded in the last hour
  if exists (select 1 from t57_docs where coll = 'webbook' and data ->> 'status' = 'enquiry' and data ->> 'digits' = digits
               and data ->> 'date' = d::text and data ->> 'time' = t and updated_at > now() - interval '1 hour') then return true; end if;

  insert into t57_docs (coll, id, data, updated_at) values ('webbook',
    to_char(now() at time zone 'Europe/London', 'YYYYMMDD-HH24MISS') || '-' || substr(md5(random()::text), 1, 6),
    jsonb_build_object('date', d::text, 'time', t, 'size', n, 'name', nm, 'phone', ph, 'digits', digits,
                       'email', em, 'notes', nt, 'status', 'enquiry', 'enq', true, 'auto', false, 'table', '',
                       'from', case when r ->> 'from' = 'app' then 'app' else 'website' end,
                       'at', (extract(epoch from now()) * 1000)::bigint),
    now());
  return true;
end $$;

revoke all on function public.t57_web_enquiry(jsonb) from public;
grant execute on function public.t57_web_enquiry(jsonb) to anon, authenticated;

-- ---------- automatic booking emails ----------
-- Whenever a day's floor plan (today or later) changes and holds a website booking or a booking with an email, ask the order service to send any
-- booking emails that are due ("we've got your booking", "your table is confirmed", "your booking has been cancelled",
-- and the owner's alert). The service works out what's new itself and never sends the same email twice.
-- The call is queued (pg_net) and runs after the save, so it can never slow down or block a tablet's save.
create extension if not exists pg_net;

create or replace function public.t57_bk_mail() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.coll = 'plan23' and new.id ~ '^\d{4}-\d\d-\d\d$'
     and new.id >= to_char(now() at time zone 'Europe/London', 'YYYY-MM-DD')
     and new.data::text ~ '"web": true|"email": "[^"]|"ref": "'   -- a website booking, a booking with the customer's email, or with a reference (texts)
     and (tg_op = 'INSERT' or new.data is distinct from old.data) then
    begin
      perform net.http_post(
        url := 'https://uzrkewizkqdnqpovwune.supabase.co/functions/v1/t57-takeway',
        body := jsonb_build_object('a', 'bk', 'd', new.id),
        headers := '{"Content-Type": "application/json"}'::jsonb,
        timeout_milliseconds := 10000);
    exception when others then null;   -- an email problem must never stop the floor plan saving
    end;
  end if;
  return new;
end $$;

revoke all on function public.t57_bk_mail() from public, anon, authenticated;
drop trigger if exists t57_bk_mail on public.t57_docs;
create trigger t57_bk_mail after insert or update on public.t57_docs
  for each row when (new.coll = 'plan23') execute function public.t57_bk_mail();

select 'Website bookings ready ✓' as result;

-- a large party enquiry was sent, or staff pressed Confirm or Decline on the till: ask the order service to send the
-- email that's due (each is sent once; see mail.ts)
create or replace function public.t57_enq_mail() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    perform net.http_post(
      url := 'https://uzrkewizkqdnqpovwune.supabase.co/functions/v1/t57-takeway',
      body := jsonb_build_object('a', 'enq', 'id', new.id),   -- only the id: the service reads the record itself
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 10000);
  exception when others then null;   -- an email problem must never stop the enquiry saving
  end;
  return new;
end $$;

revoke all on function public.t57_enq_mail() from public, anon, authenticated;
drop trigger if exists t57_enq_mail on public.t57_docs;
create trigger t57_enq_mail after insert or update on public.t57_docs
  for each row when (new.coll = 'webbook' and new.data ? 'enq' and new.data ->> 'status' in ('enquiry', 'confirmed', 'declined'))
  execute function public.t57_enq_mail();

-- ---------- push notifications to the customer app ----------
-- A website/app takeaway's ticket changed on the till (Ready, collected…): ask the order service to update the order's
-- progress and send "Your order is ready" once (see ticketPush in the function). Only web tickets, only real changes.
create or replace function public.t57_tkt_push() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(old.data ->> 'status', '') is distinct from coalesce(new.data ->> 'status', '')
     or coalesce(old.data ->> 'collected', '') is distinct from coalesce(new.data ->> 'collected', '')
     or coalesce(old.data ->> 'wait', '') is distinct from coalesce(new.data ->> 'wait', '') then
    begin
      perform net.http_post(
        url := 'https://uzrkewizkqdnqpovwune.supabase.co/functions/v1/t57-takeway',
        body := jsonb_build_object('a', 'tkt', 'id', new.id),
        headers := '{"Content-Type": "application/json"}'::jsonb,
        timeout_milliseconds := 10000);
    exception when others then null;   -- never stop the till saving
    end;
  end if;
  return new;
end $$;
revoke all on function public.t57_tkt_push() from public, anon, authenticated;
drop trigger if exists t57_tkt_push on public.t57_docs;
create trigger t57_tkt_push after update on public.t57_docs
  for each row when (new.coll = 'tickets' and new.data ->> 'web' = 'true') execute function public.t57_tkt_push();

-- Staff sent an offer to app users from the till (⭐ Manager → App manager): send it once to every app.
create or replace function public.t57_out_push() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    perform net.http_post(
      url := 'https://uzrkewizkqdnqpovwune.supabase.co/functions/v1/t57-takeway',
      body := jsonb_build_object('a', 'out', 'id', new.id),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 10000);
  exception when others then null;
  end;
  return new;
end $$;
revoke all on function public.t57_out_push() from public, anon, authenticated;
drop trigger if exists t57_out_push on public.t57_docs;
create trigger t57_out_push after insert on public.t57_docs
  for each row when (new.coll = 'pushout') execute function public.t57_out_push();

-- "Request a change" from the till's App manager: email it to the developer (once; see appRequestMail).
create or replace function public.t57_req_mail() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    perform net.http_post(
      url := 'https://uzrkewizkqdnqpovwune.supabase.co/functions/v1/t57-takeway',
      body := jsonb_build_object('a', 'req', 'id', new.id),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 10000);
  exception when others then null;
  end;
  return new;
end $$;
revoke all on function public.t57_req_mail() from public, anon, authenticated;
drop trigger if exists t57_req_mail on public.t57_docs;
create trigger t57_req_mail after insert on public.t57_docs
  for each row when (new.coll = 'appreq') execute function public.t57_req_mail();

-- ---------- 💌 offers sign-ups (Dec 2026) ----------
-- The optional, never pre-ticked box on the website's booking and takeaway forms: "Yes please, email me discount codes and
-- special offers from Trattoria 57." When it's ticked the website calls this AFTER the booking or order has gone through, so
-- a problem here can never stop a booking. Kept in coll "offers", one record per email address. Only signed-in tablets can
-- read it (⭐ Manager → Offers sign-ups). The website can add an address but can't read the list or see who is on it.
-- UK rules (PECR and UK GDPR) ask us to be able to show who agreed, when and to what, so each record keeps: when they first
-- and last ticked the box, on which form, and the wording they saw. If the wording on the website changes, change it here too.
-- Somebody taken off on the till stays as "off" (so we know not to email them) until they tick the box again themselves.
create or replace function public.t57_offers_join(r jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  em text; nm text; src text; k text; ms bigint := (extract(epoch from now()) * 1000)::bigint;
  words constant text := 'Yes please, email me discount codes and special offers from Trattoria 57. You can unsubscribe at any time.';
begin
  if r is null or jsonb_typeof(r) <> 'object' or length(r::text) > 600 then return false; end if;
  em := lower(btrim(coalesce(r ->> 'email', '')));
  nm := left(btrim(coalesce(r ->> 'name', '')), 60);
  src := case r ->> 'src' when 'booking' then 'booking' when 'enquiry' then 'enquiry' when 'takeaway' then 'takeaway' else '' end;
  if src = '' or length(em) > 80 or em !~ '^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$' then return false; end if;
  -- stop floods: 60 sign-ups an hour in total
  if (select count(*) from t57_docs where coll = 'offers' and updated_at > now() - interval '1 hour') >= 60 then return false; end if;
  k := md5(em);
  insert into t57_docs (coll, id, data, updated_at) values ('offers', k,
    jsonb_build_object('email', em, 'name', nm, 'src', src, 'words', words, 'first', ms, 'at', ms, 'off', false), now())
  on conflict (coll, id) do update set updated_at = now(),
    data = t57_docs.data || jsonb_build_object('src', excluded.data -> 'src', 'words', excluded.data -> 'words', 'at', excluded.data -> 'at', 'off', false)
      || case when nm <> '' then jsonb_build_object('name', nm) else '{}'::jsonb end;
  return true;
end $$;
revoke all on function public.t57_offers_join(jsonb) from public;
grant execute on function public.t57_offers_join(jsonb) to anon, authenticated;
