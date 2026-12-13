-- ملخص أسبوعي للمدير على الهاتف (كل أحد 07:20 بتوقيت غرينتش).
-- يقرأ البيانات فقط، ويضيف سطراً واحداً إلى طابور الإشعارات rh_push_queue. لا يعدّل أي سجل.

create or replace function public.rh_num(t text) returns numeric
language sql immutable as $f$
  select case when t ~ '^\s*-?[0-9]+(\.[0-9]+)?\s*$' then t::numeric else 0 end
$f$;

create or replace function public.rh_weekly_digest() returns void
language plpgsql security definer set search_path=public as $f$
declare
  t date := (now() at time zone 'utc')::date;
  a date := t - 7; b date := t - 1;
  cur text; n int; sales numeric; prev numeric; gp numeric; col numeric; ex numeric; due numeric; dep int; ret int;
  body text;
begin
  if not exists(select 1 from public.rh_push_subs) then return; end if;
  select coalesce(nullif(data->>'currency',''),'') into cur from public.rh_docs where coll='settings' and id='main' and not deleted;
  select count(*), coalesce(sum(rh_num(data->>'price')),0), coalesce(sum(rh_num(data->>'price')-rh_num(data->>'cost')),0)
    into n, sales, gp from public.rh_docs
   where coll='bookings' and not deleted and coalesce(data->>'status','')<>'cancelled' and data->>'date' between a::text and b::text;
  select coalesce(sum(rh_num(data->>'price')),0) into prev from public.rh_docs
   where coll='bookings' and not deleted and coalesce(data->>'status','')<>'cancelled' and data->>'date' between (a-7)::text and (b-7)::text;
  select coalesce(sum(rh_num(data->>'amount')),0) into col from public.rh_docs
   where coll='txns' and not deleted and data->>'kind'='in' and coalesce(data->>'toCash','true')<>'false' and data->>'date' between a::text and b::text;
  select coalesce(sum(rh_num(data->>'amount')),0) into ex from public.rh_docs
   where coll='txns' and not deleted and data->>'kind'='out' and coalesce(data->>'supplierId','')='' and coalesce(data->>'customerId','')=''
     and data->>'date' between a::text and b::text;
  -- المتبقي على حجوزات الأسبوع = السعر − (المقبوض على الحجز − المردود منه)
  select coalesce(sum(greatest(0, rh_num(bk.data->>'price') - coalesce((
      select sum(case when x.data->>'kind'='in' then rh_num(x.data->>'amount') else -rh_num(x.data->>'amount') end)
        from public.rh_docs x where x.coll='txns' and not x.deleted and x.data->>'bookingId' = bk.id
         and (x.data->>'kind'='in' or (x.data->>'kind'='out' and coalesce(x.data->>'customerId','')<>''))),0))),0)
    into due from public.rh_docs bk
   where bk.coll='bookings' and not bk.deleted and coalesce(bk.data->>'status','')<>'cancelled' and bk.data->>'date' between a::text and b::text
     and coalesce(bk.data->>'buyerAgencyId','')='';
  select count(*) filter (where not r), count(*) filter (where r) into dep, ret from (
    select x.r from public.rh_docs d
      cross join lateral (values (d.data->>'travelDate', false), (d.data->>'returnDate', true)) x(dt, r)
     where d.coll='bookings' and not d.deleted and coalesce(d.data->>'status','')<>'cancelled' and x.dt between t::text and (t+6)::text
    union all
    select x.r from public.rh_docs k
      cross join lateral (values (k.data->>'travelDate', false), (k.data->>'returnDate', true)) x(dt, r)
     where k.coll='tickets' and not k.deleted and coalesce(k.data->>'refund','false')<>'true' and x.dt between t::text and (t+6)::text
       and not exists (select 1 from public.rh_docs bb where bb.coll='bookings' and not bb.deleted and bb.id = k.data->>'bookingId' and bb.data->>'tkId' = k.id)
  ) q;
  body := 'من ' || to_char(a,'DD/MM') || ' إلى ' || to_char(b,'DD/MM')
    || E'\nالمبيعات: ' || to_char(sales,'FM999,999,999,990') || ' ' || cur || ' (' || n || ' حجز)'
    || case when prev > 0 then ' ' || case when sales >= prev then '▲ ' else '▼ ' end || abs(round((sales-prev)/prev*100)) || '% عن الأسبوع السابق' else '' end
    || E'\nربح الحجوزات: ' || to_char(gp,'FM999,999,999,990') || ' ' || cur
    || E'\nالمقبوضات: ' || to_char(col,'FM999,999,999,990') || ' ' || cur
    || E'\nالمصاريف: ' || to_char(ex,'FM999,999,999,990') || ' ' || cur
    || E'\nمتبقٍ على حجوزات الأسبوع: ' || to_char(due,'FM999,999,999,990') || ' ' || cur
    || E'\nرحلات الأيام السبعة القادمة: ذهاب ' || dep || '، عودة ' || ret;
  insert into public.rh_push_queue(actor,coll,op,label) values ('system','weekly','ملخص الأسبوع',body);
end $f$;

revoke execute on function public.rh_weekly_digest() from public, anon, authenticated;

select cron.schedule('rihlati-weekly-digest', '20 7 * * 0', 'select public.rh_weekly_digest()');
