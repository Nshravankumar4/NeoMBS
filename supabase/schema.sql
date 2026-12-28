-- Run this complete script in Supabase SQL Editor.
create extension if not exists pgcrypto;
create table if not exists public.attendance_swipes (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 swipe_type text not null check (swipe_type in ('G_IN','G_OUT','3_IN','3_OUT')),
 swipe_timestamp timestamptz not null,
 swipe_source text not null default 'AUTOMATIC' check (swipe_source in ('AUTOMATIC','MANUAL')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists attendance_swipes_user_time_idx on public.attendance_swipes(user_id,swipe_timestamp);
create table if not exists public.attendance_audit_logs (
 id bigint generated always as identity primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 swipe_id uuid,
 action text not null check(action in ('INSERT','UPDATE','DELETE')),
 old_value jsonb,
 new_value jsonb,
 changed_at timestamptz not null default now()
);
create index if not exists attendance_audit_user_time_idx on public.attendance_audit_logs(user_id,changed_at desc);
alter table public.attendance_swipes enable row level security;
alter table public.attendance_audit_logs enable row level security;
drop policy if exists "Users manage own swipes" on public.attendance_swipes;
create policy "Users manage own swipes" on public.attendance_swipes for all to authenticated using (auth.uid()=user_id) with check(auth.uid()=user_id);
drop policy if exists "Users read own audit" on public.attendance_audit_logs;
create policy "Users read own audit" on public.attendance_audit_logs for select to authenticated using(auth.uid()=user_id);
create or replace function public.validate_attendance_swipe() returns trigger language plpgsql security definer set search_path=public as $$
declare r record; office_open boolean:=false; floor_open boolean:=false; current_day date:=null; row_day date;
begin
 if auth.uid() is null or auth.uid()<>new.user_id then raise exception 'Not authorized for this attendance record'; end if;
 perform 1 from auth.users where id=new.user_id for update;
 for r in
  select swipe_type,swipe_timestamp from (
   select swipe_type,swipe_timestamp from public.attendance_swipes where user_id=new.user_id and id<>new.id
   union all select new.swipe_type,new.swipe_timestamp
  ) q
  order by swipe_timestamp, case swipe_type when 'G_IN' then 0 when '3_OUT' then 1 when '3_IN' then 2 when 'G_OUT' then 3 else 4 end
 loop
  row_day:=(r.swipe_timestamp at time zone 'Asia/Kolkata')::date;
  if current_day is distinct from row_day then
   -- Preserve valid overnight exits; a fresh G IN on a later IST date
   -- abandons the previous unclosed session and starts a clean day.
   if current_day is not null and r.swipe_type='G_IN' then
    office_open:=false; floor_open:=false;
   end if;
   current_day:=row_day;
  end if;
  if r.swipe_type='G_IN' and (
   (r.swipe_timestamp at time zone 'Asia/Kolkata')::time < time '01:00'
   or (r.swipe_timestamp at time zone 'Asia/Kolkata')::time >= time '23:00'
  ) then
   raise exception 'G IN is allowed only from 01:00 AM (inclusive) until 11:00 PM (exclusive) India Standard Time';
  end if;
  case r.swipe_type
   when 'G_IN' then if office_open then raise exception 'G IN rejected: already inside office'; end if; office_open:=true;
   when 'G_OUT' then if not office_open then raise exception 'G OUT rejected: G IN first'; end if; if floor_open then raise exception 'G OUT rejected: record 3 OUT first'; end if; office_open:=false;
   when '3_IN' then if not office_open then raise exception '3 IN rejected: enter office first'; end if; if floor_open then raise exception '3 IN rejected: already on third floor'; end if; floor_open:=true;
   when '3_OUT' then if not floor_open then raise exception '3 OUT rejected: no active 3 IN'; end if; floor_open:=false;
  end case;
 end loop;
 new.updated_at:=now(); return new;
end $$;
drop trigger if exists validate_attendance_swipe on public.attendance_swipes;
create trigger validate_attendance_swipe before insert or update on public.attendance_swipes for each row execute function public.validate_attendance_swipe();
create or replace function public.log_attendance_change() returns trigger language plpgsql security definer set search_path=public as $$
begin
 if tg_op='INSERT' then insert into public.attendance_audit_logs(user_id,swipe_id,action,new_value) values(new.user_id,new.id,'INSERT',to_jsonb(new));return new;
 elsif tg_op='UPDATE' then insert into public.attendance_audit_logs(user_id,swipe_id,action,old_value,new_value) values(new.user_id,new.id,'UPDATE',to_jsonb(old),to_jsonb(new));return new;
 else insert into public.attendance_audit_logs(user_id,swipe_id,action,old_value) values(old.user_id,old.id,'DELETE',to_jsonb(old));return old;end if;
end $$;
drop trigger if exists attendance_audit_trigger on public.attendance_swipes;
create trigger attendance_audit_trigger after insert or update or delete on public.attendance_swipes for each row execute function public.log_attendance_change();
