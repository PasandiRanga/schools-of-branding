# Programmes, payments & tickets — setup

Everything is built and live on Supabase (free tier, Mumbai). Five things need **you**, because they involve your accounts, keys or bank details.

> **Switched off for now.** This guide covers the old Supabase bookings. The live admin area uses Neon: see [NEON_SETUP.md](NEON_SETUP.md).

## 1. Make yourself the first admin (2 min)

1. Open the site and **Create account** with your email. Confirm it from your inbox.
2. In Supabase: **SQL Editor → New query**, run:

   ```sql
   update public.profiles set role = 'admin' where email = 'YOUR-EMAIL@example.com';
   ```

3. Log out and in again. You'll see **Admin** in the nav. From then on, add other admins at **Admin → Admins** (they need an account first).

## 2. Vercel environment variables (2 min)

Vercel → your project → **Settings → Environment Variables**, add both (all environments), then redeploy:

| Name | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | `https://uufhndqwciasxcobjqzl.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | from `.env.example` |

The publishable key is designed to be public; the database's row-level security does the protecting.

## 3. Supabase Auth URLs (1 min)

Supabase → **Authentication → URL Configuration**:

- **Site URL**: your live site, e.g. `https://schoolsofbranding.lk`
- **Redirect URLs**: add `https://schoolsofbranding.lk/**` and `http://localhost:5173/**`

Without this, email-confirmation and password-reset links point to the wrong place.

> Supabase's built-in email sender only allows a few emails per hour, which is fine for testing but not for launch. Before launch, add your own SMTP under **Authentication → Emails → SMTP** (Resend works, see step 5).

## 4. Bank details (1 min)

Edit `src/data/payments.ts` with your real bank, branch, account name and number.

## 5. Server secrets: PayHere + ticket emails

Supabase → **Edge Functions → Secrets**, add:

| Secret | Value |
| --- | --- |
| `SITE_URL` | your live site, no trailing slash, e.g. `https://schoolsofbranding.lk` |
| `PAYHERE_MERCHANT_ID` | PayHere → Settings → Domains & Credentials |
| `PAYHERE_MERCHANT_SECRET` | the secret PayHere issues **for your domain** (see below) |
| `PAYHERE_MODE` | `sandbox` while testing, `live` when ready |
| `RESEND_API_KEY` | from resend.com → API Keys |
| `TICKET_FROM_EMAIL` | e.g. `Schools of Branding <tickets@schoolsofbranding.lk>` |
| `CONTACT_INBOX_EMAIL` | where contact form messages are emailed (and where attendees' replies to cancellation emails go), e.g. `schoolsofbranding.info@gmail.com` |

The `notify` function (programme cancelled emails + contact form alerts) uses the same Resend secrets. Without them, nothing is emailed, but everything is still saved: messages appear under **Admin › Messages** and refunds under **Refund due** on each programme's attendee list.

**PayHere**
- Start with a free **sandbox** account at sandbox.payhere.lk to test with fake cards.
- In PayHere go to **Integrations → Add Domain/App**, enter your live domain, and copy the merchant secret it gives you. Approval can take up to 24 hours. The secret only works for that domain.
- Payments are confirmed server-to-server by `payhere-notify`, so a ticket is only issued after PayHere really confirms the money. Closing the browser early doesn't matter.

**Resend (ticket emails)**
- Free plan: 3,000 emails/month. Verify your domain in Resend so emails come from your address and don't land in spam. Until then, Resend only delivers to your own address.

Until these are set, the site still works: card payment shows "Card payments aren't set up yet, please choose bank transfer", and tickets show on the site but aren't emailed.

---

## How it works day to day

**Admin**
- **Admin → New programme**: title, description, date/time (Sri Lanka time), format, venue, private meeting link, price (0 = free), seats, cover image. Save as *Draft*, then switch to *Published* to open bookings.
- **Attendees**: everyone booked, with filters, search, and CSV export. Bank-transfer bookings show **View slip / Approve / Reject**. Approving issues the ticket and emails it automatically.
- **Check-in**: scan the attendee's QR with your phone camera (it opens their ticket with a **Check in** button), or type the code on **Admin → Check-in**. Scanning a ticket twice is flagged.
- A programme with bookings can't be deleted (to protect payment records). Set it to *Cancelled* instead.
- **Past events**: Admin area > + Past event (or "Photos & details" on a held programme) adds the write-up and photos.

**Attendee**
- Free programme → **Join for free** → ticket immediately.
- Paid → **Pay online** (PayHere; seat held 30 min) or **Bank transfer** (seat held 48 h; upload the slip, then get the ticket after approval).
- **My account** shows every programme joined and profile details. **My passes** holds the QR passes and meeting links.

## Trying it locally

`supabase/seed.test.sql` (git-ignored) creates a test admin and test member on `@sob.test` emails. Run it in the SQL Editor, try the flow at `npm run dev`, then run the cleanup lines at the bottom of the file. **Don't leave these accounts in the live database.**
