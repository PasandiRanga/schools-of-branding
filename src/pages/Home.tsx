import Hero from "../components/Hero";
import {
  Programmes,
  About,
  HowItWorks,
  WhyUs,
  Founders,
  Formats,
  Testimonials,
  Pricing,
} from "../components/Sections";
import FAQ from "../components/FAQ";
import ContactCTA from "../components/ContactCTA";

export default function Home() {
  return (
    <>
      <Hero />
      <Programmes />
      <About />
      <HowItWorks />
      <WhyUs />
      <Founders />
      <Formats />
      <Testimonials />
      <Pricing />
      <FAQ />
      <ContactCTA />
    </>
  );
}
