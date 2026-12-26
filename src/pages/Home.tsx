import { PAGES_ON } from "../config";
import { useHomeData } from "../hooks/useHomeData";
import ProgrammeCards from "../components/ProgrammeCards";
import Hero from "../components/Hero";
import {
  HowItWorks,
  WhyUs,
  Formats,
  Testimonials,
  Pricing,
} from "../components/Sections";
import UpcomingEvents from "../components/UpcomingEvents";
import FAQ from "../components/FAQ";
import ContactCTA from "../components/ContactCTA";

export default function Home() {
  const { data, failed, openProgramme, details } = useHomeData();
  return (
    <>
      <Hero />
      <ProgrammeCards list={data?.programmes ?? null} failed={failed} onOpen={(p) => openProgramme(p.id)} />
      <UpcomingEvents home next={data?.next ?? null} past={data?.past ?? []} failed={failed} onProgramme={openProgramme} />
      {details}
      <HowItWorks />
      <WhyUs />
      <Formats />
      <Testimonials />
      {PAGES_ON && <Pricing />}
      <FAQ />
      <ContactCTA />
    </>
  );
}
