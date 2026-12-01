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
