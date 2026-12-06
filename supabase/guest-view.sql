-- Trattoria 57: what a customer's phone (table QR menu) may see of the floor plan. Safe to run more than once.
-- GitHub runs this on Supabase by itself whenever it changes on main (.github/workflows/deploy-web-bookings.yml).
-- Same as the t57_guest in lockdown.sql (keep the two the same), but without customers' names, phone numbers and emails:
-- website bookings brought those onto the floor plan, and the QR menu page never needs them.

create or replace function public.t57_guest(ns text, d text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare p text := case when ns = 'train' then 'train_' else '' end; plan jsonb;
begin
  select data into plan from t57_docs where coll = p || 'plan23' and id = d;
  if plan is not null then
    -- no names, phone numbers or emails: bookings ("bookings", "b:<table>", "q:<id>") keep only what the menu page needs,
    -- and finished ones ("done", "d:...") are left out
    plan := coalesce((
      select jsonb_object_agg(k, case when (k like 'b:%' or k like 'q:%') and jsonb_typeof(v) = 'object'
        then jsonb_strip_nulls(jsonb_build_object('status', v -> 'status', 'walkin', v -> 'walkin', 'time', v -> 'time', 'size', v -> 'size', 'table', v -> 'table', 'id', v -> 'id'))
        else v end)
      from jsonb_each(plan) as e(k, v) where k <> 'done' and k not like 'd:%'), '{}'::jsonb)
      || jsonb_build_object('bookings', coalesce((
      select jsonb_object_agg(k, jsonb_build_object('status', v -> 'status', 'walkin', v -> 'walkin', 'time', v -> 'time', 'size', v -> 'size'))
      from jsonb_each(case when jsonb_typeof(plan -> 'bookings') = 'object' then plan -> 'bookings' else '{}'::jsonb end) as e(k, v)), '{}'::jsonb));
  end if;
  return jsonb_build_object(
    'plan', plan,
    'tickets', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'data', data - 'pname' - 'pphone' - 'payNote'))
                         from t57_docs where coll = p || 'tickets' and data ->> 'date' = d), '[]'::jsonb),
    'calls', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'data', data)) from t57_docs
                       where coll = p || 'calls' and updated_at > now() - interval '4 hours'), '[]'::jsonb),
    'stock', (select data from t57_docs where coll = p || 'stock' and id = 'main'),
    'menu',  (select data from t57_docs where coll = 'settings' and id = 'menu'),
    'main',  (select data - 'ownerEmail' from t57_docs where coll = 'settings' and id = 'main'),
    'live',  (select data from t57_docs where coll = 'settings' and id = 'live'));
end $$;

grant execute on function public.t57_guest(text, text) to anon, authenticated;

select 'Guest view ready ✓' as result;
