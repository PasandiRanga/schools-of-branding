import { Link } from "react-router-dom";
import PageHeader from "../components/PageHeader";
import Mentors from "../components/Mentors";
import { Testimonials } from "../components/Sections";
import { ValuesGrid } from "../components/PageSections";
import ContactCTA from "../components/ContactCTA";

export default function About() {
  return (
    <>
      <PageHeader
        title="A school for"
        highlight="real founders"
        sub="Schools of Branding is an institute built on practical workshops, teaching budding entrepreneurs the craft of building brands people remember."
      >
        <Link to="/programmes" className="btn btn-lg btn-primary">
          Explore programmes
        </Link>
        <Link to="/mentors" className="btn btn-lg btn-outline">
          Meet the mentors
        </Link>
      </PageHeader>
      <ValuesGrid />
      <Mentors />
      <Testimonials />
      <ContactCTA />
    </>
  );
}
