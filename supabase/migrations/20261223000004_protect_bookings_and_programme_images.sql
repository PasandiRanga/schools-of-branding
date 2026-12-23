-- Never lose payment records by deleting a programme: block the delete instead (cancel it).
alter table public.bookings drop constraint bookings_programme_id_fkey;
alter table public.bookings add constraint bookings_programme_id_fkey
  foreign key (programme_id) references public.programmes(id) on delete restrict;

-- Public cover images for programmes; only admins can write.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('programme-images', 'programme-images', true, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy "admins upload programme images" on storage.objects
  for insert to authenticated with check (bucket_id = 'programme-images' and (select public.is_admin()));
create policy "admins update programme images" on storage.objects
  for update to authenticated using (bucket_id = 'programme-images' and (select public.is_admin()));
create policy "admins delete programme images" on storage.objects
  for delete to authenticated using (bucket_id = 'programme-images' and (select public.is_admin()));
