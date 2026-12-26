import { lazy, Suspense, useEffect, useState } from "react";
import { PAGES_ON } from "../config";
import { api, type HomeData } from "../event/api";
import ProgrammeCards from "../components/ProgrammeCards";
import Hero from "../components/Hero";
import {
  About,
  HowItWorks,
  WhyUs,
  Founders,
  Formats,
  Testimonials,
  Pricing,
} from "../components/Sections";
import UpcomingEvents from "../components/UpcomingEvents";
import FAQ from "../components/FAQ";
import ContactCTA from "../components/ContactCTA";

const ProgrammeDetails = lazy(() => import("../components/ProgrammeDetails"));

export default function Home() {
  // Programmes and events both come from the admin area.
  const [data, setData] = useState<HomeData | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    api<HomeData>("GET", "/public/home").then((d) => active && setData(d), () => active && setFailed(true));
    return () => { active = false; };
  }, []);
  const shown = data?.programmes.find((p) => p.id === open);
  return (
    <>
      <Hero />
      <ProgrammeCards list={data?.programmes ?? null} failed={failed} onOpen={(p) => setOpen(p.id)} />
      <UpcomingEvents next={data?.next ?? null} past={data?.past ?? []} failed={failed} onProgramme={setOpen} />
      {shown && <Suspense fallback={null}><ProgrammeDetails p={shown} events={data!.next} onClose={() => setOpen(null)} /></Suspense>}
      <About />
      <HowItWorks />
      <WhyUs />
      <Founders />
      <Formats />
      <Testimonials />
      {PAGES_ON && <Pricing />}
      <FAQ />
      <ContactCTA />
    </>
  );
}
