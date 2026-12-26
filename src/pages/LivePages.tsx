import { Mail, Phone } from "lucide-react";
import { CallText } from "../components/CallButton";
import ContactCTA from "../components/ContactCTA";
import FAQ from "../components/FAQ";
import MessageForm from "../components/MessageForm";
import PageHeader from "../components/PageHeader";
import ProgrammeCards from "../components/ProgrammeCards";
import Mentors from "../components/Mentors";
import UpcomingEvents from "../components/UpcomingEvents";
import { BUSINESS } from "../data/content";
import { useHomeData } from "../hooks/useHomeData";

export function ProgrammesPage() {
  const { data, failed, openProgramme, details } = useHomeData();
  return (
    <>
      <PageHeader title="Pick a" highlight="programme" sub="The courses we teach. Open one to see what it covers and when it is held next." />
      <ProgrammeCards page list={data?.programmes ?? null} failed={failed} onOpen={(p) => openProgramme(p.id)} />
      {details}
      <ContactCTA />
    </>
  );
}
export function EventsPage() {
  const { data, failed, openProgramme, details } = useHomeData();
  return (
    <>
      <PageHeader title="Our" highlight="events" sub="See when and where our programmes are held, and the events we have already hosted." />
      <UpcomingEvents next={data?.next ?? null} past={data?.past ?? []} failed={failed} onProgramme={openProgramme} />
      {details}
    </>
  );
}
export function MentorsPage() {
  return (
    <>
      <PageHeader title="Meet your" highlight="mentors" sub="The people who teach at Schools of Branding." />
      <Mentors />
      <ContactCTA />
    </>
  );
}
export function ContactPage() {
  return (
    <>
      <PageHeader title="Get in" highlight="touch" sub="Call us to register for an event, or send us a message with any question." />
      <section className="section">
        <div className="container contact-grid">
          <div className="contact-ways">
            <div><Phone size={24} /><span><b>Register by phone</b><CallText label={BUSINESS.phone} /></span></div>
            <div><Mail size={24} /><span><b>Email us</b><a href={`mailto:${BUSINESS.email}`}>{BUSINESS.email.split("@")[0]}<wbr />@{BUSINESS.email.split("@")[1]}</a></span></div>
          </div>
          <MessageForm />
        </div>
      </section>
      <FAQ />
    </>
  );
}
