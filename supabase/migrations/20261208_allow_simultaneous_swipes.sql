-- Run this migration once in Supabase SQL Editor for existing deployments.
-- Keep same-timestamp G IN + 3 IN and 3 OUT + G OUT valid.
create or replace function public.validate_attendance_swipe() returns trigger
language plpgsql security definer set search_path=public as $$
declare
 r record;
 office_open boolean:=false;
 floor_open boolean:=false;
begin
 if auth.uid() is null or auth.uid()<>new.user_id then
  raise exception 'Not authorized for this attendance record';
 end if;
 perform 1 from auth.users where id=new.user_id for update;
 for r in
  select swipe_type,swipe_timestamp from (
   select swipe_type,swipe_timestamp from public.attendance_swipes where user_id=new.user_id and id<>new.id
   union all select new.swipe_type,new.swipe_timestamp
  ) q
  order by swipe_timestamp,
   case swipe_type when 'G_IN' then 0 when '3_OUT' then 1 when '3_IN' then 2 when 'G_OUT' then 3 else 4 end
 loop
  if r.swipe_type='G_IN' and (
   (r.swipe_timestamp at time zone 'Asia/Kolkata')::time < time '01:00'
   or (r.swipe_timestamp at time zone 'Asia/Kolkata')::time >= time '23:00'
  ) then
   raise exception 'G IN is allowed only from 01:00 AM (inclusive) until 11:00 PM (exclusive) India Standard Time';
  end if;
  case r.swipe_type
   when 'G_IN' then
    if office_open then raise exception 'G IN rejected: already inside office'; end if;
    office_open:=true;
   when 'G_OUT' then
    if not office_open then raise exception 'G OUT rejected: G IN first'; end if;
    if floor_open then raise exception 'G OUT rejected: record 3 OUT first'; end if;
    office_open:=false;
   when '3_IN' then
    if not office_open then raise exception '3 IN rejected: enter office first'; end if;
    if floor_open then raise exception '3 IN rejected: already on third floor'; end if;
    floor_open:=true;
   when '3_OUT' then
    if not floor_open then raise exception '3 OUT rejected: no active 3 IN'; end if;
    floor_open:=false;
  end case;
 end loop;
 new.updated_at:=now();
 return new;
end $$;
