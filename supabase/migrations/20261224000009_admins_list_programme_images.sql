-- Storage only deletes files the caller can see, so admins need read access to remove old photos.
create policy "admins list programme images" on storage.objects
  for select to authenticated using (bucket_id = 'programme-images' and (select public.is_admin()));
