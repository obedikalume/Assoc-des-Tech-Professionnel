-- À exécuter dans le SQL Editor Supabase avec un rôle autorisé à créer dans public.
do $$
begin
  if not has_schema_privilege(current_user, 'public', 'CREATE') then
    raise exception 'Le rôle SQL actif ne peut pas créer dans public. Sélectionnez postgres dans le SQL Editor Supabase, puis relancez ce fichier.';
  end if;
end;
$$;

create extension if not exists pg_cron;

create table if not exists public.app_records (
  collection_name text not null,
  record_id text not null,
  data jsonb not null default '{}'::jsonb,
  version bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (collection_name, record_id),
  check (jsonb_typeof(data) = 'object')
);

create index if not exists app_records_collection_created_idx
  on public.app_records (collection_name, created_at desc);
create index if not exists app_records_collection_updated_idx
  on public.app_records (collection_name, updated_at desc);

update public.app_records
set data = data - array['price', 'currency', 'unit']::text[],
    version = version + 1
where collection_name = 'services'
  and data ?| array['price', 'currency', 'unit'];

create or replace function public.set_app_record_timestamps()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := coalesce(nullif(new.data->>'createdAt', '')::timestamptz, now());
  end if;
  new.updated_at := coalesce(nullif(new.data->>'updatedAt', '')::timestamptz, now());
  return new;
end;
$$;

drop trigger if exists app_records_set_timestamps on public.app_records;
create trigger app_records_set_timestamps
before insert or update on public.app_records
for each row execute function public.set_app_record_timestamps();

create or replace function public.has_app_role(required_roles text[])
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.app_records profile
    where profile.collection_name = 'userProfiles'
      and profile.record_id = auth.uid()::text
      and profile.data->>'active' = 'true'
      and profile.data->>'email' = auth.jwt()->>'email'
      and profile.data->>'role' = any(required_roles)
      and coalesce(auth.jwt()->'app_metadata'->>'mustChangePassword', 'false') <> 'true'
  );
$$;

create or replace function public.current_employee_id()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select profile.data->>'employeeId'
  from public.app_records profile
  where profile.collection_name = 'userProfiles'
    and profile.record_id = auth.uid()::text
    and profile.data->>'active' = 'true'
    and profile.data->>'email' = auth.jwt()->>'email'
  limit 1;
$$;

create or replace function public.changed_app_record_keys(before_data jsonb, after_data jsonb)
returns text[]
language sql
immutable
set search_path = public, pg_temp
as $$
  select coalesce(array_agg(keys.key), array[]::text[])
  from jsonb_object_keys(coalesce(before_data, '{}'::jsonb) || coalesce(after_data, '{}'::jsonb)) as keys(key)
  where before_data->keys.key is distinct from after_data->keys.key;
$$;

create or replace function public.can_read_app_record(record_collection text, record_id text, record_data jsonb)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when record_collection = 'userProfiles' then
      public.has_app_role(array['admin'])
      or (auth.uid() is not null and record_id = auth.uid()::text)
    when record_collection in ('categories', 'services', 'serviceImages', 'heroSlides') then true
    when record_collection = 'products' then
      record_data->>'active' = 'true'
      or public.has_app_role(array['admin', 'manager', 'secretary'])
    when record_collection = 'news' then
      public.has_app_role(array['admin'])
      or (
        record_data->>'published' = 'true'
        and coalesce((record_data->>'archived')::boolean, false) = false
        and coalesce(
          nullif(record_data->>'expiresAt', '')::timestamptz,
          nullif(record_data->>'createdAt', '')::timestamptz + interval '24 hours',
          'infinity'::timestamptz
        ) > now()
      )
    when record_collection in ('clients', 'quotes', 'employees', 'suppliers', 'projects', 'tasks', 'expenses') then false
    when record_collection in ('purchases', 'supplierPayments') then
      public.has_app_role(array['admin', 'manager'])
    when record_collection in ('sales', 'invoices', 'payments', 'debts', 'debtPayments') then
      public.has_app_role(array['admin', 'manager', 'secretary'])
    when record_collection in ('inventory', 'movements') then
      public.has_app_role(array['admin', 'manager', 'secretary'])
    when record_collection = 'activityLogs' then
      public.has_app_role(array['admin', 'manager', 'secretary'])
    else false
  end;
$$;

create or replace function public.valid_shop_sale(sale_data jsonb)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when sale_data is null
      or sale_data->>'saleType' is null
      or sale_data->>'saleType' not in ('retail', 'wholesale')
      or sale_data->>'currency' is null then false
    when jsonb_typeof(sale_data->'lines') is distinct from 'array' then false
    when jsonb_array_length(sale_data->'lines') = 0 then false
    else not exists (
      select 1
      from jsonb_array_elements(sale_data->'lines') as sale_line(value)
      left join public.app_records product
        on product.collection_name = 'products'
        and product.record_id = sale_line.value->>'productId'
      where product.record_id is null
        or product.data->>'active' is distinct from 'true'
        or product.data->>'currency' is distinct from sale_data->>'currency'
        or sale_line.value->>'unitPrice' is null
        or sale_line.value->>'quantity' is null
        or (sale_line.value->>'quantity')::numeric <= 0
        or (sale_line.value->>'unitPrice')::numeric < 0
        or case
          when sale_data->>'saleType' = 'wholesale'
            then nullif(product.data->>'wholesalePrice', '')::numeric
          else coalesce(
            nullif(product.data->>'retailPrice', '')::numeric,
            nullif(product.data->>'price', '')::numeric
          )
        end is null
        or (sale_line.value->>'unitPrice')::numeric is distinct from case
          when sale_data->>'saleType' = 'wholesale'
            then nullif(product.data->>'wholesalePrice', '')::numeric
          else coalesce(
            nullif(product.data->>'retailPrice', '')::numeric,
            nullif(product.data->>'price', '')::numeric
          )
        end
        or nullif(sale_data->>'total', '')::numeric is distinct from (
          select round(sum(
            (line.value->>'quantity')::numeric * (line.value->>'unitPrice')::numeric
          ), 2)
          from jsonb_array_elements(sale_data->'lines') as line(value)
        )
    )
  end;
$$;
revoke all on function public.valid_shop_sale(jsonb) from public, anon, authenticated;

create or replace function public.can_insert_app_record(record_collection text, record_id text, record_data jsonb)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when record_collection = 'userProfiles' then
      (
        auth.uid() is not null
        and record_id = auth.uid()::text
        and record_data->>'email' = auth.jwt()->>'email'
        and record_data->>'active' = 'true'
        and record_data->>'role' = 'admin'
        and not exists (
          select 1
          from public.app_records
          where collection_name = 'userProfiles'
        )
      )
      or public.has_app_role(array['admin'])
    when record_collection in ('clients', 'quotes', 'employees', 'suppliers', 'projects', 'tasks', 'expenses') then false
    when record_collection in ('purchases', 'supplierPayments') then
      public.has_app_role(array['admin', 'manager'])
    when record_collection = 'sales' then
      public.has_app_role(array['admin', 'manager', 'secretary'])
      and public.valid_shop_sale(record_data)
    when record_collection in ('invoices', 'payments', 'debts', 'debtPayments') then
      public.has_app_role(array['admin', 'manager', 'secretary'])
    when record_collection = 'activityLogs' then
      record_data->>'actorUid' = auth.uid()::text
      and public.has_app_role(array['admin', 'manager', 'secretary'])
    when record_collection = 'categories' then public.has_app_role(array['admin'])
    when record_collection = 'services' then public.has_app_role(array['admin'])
    when record_collection = 'products' then public.has_app_role(array['admin'])
    when record_collection = 'inventory' then public.has_app_role(array['admin', 'manager', 'secretary'])
    when record_collection = 'movements' then public.has_app_role(array['admin', 'manager', 'secretary'])
    when record_collection in ('serviceImages', 'news') then public.has_app_role(array['admin'])
    -- Count visible built-ins and custom images together against the six-slide limit.
    when record_collection = 'heroSlides' then
      public.has_app_role(array['admin'])
      and (
        record_id in ('default-hero', 'default-hero-1', 'default-hero-2', 'default-hero-3')
        or (
          4 - (
            select count(*)
            from public.app_records
            where collection_name = 'heroSlides'
              and app_records.record_id in ('default-hero', 'default-hero-1', 'default-hero-2', 'default-hero-3')
              and app_records.data->>'deleted' = 'true'
          ) + (
            select count(*)
            from public.app_records
            where collection_name = 'heroSlides'
              and app_records.record_id not in ('default-hero', 'default-hero-1', 'default-hero-2', 'default-hero-3')
              and nullif(app_records.data->>'imageUrl', '') is not null
              and app_records.data->>'deleted' is distinct from 'true'
          ) < 6
        )
      )
    else false
  end;
$$;

create or replace function public.can_update_app_record(
  record_collection text,
  record_id text,
  before_data jsonb,
  after_data jsonb
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when record_collection = 'userProfiles' then
      public.has_app_role(array['admin'])
      or (
        auth.uid() is not null
        and record_id = auth.uid()::text
        and before_data->>'email' = auth.jwt()->>'email'
        and before_data->>'active' = 'true'
        and before_data->>'role' = any(array['admin', 'manager', 'secretary'])
        and after_data->>'email' is not distinct from before_data->>'email'
        and after_data->>'active' is not distinct from before_data->>'active'
        and after_data->>'role' is not distinct from before_data->>'role'
        and coalesce(auth.jwt()->'app_metadata'->>'mustChangePassword', 'false') <> 'true'
        and public.changed_app_record_keys(before_data, after_data)
          <@ array['name', 'phone', 'profilePhotoPath', 'lastLoginAt']
      )
    when record_collection in ('clients', 'quotes', 'employees', 'suppliers', 'projects', 'tasks', 'expenses') then false
    when record_collection in ('purchases', 'supplierPayments') then
      public.has_app_role(array['admin', 'manager'])
    when record_collection = 'sales' then
      public.has_app_role(array['admin', 'manager', 'secretary'])
      and public.valid_shop_sale(after_data)
    when record_collection in ('invoices', 'payments', 'debts', 'debtPayments') then
      public.has_app_role(array['admin', 'manager', 'secretary'])
    when record_collection = 'categories' then public.has_app_role(array['admin'])
    when record_collection = 'services' then public.has_app_role(array['admin'])
    when record_collection = 'products' then public.has_app_role(array['admin'])
    when record_collection = 'inventory' then public.has_app_role(array['admin', 'manager', 'secretary'])
    when record_collection in ('serviceImages', 'news', 'heroSlides') then public.has_app_role(array['admin'])
    else false
  end;
$$;

create or replace function public.can_delete_app_record(record_collection text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select record_collection in ('categories', 'services', 'serviceImages', 'news', 'heroSlides')
    and public.has_app_role(array['admin']);
$$;

create or replace function public.archive_expired_news()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  archived_count integer;
begin
  update public.app_records
  set data = data || jsonb_build_object(
        'published', false,
        'archived', true,
        'archivedAt', now()
      ),
      version = version + 1
  where collection_name = 'news'
    and data->>'published' = 'true'
    and coalesce((data->>'archived')::boolean, false) = false
    and coalesce(
      nullif(data->>'expiresAt', '')::timestamptz,
      nullif(data->>'createdAt', '')::timestamptz + interval '24 hours',
      'infinity'::timestamptz
    ) <= now();

  get diagnostics archived_count = row_count;
  return archived_count;
end;
$$;

revoke all on function public.archive_expired_news() from public, anon, authenticated;

do $$
declare
  scheduled_job record;
begin
  for scheduled_job in
    select jobid from cron.job where jobname = 'atp-archive-expired-news'
  loop
    perform cron.unschedule(scheduled_job.jobid);
  end loop;

  perform cron.schedule(
    'atp-archive-expired-news',
    '* * * * *',
    'select public.archive_expired_news();'
  );
end;
$$;

alter table public.app_records enable row level security;
drop policy if exists app_records_read on public.app_records;
create policy app_records_read on public.app_records
for select to anon, authenticated
using (public.can_read_app_record(collection_name, record_id, data));

revoke all on public.app_records from anon, authenticated;
grant select on public.app_records to anon, authenticated;

create or replace function public.commit_records(p_changes jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  change jsonb;
  record_collection text;
  target_record_id text;
  action_name text;
  change_data jsonb;
  old_data jsonb;
  next_data jsonb;
  current_version bigint;
  expected_version bigint;
  row_exists boolean;
  check_version boolean;
  merge_data boolean;
begin
  if auth.uid() is null or jsonb_typeof(p_changes) <> 'array' then
    raise exception 'Authentification requise ou format de transaction invalide.';
  end if;

  for change in select value from jsonb_array_elements(p_changes)
  loop
    record_collection := change->>'collection_name';
    target_record_id := change->>'record_id';
    action_name := change->>'action';
    change_data := coalesce(change->'data', '{}'::jsonb);
    check_version := coalesce((change->>'check_version')::boolean, false);
    merge_data := coalesce((change->>'merge')::boolean, false);

    if record_collection is null or target_record_id is null or target_record_id = ''
      or action_name not in ('set', 'update', 'delete')
      or jsonb_typeof(change_data) <> 'object' then
      raise exception 'Opération de base de données invalide.';
    end if;

    select data, version
      into old_data, current_version
      from public.app_records
      where collection_name = record_collection and app_records.record_id = target_record_id
      for update;
    row_exists := found;

    if check_version then
      if change->'expected_version' = 'null'::jsonb then
        if row_exists then raise exception 'Conflit de modification : rechargez puis réessayez.'; end if;
      else
        expected_version := (change->>'expected_version')::bigint;
        if not row_exists or current_version <> expected_version then
          raise exception 'Conflit de modification : rechargez puis réessayez.';
        end if;
      end if;
    end if;

    if action_name = 'delete' then
      if not row_exists or not public.can_delete_app_record(record_collection) then
        raise exception 'Suppression refusée.';
      end if;
      delete from public.app_records
        where collection_name = record_collection and app_records.record_id = target_record_id;
    else
      if action_name = 'update' and not row_exists then
        raise exception 'Enregistrement introuvable.';
      end if;
      if row_exists then
        next_data := case when merge_data then old_data || change_data else change_data end;
        if not public.can_update_app_record(record_collection, target_record_id, old_data, next_data) then
          raise exception 'Modification non autorisée.';
        end if;
        update public.app_records
          set data = next_data, version = current_version + 1
          where collection_name = record_collection and app_records.record_id = target_record_id;
      else
        next_data := change_data;
        if not public.can_insert_app_record(record_collection, target_record_id, next_data) then
          raise exception 'Création non autorisée pour la collection %.', record_collection;
        end if;
        insert into public.app_records(collection_name, record_id, data)
          values (record_collection, target_record_id, next_data);
      end if;
    end if;
  end loop;
end;
$$;

revoke all on function public.commit_records(jsonb) from public, anon;
grant execute on function public.commit_records(jsonb) to authenticated;

insert into storage.buckets (id, name, public)
values ('atp-public', 'atp-public', true)
on conflict (id) do update set public = excluded.public;

drop policy if exists atp_public_images_read on storage.objects;
create policy atp_public_images_read on storage.objects
for select to public
using (bucket_id = 'atp-public');

drop policy if exists atp_public_images_insert on storage.objects;
create policy atp_public_images_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'atp-public'
  and public.has_app_role(array['admin'])
);

drop policy if exists atp_public_images_update on storage.objects;
create policy atp_public_images_update on storage.objects
for update to authenticated
using (
  bucket_id = 'atp-public'
  and public.has_app_role(array['admin'])
)
with check (
  bucket_id = 'atp-public'
  and public.has_app_role(array['admin'])
);

drop policy if exists atp_public_images_delete on storage.objects;
create policy atp_public_images_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'atp-public'
  and public.has_app_role(array['admin'])
);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('atp-profiles', 'atp-profiles', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists atp_profile_images_read on storage.objects;
create policy atp_profile_images_read on storage.objects
for select to authenticated
using (
  bucket_id = 'atp-profiles'
  and (
    (name like auth.uid()::text || '/%' and public.has_app_role(array['admin', 'manager', 'secretary']))
    or public.has_app_role(array['admin'])
  )
);

drop policy if exists atp_profile_images_insert on storage.objects;
create policy atp_profile_images_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'atp-profiles'
  and name like auth.uid()::text || '/%'
  and public.has_app_role(array['admin', 'manager', 'secretary'])
);

drop policy if exists atp_profile_images_update on storage.objects;
create policy atp_profile_images_update on storage.objects
for update to authenticated
using (
  bucket_id = 'atp-profiles'
  and name like auth.uid()::text || '/%'
  and public.has_app_role(array['admin', 'manager', 'secretary'])
)
with check (
  bucket_id = 'atp-profiles'
  and name like auth.uid()::text || '/%'
  and public.has_app_role(array['admin', 'manager', 'secretary'])
);

drop policy if exists atp_profile_images_delete on storage.objects;
create policy atp_profile_images_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'atp-profiles'
  and name like auth.uid()::text || '/%'
  and public.has_app_role(array['admin', 'manager', 'secretary'])
);

grant execute on function public.has_app_role(text[]) to anon, authenticated;
grant execute on function public.current_employee_id() to anon, authenticated;
grant execute on function public.can_read_app_record(text, text, jsonb) to anon, authenticated;

create table if not exists public.public_visitors (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 100),
  phone text not null,
  phone_normalized text not null unique,
  created_at timestamptz not null default now()
);

alter table public.public_visitors enable row level security;
drop policy if exists public_visitors_admin_read on public.public_visitors;
create policy public_visitors_admin_read on public.public_visitors
for select to authenticated
using (public.has_app_role(array['admin']));

revoke all on public.public_visitors from anon, authenticated;
grant select on public.public_visitors to authenticated;

create or replace function public.register_public_visitor(p_name text, p_phone text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  visitor_name text := btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]]', '', 'g'));
  visitor_phone text := btrim(coalesce(p_phone, ''));
  normalized_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
begin
  if char_length(visitor_name) < 2 or char_length(visitor_name) > 100 then
    raise exception 'Le nom complet doit contenir entre 2 et 100 caractères.';
  end if;
  if char_length(normalized_phone) < 8 or char_length(normalized_phone) > 15 then
    raise exception 'Saisissez un numéro de téléphone valide.';
  end if;
  if visitor_phone !~ '^[+0-9().[:space:]-]+$' then
    raise exception 'Le numéro contient des caractères non autorisés.';
  end if;

  insert into public.public_visitors (name, phone, phone_normalized)
  values (visitor_name, visitor_phone, normalized_phone)
  on conflict (phone_normalized) do nothing;
end;
$$;

revoke all on function public.register_public_visitor(text, text) from public;
grant execute on function public.register_public_visitor(text, text) to anon, authenticated;
