-- Profiles are only created by the sign-up trigger. Nobody can insert one (or pick a role) from the website.
revoke insert on public.profiles from anon, authenticated;
