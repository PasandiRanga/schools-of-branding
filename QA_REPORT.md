# Schools of Branding: QA report

Date: 23 Dec 2026. Covers the website, accounts, programme booking, payments, tickets, the admin area, the database and what is live on Vercel.

**How it was tested:** every public page was checked on desktop and on a phone-sized screen. The whole booking journey was run in the browser (sign in, join a free session, pay by bank transfer, upload a slip, admin approves, check in at the door). Unusual booking cases were tested directly against the database in a transaction that was rolled back afterwards. Security was checked with Supabase's advisor and by trying to break in as an ordinary member. All the code was reviewed.

**Overall:** the core works. People can sign up, join free and paid programmes, get a QR ticket, and admins can approve payments and check people in. Data is well protected. But **the site is not ready for real customers yet.** Nothing new is live, sign-up emails won't reach the public, payments and emails aren't connected, and three booking bugs can lose a paid seat or overbook a workshop.

---

## 1. Launch blockers (must fix before real users)

| # | Problem | Why it matters | Fix |
|---|---------|----------------|-----|
| L1 | **Production still runs the old first version.** The live site is built from `main`, at the "Build issue" commit: homepage only. The other pages are on a `develop` preview, and the whole booking system is uncommitted on this computer. | Visitors see none of the work. | Commit, merge `develop` into `main`, deploy. |
| L2 | **Vercel env vars unconfirmed.** `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` couldn't be checked (no permission). | Without them, login and programmes are blank on the live site. | Add both in Vercel → Settings → Environment Variables. |
| L3 | **Sign-up confirmation emails won't reach the public.** Supabase's built-in email only delivers to your own team's addresses, and only a few per hour. | New users never get the confirm link, so they can't log in or book. | Connect your own email sender (e.g. Resend) in Supabase → Auth → SMTP. |
| L4 | **Supabase Auth URLs.** The Site URL and redirect URLs must point at the real domain. | Confirm and reset links would send people to localhost or fail. | Supabase → Auth → URL Configuration. |
| L5 | **Ticket emails are off** (`RESEND_API_KEY`, `TICKET_FROM_EMAIL`, `SITE_URL` not set). | Attendees only see their ticket on the site, not in email. | Set the secrets and verify your sending domain in Resend. |
| L6 | **Card payments (PayHere) are off.** There's no merchant account and no secrets set. | Only bank transfer works; the site says so politely. | Get a PayHere merchant account, add the 4 secrets, test in sandbox. |
| L7 | **Bank details are placeholders** ("Your Bank PLC", "0000 0000 0000") in `src/data/payments.ts`. | People would transfer to nothing. | Put in the real account. |
| L8 | **Contact form is fake.** It shows "Thanks" but sends nothing, and displays "This is a demo form…". | Enquiries are silently lost. | Save messages to the database and email the team (see B-list). |
| L9 | **No Terms, Privacy or Refund policy pages.** | PayHere requires all three (plus contact details) before approving a merchant. Sri Lanka's data protection law also expects a privacy notice, since you collect names, phones and payment slips. | Write and add the three pages; link them in the footer and at checkout. |
| L10 | **No real programmes exist.** | The Programmes page shows "new programmes are on the way". | Create and publish them from Admin. |

## 2. Bugs found (need fixing)

> **Update, 23 Dec:** B1, B2, B3 and B4 are **fixed** and re-tested.
>
> - **Database:** migration `20261223000006_fix_payment_and_capacity_bugs.sql`, applied.
> - **B1:** a late card payment now confirms the ticket and closes the bank-transfer booking. If the person already had a ticket, the card booking is marked "Refund needed".
> - **B2:** a slip for an expired hold is accepted only if a seat is still free.
> - **B3:** approving into a full programme asks the admin to confirm, and notes "over capacity".
> - **B4:** expired holds show "Hold expired" with a way to book again, and have their own admin filter.
>
> **Second update, 23 Dec:** B5 to B9 are **fixed** and tested (migration `20261223000007_admin_tools_cancellations_contact.sql`, Edge Function `notify`).
>
> - **B5:** free tickets have a "Can't make it? Cancel" button.
> - **B6:** attendee list has **Mark paid** (cash or checked transfer), **Cancel** (paid tickets become "Refund due") and **Mark refunded**, a "Refund due" filter and counters.
> - **B7:** setting a programme to Cancelled asks first, cancels every booking, flags refunds, and emails attendees (once Resend is set up).
> - **B8:** every page has its own title and description; programme pages use the programme's title and summary.
> - **B9:** footer icons appear only for links filled in `SOCIAL_LINKS` (src/data/content.ts).
> - **Also built:** the contact form now saves messages (Admin › Messages, emailed to `CONTACT_INBOX_EMAIL`), with spam and flood protection; draft Terms, Privacy and Refund pages linked from the footer, sign up and booking.
>
> Still open: B10, B11, B12 and the launch blockers that need your accounts (section 1).

**Confirmed by testing against the database:**

- **B1. Paid but no ticket (money lost).** A person starts paying by card, then clicks "Pay by bank transfer instead" before PayHere reports back. When the card payment lands, confirming it fails with a duplicate-booking error. PayHere keeps retrying, the person has paid, and no ticket is ever issued.
  *Fix:* when a card payment arrives, confirm it and cancel the newer unpaid bank-transfer hold instead of failing.
- **B2. Late slips are accepted after the seat was given away.** The 48-hour bank-transfer hold expires and the seat goes to someone else, but the first person can still upload a slip.
  *Fix:* refuse slips once the hold has expired and tell them to book again.
- **B3. Admins can overbook.** Approving a slip doesn't check capacity. In the test, 2 people were confirmed for 1 seat.
  *Fix:* block approval when the programme is full, or warn the admin and ask them to confirm.

**Found in the code and the browser:**

- **B4. Expired holds never look expired.** Unpaid bookings stay "Awaiting payment / Complete payment" forever, with "seat held until <a date in the past>". The admin "Awaiting payment" list fills up with stale holds.
  *Fix:* show them as "Expired" and hide them from the admin counts.
- **B5. Attendees can't cancel a free booking.** The database allows it, but there's no button on the ticket. No-shows keep seats that others could use.
- **B6. Admins can't handle money exceptions.** These are needed for real operations:
  - cancel or refund a confirmed ticket
  - record a cash or walk-in payment
  - approve a bank booking where the slip was sent by WhatsApp
- **B7. Cancelling a programme notifies nobody.** Attendees aren't told, and nothing tracks who needs a refund.
- **B8. Every page has the same browser title**, and programme pages have no description or share preview. This hurts Google results and WhatsApp/Facebook link previews.
- **B9. Social media icons in the footer link nowhere** (`#`).
- **B10. Leaked-password protection is off** in Supabase Auth. It's a dashboard toggle.
- **B11. Phone numbers aren't checked at sign-up.** Anything can be typed, and PayHere needs a valid mobile number.
- **B12. Two test slip files are left in the `payment-slips` storage bucket.** Delete them in the Supabase dashboard.

## 3. Content that is placeholder or makes promises the site doesn't keep

- **Numbers:** "1200+ entrepreneurs trained", "60+ workshops" and "4.9/5" are template figures. Use your real numbers or remove them.
- **Testimonials:** they use made-up names (Nethmi Perera, Dilan Fernando, Ama Wickrama). Fake testimonials are a trust and consumer-law risk. Replace them with real quotes, with permission.
- **Mentors:**
  - Four mentors are invented: Rahul Mendis, Ishara Fonseka, Tharindu Silva and Nadeesha Perera.
  - The founders' photos are stock photos.
  - Replace them with real people and photos.
- **Promises in the copy that the site doesn't deliver yet:**
  - "Certificate of completion" (Pricing): not built.
  - "Create an account and we'll email you when they open" (Programmes): no announcement emails exist.
  - "Meeting links … sent to your email ahead of each live session" (FAQ): only one email is sent, at confirmation, and only once email is set up. There are no reminders.
- **Pricing doesn't match real programmes:**
  - The Pricing page says "On request" and "Reserve", while real programmes show fixed LKR prices.
  - The six programme tracks on the Programmes page are fixed text, not linked to real dates.
  - Decide whether Pricing explains "free vs paid" in general, or remove it.
- **"Workshops & events" and "Partner with us"** in the footer both just open Contact.

## 4. Features not built yet (recommended next)

**Needed for day-to-day running:**
1. A contact form that saves enquiries and emails the team (fixes L8).
2. Emails:
   - "booking received / bank details"
   - "slip rejected, here's why"
   - "reminder 24 h before, with the meeting link"
   - "programme cancelled"
3. Admin money tools: refund or cancel a ticket, manual or cash booking, approve without a slip (fixes B6, B7).
4. Expire unpaid holds automatically and free the seats (fixes B4).
5. Legal pages: Terms, Privacy, Refund policy (fixes L9).

**Valuable soon after:**
6. A waitlist when a programme is full, with an automatic email when a seat frees up.
7. Announcement emails to members who opted in when a new programme is published (the sign-up form already asks for this permission).
8. Real SEO per page and per programme: titles, descriptions, share images (B8).
9. Members can delete their account and download their data (privacy law).
10. Certificates of completion for people who were checked in, or remove the promise.
11. A simple admin dashboard across all programmes: revenue, sign-ups, attendance rate.

**Nice to have:**

12. Multi-session programmes (e.g. 4 weekly classes under one ticket). Today each programme is a single date.
13. Discount or promo codes, and group bookings.
14. Website analytics (Vercel Analytics is one click).

## 5. Housekeeping

- **Leftover template files:** `src/About.tsx`, `src/Page.tsx`, `src/cms.ts`, `src/Pricing.tsx` and others in the top of `src/` are unused files from the original export. The `isomorphic-dompurify` package may only be used by them. Remove them to keep the project clean.
- **Package name:** `package.json` is still named `brightpath-copy`.
- **Unknown addresses return a normal page:** visiting one shows the 404 page but returns status 200, which is normal for this kind of single-page site. Vercel can be set to return a real 404 if needed.

## 6. What passed

- **Visitors:** all public pages load with no broken images, no horizontal scrolling on phones, and no double dashes.
- **Sign-up and login:**
  - Sign-up, login, forgot password and the expired reset-link message all work.
  - After logging in, people return to the page they came from.
- **Booking:**
  - Free join gives an instant QR ticket, and online sessions include the meeting link.
  - Paid bank transfer works: hold, slip upload, admin approval, ticket.
  - Seat counts and "fully booked" work, and two people can't grab the last seat at once.
- **Admin:**
  - Create and edit programmes, with clear error messages, image upload and private meeting links.
  - Attendee list with filters, search, CSV export, slip viewing, approve and reject.
  - Check-in at the door, which also catches a ticket that's already been checked in.
- **Security:**
  - Visitors and members get a 404 on admin pages.
  - The database refuses programme creation, role changes and admin functions from non-admins.
  - Meeting links and payment slips are private, and members can only see their own bookings.
  - Supabase's performance advisor found no problems. The security advisor raised only the expected warnings for the booking functions (they check permissions themselves) and the leaked-password toggle (B10).
