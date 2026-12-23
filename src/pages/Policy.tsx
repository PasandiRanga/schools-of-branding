import { Link } from "react-router-dom";
import PageHeader from "../components/PageHeader";
import { BUSINESS } from "../data/content";
import { BANK_DETAILS } from "../data/payments";

/*
  DRAFT POLICIES. Written to match how the booking system works, but they are not legal advice.
  Have the owners (and ideally a lawyer) check them before launch, especially the refund windows
  in REFUND_RULES and the business details in BUSINESS (src/data/content.ts).
*/
const UPDATED = "23 December 2026";
const REFUND_RULES = {
  fullRefundDays: 7, // cancel at least this many days before the start for a full refund
};
const BANK_DETAILS_HOLD = BANK_DETAILS.holdHours;

type Kind = "terms" | "privacy" | "refunds";

export default function Policy({ kind }: { kind: Kind }) {
  const page = PAGES[kind];
  return (
    <>
      <PageHeader title={page.title} sub={`Last updated ${UPDATED}`} />
      <section className="section" style={{ paddingTop: 0 }}>
        <div className="container legal">{page.body}</div>
      </section>
    </>
  );
}

const contactLine = (
  <>
    email <a href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a>
    {BUSINESS.phone && <>, call {BUSINESS.phone}</>}, or use our <Link to="/contact">contact form</Link>
  </>
);

const who = (
  <>
    {BUSINESS.name}
    {BUSINESS.address ? `, ${BUSINESS.address}` : ", Sri Lanka"}
  </>
);

const PAGES: Record<Kind, { title: string; body: React.ReactNode }> = {
  terms: {
    title: "Terms of service",
    body: (
      <>
        <p>
          These terms cover your use of this website and your bookings for our programmes, workshops and
          sessions. The website is run by {who} ("we", "us"). By creating an account or booking a place you
          agree to these terms.
        </p>

        <h2>Your account</h2>
        <ul>
          <li>Give your real name and an email address you check. We send tickets and updates there.</li>
          <li>Keep your password private. You're responsible for bookings made from your account.</li>
          <li>One account per person. Each ticket is for the person named on it.</li>
        </ul>

        <h2>Booking a place</h2>
        <ul>
          <li>Prices are shown in Sri Lankan rupees (LKR) and include any charges we add.</li>
          <li>
            Your place is confirmed only when you receive a ticket. For card payments that happens straight
            after payment. For bank transfers it happens once we've checked your slip.
          </li>
          <li>
            While you pay, we hold a seat for you: 30 minutes for card payments and {BANK_DETAILS_HOLD} hours
            for bank transfers. If the hold runs out, the seat may go to someone else.
          </li>
          <li>Seats are limited. If a programme is full we can't accept further bookings.</li>
          <li>Card payments are processed securely by PayHere. We never see or store your card details.</li>
        </ul>

        <h2>Attending</h2>
        <ul>
          <li>Bring your ticket (on your phone is fine). We scan the QR code at the door.</li>
          <li>Online sessions: please don't share the meeting link with people who haven't booked.</li>
          <li>
            We may ask anyone who disrupts a session or treats others disrespectfully to leave, without a
            refund.
          </li>
          <li>
            We sometimes take photos or recordings at events for our own promotion. Tell the host on the day
            if you'd prefer not to appear.
          </li>
        </ul>

        <h2>Changes and cancellations</h2>
        <p>
          We may need to change a programme's date, time, venue or speaker. If we do, we'll tell you by email
          as early as we can. If we cancel a programme, you get a full refund. See our{" "}
          <Link to="/refunds">refund and cancellation policy</Link> for the details.
        </p>

        <h2>Course materials</h2>
        <p>
          Slides, worksheets, templates and recordings we share are for your own learning and your own
          business. Please don't resell or republish them.
        </p>

        <h2>Our responsibility</h2>
        <p>
          Our programmes teach practical skills, but results depend on how you apply them, so we can't
          promise any particular business outcome. Nothing in these terms limits rights you have under Sri
          Lankan consumer law.
        </p>

        <h2>Changes to these terms</h2>
        <p>
          We may update these terms. The date at the top shows when they last changed. Bookings already
          confirmed stay under the terms that applied when you booked.
        </p>

        <h2>Contact</h2>
        <p>Questions about these terms? Please {contactLine}.</p>
      </>
    ),
  },

  privacy: {
    title: "Privacy policy",
    body: (
      <>
        <p>
          This policy explains what personal information {who} collects through this website, why, and what
          you can ask us to do with it.
        </p>

        <h2>What we collect</h2>
        <ul>
          <li><strong>Account details:</strong> your name, email address, phone number (if you give it) and password (stored only in scrambled form).</li>
          <li><strong>Bookings:</strong> which programmes you book, how you paid, the amount, your ticket code and whether you checked in.</li>
          <li><strong>Payment slips:</strong> images or PDFs you upload when paying by bank transfer.</li>
          <li><strong>Card payments:</strong> handled by PayHere. We receive a payment reference and the amount, never your card number.</li>
          <li><strong>Messages:</strong> what you send through our contact form.</li>
          <li><strong>Marketing choice:</strong> whether you agreed to hear about new programmes.</li>
        </ul>

        <h2>Why we use it</h2>
        <ul>
          <li>To run your account, confirm your booking, send your ticket and let you in on the day.</li>
          <li>To check payments, prevent misuse and give refunds.</li>
          <li>To answer your questions and tell you about changes to a programme you've booked.</li>
          <li>To tell you about new programmes, only if you said yes. You can change this any time on your account page.</li>
        </ul>

        <h2>Who we share it with</h2>
        <p>We don't sell your information. We share it only with services that help us run the website:</p>
        <ul>
          <li>Supabase, which hosts our database, accounts and file storage.</li>
          <li>PayHere, which processes card payments.</li>
          <li>Our email provider, which delivers tickets and messages.</li>
          <li>Vercel, which hosts the website.</li>
        </ul>
        <p>Some of these services store data outside Sri Lanka. We may also share information when the law requires it.</p>

        <h2>How long we keep it</h2>
        <p>
          We keep booking and payment records for as long as we need them for accounting and tax purposes.
          Payment slips are kept until the booking is settled and any refund is done. You can ask us to delete
          your account at any time; we'll remove what we don't have to keep by law.
        </p>

        <h2>Your rights</h2>
        <p>
          You can ask to see the information we hold about you, correct it, or have it deleted, and you can
          stop marketing emails at any time. To do any of this, {contactLine}.
        </p>

        <h2>Cookies</h2>
        <p>
          We only use what's needed to keep you signed in. We don't use advertising or tracking cookies.
        </p>

        <h2>Changes</h2>
        <p>If we change this policy we'll update the date at the top, and tell you by email if the change is important.</p>
      </>
    ),
  },

  refunds: {
    title: "Refund and cancellation policy",
    body: (
      <>
        <p>
          We want this to be simple and fair. Here's what happens if you can't come, or if we have to cancel.
        </p>

        <h2>Free sessions</h2>
        <p>
          You can cancel a free booking yourself at any time before it starts: open your ticket and choose
          "Can't make it? Cancel". Your seat goes to someone else.
        </p>

        <h2>If you cancel a paid booking</h2>
        <ul>
          <li>
            <strong>{REFUND_RULES.fullRefundDays} days or more before the start:</strong> full refund.
          </li>
          <li>
            <strong>Less than {REFUND_RULES.fullRefundDays} days before the start:</strong> we can't refund, but
            you can give your place to someone else (tell us their name and email), or move it to a later run
            of the same programme if there's space.
          </li>
          <li>If you simply don't turn up, we can't offer a refund.</li>
        </ul>
        <p>To cancel a paid booking, {contactLine}, and include your ticket code.</p>

        <h2>If we cancel or change a programme</h2>
        <ul>
          <li>If we cancel, everyone who booked gets an email and a full refund.</li>
          <li>
            If we move the date, you can keep your place on the new date or ask for a full refund.
          </li>
        </ul>

        <h2>Paying twice by mistake</h2>
        <p>
          If you paid by card and by bank transfer for the same booking, or paid after your seat was already
          confirmed, we'll spot it and refund the extra payment in full.
        </p>

        <h2>How refunds are paid</h2>
        <ul>
          <li>Card payments are refunded to the same card through PayHere.</li>
          <li>Bank transfers are refunded to the account you tell us.</li>
          <li>
            We aim to send refunds within 7 working days of agreeing them. Your bank may take a few more days
            to show the money.
          </li>
        </ul>

        <h2>Questions</h2>
        <p>Please {contactLine}. We usually reply within one working day.</p>
      </>
    ),
  },
};

