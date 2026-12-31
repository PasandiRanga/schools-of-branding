import { randomInt } from "node:crypto";
import { isLocalDb, one, q, type Row } from "./db.js";
import {
  checkPassword, currentUser, endSession, hashPassword, HttpError, limit, newToken, sameSecret, sha, startSession, type User,
} from "./auth.js";
import { fieldsOf, isBuiltIn, isDay, isFile, MAX_FILE, readAnswer, readFields } from "./callfields.js";
import { isEmail, isPhone } from "./contact.js";
import { doorDay, doorSay } from "./day.js";
import { isMapUrl } from "./maps.js";
import { canReadReplies, inbox, mailReady, sendAnnouncement, sendContact, sendLink, sendPass, sendReply } from "./mail.js";

type Ctx = { req: Request; user: User; body: Row; p: string[]; ip: string; origin: string };
type Result = Response | Row | Row[] | void;
/** "user" is anyone with an account, "team" is everyone but door staff, "owner" is the one main admin. */
type Guard = "open" | "user" | "team" | "admin" | "owner";

const UUID = "([0-9a-f]{8}-[0-9a-f-]{27})";
const routes: [string, RegExp, Guard, (c: Ctx) => Promise<Result>][] = [];
const on = (method: string, path: string, guard: Guard, fn: (c: Ctx) => Promise<Result>) =>
  routes.push([method, new RegExp(`^${path.replace(/:id/g, UUID).replace(/:t/g, "([\\w-]+)")}$`), guard, fn]);

/* ---------- reading input ---------- */
const bad = (m: string) => new HttpError(400, m);
const str = (v: unknown, max: number, label = "Text") => {
  const s = typeof v === "string" ? v.trim() : "";
  if (s.length > max) throw bad(`${label} is too long (${max} characters at most).`);
  return s || null;
};
const email = (v: unknown, needed = false) => {
  const s = str(v, 200, "Email")?.toLowerCase() ?? null;
  if (s ? !isEmail(s) : needed) throw bad(s ? `"${s}" isn't a valid email address.` : "Enter an email address.");
  return s;
};
const phone = (v: unknown) => {
  const s = str(v, 25, "Phone number");
  if (s && !isPhone(s)) throw bad(`"${s}" isn't a valid phone number.`);
  return s;
};
const money = (v: unknown, label: string) => {
  const n = v === "" || v == null ? 0 : Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 9_999_999) throw bad(`${label} must be 0 or more.`);
  return Math.round(n * 100) / 100;
};
const date = (v: unknown) => {
  if (!v) return null;
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) throw bad("Check the date and time.");
  return d.toISOString();
};
const METHODS = ["cash", "bank_transfer", "card", "other"];
const method = (v: unknown) => {
  if (!METHODS.includes(String(v))) throw bad("Choose how they paid.");
  return String(v);
};
// No 0, 1, I or O, so a code read out loud can't be mistaken.
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const newCode = () => `SOB-${Array.from({ length: 8 }, () => ALPHABET[randomInt(32)]).join("")}`;

/* ---------- shared queries ---------- */
const EVENT = `e.id, e.title, e.status, e.starts_at, e.ends_at, e.programme_id, e.online, e.location, e.description, e.agenda,
  e.pass_note, e.age_limit, e.price::float8 price, e.capacity, e.image_id, e.map_url`;
const PAID = `coalesce((select sum(amount) from payments where guest_id = g.id and refunded_at is null), 0)::float8`;
/** The files of a call list person, by field. */
const FILES = `(select coalesce(json_object_agg(f.field, json_build_object('id', f.id, 'name', f.name, 'type', f.type)), '{}') from call_files f where f.call_id = k.id)`;
const GUEST = `g.id, g.event_id, g.number, g.code, g.name, g.email, g.phone, g.notes, g.price::float8 price, ${PAID} paid,
  coalesce((select sum(amount) from payments where guest_id = g.id and refunded_at is not null), 0)::float8 refunded, g.source, g.checked_in_at, g.pass_status, g.pass_sent_at, g.removed_at, g.created_at,
  coalesce((select name from users where id = g.added_by), g.added_by_name) added_by,
  coalesce((select name from users where id = g.checked_in_by), g.checked_in_by_name) checked_in_by,
  (select coalesce(json_agg(json_build_object('id', f.id, 'name', f.name, 'type', f.type, 'label', f.label) order by f.created_at), '[]') from call_files f where f.guest_id = g.id) kept_files,
  (select json_build_object('id', k.id, 'interest', k.interest, 'in_group', k.in_group, 'last_call', k.last_call::text, 'extra', k.extra, 'files', ${FILES}) from calls k where k.guest_id = g.id) as call`;
// Door staff see only what they need to let someone in.
const DOOR = `g.id, g.number, g.code, g.name, g.price::float8 price, ${PAID} paid, g.checked_in_at, g.removed_at`;

/** Team members work on every event except drafts. Door staff work only on the events they were added to. */
async function eventFor(c: Ctx, id: string): Promise<Row> {
  const e = await one(
    `select ${EVENT}, case when $2 <> 'staff' then e.call_fields end call_fields from events e where e.id = $1 and ($2 = 'admin' or ($2 = 'member' and e.status <> 'draft') or exists
       (select 1 from event_staff s where s.event_id = e.id and s.user_id = $3))`, [id, c.user.role, c.user.id]);
  if (!e) throw new HttpError(404, "Event not found.");
  return e;
}
async function guestFor(c: Ctx, id: string): Promise<Row> {
  const g = await one(`select ${GUEST}, g.pay_rev from guests g where g.id = $1`, [id]);
  if (!g) throw new HttpError(404, "Guest not found.");
  await eventFor(c, g.event_id);
  return g;
}
const link = (c: Ctx, path: string) => `${(process.env.SITE_URL || c.origin).replace(/\/+$/, "")}${path}`;

async function invite(kind: "admin" | "member" | "staff" | "reset", to: string, hours: number, eventId: string | null = null) {
  const t = newToken();
  // A new invite replaces the old one. Someone is invited either as an admin or as a team member, never both.
  await q(`delete from invites where email = $2 and event_id is not distinct from $3::uuid
             and (kind = $1 or (kind in ('admin', 'member') and $1 in ('admin', 'member')))`, [kind, to, eventId]);
  await q(`insert into invites (kind, email, event_id, token_hash, expires_at) values ($1, $2, $3, $4, now() + $5 * interval '1 hour')`,
    [kind, to, eventId, sha(t), hours]);
  return t;
}
/** Emails a link if email is set up. The link is returned too, so an admin can always pass it on. */
async function emailLink(to: string, subject: string, before: string[], url: string, after: string[]) {
  if (!mailReady()) return false;
  return sendLink(to, subject, before, url, after).then(() => true, (e) => (console.error("mail", e), false));
}

/* ---------- accounts ---------- */
const noAdmins = async () => !(await one(`select 1 from users where role = 'admin' limit 1`));

on("GET", "/me", "open", async (c) => ({
  user: c.user ?? null, needsSetup: c.user ? false : await noAdmins(), mail: mailReady(), localDb: isLocalDb(),
}));
on("POST", "/setup", "open", async (c) => {
  await limit(`setup:${c.ip}`, 10);
  const secret = process.env.ADMIN_SETUP_CODE;
  if (!secret && process.env.VERCEL) throw new HttpError(503, "Add ADMIN_SETUP_CODE in Vercel first, then redeploy.");
  if (secret && !sameSecret(String(c.body.code ?? "").trim(), secret.trim())) throw new HttpError(403, "That setup code isn't right.");
  const name = str(c.body.name, 80, "Name");
  if (!name) throw bad("Enter your name.");
  const u = await one(
    `insert into users (email, name, password_hash, role, owner) select $1, $2, $3, 'admin', true
     where not exists (select 1 from users where role = 'admin') returning id`,
    [email(c.body.email, true), name, await hashPassword(c.body.password)]);
  if (!u) throw new HttpError(409, "An admin account already exists. Log in instead.");
  return json({ ok: true }, 200, await startSession(u.id));
});
on("POST", "/login", "open", async (c) => {
  const e = email(c.body.email, true)!;
  await limit(`login:${c.ip}`, 30);
  await limit(`login:${e}:${c.ip}`, 8);
  const u = await one(`select id, password_hash from users where email = $1`, [e]);
  if (!(await checkPassword(c.body.password, u?.password_hash))) throw new HttpError(401, "That email and password don't match.");
  return json({ ok: true }, 200, await startSession(u!.id));
});
on("POST", "/logout", "open", async (c) => json({ ok: true }, 200, await endSession(c.req)));
on("POST", "/forgot", "open", async (c) => {
  const e = email(c.body.email, true)!;
  await limit(`forgot:${c.ip}`, 6);
  if (!mailReady()) throw new HttpError(503, "Email isn't set up yet. Ask another admin for a reset link.");
  if (await one(`select 1 from users where email = $1`, [e]))
    await emailLink(e, "Your Schools of Branding password", ["Hello,", "You asked to change the password of your Schools of Branding account. You can choose a new one on this page:"],
      link(c, `/join/${await invite("reset", e, 2)}`), ["The link works for 2 hours. If you didn't ask for this, you can ignore this email and your password stays the same."]);
  return { ok: true };
});
const findInvite = async (t: string) => {
  const i = await one(
    `select i.*, e.title event, exists (select 1 from users u where u.email = i.email) known
     from invites i left join events e on e.id = i.event_id where i.token_hash = $1 and i.expires_at > now()`, [sha(t)]);
  if (!i) throw new HttpError(404, "This link has expired or was already used. Ask for a new one.");
  return i;
};
on("GET", "/invite/:t", "open", async (c) => {
  const i = await findInvite(c.p[0]);
  return { kind: i.kind, email: i.email, event: i.event, known: i.known };
});
on("POST", "/invite/:t", "open", async (c) => {
  await limit(`invite:${c.ip}`, 20);
  const i = await findInvite(c.p[0]);
  let u = await one(`select id, password_hash from users where email = $1`, [i.email]);
  if (i.kind === "reset") {
    if (!u) throw new HttpError(404, "That account no longer exists.");
    await q(`update users set password_hash = $2 where id = $1`, [u.id, await hashPassword(c.body.password)]);
    await q(`delete from sessions where user_id = $1`, [u.id]);
  } else if (u) {
    if (!(await checkPassword(c.body.password, u.password_hash))) throw new HttpError(401, "That password isn't right for this account.");
    // Door staff can move up by invite. Any other change of role is up to the main admin.
    if (i.kind !== "staff") await q(`update users set role = $2 where id = $1 and role = 'staff'`, [u.id, i.kind]);
  } else {
    const name = str(c.body.name, 80, "Name");
    if (!name) throw bad("Enter your name.");
    u = await one(`insert into users (email, name, password_hash, role) values ($1, $2, $3, $4) returning id`,
      [i.email, name, await hashPassword(c.body.password), i.kind]);
  }
  if (i.event_id) await q(`insert into event_staff (event_id, user_id) values ($1, $2) on conflict do nothing`, [i.event_id, u!.id]);
  await q(`delete from invites where id = $1`, [i.id]);
  return json({ ok: true }, 200, await startSession(u!.id));
});
on("POST", "/profile", "user", async (c) => {
  const name = str(c.body.name, 80, "Name");
  if (!name) throw bad("Enter your name.");
  if (c.body.newPassword) {
    await limit(`pw:${c.user.id}`, 8);
    const u = await one(`select password_hash from users where id = $1`, [c.user.id]);
    if (!(await checkPassword(c.body.password, u?.password_hash))) throw new HttpError(401, "Your current password isn't right.");
    const hash = await hashPassword(c.body.newPassword);
    await q(`update users set password_hash = $2 where id = $1`, [c.user.id, hash]);
    await q(`delete from sessions where user_id = $1`, [c.user.id]); // logs out other devices
    await q(`update users set name = $2 where id = $1`, [c.user.id, name]);
    return json({ ok: true }, 200, await startSession(c.user.id));
  }
  await q(`update users set name = $2 where id = $1`, [c.user.id, name]);
  return { ok: true };
});

/* ---------- team ---------- */
on("GET", "/team", "admin", async () => ({
  people: await q(`select u.id, u.name, u.email, u.role, u.owner, (select string_agg(e.title, ', ' order by e.starts_at)
     from event_staff s join events e on e.id = s.event_id where s.user_id = u.id) events from users u order by u.owner desc, u.created_at`),
  invites: await q(`select id, email, kind role from invites where kind in ('admin', 'member') and expires_at > now() order by created_at`),
}));
on("POST", "/team", "admin", async (c) => {
  const e = email(c.body.email, true)!;
  const role = c.body.role === "admin" ? "admin" : "member";
  const u = await one(`select role from users where email = $1`, [e]);
  if (u?.role === "admin") throw new HttpError(409, "They're already an admin.");
  if (u?.role === "member") throw new HttpError(409, role === "admin" ? "They're already a team member. The main admin can make them an admin." : "They're already a team member.");
  const url = link(c, `/join/${await invite(role, e, 72)}`);
  const sent = await emailLink(e, `${c.user.name} added you to the Schools of Branding team`,
    ["Hello,", role === "admin"
      ? `${c.user.name} would like you to help manage events and programmes for Schools of Branding. As an admin you can create events, add guests and check them in at the door.`
      : `${c.user.name} would like you to help with the guests at Schools of Branding events. You can add guests, send their passes and check them in at the door with your own phone.`,
      "To set up your account, open this page and choose a password:"],
    url, [`The link works for 3 days and is only for ${e}. If you weren't expecting this, please check with ${c.user.name}, or ignore this email and nothing will happen.`]);
  return { sent, url };
});
/** Whoever holds a reset link can log in as that person, so admins may not make them for each other. */
on("POST", "/team/:id/reset", "admin", async (c) => {
  const u = await one(`select email, role from users where id = $1`, [c.p[0]]);
  if (!u) throw new HttpError(404, "Account not found.");
  if (u.role === "admin" && !c.user.owner) throw new HttpError(403, "Only the main admin can reset another admin's password.");
  return { url: link(c, `/join/${await invite("reset", u.email, 2)}`) };
});
on("POST", "/team/:id/role", "owner", async (c) => {
  if (!["admin", "member"].includes(c.body.role)) throw bad("Choose a role.");
  const u = await one(`update users set role = $2 where id = $1 and not owner returning email`, [c.p[0], c.body.role]);
  if (!u) throw bad("That account can't be changed.");
  await q(`delete from invites where email = $1 and kind <> 'staff'`, [u.email]); // an old invite must not undo this
  return { ok: true };
});
on("DELETE", "/team/:id", "owner", async (c) => {
  const u = await one(`delete from users where id = $1 and not owner returning email`, [c.p[0]]);
  if (!u) throw bad("That account can't be removed.");
  await q(`delete from invites where email = $1`, [u.email]);
  return { ok: true };
});
on("DELETE", "/team/invites/:id", "admin", async (c) => {
  await q(`delete from invites where id = $1 and kind in ('admin', 'member')`, [c.p[0]]);
  return { ok: true };
});

/* ---------- events ---------- */
on("POST", "/images", "admin", async (c) => {
  const b = Buffer.from(String(c.body.data ?? ""), "base64");
  if (b.length < 100 || b.length > 3e6 || b[0] !== 0xff || b[1] !== 0xd8) throw bad("That picture couldn't be used. Try another one.");
  return (await one(`insert into images (data) values (decode($1, 'base64')) returning id`, [b.toString("base64")]))!;
});
on("GET", "/images/:id", "open", async (c) => {
  const i = await one(`select encode(data, 'base64') d from images where id = $1`, [c.p[0]]);
  if (!i) throw new HttpError(404, "Not found.");
  return new Response(new Uint8Array(Buffer.from(i.d, "base64")), {
    headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" },
  });
});
on("GET", "/events", "user", async (c) =>
  q(`select ${EVENT}, coalesce(n.guests, 0)::int guests, coalesce(n.checked_in, 0)::int checked_in,
       case when $1 <> 'staff' then (select count(*) from calls where event_id = e.id)::int end calls,
       case when $1 <> 'staff' then e.call_fields end call_fields
     from events e left join lateral (select count(*) guests, count(checked_in_at) checked_in from guests
       where event_id = e.id and removed_at is null) n on true
     where $1 = 'admin' or ($1 = 'member' and e.status <> 'draft') or exists (select 1 from event_staff s where s.event_id = e.id and s.user_id = $2)
     order by e.starts_at desc nulls first`, [c.user.role, c.user.id]));
on("GET", "/events/:id", "user", async (c) => eventFor(c, c.p[0]));

/** Problems in the call list format or an answer are explained to the person as they are. */
const checked = <T>(fn: () => T): T => { try { return fn(); } catch (e) { throw bad((e as Error).message); } };

/** The fields people have already answered. These keep their type. */
const usedFields = async (eventId: string) => (await q(`select distinct jsonb_object_keys(extra) id from calls where event_id = $1
  union select f.field from call_files f join calls k on k.id = f.call_id where k.event_id = $1`, [eventId])).map((r) => r.id as string);
on("GET", "/events/:id/used-fields", "admin", async (c) => ({ ids: await usedFields(c.p[0]) }));

async function eventInput(b: Row, old?: Row) {
  const title = str(b.title, 120, "Event name");
  if (!title) throw bad("Give the event a name.");
  const status = ["draft", "live", "cancelled"].includes(b.status) ? b.status : "draft";
  const starts = date(b.starts_at);
  const ends = date(b.ends_at);
  if (starts && ends && ends <= starts) throw bad("The event must end after it starts.");
  const int = (v: unknown, label: string, max: number) => {
    if (v === "" || v == null) return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > max) throw bad(`${label} must be a whole number from 1 to ${max}.`);
    return n;
  };
  const map = b.online ? null : str(b.map_url, 1500, "Google Maps link");
  if (map && !isMapUrl(map)) throw bad("That isn't a Google Maps link. In Google Maps, press Share, then Copy link.");
  const programme = b.programme_id || null;
  if (programme && (!new RegExp(`^${UUID}$`).test(String(programme)) || !(await one(`select 1 from programmes where id = $1`, [programme]))))
    throw bad("That programme no longer exists. Choose another one.");
  const row = [title, status, starts, ends, programme, Boolean(b.online), str(b.location, 300, "Location"),
    str(b.description, 8000, "Description"), str(b.agenda, 4000, "Agenda"), str(b.pass_note, 1500, "Pass email note"),
    int(b.age_limit, "Age limit", 99), money(b.price, "Ticket price"), int(b.capacity, "Capacity", 100000), b.image_id || null, map, null];
  // Matches isOver() in src/event/api.ts. Events from the past are added for the record, so they need no capacity.
  const over = starts && Date.parse(ends ?? starts) + (ends ? 0 : 6 * 36e5) < Date.now();
  if (status === "live") {
    const missing = [!starts && "date and time", !row[6] && !row[5] && "location", !row[12] && !over && "capacity"].filter(Boolean);
    if (missing.length) throw bad(`Before publishing, add: ${missing.join(", ")}.`);
  }
  if (b.call_fields == null) row[15] = old?.call_fields ? JSON.stringify(old.call_fields) : null;
  else {
    const used = old ? await usedFields(old.id) : [];
    row[15] = JSON.stringify(checked(() => readFields(b.call_fields, old ? fieldsOf(old) : [], new Set(used))));
  }
  return row;
}
const COLS = "title, status, starts_at, ends_at, programme_id, online, location, description, agenda, pass_note, age_limit, price, capacity, image_id, map_url, call_fields";
on("POST", "/events", "admin", async (c) =>
  (await one(`insert into events (${COLS}, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,$17) returning id`,
    [...(await eventInput(c.body)), c.user.id]))!);
on("PUT", "/events/:id", "admin", async (c) => {
  const old = await eventFor(c, c.p[0]);
  const v = await eventInput(c.body, old);
  await q(`update events set (${COLS}) = ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb) where id = $17`, [...v, c.p[0]]);
  if (old.image_id && old.image_id !== v[13]) await q(`delete from images where id = $1`, [old.image_id]);
  return { id: c.p[0] };
});
/** `guests: true` means the admin was told that the guest list, payments and call list go too, and confirmed it. */
on("POST", "/events/:id/delete", "admin", async (c) => {
  const e = await eventFor(c, c.p[0]);
  const gone = await one(`delete from events where id = $1 and ($2 or not exists (select 1 from guests where event_id = $1 union all select 1 from calls where event_id = $1)) returning id`, [e.id, c.body.guests === true]);
  if (!gone) throw new HttpError(409, "This event has a guest list or a call list, which would be deleted too. Confirm it to go on.");
  if (e.image_id) await q(`delete from images where id = $1`, [e.image_id]);
  return { ok: true };
});

/* ---------- programmes ---------- */
const PROGRAMME = `p.id, p.title, p.live, p.summary, p.details, p.content, p.outcomes, p.level, p.duration, p.format, p.icon, p.image_id,
  case when p.image_id is null then p.image_url end as image_url`;
const PCOLS = "title, live, summary, details, content, outcomes, level, duration, format, icon, image_id";
function programmeInput(b: Row) {
  const title = str(b.title, 120, "Programme name");
  if (!title) throw bad("Give the programme a name.");
  const summary = str(b.summary, 300, "Short description");
  if (b.live && !summary) throw bad("Add a short description before showing it on the website.");
  return [title, Boolean(b.live), summary, str(b.details, 6000, "About this programme"), str(b.content, 6000, "Course content"),
    str(b.outcomes, 3000, "What people leave with"), str(b.level, 60, "Level"), str(b.duration, 60, "Length"), str(b.format, 60, "Format"),
    str(b.icon, 30, "Icon"), b.image_id || null];
}
on("GET", "/programmes", "admin", async () =>
  q(`select ${PROGRAMME}, (select count(*) from events e where e.programme_id = p.id)::int events from programmes p order by p.position, p.created_at`));
on("POST", "/programmes", "admin", async (c) =>
  (await one(`insert into programmes (${PCOLS}, position) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11, (select coalesce(max(position), 0) + 1 from programmes)) returning id`,
    programmeInput(c.body)))!);
on("POST", "/programmes/order", "admin", async (c) => {
  const ids = Array.isArray(c.body.ids) ? c.body.ids.map(String) : [];
  if (!ids.length || ids.some((i: string) => !new RegExp(`^${UUID}$`).test(i))) throw bad("Refresh the page and try again.");
  await q(`update programmes p set position = o.n from unnest($1::uuid[]) with ordinality o(id, n) where p.id = o.id`, [ids]);
  return { ok: true };
});
on("PUT", "/programmes/:id", "admin", async (c) => {
  const old = await one(`select image_id from programmes where id = $1`, [c.p[0]]);
  if (!old) throw new HttpError(404, "Programme not found.");
  const v = programmeInput(c.body);
  await q(`update programmes set (${PCOLS}) = ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) where id = $12`, [...v, c.p[0]]);
  if (old.image_id && old.image_id !== v[10]) await q(`delete from images where id = $1`, [old.image_id]);
  return { id: c.p[0] };
});
/** Its events stay; they are just no longer linked to a programme. */
on("DELETE", "/programmes/:id", "admin", async (c) => {
  const p = await one(`delete from programmes where id = $1 returning image_id`, [c.p[0]]);
  if (p?.image_id) await q(`delete from images where id = $1`, [p.image_id]);
  return { ok: true };
});

/* ---------- guests ---------- */
const NOTES = 2000;
on("GET", "/events/:id/guests", "user", async (c) => {
  await eventFor(c, c.p[0]);
  return q(`select ${c.user.role === "staff" ? DOOR : GUEST} from guests g where g.event_id = $1 order by g.number desc`, [c.p[0]]);
});

/** Adds guests in one step: numbers follow on from the last one and are never reused, even with two people adding at once. */
/** Says which row of the sheet the problem is in. */
const rowError = (x: Row, i: number, e: HttpError) => new HttpError(e.status, `Row ${Number(x?.line) || i + 1}: ${e.message}`);
async function addGuests(c: Ctx, event: Row, list: Row[], source: "added" | "import" | "walkin", force: boolean, callId: string | null = null) {
  if (event.status === "cancelled") throw new HttpError(409, "This event is cancelled.");
  const rows = list.map((g, i) => {
    try {
      const name = str(g.name, 120, "Name");
      if (!name) throw bad("Enter the guest's name.");
      const price = g.price === undefined || g.price === "" ? event.price : money(g.price, "Price");
      if (price !== event.price && c.user.role !== "admin") throw bad("Only admins can change a guest's price.");
      const paid = money(g.paid, "Amount paid");
      if (paid > price) throw bad(`The amount paid can't be more than the price (${price}).`);
      return { i, code: newCode(), name, email: email(g.email), phone: phone(g.phone), notes: str(g.notes, NOTES, "Notes"),
        price, paid, method: paid > 0 ? method(g.method) : null };
    } catch (e) {
      if (list.length > 1 && e instanceof HttpError) throw rowError(g, i, e);
      throw e;
    }
  });
  const added = await q(
    // Someone from the call list is held first, so two people pressing the button together can't add them twice.
    `with k as (select id from calls where id = $8::uuid and guest_id is null for update),
     e as (
       update events set guest_seq = guest_seq + $3::int where id = $1 and ($8::uuid is null or exists (select 1 from k))
         and ($4 or capacity is null or (select count(*) from guests where event_id = $1 and removed_at is null) + $3::int <= capacity)
       returning id, guest_seq - $3::int as base),
     r as (select * from jsonb_to_recordset($2::jsonb)
       as x(i int, code text, name text, email text, phone text, notes text, price numeric, paid numeric, method text)),
     g as (
       insert into guests (event_id, number, code, name, email, phone, notes, price, source, added_by, added_by_name,
         checked_in_at, checked_in_by, checked_in_by_name)
       select e.id, e.base + r.i + 1, r.code, r.name, r.email, r.phone, r.notes, r.price, $5::text, $6::uuid, $7::text,
         case when $5 = 'walkin' then now() end, case when $5 = 'walkin' then $6::uuid end, case when $5 = 'walkin' then $7::text end
       from r, e returning id, code, number),
     p as (
       insert into payments (guest_id, amount, method, taken_by)
       select g.id, r.paid, r.method, $6::uuid from g join r using (code) where r.paid > 0),
     l as (update calls set guest_id = g.id from g where calls.id = $8::uuid)
     select id, number from g order by number`,
    [event.id, JSON.stringify(rows), rows.length, force, source, c.user.id, c.user.name, callId]);
  if (!added.length && callId && !(await one(`select 1 from calls where id = $1 and guest_id is null`, [callId])))
    throw new HttpError(409, "Someone else just added this person to the guest list.");
  if (!added.length) throw new HttpError(409, `This event is full (${event.capacity} seats).`, { full: true });
  return added;
}
const isId = (v: unknown): v is string => typeof v === "string" && new RegExp(`^${UUID}$`).test(v);
/** Someone with the same name and the same number or email is the same person, so the two lists are joined by themselves.
    With only the contact in common the team is asked (see `withTwins`), since families share a number. `same` is a person on the call
    list the team has already said yes to. Someone whose guest was removed can be joined to their new place on the guest list. */
async function connect(eventId: string, only: { guests?: string[]; calls?: string[] }, same: string | null = null) {
  const name = (s: string) => `lower(btrim(regexp_replace(${s}, '\\s+', ' ', 'g')))`;
  const digits = (s: string) => `right(regexp_replace(coalesce(${s}, ''), '\\D', '', 'g'), 9)`;
  await q(
    `with k as (
       select k.id, k.guest_id old, k.created_at, coalesce(o.name, k.name) as name, case when o.id is null then k.phone else o.phone end phone,
         case when o.id is null then k.email else o.email end email, case when o.id is null then k.remark else o.notes end remark
       from calls k left join guests o on o.id = k.guest_id
       where k.event_id = $1 and (o.id is null or o.removed_at is not null) and ($3::uuid[] is null or k.id = any($3::uuid[]))),
     g as (
       select * from guests g where g.event_id = $1 and g.removed_at is null and ($2::uuid[] is null or g.id = any($2::uuid[]))
         and not exists (select 1 from calls x where x.guest_id = g.id)),
     m as (
       select k.id kid, k.old, g.id gid, k.phone, k.email, k.remark, row_number() over (partition by k.id order by g.number) a,
         row_number() over (partition by g.id order by (k.id is not distinct from $4::uuid) desc, k.old is not null, k.created_at) b
       from k join g on k.id = $4::uuid or (${name("k.name")} = ${name("g.name")}
         and ((length(${digits("k.phone")}) = 9 and ${digits("k.phone")} = ${digits("g.phone")}) or lower(k.email) = lower(g.email)))
       where char_length(coalesce(g.notes, '')) + char_length(coalesce(k.remark, '')) < ${NOTES}),
     l as (update calls c set guest_id = m.gid from m where c.id = m.kid and m.a = 1 and m.b = 1 and c.guest_id is not distinct from m.old
       returning m.gid, m.phone, m.email, m.remark)
     update guests g set phone = coalesce(g.phone, l.phone), email = coalesce(g.email, l.email),
       notes = case when l.remark is null or position(l.remark in coalesce(g.notes, '')) > 0 then g.notes else concat_ws(E'\\n', g.notes, l.remark) end
     from l where g.id = l.gid`,
    [eventId, only.guests ?? null, only.calls ?? null, same]);
}
/** Puts a removed guest back with the same number, pass and payments. */
async function putBack(id: string, event: Row, force: boolean) {
  const r = await one(
    `with e as (update events set guest_seq = guest_seq where id = $2
         and ($3 or capacity is null or (select count(*) from guests where event_id = $2 and removed_at is null) < capacity) returning id)
     update guests set removed_at = null where id = $1 and removed_at is not null and exists (select 1 from e) returning id`, [id, event.id, force]);
  if (!r && (await one(`select 1 from guests where id = $1 and removed_at is not null`, [id])))
    throw new HttpError(409, `This event is full (${event.capacity} seats).`, { full: true });
}
on("POST", "/events/:id/guests", "team", async (c) => {
  const e = await eventFor(c, c.p[0]);
  const list = c.body.guests;
  if (!Array.isArray(list) || !list.length) throw bad("Add at least one guest.");
  if (list.length > 500) throw bad("Import up to 500 guests at a time.");
  const added = await addGuests(c, e, list, c.body.source === "import" ? "import" : "added", Boolean(c.body.force));
  const same = list.length === 1 && isId(c.body.call) ? c.body.call : null; // the person on the call list they were told is the same
  await connect(e.id, { guests: added.map((g) => g.id) }, same);
  return added;
});
on("POST", "/events/:id/walkin", "user", async (c) => {
  const e = await eventFor(c, c.p[0]);
  if (e.status !== "cancelled" && doorDay(e) !== "open") throw new HttpError(409, doorSay(e)); // a walk in is checked in at once
  const [g] = await addGuests(c, e, [c.body], "walkin", Boolean(c.body.force));
  await connect(e.id, { guests: [g.id] });
  return { verdict: "in", guest: await one(`select ${DOOR} from guests g where g.id = $1`, [g.id]) };
});
on("PUT", "/guests/:id", "team", async (c) => {
  const g = await guestFor(c, c.p[0]);
  const b = { ...g, ...c.body } as Row; // the page sends only what was changed, so it can't undo someone else's edit
  const name = str(b.name, 120, "Name");
  if (!name) throw bad("Enter the guest's name.");
  const price = c.user.role === "admin" ? money(b.price, "Price") : g.price; // discounts are up to admins
  if (price < g.paid) throw bad("The price can't be less than what they've already paid. Remove a payment first.");
  const e = email(b.email);
  await q(`update guests set name = $2, email = $3, phone = $4, notes = $5, price = $6,
             pass_status = case when email is distinct from $3 then 'none' else pass_status end where id = $1`,
    [g.id, name, e, phone(b.phone), str(b.notes, NOTES, "Notes"), price]);
  return guestFor(c, g.id);
});
on("POST", "/guests/:id/remove", "admin", async (c) => {
  const g = await guestFor(c, c.p[0]);
  await q(`update guests set removed_at = now() where id = $1`, [g.id]);
  return { ok: true };
});
// The team may put someone back, just as they may add a guest. Only admins remove them.
on("POST", "/guests/:id/restore", "team", async (c) => {
  const g = await guestFor(c, c.p[0]);
  await putBack(g.id, await eventFor(c, g.event_id), Boolean(c.body.force));
  return { ok: true };
});
on("GET", "/guests/:id/payments", "team", async (c) => {
  const g = await guestFor(c, c.p[0]);
  return q(`select p.id, p.amount::float8 amount, p.method, p.at, p.refunded_at, p.refunded_by_name, u.name taken_by from payments p left join users u on u.id = p.taken_by
     where p.guest_id = $1 order by p.at`, [g.id]);
});
on("POST", "/guests/:id/payment", "user", async (c) => {
  const g = await guestFor(c, c.p[0]);
  const amount = money(c.body.amount, "Amount");
  if (amount <= 0) throw bad("Enter the amount received.");
  if (g.removed_at) throw new HttpError(409, `${g.name} was removed from the guest list. Put them back first, then record the payment.`);
  if ((await eventFor(c, g.event_id)).status === "cancelled") throw new HttpError(409, "This event is cancelled, so payments can't be recorded.");
  // `paid` is the total the person was looking at: if it has changed, someone else already recorded a payment.
  const how = method(c.body.method);
  const clash = new HttpError(409, "Someone else just recorded a payment for this guest. Check the new balance.");
  if (Number(c.body.paid) !== g.paid) throw clash;
  if (g.paid + amount > g.price) throw new HttpError(409, "That's more than the balance.");
  // pay_rev moves on with every payment, so two people pressing the button together can't both record it.
  const r = await one(
    `with g as (update guests set pay_rev = pay_rev + 1 where id = $1 and pay_rev = $5 and removed_at is null returning id)
     insert into payments (guest_id, amount, method, taken_by) select g.id, $2::numeric, $3, $4::uuid from g returning id`,
    [g.id, amount, how, c.user.id, g.pay_rev]);
  if (!r) throw clash;
  return (await one(`select ${c.user.role === "staff" ? DOOR : GUEST} from guests g where g.id = $1`, [g.id]))!;
});
on("DELETE", "/payments/:id", "admin", async (c) => {
  await q(`with p as (delete from payments where id = $1 returning guest_id)
           update guests set pay_rev = pay_rev + 1 where id in (select guest_id from p)`, [c.p[0]]);
  return { ok: true };
});
// Records that a guest who isn't coming got their money back: they were removed, or the event is cancelled. It moves no money itself.
const NOT_COMING = `(g.removed_at is not null or exists (select 1 from events e where e.id = g.event_id and e.status = 'cancelled'))`;
on("POST", "/guests/:id/refund", "admin", async (c) => {
  const g = await guestFor(c, c.p[0]);
  const done = await q(`update payments p set refunded_at = now(), refunded_by_name = $2 from guests g
     where g.id = $1 and p.guest_id = g.id and ${NOT_COMING} and p.refunded_at is null returning p.id`, [g.id, c.user.name]);
  if (!done.length) throw new HttpError(409, "There is nothing to refund. Someone may have marked it already, or put this guest back on the list.");
  return { ok: true };
});
on("DELETE", "/payments/:id/refund", "admin", async (c) => {
  // Once a guest is back on the list they may have paid again, so an old refund stays as it is.
  const r = await one(`update payments p set refunded_at = null, refunded_by_name = null from guests g
     where p.id = $1 and g.id = p.guest_id and ${NOT_COMING} returning p.id`, [c.p[0]]);
  if (!r) throw new HttpError(409, "This guest is back on the list, so the refund can't be undone.");
  return { ok: true };
});
// Payments of removed guests come too, marked with `removed_at`: the page keeps them in a tab of their own, out of the totals.
on("GET", "/events/:id/payments", "admin", async (c) =>
  q(`select p.id, p.amount::float8 amount, p.method, p.at, p.guest_id, g.name guest, g.phone, g.number, g.removed_at, p.refunded_at, p.refunded_by_name, u.name taken_by
     from payments p join guests g on g.id = p.guest_id left join users u on u.id = p.taken_by
     where g.event_id = $1 order by p.at desc`, [c.p[0]]));

/* ---------- call list ---------- */
// Anyone who is on the guest list too shows the guest's own details. Payments are only ever kept on the guest.
const shared = (call: string, guest = call) => `case when g.id is null then k.${call} else g.${guest} end as ${call}`;
const CALL = `k.id, k.event_id, k.guest_id, g.number guest_number, g.removed_at is not null as guest_removed, ${shared("name")}, ${shared("phone")},
  ${shared("email")}, ${shared("remark", "notes")}, k.interest, k.in_group, k.last_call::text last_call, k.extra, ${FILES} files, k.created_at,
  g.price::float8 price, ${PAID} paid,
  coalesce((select name from users where id = k.added_by), k.added_by_name) added_by`;
const CALLS = `calls k left join guests g on g.id = k.guest_id`;
async function callFor(c: Ctx, id: string): Promise<Row> {
  const k = await one(`select ${CALL} from ${CALLS} where k.id = $1`, [id]);
  if (!k) throw new HttpError(404, "This person is no longer on the call list.");
  await eventFor(c, k.event_id);
  return k;
}
/** Adds `twin` to the people who aren't on the guest list: a guest with the same contact who isn't connected to anyone yet. */
async function withTwins(eventId: string, rows: Row[]) {
  const open = rows.filter((k) => !k.guest_id || k.guest_removed);
  if (!open.length) return rows;
  const nine = (s: unknown) => { const d = String(s ?? "").replace(/\D/g, "").slice(-9); return d.length === 9 ? d : null; };
  const by = new Map<string, Row>();
  for (const g of await q(`select id, name, number, phone, email from guests g where event_id = $1 and removed_at is null and not exists (select 1 from calls k where k.guest_id = g.id) order by number desc`, [eventId]))
    for (const key of [nine(g.phone), g.email?.toLowerCase()]) if (key) by.set(key, { id: g.id, name: g.name, number: g.number, taken: false });
  for (const k of open) k.twin = by.get(nine(k.phone) ?? "") ?? by.get(k.email?.toLowerCase() ?? "") ?? null;
  return rows;
}
/** The person as the page shows them, after a change. */
const callNow = async (c: Ctx, id: string) => { const k = await callFor(c, id); return (await withTwins(k.event_id, [k]))[0]; };
function callInput(b: Row) {
  const name = str(b.name, 120, "Name");
  if (!name) throw bad("Enter the person's name.");
  if (b.interest && !["yes", "no"].includes(b.interest)) throw bad("Choose interested or not interested.");
  const day = str(b.last_call, 10, "Last call date");
  if (day && !isDay(day)) throw bad("Check the last call date.");
  if (day && day > new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10)) throw bad("The last call date can't be in the future.");
  return { name, phone: phone(b.phone), email: email(b.email), remark: str(b.remark, NOTES, "Remark"), interest: b.interest || null, in_group: b.in_group === true, last_call: day };
}
/** Answers to the fields an admin added. Only the ones that were sent, so the rest stay as they are. */
function extraInput(e: Row, sent: unknown) {
  const fields = fieldsOf(e as Parameters<typeof fieldsOf>[0]);
  const out: Record<string, string | null> = {};
  for (const [id, v] of Object.entries(sent && typeof sent === "object" ? sent : {})) {
    const f = fields.find((x) => x.id === id && x.on && !isBuiltIn(id));
    if (!f) throw new HttpError(409, "The call list fields were just changed. Refresh the page and try again.");
    out[id] = checked(() => readAnswer(f, v));
  }
  return JSON.stringify(out);
}
on("GET", "/events/:id/calls", "team", async (c) => {
  await eventFor(c, c.p[0]);
  return withTwins(c.p[0], await q(`select ${CALL} from ${CALLS} where k.event_id = $1 order by k.created_at desc`, [c.p[0]]));
});
on("POST", "/events/:id/calls", "team", async (c) => {
  const e = await eventFor(c, c.p[0]);
  const v = callInput(c.body);
  if (!v.phone) throw bad("Enter their contact number.");
  const r = (await one(`insert into calls (event_id, name, phone, email, remark, interest, in_group, last_call, added_by, added_by_name, extra)
    values ($1,$2,$3,$4,$5,$6,$7,$8::date,$9,$10,jsonb_strip_nulls($11::jsonb)) returning id`, [e.id, v.name, v.phone, v.email, v.remark, v.interest, v.in_group, v.last_call, c.user.id, c.user.name, extraInput(e, c.body.extra)]))!;
  await connect(e.id, { calls: [r.id] }); // they may be a guest already
  return callNow(c, r.id);
});
/** Adds everyone from a sheet in one step, so it's all of them or none. They keep the order of the sheet.
    Whoever has paid is added to the guest list with that payment, because payments are only kept there. */
on("POST", "/events/:id/calls/import", "team", async (c) => {
  const e = await eventFor(c, c.p[0]);
  const list = c.body.calls;
  if (!Array.isArray(list) || !list.length) throw bad("Add at least one person.");
  if (list.length > 2000) throw bad("Import up to 2000 people at a time.");
  const rows = list.map((x, i) => {
    try {
      const v = callInput(x ?? {});
      if (!v.phone) throw bad("Enter their contact number.");
      const paid = money(x.paid, "Amount paid");
      if (paid > e.price) throw bad(`The amount paid can't be more than the price (${e.price}).`);
      return { i, ...v, extra: JSON.parse(extraInput(e, x.extra)), paid, method: paid > 0 ? method(x.method) : null, line: x.line, guest: null as string | null };
    } catch (err) { throw err instanceof HttpError ? rowError(x, i, err) : err; }
  });
  // A payment of someone who is a guest already could be one that was recorded before, so it's left to the team.
  const guests = await q(`select phone, email from guests where event_id = $1 and removed_at is null`, [e.id]);
  const nine = (s?: string | null) => (s ?? "").replace(/\D/g, "").slice(-9);
  const known = new Set(guests.flatMap((g) => [nine(g.phone), g.email?.toLowerCase()]).filter(Boolean));
  const paying = rows.filter((r) => r.paid > 0);
  const already = paying.filter((r) => known.has(nine(r.phone)) || (r.email && known.has(r.email)));
  const fresh = paying.filter((r) => !already.includes(r));
  const made = fresh.length ? await addGuests(c, e, fresh.map((r) => ({ name: r.name, phone: r.phone, email: r.email, notes: r.remark, paid: r.paid, method: r.method, line: r.line })), "import", Boolean(c.body.force)) : [];
  made.forEach((g, i) => { fresh[i].guest = g.id; });
  const added = await q(`insert into calls (event_id, guest_id, name, phone, email, remark, interest, in_group, last_call, extra, added_by, added_by_name, created_at)
    select $1::uuid, r.guest, r.name, r.phone, r.email, r.remark, r.interest, r.in_group, r.last_call, jsonb_strip_nulls(r.extra), $3::uuid, $4::text, now() - r.i * interval '1 millisecond'
    from jsonb_to_recordset($2::jsonb) as r(i int, guest uuid, name text, phone text, email text, remark text, interest text, in_group boolean, last_call date, extra jsonb) returning id`,
    [e.id, JSON.stringify(rows), c.user.id, c.user.name]).catch(async (err) => {
    if (made.length) await q(`delete from guests where id = any($1::uuid[])`, [made.map((g) => g.id)]); // all of them or none
    throw err;
  });
  await connect(e.id, { calls: added.map((k) => k.id) });
  return { added: added.length, guests: made.length, unpaid: already.map((r) => r.name) };
});
/** Only what was changed is sent. The details shared with the guest list are saved on the guest, in the same step. */
on("PUT", "/calls/:id", "team", async (c) => {
  const k = await callFor(c, c.p[0]);
  const v = callInput({ ...k, ...c.body });
  const extra = c.body.extra ? extraInput(await eventFor(c, k.event_id), c.body.extra) : "{}";
  await q(
    `with g as (update guests set name = $2, phone = $3, email = $4, notes = $5,
         pass_status = case when email is distinct from $4 then 'none' else pass_status end
       where id = (select guest_id from calls where id = $1) returning id)
     update calls set name = $2, phone = $3, email = $4, remark = $5, interest = $6, in_group = $7, last_call = $8::date,
       extra = jsonb_strip_nulls(extra || $9::jsonb) where id = $1`,
    [k.id, v.name, v.phone, v.email, v.remark, v.interest, v.in_group, v.last_call, extra]);
  return callNow(c, k.id);
});
/** What a file really is, from its first bytes. Its name could say anything. */
const fileType = (b: Buffer) => b[0] === 0xff && b[1] === 0xd8 ? "image/jpeg" : b.subarray(0, 8).toString("latin1") === "\x89PNG\r\n\x1a\n" ? "image/png"
  : b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP" ? "image/webp" : b.subarray(0, 1024).includes("%PDF-") ? "application/pdf" : null;
const ENDING: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };
/** Adds a file to an upload field. A new file takes the place of the old one. */
on("POST", "/calls/:id/files", "team", async (c) => {
  const k = await callFor(c, c.p[0]);
  const f = fieldsOf(await eventFor(c, k.event_id)).find((x) => x.id === c.body.field && x.on && isFile(x));
  if (!f) throw new HttpError(409, "The call list fields were just changed. Refresh the page and try again.");
  const b = Buffer.from(String(c.body.data ?? ""), "base64");
  if (b.length > MAX_FILE) throw bad("This file is too big (3 MB at most).");
  const type = fileType(b);
  if (!type || b.length < 50 || (f.type === "pdf" && type !== "application/pdf") || (f.type === "image" && type === "application/pdf"))
    throw bad(`Choose ${f.type === "pdf" ? "a PDF" : f.type === "image" ? "an image" : "an image or a PDF"} for ${f.label}.`);
  const name = `${String(c.body.name ?? "").replace(/[\u0000-\u001f\u007f\\/:*?"<>|]/g, " ").replace(/\.[a-z0-9]{1,5}$/i, "").trim().slice(0, 100) || "file"}.${ENDING[type]}`;
  await q(`insert into call_files (call_id, field, name, type, data, added_by_name) values ($1, $2, $3, $4, decode($5, 'base64'), $6)
    on conflict (call_id, field) do update set id = excluded.id, name = excluded.name, type = excluded.type, data = excluded.data, added_by_name = excluded.added_by_name, created_at = now()`,
    [k.id, f.id, name, type, b.toString("base64"), c.user.name]);
  return callNow(c, k.id);
});
on("DELETE", "/calls/:id/files/:t", "team", async (c) => {
  const k = await callFor(c, c.p[0]);
  await q(`delete from call_files where call_id = $1 and field = $2`, [k.id, c.p[1]]);
  return callNow(c, k.id);
});
on("GET", "/call-files/:id", "team", async (c) => {
  const f = await one(`select f.name, f.type, encode(f.data, 'base64') d, coalesce(k.event_id, g.event_id) event_id from call_files f left join calls k on k.id = f.call_id left join guests g on g.id = f.guest_id where f.id = $1`, [c.p[0]]);
  if (!f) throw new HttpError(404, "This file was removed or replaced.");
  await eventFor(c, f.event_id);
  return new Response(new Uint8Array(Buffer.from(f.d, "base64")), {
    headers: { "content-type": f.type, "content-disposition": `inline; filename="file.${ENDING[f.type]}"; filename*=UTF-8''${encodeURIComponent(f.name).replace(/['()*]/g, (x) => `%${x.charCodeAt(0).toString(16)}`)}`,
      "cache-control": "private, no-store", "x-content-type-options": "nosniff", "x-robots-tag": "noindex" },
  });
});
/** Takes away a file a guest kept from the call list. */
on("DELETE", "/guests/:id/files/:id", "team", async (c) => {
  const g = await guestFor(c, c.p[0]);
  await q(`delete from call_files where guest_id = $1 and id = $2`, [g.id, c.p[1]]);
  return guestFor(c, g.id);
});
/** Takes them off the call list only. A guest stays a guest, and keeps their files. */
on("DELETE", "/calls/:id", "team", async (c) => {
  const k = await callFor(c, c.p[0]);
  if (k.guest_id) {
    const names = Object.fromEntries(fieldsOf(await eventFor(c, k.event_id) as Parameters<typeof fieldsOf>[0]).map((f) => [f.id, f.label]));
    await q(`update call_files set guest_id = $2, call_id = null, label = coalesce($3::jsonb ->> field, 'File') where call_id = $1`, [k.id, k.guest_id, JSON.stringify(names)]);
  }
  await q(`delete from calls where id = $1`, [k.id]);
  return { ok: true };
});
/** Adds them to the guest list, puts them back if they were removed, or connects them to a guest who is already there with the same contact (`link`). */
on("POST", "/calls/:id/guest", "team", async (c) => {
  const k = await callFor(c, c.p[0]);
  if (k.guest_id && !k.guest_removed) return k;
  const e = await eventFor(c, k.event_id);
  if (c.body.link) {
    const g = new RegExp(`^${UUID}$`).test(String(c.body.link)) && await one(`select ${GUEST} from guests g where g.id = $1 and g.event_id = $2 and g.removed_at is null`, [c.body.link, e.id]);
    if (!g) throw new HttpError(404, "Guest not found.");
    if (g.call) throw new HttpError(409, `${g.name} is already connected to another person on the call list.`);
    const notes = [...new Set([g.notes, k.remark].filter(Boolean))].join("\n");
    if (notes.length > NOTES) throw bad("The guest's notes and this remark are too long together. Shorten one of them first.");
    await q(`with l as (update calls set guest_id = $2 where id = $1 and guest_id is not distinct from $6::uuid returning id)
       update guests set phone = coalesce(phone, $3), email = coalesce(email, $4), notes = $5 where id = $2 and exists (select 1 from l)`,
      [k.id, g.id, k.phone, k.email, notes || null, k.guest_id]);
    return callNow(c, k.id);
  }
  if (!c.body.anyway) {
    const twin = await one(`select id, name, number, exists (select 1 from calls where guest_id = guests.id) taken from guests where event_id = $1 and removed_at is null and (email = $2
      or (length($3) = 9 and right(regexp_replace(phone, '\\D', '', 'g'), 9) = $3)) order by taken, number limit 1`, [e.id, k.email, (k.phone ?? "").replace(/\D/g, "").slice(-9)]);
    if (twin) throw new HttpError(409, `${twin.name} (No. ${String(twin.number).padStart(3, "0")}) is already on the guest list with the same contact.`, { twin });
  }
  if (k.guest_id) {
    if (e.status === "cancelled") throw new HttpError(409, "This event is cancelled.");
    await putBack(k.guest_id, e, Boolean(c.body.force));
    return callNow(c, k.id);
  }
  await addGuests(c, e, [{ name: k.name, email: k.email, phone: k.phone, notes: k.remark, paid: c.body.paid, method: c.body.method }], "added", Boolean(c.body.force), k.id);
  return callNow(c, k.id);
});

/* ---------- emails to guests ---------- */
on("POST", "/guests/:id/send-pass", "team", async (c) => {
  const g = await guestFor(c, c.p[0]);
  const e = await eventFor(c, g.event_id);
  if (!g.email) throw bad("This guest has no email address.");
  if (g.removed_at || e.status === "cancelled") throw bad("This pass is no longer valid.");
  let png: Buffer | null = c.body.png ? Buffer.from(String(c.body.png), "base64") : null;
  if (png && (png.length > 2e6 || png.subarray(1, 4).toString() !== "PNG")) png = null;
  try {
    await sendPass(g, e, png);
  } catch (err) {
    if (err instanceof HttpError) throw err;
    console.error("pass email", err);
    await q(`update guests set pass_status = 'failed' where id = $1`, [g.id]);
    throw new HttpError(502, /auth|535|credentials/i.test(String(err))
      ? "The email account refused the login. Check SMTP_USER and SMTP_PASS."
      : `The email to ${g.email} couldn't be sent. Check the address and try again.`);
  }
  await q(`update guests set pass_status = 'sent', pass_sent_at = now() where id = $1`, [g.id]);
  return guestFor(c, g.id);
});
on("POST", "/guests/:id/announce", "admin", async (c) => {
  const g = await guestFor(c, c.p[0]);
  const subject = str(c.body.subject, 150, "Subject");
  const message = str(c.body.message, 5000, "Message");
  if (!g.email || !subject || !message) throw bad("Add a subject and a message.");
  try {
    await sendAnnouncement(g, await eventFor(c, g.event_id), subject, message);
  } catch (err) {
    if (err instanceof HttpError) throw err;
    console.error("announcement", err);
    throw new HttpError(502, `The email to ${g.email} couldn't be sent.`);
  }
  return { ok: true };
});

/* ---------- the door ---------- */
on("POST", "/events/:id/checkin", "user", async (c) => {
  const e = await eventFor(c, c.p[0]);
  if (e.status === "cancelled") return { verdict: "cancelled" };
  const byId = typeof c.body.guestId === "string" && new RegExp(`^${UUID}$`).test(c.body.guestId);
  const code = String(c.body.code ?? "").trim().toUpperCase();
  const g = byId
    ? await one(`select ${DOOR}, g.event_id from guests g where g.id = $1 and g.event_id = $2`, [c.body.guestId, e.id])
    : await one(`select ${DOOR}, g.event_id from guests g where g.code = $1`, [code]);
  if (!g) return { verdict: "unknown" };
  if (g.event_id !== e.id) return { verdict: "other_event" };
  if (g.removed_at) return { verdict: "removed", guest: g };
  // Offline scans arrive later with the time they really happened.
  let at = new Date(c.body.at ?? Date.now());
  if (!(at.getTime() > Date.now() - 7 * 864e5 && at.getTime() < Date.now())) at = new Date();
  if (!g.checked_in_at && doorDay(e, at) !== "open") return { verdict: "not_today", guest: g };
  const done = await one(
    `update guests set checked_in_at = $2, checked_in_by = $3, checked_in_by_name = $4 where id = $1 and checked_in_at is null and removed_at is null returning checked_in_at`,
    [g.id, at.toISOString(), c.user.id, c.user.name]);
  const now = await one(`select ${DOOR} from guests g where g.id = $1`, [g.id]);
  return { verdict: done ? "in" : "already", guest: now };
});
on("POST", "/guests/:id/undo-checkin", "team", async (c) => {
  const g = await guestFor(c, c.p[0]);
  await q(`update guests set checked_in_at = null, checked_in_by = null, checked_in_by_name = null where id = $1`, [g.id]);
  return { ok: true };
});
on("GET", "/events/:id/staff", "admin", async (c) => ({
  staff: await q(`select u.id, u.name, u.email from event_staff s join users u on u.id = s.user_id where s.event_id = $1 order by u.name`, [c.p[0]]),
  invites: await q(`select id, email from invites where kind = 'staff' and event_id = $1 and expires_at > now() order by created_at`, [c.p[0]]),
}));
on("POST", "/events/:id/staff", "admin", async (c) => {
  const e = await eventFor(c, c.p[0]);
  const to = email(c.body.email, true)!;
  const url = link(c, `/join/${await invite("staff", to, 24 * 14, e.id)}`);
  const sent = await emailLink(to, `Helping at the door for ${e.title}`,
    ["Hello,", `${c.user.name} added you to the door team for ${e.title}. You can scan the guests' passes with your own phone.`, "To get started, open this page:"],
    url, [`The link works for 14 days and is only for ${to}. If you weren't expecting this, you can ignore this email.`]);
  return { sent, url };
});
on("DELETE", "/events/:id/staff/:id", "admin", async (c) => {
  await q(`delete from event_staff where event_id = $1 and user_id = $2`, c.p);
  await q(`delete from invites where event_id = $1 and id = $2`, c.p);
  return { ok: true };
});

/* ---------- public ---------- */
/** What the home page shows. Never send the meeting link (kept in "location" for online events), the pass note or guest numbers. */
on("GET", "/public/home", "open", async () => {
  const over = `coalesce(e.ends_at, e.starts_at + interval '6 hours') <= now()`;
  const list = (past: boolean) => q(
    `select e.id, e.title, e.starts_at, e.ends_at, e.online, p.id programme_id, p.title programme, case when e.online then null else e.location end as location,
       case when e.online then null else e.map_url end as map_url, e.description, e.agenda, e.age_limit, e.price::float8 price, e.image_id,
       coalesce(e.capacity <= (select count(*) from guests g where g.event_id = e.id and g.removed_at is null), false) as "full"
     from events e left join programmes p on p.id = e.programme_id and p.live
     where e.status = 'live' and ${past ? over : `not (${over})`}
     order by e.starts_at ${past ? "desc" : "asc"} limit ${past ? 60 : 24}`);
  const [next, past, programmes] = await Promise.all([list(false), list(true),
    q(`select ${PROGRAMME} from programmes p where p.live order by p.position, p.created_at`)]);
  // Vercel keeps the answer for a minute, so a busy day doesn't mean a database query per visitor.
  return new Response(JSON.stringify({ programmes, next, past }), { headers: { "content-type": "application/json", "cache-control": "public, max-age=0, s-maxage=60" } });
});
const passFor = (code: string) => one(
  `select g.name, g.number, g.code, e.title, e.starts_at, e.ends_at, e.location, e.map_url, e.online, e.status, g.removed_at
   from guests g join events e on e.id = g.event_id where g.code = $1`, [code.toUpperCase()]);
on("GET", "/public/pass/:t", "open", async (c) => {
  await limit(`pass:${c.ip}`, 120);
  const g = await passFor(c.p[0]);
  if (!g) throw new HttpError(404, "Pass not found.");
  return { ...g, valid: !g.removed_at && g.status !== "cancelled", removed_at: undefined, status: undefined };
});
// WhatsApp and other chat apps are sent here for /pass/CODE (see vercel.json), to show a picture under the link.
// The drawing code is loaded only when it is needed, so a problem in it can never stop the rest of the site.
const previewFor = async (c: Ctx) => {
  await limit(`preview:${c.ip}`, 600);
  const g = await passFor(c.p[0]);
  // The meeting link of an online event is kept out of the picture.
  return g && !g.removed_at && g.status !== "cancelled" ? { ...g, location: g.online ? null : g.location } as Row : null;
};
on("GET", "/public/preview/:t", "open", async (c) => {
  const [{ previewPage }, g] = await Promise.all([import("./preview.js"), previewFor(c)]);
  return new Response(previewPage(c.origin, c.p[0].toUpperCase(), g),
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
});
on("GET", "/public/preview/:t/image", "open", async (c) => {
  const g = await previewFor(c);
  if (!g) throw new HttpError(404, "Pass not found.");
  const { previewPng } = await import("./preview.js");
  return new Response(new Uint8Array(await previewPng(g)),
    { headers: { "content-type": "image/png", "cache-control": "public, max-age=0, s-maxage=300", "x-content-type-options": "nosniff", "x-robots-tag": "noindex" } });
});
on("POST", "/public/message", "open", async (c) => {
  await limit(`msg:${c.ip}`, 6);
  const name = str(c.body.name, 120, "Name");
  const message = str(c.body.message, 4000, "Message");
  if (!name || !message || message.length < 5) throw bad("Please add your name and a short message.");
  const m = { name, email: email(c.body.email, true)!, phone: phone(c.body.phone), message };
  await q(`insert into messages (name, email, phone, message) values ($1, $2, $3, $4)`, [m.name, m.email, m.phone, m.message]);
  // It is saved in the admin area by now, so a mail problem must not tell the visitor it failed.
  if (mailReady()) await sendContact(m).catch((e) => console.error("Contact message saved, but not emailed:", e));
  return { ok: true };
});
on("GET", "/messages", "admin", async () => q(
  `select m.id, m.name, m.email, m.phone, m.message, m.done, m.created_at, coalesce(r.list, '[]'::json) replies
   from messages m left join lateral (select max(at) last, json_agg(json_build_object(
       'id', id, 'body', body, 'by', sent_by_name, 'at', at, 'inbound', inbound, 'from', from_email) order by at) list
     from message_replies where message_id = m.id) r on true
   order by m.done, greatest(m.created_at, r.last) desc limit 300`));
/** Brings in what customers wrote back. The page asks for this each time it is opened. */
on("POST", "/messages/sync", "admin", async () => {
  if (!canReadReplies()) return { ready: false, inbox: inbox(), added: 0 };
  // Conversations go quiet, so only recent ones that we answered are looked up.
  const open = await q(`select m.id, m.reply_key from messages m join message_replies r on r.message_id = m.id
    group by m.id having max(r.at) > now() - interval '90 days' order by max(r.at) desc limit 40`);
  if (!open.length) return { ready: true, added: 0 };
  const known = await q(`select mail_id from message_replies where mail_id is not null and message_id = any($1::uuid[])`, [open.map((m) => m.id)]);
  let found;
  try {
    const { fetchReplies } = await import("./inbox.js"); // loaded only here, so it can't slow down or stop anything else
    found = await fetchReplies(open.map((m) => m.reply_key), new Set(known.map((k) => k.mail_id)));
  } catch (e) {
    console.error("inbox", e);
    throw new HttpError(502, "Couldn't check Gmail for new replies.");
  }
  let added = 0;
  for (const f of found) {
    // A new answer puts the conversation back on the list of things to do.
    const [row] = await q(`with r as (insert into message_replies (message_id, body, sent_by_name, at, inbound, mail_id, from_email)
        select id, $2, $3, $4, true, $5, $6 from messages where reply_key = $1 on conflict (message_id, mail_id) do nothing returning message_id)
      update messages set done = false where id in (select message_id from r) returning id`, [f.key, f.body, f.name, f.at, f.mailId, f.from]);
    if (row) added++;
  }
  return { ready: true, added };
});
on("POST", "/messages/:id/reply", "admin", async (c) => {
  const text = str(c.body.reply, 5000, "Reply");
  if (!text) throw bad("Write a reply first.");
  const m = await one(`select id, name, email, message, reply_key from messages where id = $1`, [c.p[0]]);
  if (!m) throw new HttpError(404, "Message not found.");
  try {
    await sendReply(m, text);
  } catch (e) {
    if (e instanceof HttpError) throw e;
    console.error("reply", e);
    throw new HttpError(502, `The email to ${m.email} couldn't be sent. Please try again.`);
  }
  await q(`with r as (insert into message_replies (message_id, body, sent_by, sent_by_name) values ($1, $2, $3, $4))
           update messages set done = true where id = $1`, [m.id, text, c.user.id, c.user.name]);
  return { ok: true };
});
on("POST", "/messages/:id/done", "admin", async (c) => {
  await q(`update messages set done = $2 where id = $1`, [c.p[0], Boolean(c.body.done)]);
  return { ok: true };
});

/* ---------- entry point ---------- */
function json(data: unknown, status = 200, setCookie?: string) {
  const h = new Headers({ "content-type": "application/json", "cache-control": "no-store" });
  if (setCookie) h.set("set-cookie", setCookie);
  return new Response(JSON.stringify(data ?? { ok: true }), { status, headers: h });
}
export async function handle(req: Request): Promise<Response> {
  try {
    const url = new URL(req.url);
    const path = `/${(url.searchParams.get("path") ?? url.pathname.replace(/^\/api\/?/, "")).replace(/^\/+|\/+$/g, "")}`;
    const hit = routes.find(([m, re]) => m === req.method && re.test(path));
    if (!hit) return json({ error: "Not found." }, 404);
    // Browsers can't add this header from another website, so other sites can't act as a logged-in admin.
    if (req.method !== "GET" && req.headers.get("x-sob") !== "1") return json({ error: "Request refused." }, 403);
    const user = (await currentUser(req)) as User;
    if (hit[2] !== "open" && !user) return json({ error: "Please log in." }, 401);
    if (hit[2] === "team" && user.role === "staff") return json({ error: "Door staff can't do that." }, 403);
    if (hit[2] === "admin" && user.role !== "admin") return json({ error: "Only admins can do that." }, 403);
    if (hit[2] === "owner" && !user.owner) return json({ error: "Only the main admin can do that." }, 403);
    let body: Row = {};
    if (req.method !== "GET" && req.method !== "DELETE") {
      const parsed = await req.json().catch(() => ({}));
      if (parsed && typeof parsed === "object") body = parsed;
    }
    const r = await hit[3]({
      req, user, body, p: hit[1].exec(path)!.slice(1),
      ip: req.headers.get("x-real-ip") ?? "local",
      origin: `${process.env.VERCEL ? "https" : url.protocol.replace(":", "")}://${req.headers.get("x-forwarded-host") ?? url.host}`,
    });
    return r instanceof Response ? r : json(r);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message, ...e.extra }, e.status);
    console.error(e);
    const setup = /DATABASE_URL/.test(String(e));
    return json({ error: setup ? (e as Error).message : "Something went wrong on our side. Please try again." }, 500);
  }
}
