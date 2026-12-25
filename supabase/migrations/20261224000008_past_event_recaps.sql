-- Past events: admins add a write-up and photos after a programme has been held.
-- Readable by everyone through the existing "programmes: public read published" policy;
-- only admins can write programmes.
alter table public.programmes
  add column if not exists recap text,
  add column if not exists gallery text[] not null default '{}';

alter table public.programmes
  add constraint programmes_recap_length check (recap is null or char_length(recap) <= 10000),
  add constraint programmes_gallery_size check (cardinality(gallery) <= 40);
