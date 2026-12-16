-- Require platform approval before any account can create a restaurant website.
create table public.restaurant_applications (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  business_name text not null check (length(trim(business_name)) between 2 and 100),
  business_type text not null check (length(trim(business_type)) between 2 and 80),
  city text not null check (length(trim(city)) between 2 and 100),
  address text not null check (length(trim(address)) between 5 and 250),
  phone text not null check (length(trim(phone)) between 5 and 30),
  evidence_url text,
  proof_notes text not null check (length(trim(proof_notes)) between 10 and 1000),
  status text not null default 'pending' check (status in ('pending','approved','rejected','used')),
  review_note text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint restaurant_applications_evidence_https check (evidence_url is null or evidence_url ~* '^https://')
);
create index restaurant_applications_owner_created_idx on public.restaurant_applications(owner_user_id, created_at desc);
create index restaurant_applications_pending_idx on public.restaurant_applications(created_at) where status = 'pending';
create unique index restaurant_applications_one_open_per_owner on public.restaurant_applications(owner_user_id) where status in ('pending','approved');

alter table public.restaurant_applications enable row level security;
create policy "owners view their own restaurant applications" on public.restaurant_applications
  for select to authenticated using (owner_user_id = (select auth.uid()));
revoke all on public.restaurant_applications from public, anon, authenticated;
grant select on public.restaurant_applications to authenticated, service_role;

-- A browser client cannot bypass the approval workflow with a direct REST insert.
drop policy if exists "owners create restaurants" on public.restaurants;
revoke insert on public.restaurants from authenticated;

create or replace function public.submit_restaurant_application(
  p_business_name text, p_business_type text, p_city text, p_address text,
  p_phone text, p_evidence_url text, p_proof_notes text
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_user_id uuid := auth.uid(); v_id uuid;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_business_name is null or length(trim(p_business_name)) not between 2 and 100 then raise exception 'اسم المطعم غير صالح'; end if;
  if p_business_type is null or length(trim(p_business_type)) not between 2 and 80 then raise exception 'نوع النشاط غير صالح'; end if;
  if p_city is null or length(trim(p_city)) not between 2 and 100 then raise exception 'المدينة غير صالحة'; end if;
  if p_address is null or length(trim(p_address)) not between 5 and 250 then raise exception 'العنوان غير مكتمل'; end if;
  if p_phone is null or length(trim(p_phone)) not between 5 and 30 or length(regexp_replace(p_phone,'[^0-9]','','g')) not between 5 and 20 or p_phone !~ '^[+0-9(). -]+
  if p_evidence_url is not null and (length(p_evidence_url) > 2048 or p_evidence_url !~* '^https://') then raise exception 'رابط الإثبات يجب أن يبدأ بـ HTTPS'; end if;
  if p_proof_notes is null or length(trim(p_proof_notes)) not between 10 and 1000 then raise exception 'اكتب تفاصيل تساعد الإدارة على التحقق من ملكيتك أو إدارتك للمطعم'; end if;
  if exists (select 1 from public.restaurant_applications a where a.owner_user_id=v_user_id and a.status in ('pending','approved')) then
    raise exception 'لديك طلب قيد المراجعة أو تمت الموافقة عليه بالفعل';
  end if;
  insert into public.restaurant_applications(owner_user_id,business_name,business_type,city,address,phone,evidence_url,proof_notes)
  values (v_user_id,trim(p_business_name),trim(p_business_type),trim(p_city),trim(p_address),trim(p_phone),nullif(trim(coalesce(p_evidence_url,'')),''),trim(p_proof_notes))
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.submit_restaurant_application(text,text,text,text,text,text,text) from public, anon;
grant execute on function public.submit_restaurant_application(text,text,text,text,text,text,text) to authenticated;

-- The approved application is locked, tenant creation and approval consumption are atomic.
create or replace function public.create_restaurant_from_approved_application(
  p_name text,p_slug text,p_description text,p_currency text,p_brand_primary text,p_brand_accent text,
  p_locale text,p_phone text,p_whatsapp text,p_address text
)
returns public.restaurants language plpgsql security definer set search_path = ''
as $$
declare v_user_id uuid := auth.uid(); v_application public.restaurant_applications; v_restaurant public.restaurants;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  select * into v_application from public.restaurant_applications a
  where a.owner_user_id=v_user_id and a.status='approved'
  order by a.reviewed_at desc nulls last,a.created_at desc limit 1 for update;
  if not found then raise exception 'يجب تقديم طلب إثبات نشاط مطعم والحصول على موافقة الإدارة أولاً'; end if;
  if p_name is null or length(trim(p_name)) not between 2 and 100 then raise exception 'اسم المطعم غير صالح'; end if;
  if p_description is null or length(p_description) > 1000 then raise exception 'وصف المطعم طويل أكثر من اللازم'; end if;
  if p_phone is not null and (length(p_phone) > 30 or length(regexp_replace(p_phone,'[^0-9]','','g')) not between 5 and 20 or p_phone !~ '^[+0-9(). -]+
  if p_slug is null or length(p_slug) not between 3 and 60 or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then raise exception 'رابط المطعم غير صالح'; end if;
  if p_slug in ('admin','api','auth','dashboard','login','signup','www','support','help') then raise exception 'رابط المطعم محجوز'; end if;
  if p_currency not in ('IQD','USD','SAR','AED','KWD','EUR') then raise exception 'عملة المطعم غير مدعومة'; end if;
  if p_brand_primary !~ '^#[0-9A-Fa-f]{6}$' or p_brand_accent !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'ألوان الهوية غير صالحة'; end if;
  if p_locale not in ('ar','en') then raise exception 'لغة المطعم غير مدعومة'; end if;
  insert into public.restaurants(owner_user_id,name,slug,description,template,currency,locale,brand_primary,brand_accent,phone,whatsapp,address,status)
  values (v_user_id,trim(p_name),p_slug,coalesce(p_description,''),'signature',p_currency,p_locale,p_brand_primary,p_brand_accent,
    nullif(trim(coalesce(p_phone,'')),''),nullif(trim(coalesce(p_whatsapp,'')),''),nullif(trim(coalesce(p_address,'')),''),'draft')
  returning * into v_restaurant;
  update public.restaurant_applications set status='used',used_at=now(),updated_at=now() where id=v_application.id;
  return v_restaurant;
end;
$$;
revoke all on function public.create_restaurant_from_approved_application(text,text,text,text,text,text,text,text,text,text) from public, anon;
grant execute on function public.create_restaurant_from_approved_application(text,text,text,text,text,text,text,text,text,text) to authenticated;

create or replace function public.platform_admin_review_restaurant_application(
  p_application_id uuid,p_action text,p_actor_user_id uuid,p_review_note text default null
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_application public.restaurant_applications; v_next text;
begin
  if p_action not in ('approve','reject') then raise exception 'Unsupported application review action'; end if;
  if not exists(select 1 from private.platform_admins pa where pa.user_id=p_actor_user_id) then
    raise exception 'Platform administrator access required';
  end if;
  select * into v_application from public.restaurant_applications a where a.id=p_application_id for update;
  if not found then raise exception 'Application not found'; end if;
  if v_application.status <> 'pending' then raise exception 'Only pending applications can be reviewed'; end if;
  v_next := case when p_action='approve' then 'approved' else 'rejected' end;
  update public.restaurant_applications set status=v_next,review_note=nullif(trim(coalesce(p_review_note,'')),''),
    reviewed_by=p_actor_user_id,reviewed_at=now(),updated_at=now() where id=p_application_id;
  return jsonb_build_object('ok',true,'status',v_next,'application_id',p_application_id);
end;
$$;
revoke all on function public.platform_admin_review_restaurant_application(uuid,text,uuid,text) from public, anon, authenticated;
grant execute on function public.platform_admin_review_restaurant_application(uuid,text,uuid,text) to service_role;
 then raise exception 'رقم الهاتف غير صالح'; end if;
  if p_evidence_url is not null and (length(p_evidence_url) > 2048 or p_evidence_url !~* '^https://') then raise exception 'رابط الإثبات يجب أن يبدأ بـ HTTPS'; end if;
  if p_proof_notes is null or length(trim(p_proof_notes)) not between 10 and 1000 then raise exception 'اكتب تفاصيل تساعد الإدارة على التحقق من ملكيتك أو إدارتك للمطعم'; end if;
  if exists (select 1 from public.restaurant_applications a where a.owner_user_id=v_user_id and a.status in ('pending','approved')) then
    raise exception 'لديك طلب قيد المراجعة أو تمت الموافقة عليه بالفعل';
  end if;
  insert into public.restaurant_applications(owner_user_id,business_name,business_type,city,address,phone,evidence_url,proof_notes)
  values (v_user_id,trim(p_business_name),trim(p_business_type),trim(p_city),trim(p_address),trim(p_phone),nullif(trim(coalesce(p_evidence_url,'')),''),trim(p_proof_notes))
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.submit_restaurant_application(text,text,text,text,text,text,text) from public, anon;
grant execute on function public.submit_restaurant_application(text,text,text,text,text,text,text) to authenticated;

-- The approved application is locked, tenant creation and approval consumption are atomic.
create or replace function public.create_restaurant_from_approved_application(
  p_name text,p_slug text,p_description text,p_currency text,p_brand_primary text,p_brand_accent text,
  p_locale text,p_phone text,p_whatsapp text,p_address text
)
returns public.restaurants language plpgsql security definer set search_path = ''
as $$
declare v_user_id uuid := auth.uid(); v_application public.restaurant_applications; v_restaurant public.restaurants;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  select * into v_application from public.restaurant_applications a
  where a.owner_user_id=v_user_id and a.status='approved'
  order by a.reviewed_at desc nulls last,a.created_at desc limit 1 for update;
  if not found then raise exception 'يجب تقديم طلب إثبات نشاط مطعم والحصول على موافقة الإدارة أولاً'; end if;
  if p_name is null or length(trim(p_name)) not between 2 and 100 then raise exception 'اسم المطعم غير صالح'; end if;
  if p_slug is null or length(p_slug) not between 3 and 60 or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then raise exception 'رابط المطعم غير صالح'; end if;
  if p_slug in ('admin','api','auth','dashboard','login','signup','www','support','help') then raise exception 'رابط المطعم محجوز'; end if;
  if p_currency not in ('IQD','USD','SAR','AED','KWD','EUR') then raise exception 'عملة المطعم غير مدعومة'; end if;
  if p_brand_primary !~ '^#[0-9A-Fa-f]{6}$' or p_brand_accent !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'ألوان الهوية غير صالحة'; end if;
  if p_locale not in ('ar','en') then raise exception 'لغة المطعم غير مدعومة'; end if;
  insert into public.restaurants(owner_user_id,name,slug,description,template,currency,locale,brand_primary,brand_accent,phone,whatsapp,address,status)
  values (v_user_id,trim(p_name),p_slug,coalesce(p_description,''),'signature',p_currency,p_locale,p_brand_primary,p_brand_accent,
    nullif(trim(coalesce(p_phone,'')),''),nullif(trim(coalesce(p_whatsapp,'')),''),nullif(trim(coalesce(p_address,'')),''),'draft')
  returning * into v_restaurant;
  update public.restaurant_applications set status='used',used_at=now(),updated_at=now() where id=v_application.id;
  return v_restaurant;
end;
$$;
revoke all on function public.create_restaurant_from_approved_application(text,text,text,text,text,text,text,text,text,text) from public, anon;
grant execute on function public.create_restaurant_from_approved_application(text,text,text,text,text,text,text,text,text,text) to authenticated;

create or replace function public.platform_admin_review_restaurant_application(
  p_application_id uuid,p_action text,p_actor_user_id uuid,p_review_note text default null
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_application public.restaurant_applications; v_next text;
begin
  if p_action not in ('approve','reject') then raise exception 'Unsupported application review action'; end if;
  if not exists(select 1 from private.platform_admins pa where pa.user_id=p_actor_user_id) then
    raise exception 'Platform administrator access required';
  end if;
  select * into v_application from public.restaurant_applications a where a.id=p_application_id for update;
  if not found then raise exception 'Application not found'; end if;
  if v_application.status <> 'pending' then raise exception 'Only pending applications can be reviewed'; end if;
  v_next := case when p_action='approve' then 'approved' else 'rejected' end;
  update public.restaurant_applications set status=v_next,review_note=nullif(trim(coalesce(p_review_note,'')),''),
    reviewed_by=p_actor_user_id,reviewed_at=now(),updated_at=now() where id=p_application_id;
  return jsonb_build_object('ok',true,'status',v_next,'application_id',p_application_id);
end;
$$;
revoke all on function public.platform_admin_review_restaurant_application(uuid,text,uuid,text) from public, anon, authenticated;
grant execute on function public.platform_admin_review_restaurant_application(uuid,text,uuid,text) to service_role;
) then raise exception 'رقم الهاتف غير صالح'; end if;
  if p_whatsapp is not null and (length(p_whatsapp) > 30 or length(regexp_replace(p_whatsapp,'[^0-9]','','g')) not between 8 and 15 or p_whatsapp !~ '^[+0-9(). -]+
  if p_slug is null or length(p_slug) not between 3 and 60 or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then raise exception 'رابط المطعم غير صالح'; end if;
  if p_slug in ('admin','api','auth','dashboard','login','signup','www','support','help') then raise exception 'رابط المطعم محجوز'; end if;
  if p_currency not in ('IQD','USD','SAR','AED','KWD','EUR') then raise exception 'عملة المطعم غير مدعومة'; end if;
  if p_brand_primary !~ '^#[0-9A-Fa-f]{6}$' or p_brand_accent !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'ألوان الهوية غير صالحة'; end if;
  if p_locale not in ('ar','en') then raise exception 'لغة المطعم غير مدعومة'; end if;
  insert into public.restaurants(owner_user_id,name,slug,description,template,currency,locale,brand_primary,brand_accent,phone,whatsapp,address,status)
  values (v_user_id,trim(p_name),p_slug,coalesce(p_description,''),'signature',p_currency,p_locale,p_brand_primary,p_brand_accent,
    nullif(trim(coalesce(p_phone,'')),''),nullif(trim(coalesce(p_whatsapp,'')),''),nullif(trim(coalesce(p_address,'')),''),'draft')
  returning * into v_restaurant;
  update public.restaurant_applications set status='used',used_at=now(),updated_at=now() where id=v_application.id;
  return v_restaurant;
end;
$$;
revoke all on function public.create_restaurant_from_approved_application(text,text,text,text,text,text,text,text,text,text) from public, anon;
grant execute on function public.create_restaurant_from_approved_application(text,text,text,text,text,text,text,text,text,text) to authenticated;

create or replace function public.platform_admin_review_restaurant_application(
  p_application_id uuid,p_action text,p_actor_user_id uuid,p_review_note text default null
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_application public.restaurant_applications; v_next text;
begin
  if p_action not in ('approve','reject') then raise exception 'Unsupported application review action'; end if;
  if not exists(select 1 from private.platform_admins pa where pa.user_id=p_actor_user_id) then
    raise exception 'Platform administrator access required';
  end if;
  select * into v_application from public.restaurant_applications a where a.id=p_application_id for update;
  if not found then raise exception 'Application not found'; end if;
  if v_application.status <> 'pending' then raise exception 'Only pending applications can be reviewed'; end if;
  v_next := case when p_action='approve' then 'approved' else 'rejected' end;
  update public.restaurant_applications set status=v_next,review_note=nullif(trim(coalesce(p_review_note,'')),''),
    reviewed_by=p_actor_user_id,reviewed_at=now(),updated_at=now() where id=p_application_id;
  return jsonb_build_object('ok',true,'status',v_next,'application_id',p_application_id);
end;
$$;
revoke all on function public.platform_admin_review_restaurant_application(uuid,text,uuid,text) from public, anon, authenticated;
grant execute on function public.platform_admin_review_restaurant_application(uuid,text,uuid,text) to service_role;
 then raise exception 'رقم الهاتف غير صالح'; end if;
  if p_evidence_url is not null and (length(p_evidence_url) > 2048 or p_evidence_url !~* '^https://') then raise exception 'رابط الإثبات يجب أن يبدأ بـ HTTPS'; end if;
  if p_proof_notes is null or length(trim(p_proof_notes)) not between 10 and 1000 then raise exception 'اكتب تفاصيل تساعد الإدارة على التحقق من ملكيتك أو إدارتك للمطعم'; end if;
  if exists (select 1 from public.restaurant_applications a where a.owner_user_id=v_user_id and a.status in ('pending','approved')) then
    raise exception 'لديك طلب قيد المراجعة أو تمت الموافقة عليه بالفعل';
  end if;
  insert into public.restaurant_applications(owner_user_id,business_name,business_type,city,address,phone,evidence_url,proof_notes)
  values (v_user_id,trim(p_business_name),trim(p_business_type),trim(p_city),trim(p_address),trim(p_phone),nullif(trim(coalesce(p_evidence_url,'')),''),trim(p_proof_notes))
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.submit_restaurant_application(text,text,text,text,text,text,text) from public, anon;
grant execute on function public.submit_restaurant_application(text,text,text,text,text,text,text) to authenticated;

-- The approved application is locked, tenant creation and approval consumption are atomic.
create or replace function public.create_restaurant_from_approved_application(
  p_name text,p_slug text,p_description text,p_currency text,p_brand_primary text,p_brand_accent text,
  p_locale text,p_phone text,p_whatsapp text,p_address text
)
returns public.restaurants language plpgsql security definer set search_path = ''
as $$
declare v_user_id uuid := auth.uid(); v_application public.restaurant_applications; v_restaurant public.restaurants;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  select * into v_application from public.restaurant_applications a
  where a.owner_user_id=v_user_id and a.status='approved'
  order by a.reviewed_at desc nulls last,a.created_at desc limit 1 for update;
  if not found then raise exception 'يجب تقديم طلب إثبات نشاط مطعم والحصول على موافقة الإدارة أولاً'; end if;
  if p_name is null or length(trim(p_name)) not between 2 and 100 then raise exception 'اسم المطعم غير صالح'; end if;
  if p_slug is null or length(p_slug) not between 3 and 60 or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then raise exception 'رابط المطعم غير صالح'; end if;
  if p_slug in ('admin','api','auth','dashboard','login','signup','www','support','help') then raise exception 'رابط المطعم محجوز'; end if;
  if p_currency not in ('IQD','USD','SAR','AED','KWD','EUR') then raise exception 'عملة المطعم غير مدعومة'; end if;
  if p_brand_primary !~ '^#[0-9A-Fa-f]{6}$' or p_brand_accent !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'ألوان الهوية غير صالحة'; end if;
  if p_locale not in ('ar','en') then raise exception 'لغة المطعم غير مدعومة'; end if;
  insert into public.restaurants(owner_user_id,name,slug,description,template,currency,locale,brand_primary,brand_accent,phone,whatsapp,address,status)
  values (v_user_id,trim(p_name),p_slug,coalesce(p_description,''),'signature',p_currency,p_locale,p_brand_primary,p_brand_accent,
    nullif(trim(coalesce(p_phone,'')),''),nullif(trim(coalesce(p_whatsapp,'')),''),nullif(trim(coalesce(p_address,'')),''),'draft')
  returning * into v_restaurant;
  update public.restaurant_applications set status='used',used_at=now(),updated_at=now() where id=v_application.id;
  return v_restaurant;
end;
$$;
revoke all on function public.create_restaurant_from_approved_application(text,text,text,text,text,text,text,text,text,text) from public, anon;
grant execute on function public.create_restaurant_from_approved_application(text,text,text,text,text,text,text,text,text,text) to authenticated;

create or replace function public.platform_admin_review_restaurant_application(
  p_application_id uuid,p_action text,p_actor_user_id uuid,p_review_note text default null
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_application public.restaurant_applications; v_next text;
begin
  if p_action not in ('approve','reject') then raise exception 'Unsupported application review action'; end if;
  if not exists(select 1 from private.platform_admins pa where pa.user_id=p_actor_user_id) then
    raise exception 'Platform administrator access required';
  end if;
  select * into v_application from public.restaurant_applications a where a.id=p_application_id for update;
  if not found then raise exception 'Application not found'; end if;
  if v_application.status <> 'pending' then raise exception 'Only pending applications can be reviewed'; end if;
  v_next := case when p_action='approve' then 'approved' else 'rejected' end;
  update public.restaurant_applications set status=v_next,review_note=nullif(trim(coalesce(p_review_note,'')),''),
    reviewed_by=p_actor_user_id,reviewed_at=now(),updated_at=now() where id=p_application_id;
  return jsonb_build_object('ok',true,'status',v_next,'application_id',p_application_id);
end;
$$;
revoke all on function public.platform_admin_review_restaurant_application(uuid,text,uuid,text) from public, anon, authenticated;
grant execute on function public.platform_admin_review_restaurant_application(uuid,text,uuid,text) to service_role;
) then raise exception 'رقم واتساب غير صالح'; end if;
  if p_address is not null and length(p_address) > 250 then raise exception 'عنوان المطعم طويل أكثر من اللازم'; end if;
  if p_slug is null or length(p_slug) not between 3 and 60 or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then raise exception 'رابط المطعم غير صالح'; end if;
  if p_slug in ('admin','api','auth','dashboard','login','signup','www','support','help') then raise exception 'رابط المطعم محجوز'; end if;
  if p_currency not in ('IQD','USD','SAR','AED','KWD','EUR') then raise exception 'عملة المطعم غير مدعومة'; end if;
  if p_brand_primary !~ '^#[0-9A-Fa-f]{6}$' or p_brand_accent !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'ألوان الهوية غير صالحة'; end if;
  if p_locale not in ('ar','en') then raise exception 'لغة المطعم غير مدعومة'; end if;
  insert into public.restaurants(owner_user_id,name,slug,description,template,currency,locale,brand_primary,brand_accent,phone,whatsapp,address,status)
  values (v_user_id,trim(p_name),p_slug,coalesce(p_description,''),'signature',p_currency,p_locale,p_brand_primary,p_brand_accent,
    nullif(trim(coalesce(p_phone,'')),''),nullif(trim(coalesce(p_whatsapp,'')),''),nullif(trim(coalesce(p_address,'')),''),'draft')
  returning * into v_restaurant;
  update public.restaurant_applications set status='used',used_at=now(),updated_at=now() where id=v_application.id;
  return v_restaurant;
end;
$$;
revoke all on function public.create_restaurant_from_approved_application(text,text,text,text,text,text,text,text,text,text) from public, anon;
grant execute on function public.create_restaurant_from_approved_application(text,text,text,text,text,text,text,text,text,text) to authenticated;

create or replace function public.platform_admin_review_restaurant_application(
  p_application_id uuid,p_action text,p_actor_user_id uuid,p_review_note text default null
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_application public.restaurant_applications; v_next text;
begin
  if p_action not in ('approve','reject') then raise exception 'Unsupported application review action'; end if;
  if not exists(select 1 from private.platform_admins pa where pa.user_id=p_actor_user_id) then
    raise exception 'Platform administrator access required';
  end if;
  select * into v_application from public.restaurant_applications a where a.id=p_application_id for update;
  if not found then raise exception 'Application not found'; end if;
  if v_application.status <> 'pending' then raise exception 'Only pending applications can be reviewed'; end if;
  v_next := case when p_action='approve' then 'approved' else 'rejected' end;
  update public.restaurant_applications set status=v_next,review_note=nullif(trim(coalesce(p_review_note,'')),''),
    reviewed_by=p_actor_user_id,reviewed_at=now(),updated_at=now() where id=p_application_id;
  return jsonb_build_object('ok',true,'status',v_next,'application_id',p_application_id);
end;
$$;
revoke all on function public.platform_admin_review_restaurant_application(uuid,text,uuid,text) from public, anon, authenticated;
grant execute on function public.platform_admin_review_restaurant_application(uuid,text,uuid,text) to service_role;
 then raise exception 'رقم الهاتف غير صالح'; end if;
  if p_evidence_url is not null and (length(p_evidence_url) > 2048 or p_evidence_url !~* '^https://') then raise exception 'رابط الإثبات يجب أن يبدأ بـ HTTPS'; end if;
  if p_proof_notes is null or length(trim(p_proof_notes)) not between 10 and 1000 then raise exception 'اكتب تفاصيل تساعد الإدارة على التحقق من ملكيتك أو إدارتك للمطعم'; end if;
  if exists (select 1 from public.restaurant_applications a where a.owner_user_id=v_user_id and a.status in ('pending','approved')) then
    raise exception 'لديك طلب قيد المراجعة أو تمت الموافقة عليه بالفعل';
  end if;
  insert into public.restaurant_applications(owner_user_id,business_name,business_type,city,address,phone,evidence_url,proof_notes)
  values (v_user_id,trim(p_business_name),trim(p_business_type),trim(p_city),trim(p_address),trim(p_phone),nullif(trim(coalesce(p_evidence_url,'')),''),trim(p_proof_notes))
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.submit_restaurant_application(text,text,text,text,text,text,text) from public, anon;
grant execute on function public.submit_restaurant_application(text,text,text,text,text,text,text) to authenticated;

-- The approved application is locked, tenant creation and approval consumption are atomic.
create or replace function public.create_restaurant_from_approved_application(
  p_name text,p_slug text,p_description text,p_currency text,p_brand_primary text,p_brand_accent text,
  p_locale text,p_phone text,p_whatsapp text,p_address text
)
returns public.restaurants language plpgsql security definer set search_path = ''
as $$
declare v_user_id uuid := auth.uid(); v_application public.restaurant_applications; v_restaurant public.restaurants;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  select * into v_application from public.restaurant_applications a
  where a.owner_user_id=v_user_id and a.status='approved'
  order by a.reviewed_at desc nulls last,a.created_at desc limit 1 for update;
  if not found then raise exception 'يجب تقديم طلب إثبات نشاط مطعم والحصول على موافقة الإدارة أولاً'; end if;
  if p_name is null or length(trim(p_name)) not between 2 and 100 then raise exception 'اسم المطعم غير صالح'; end if;
  if p_slug is null or length(p_slug) not between 3 and 60 or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then raise exception 'رابط المطعم غير صالح'; end if;
  if p_slug in ('admin','api','auth','dashboard','login','signup','www','support','help') then raise exception 'رابط المطعم محجوز'; end if;
  if p_currency not in ('IQD','USD','SAR','AED','KWD','EUR') then raise exception 'عملة المطعم غير مدعومة'; end if;
  if p_brand_primary !~ '^#[0-9A-Fa-f]{6}$' or p_brand_accent !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'ألوان الهوية غير صالحة'; end if;
  if p_locale not in ('ar','en') then raise exception 'لغة المطعم غير مدعومة'; end if;
  insert into public.restaurants(owner_user_id,name,slug,description,template,currency,locale,brand_primary,brand_accent,phone,whatsapp,address,status)
  values (v_user_id,trim(p_name),p_slug,coalesce(p_description,''),'signature',p_currency,p_locale,p_brand_primary,p_brand_accent,
    nullif(trim(coalesce(p_phone,'')),''),nullif(trim(coalesce(p_whatsapp,'')),''),nullif(trim(coalesce(p_address,'')),''),'draft')
  returning * into v_restaurant;
  update public.restaurant_applications set status='used',used_at=now(),updated_at=now() where id=v_application.id;
  return v_restaurant;
end;
$$;
revoke all on function public.create_restaurant_from_approved_application(text,text,text,text,text,text,text,text,text,text) from public, anon;
grant execute on function public.create_restaurant_from_approved_application(text,text,text,text,text,text,text,text,text,text) to authenticated;

create or replace function public.platform_admin_review_restaurant_application(
  p_application_id uuid,p_action text,p_actor_user_id uuid,p_review_note text default null
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_application public.restaurant_applications; v_next text;
begin
  if p_action not in ('approve','reject') then raise exception 'Unsupported application review action'; end if;
  if not exists(select 1 from private.platform_admins pa where pa.user_id=p_actor_user_id) then
    raise exception 'Platform administrator access required';
  end if;
  select * into v_application from public.restaurant_applications a where a.id=p_application_id for update;
  if not found then raise exception 'Application not found'; end if;
  if v_application.status <> 'pending' then raise exception 'Only pending applications can be reviewed'; end if;
  v_next := case when p_action='approve' then 'approved' else 'rejected' end;
  update public.restaurant_applications set status=v_next,review_note=nullif(trim(coalesce(p_review_note,'')),''),
    reviewed_by=p_actor_user_id,reviewed_at=now(),updated_at=now() where id=p_application_id;
  return jsonb_build_object('ok',true,'status',v_next,'application_id',p_application_id);
end;
$$;
revoke all on function public.platform_admin_review_restaurant_application(uuid,text,uuid,text) from public, anon, authenticated;
grant execute on function public.platform_admin_review_restaurant_application(uuid,text,uuid,text) to service_role;
