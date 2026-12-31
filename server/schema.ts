/** Each entry runs once, in order. Only ever add to the end of this list. */
export const MIGRATIONS: string[][] = [
  [
    `create table users (
      id uuid primary key default gen_random_uuid(),
      email text not null unique check (email = lower(email)),
      name text not null,
      password_hash text not null,
      role text not null check (role in ('admin', 'staff')),
      created_at timestamptz not null default now()
    )`,
    `create table sessions (
      token_hash text primary key,
      user_id uuid not null references users (id) on delete cascade,
      expires_at timestamptz not null
    )`,
    `create index sessions_user_idx on sessions (user_id)`,
    `create table attempts (key text not null, at timestamptz not null default now())`,
    `create index attempts_key_idx on attempts (key, at)`,
    `create table images (
      id uuid primary key default gen_random_uuid(),
      data bytea not null,
      created_at timestamptz not null default now()
    )`,
    `create table events (
      id uuid primary key default gen_random_uuid(),
      title text not null,
      status text not null default 'draft' check (status in ('draft', 'live', 'cancelled')),
      starts_at timestamptz,
      ends_at timestamptz,
      category text,
      online boolean not null default false,
      location text,
      description text,
      agenda text,
      pass_note text,
      age_limit int,
      price numeric(10,2) not null default 0 check (price >= 0),
      capacity int check (capacity > 0),
      image_id uuid references images (id) on delete set null,
      guest_seq int not null default 0,
      created_by uuid references users (id) on delete set null,
      created_at timestamptz not null default now()
    )`,
    `create table event_staff (
      event_id uuid not null references events (id) on delete cascade,
      user_id uuid not null references users (id) on delete cascade,
      primary key (event_id, user_id)
    )`,
    `create index event_staff_user_idx on event_staff (user_id)`,
    `create table invites (
      id uuid primary key default gen_random_uuid(),
      kind text not null check (kind in ('admin', 'staff', 'reset')),
      email text not null,
      event_id uuid references events (id) on delete cascade,
      token_hash text not null unique,
      expires_at timestamptz not null,
      created_at timestamptz not null default now()
    )`,
    `create table guests (
      id uuid primary key default gen_random_uuid(),
      event_id uuid not null references events (id) on delete restrict,
      number int not null,
      code text not null unique,
      name text not null check (char_length(btrim(name)) between 1 and 120),
      email text,
      phone text,
      notes text,
      price numeric(10,2) not null default 0 check (price >= 0),
      pay_rev int not null default 0,
      source text not null default 'added' check (source in ('added', 'import', 'walkin')),
      checked_in_at timestamptz,
      checked_in_by uuid references users (id) on delete set null,
      pass_status text not null default 'none' check (pass_status in ('none', 'sent', 'failed')),
      pass_sent_at timestamptz,
      removed_at timestamptz,
      created_at timestamptz not null default now(),
      unique (event_id, number)
    )`,
    `create table payments (
      id uuid primary key default gen_random_uuid(),
      guest_id uuid not null references guests (id) on delete cascade,
      amount numeric(10,2) not null check (amount > 0),
      method text not null check (method in ('cash', 'bank_transfer', 'card', 'other')),
      taken_by uuid references users (id) on delete set null,
      at timestamptz not null default now()
    )`,
    `create index payments_guest_idx on payments (guest_id)`,
    `create table messages (
      id uuid primary key default gen_random_uuid(),
      name text not null, email text not null, phone text, message text not null,
      done boolean not null default false,
      created_at timestamptz not null default now()
    )`,
  ],
  [`alter table events add column if not exists map_url text`],
  [
    // A programme is a course: what is taught. An event is one date and place where it is held.
    `create table programmes (
      id uuid primary key default gen_random_uuid(),
      title text not null,
      live boolean not null default true,
      position int not null default 0,
      summary text,
      details text,
      content text,
      outcomes text,
      level text,
      duration text,
      format text,
      icon text,
      image_id uuid references images (id) on delete set null,
      image_url text,
      created_at timestamptz not null default now()
    )`,
    // The programmes the home page used to have built in, so admins start with something to edit.
    `insert into programmes (id, position, title, summary, details, outcomes, level, format, icon, image_url) values
      ('50b00000-0000-4000-8000-000000000001', 0, 'Brand Strategy', 'Position, name and shape a brand that people remember: purpose, voice, identity and the story that holds it together.', 'Position, name and shape a brand that people remember. We cover purpose, voice, identity and the story that holds everything together.', E'A clear brand purpose & positioning\nYour brand voice and personality\nA simple visual identity direction\nA one-page brand story to build on', 'Beginner friendly', 'Online & in-person', 'Sparkles', 'https://images.unsplash.com/photo-1558655146-9f40138edfeb?auto=format&fit=crop&w=800&q=70'),
      ('50b00000-0000-4000-8000-000000000002', 1, 'Marketing Foundations', 'Understand your audience, build campaigns that convert, and learn the practical marketing playbook every founder needs.', 'Understand your audience, build campaigns that convert and learn the practical marketing playbook every founder needs from day one.', E'Know and map your ideal customer\nA simple, repeatable campaign plan\nChannels that fit your budget\nMetrics that actually matter', 'Beginner friendly', 'Online & in-person', 'Megaphone', 'https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=800&q=70'),
      ('50b00000-0000-4000-8000-000000000003', 2, 'Content Creation', 'Plan, write and produce content that earns attention: photography, copy, video and the systems to stay consistent.', 'Plan, write and produce content that earns attention: photography, copy, video and the systems that keep you consistent.', E'A content plan you can keep up with\nWriting and shooting fundamentals\nEditing on tools you already own\nA month of content, ready to post', 'All levels', 'Online & in-person', 'PenTool', 'https://images.unsplash.com/photo-1611162617474-5b21e879e113?auto=format&fit=crop&w=800&q=70'),
      ('50b00000-0000-4000-8000-000000000004', 3, 'Social Media Handling', 'Grow and manage real communities across platforms, from calendars and analytics to engagement that actually sticks.', 'Grow and manage real communities across platforms: calendars, analytics and engagement that actually sticks.', E'A platform-by-platform strategy\nA posting calendar & workflow\nCommunity management basics\nReading analytics with confidence', 'All levels', 'Online & in-person', 'Share2', 'https://images.unsplash.com/photo-1611926653458-09294b3142bf?auto=format&fit=crop&w=800&q=70'),
      ('50b00000-0000-4000-8000-000000000005', 4, 'Packaging Design', 'Turn a product into a shelf-stopping experience: materials, structure and design that sells before a word is read.', 'Turn a product into a shelf-stopping experience: materials, structure and design that sells before a word is read.', E'Packaging that fits your brand\nMaterials & structure basics\nWorking with printers & suppliers\nA packaging concept to test', 'Intermediate', 'In-person', 'Package', 'https://images.unsplash.com/photo-1607082348824-0a96f2a4b9da?auto=format&fit=crop&w=800&q=70'),
      ('50b00000-0000-4000-8000-000000000006', 5, 'Launch Your Business', 'Bring it all together in a guided programme that takes your idea from concept to a brand ready to meet its market.', 'Bring it all together in a guided programme that takes your idea from concept to a brand ready to meet its market.', E'A complete brand toolkit\nA go-to-market plan\nLaunch content ready to ship\nMentor feedback at every step', 'Capstone', 'Online & in-person', 'Rocket', 'https://images.unsplash.com/photo-1556761175-b413da4baf72?auto=format&fit=crop&w=800&q=70')
      on conflict (id) do nothing`,
    `alter table events add column if not exists programme_id uuid references programmes (id) on delete set null`,
  ],
  [
    // One main admin, the only person who can remove accounts: the first admin made on /setup.
    `alter table users add column if not exists owner boolean not null default false`,
    `create unique index if not exists users_one_owner on users (owner) where owner`,
    `update users set owner = true where not exists (select 1 from users where owner)
       and id = (select id from users where role = 'admin' order by created_at, id limit 1)`,
  ],
  [
    // A 'member' looks after the guests of every event. 'staff' stays door staff: only the events in event_staff.
    `alter table users drop constraint if exists users_role_check, add constraint users_role_check check (role in ('admin', 'member', 'staff'))`,
    `alter table invites drop constraint if exists invites_kind_check, add constraint invites_kind_check check (kind in ('admin', 'member', 'staff', 'reset'))`,
  ],
  [
    // Who registered each guest and who checked them in. The names stay even if the account is removed later.
    `alter table guests add column if not exists added_by uuid references users (id) on delete set null,
       add column if not exists added_by_name text, add column if not exists checked_in_by_name text`,
    `update guests g set checked_in_by_name = u.name from users u where u.id = g.checked_in_by and g.checked_in_by_name is null`,
    // A walk in was added by whoever checked them in at that same moment. For older guests it was never saved.
    `update guests set added_by = checked_in_by, added_by_name = checked_in_by_name
       where source = 'walkin' and checked_in_at = created_at and added_by is null and added_by_name is null`,
  ],
  [
    // A payment entered while adding a guest was saved at the very same moment, by the person who added them.
    `update guests g set added_by = u.id, added_by_name = u.name from payments p join users u on u.id = p.taken_by
       where p.guest_id = g.id and p.at = g.created_at and g.added_by is null and g.added_by_name is null`,
  ],
  [
    // Deleting an event takes its guests and their payments with it, all in one step. The server asks first (see /events/:id/delete).
    `alter table guests drop constraint if exists guests_event_id_fkey,
       add constraint guests_event_id_fkey foreign key (event_id) references events (id) on delete cascade`,
  ],
  [
    // Answers emailed from the Messages page. The sender's name stays even if their account is removed later.
    `create table message_replies (
      id uuid primary key default gen_random_uuid(),
      message_id uuid not null references messages (id) on delete cascade,
      body text not null,
      sent_by uuid references users (id) on delete set null,
      sent_by_name text not null,
      at timestamptz not null default now()
    )`,
    `create index message_replies_idx on message_replies (message_id, at)`,
  ],
  [
    // What customers write back, read from the business inbox. reply_key is the secret part of a conversation's reply address.
    `alter table messages add column if not exists reply_key text not null default left(replace(gen_random_uuid()::text, '-', ''), 20)`,
    `alter table message_replies add column if not exists inbound boolean not null default false, add column if not exists mail_id text,
       add column if not exists from_email text`,
    `create unique index if not exists message_replies_mail_idx on message_replies (message_id, mail_id)`,
  ],
  [
    // People the team calls before an event. Once someone is on the guest list too, their name, contacts and remark are kept only
    // on the guest (see CALL in app.ts), so the two lists can never say different things.
    `create table calls (
      id uuid primary key default gen_random_uuid(),
      event_id uuid not null references events (id) on delete cascade,
      guest_id uuid unique references guests (id) on delete set null,
      name text not null, phone text, email text, remark text,
      interest text check (interest in ('yes', 'no')),
      in_group boolean not null default false,
      last_call date,
      added_by uuid references users (id) on delete set null,
      added_by_name text not null,
      created_at timestamptz not null default now()
    )`,
    `create index calls_event_idx on calls (event_id)`,
  ],
  [
    // Each event can have its own call list fields (see callfields.ts). Empty means the usual ones.
    `alter table events add column if not exists call_fields jsonb`,
    `alter table calls add column if not exists extra jsonb not null default '{}'`,
  ],
  [
    // Files the team adds to a person on the call list: one for each upload field. Only the team can open them.
    `create table call_files (
      id uuid primary key default gen_random_uuid(),
      call_id uuid not null references calls (id) on delete cascade,
      field text not null,
      name text not null,
      type text not null check (type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
      data bytea not null,
      added_by_name text not null,
      created_at timestamptz not null default now(),
      unique (call_id, field)
    )`,
  ],
  [
    // Money given back to a guest who was removed. The payment stays on record but no longer counts as paid.
    `alter table payments add column if not exists refunded_at timestamptz, add column if not exists refunded_by_name text`,
  ],
  [
    // A guest keeps their files (a payment slip, for example) when they are taken off the call list. `label` is the name the field had.
    `alter table call_files alter column call_id drop not null, add column if not exists guest_id uuid references guests (id) on delete cascade,
       add column if not exists label text, add constraint call_files_owner check (call_id is not null or guest_id is not null)`,
    `create index if not exists call_files_guest_idx on call_files (guest_id) where guest_id is not null`,
  ],
];
