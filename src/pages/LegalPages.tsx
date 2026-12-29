import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import PageHeader from "../components/PageHeader";
import { BUSINESS } from "../data/content";

/*
  Written to match what the site really does. Update both the text and the date when that changes:
  a new service that sees personal details, customer accounts, online payments and so on.
  Google's consent screen links to both pages, and needs the part about Google accounts.
*/
const UPDATED = "29 December 2026";

const Page = ({ title, children }: { title: string; children: ReactNode }) => (
  <>
    <PageHeader title={title} sub={`Last updated ${UPDATED}`} />
    <section className="section" style={{ paddingTop: 0 }}><div className="container"><div className="legal">{children}</div></div></section>
  </>
);

const contact = <>email <a href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a>, call <span style={{ whiteSpace: "nowrap" }}>{BUSINESS.phone}</span> or use our <Link to="/contact">contact form</Link></>;

export const PrivacyPage = () => (
  <Page title="Privacy policy">
    <p>{BUSINESS.name} runs workshops and events in Sri Lanka. This page explains which personal details we keep, why we keep them and what you can ask us to do with them.</p>

    <h2>What we collect</h2>
    <ul>
      <li><b>When you register for an event:</b> your name, phone number and email address, the price, what you have paid and how, and any notes needed for your booking.</li>
      <li><b>On the day:</b> whether you checked in, and at what time.</li>
      <li><b>When you contact us:</b> your name, email address, phone number if you give it, your message and our replies.</li>
      <li><b>When we call you about an event:</b> your contact details, whether you are interested, short notes about the call, and any other details or files you give us for the event.</li>
      <li><b>If you are on our team:</b> your name, email address and password. The password is stored only in a scrambled form that nobody can read.</li>
      <li><b>To stop misuse:</b> a scrambled form of your internet address when you send a message, open a pass or log in. We clear it after about a day.</li>
    </ul>
    <p>We don't take card payments on this website, so we never ask for your card number here.</p>

    <h2>Why we use it</h2>
    <ul>
      <li>To register you, send your QR pass and let you in at the door.</li>
      <li>To keep track of payments.</li>
      <li>To answer your messages and tell you about changes to an event.</li>
      <li>To tell you about events you may like to join. Ask us to stop at any time and we will.</li>
      <li>To keep the website safe from misuse.</li>
    </ul>

    <h2>Your pass</h2>
    <p>Your pass has its own web address with a private code. Anyone who has the link or a picture of the pass can see it, so please share it only with people you trust.</p>

    <h2>How we use Google user data</h2>
    <p>Visitors never need a Google account. The {BUSINESS.name} admin area has an Export button, which lets an admin save a guest list, call list or payment list to their own Google Drive as a Google Sheet. This is the only part of the website that connects to a Google account.</p>
    <ul>
      <li><b>What we access:</b> after the admin gives permission on Google's own screen, the website can create files in their Google Drive and work only with the files it created. It uses the Google permission called drive.file. It can't see, change or delete anything else in the admin's Google Drive, and it doesn't receive their Google password, contacts or emails.</li>
      <li><b>How we use it:</b> only to save the list the admin asked for, and to show them a link to the new sheet.</li>
      <li><b>How we store and protect it:</b> the permission is kept only in the admin's browser while the page is open, and runs out after about an hour. We never save it, or any other Google user data, on our servers. Everything is sent over a secure connection.</li>
      <li><b>Who we share it with:</b> nobody. We don't sell Google user data, use it for advertising or use it to train AI models.</li>
      <li><b>How to delete it:</b> the sheets belong to the admin, who can delete them in Google Drive at any time. They can also remove the website's permission in their <a href="https://myaccount.google.com/connections" target="_blank" rel="noreferrer">Google account settings</a>.</li>
    </ul>
    <p>{BUSINESS.name}'s use and transfer of information received from Google APIs follows the <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Google API Services User Data Policy</a>, including the Limited Use requirements.</p>

    <h2>Who else handles it</h2>
    <p>We don't sell your details. These services help us run the website and handle some details for us:</p>
    <ul>
      <li><b>Vercel</b> hosts the website.</li>
      <li><b>Neon</b> stores our database.</li>
      <li><b>Google</b> sends and receives our email, shows maps and fonts, and stores the lists our admins save to Google Drive.</li>
      <li><b>WhatsApp</b>, if we send your pass to you there.</li>
    </ul>
    <p>Some of these services keep information outside Sri Lanka. We may also have to share details if the law requires it.</p>

    <h2>How we protect it</h2>
    <p>Only our team can open the lists, each person with their own login, and door staff see only the events they work at. The website always uses a secure connection.</p>

    <h2>Cookies</h2>
    <p>We use one cookie, only to keep our team logged in. We don't use advertising or tracking cookies. Google may set its own cookies where a map is shown.</p>

    <h2>How long we keep it</h2>
    <p>We keep your details for as long as we need them to run our events, answer you and keep our payment records. You can ask us to delete them sooner.</p>

    <h2>Your choices</h2>
    <p>You can ask to see the details we have about you, correct them or have them deleted. We may need to keep some payment records if the law requires it. To ask, {contact}.</p>

    <h2>Changes to this policy</h2>
    <p>If this policy changes, we'll update this page and the date at the top.</p>
  </Page>
);

export const TermsPage = () => (
  <Page title="Terms of service">
    <p>These terms cover your use of this website and the events you join with {BUSINESS.name}. By using the website or registering for an event, you agree to them.</p>

    <h2>Registering for an event</h2>
    <ul>
      <li>To register, call us or send us a message. Our team will add you to the event.</li>
      <li>Please give us your real name and contact details that work, so your pass reaches you.</li>
      <li>Seats are limited. Your seat is confirmed when we send you a pass.</li>
      <li>Prices are in Sri Lankan rupees (LKR). Our team will tell you how to pay.</li>
    </ul>

    <h2>Your pass</h2>
    <ul>
      <li>Bring your pass on your phone or on paper. We scan its QR code at the door.</li>
      <li>Each pass lets one person in, once. Please don't share or copy it.</li>
    </ul>

    <h2>At the event</h2>
    <p>Please treat everyone with respect. We may ask someone who disrupts an event to leave.</p>

    <h2>Changes, cancellations and refunds</h2>
    <p>We may need to change the date, time, place or speaker of an event. If we do, or if we have to cancel it, we'll contact you using the details you gave us. If you can't come, or have a question about a refund, please contact us as early as you can.</p>

    <h2>Course materials</h2>
    <p>The slides, worksheets and other materials we share are for your own learning and your own business. Please don't sell or publish them.</p>

    <h2>Using this website</h2>
    <p>Please don't try to break into the website, misuse it or reach parts you haven't been invited to. The admin area is only for our team, and team members must keep their passwords private.</p>

    <h2>Our responsibility</h2>
    <p>We teach practical skills, but results depend on how you use them, so we can't promise a particular business result. Nothing in these terms takes away the rights you have under Sri Lankan law.</p>

    <h2>Your details</h2>
    <p>Our <Link to="/privacy">privacy policy</Link> explains how we look after your personal details.</p>

    <h2>Changes to these terms</h2>
    <p>If these terms change, we'll update this page and the date at the top.</p>

    <h2>Contact</h2>
    <p>If you have a question about these terms, {contact}.</p>
  </Page>
);
