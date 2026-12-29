import { Link } from "react-router-dom";
import PageHeader from "../components/PageHeader";
import { ProgrammesList } from "../components/PageSections";
import { Formats, HowItWorks } from "../components/Sections";
import ContactCTA from "../components/ContactCTA";
import PastEvents from "../components/PastEvents";
import UpcomingProgrammes, { useUpcomingProgrammes } from "../components/UpcomingProgrammes";

export default function Programmes() {
  const upcoming = useUpcomingProgrammes();
  return (
    <>
      <PageHeader
        title="Programmes that"
        highlight="build brands"
        sub="Practical, hands-on tracks in branding, marketing, content, social media and packaging design. Join live online or in person."
      >
        <a href="#upcoming" className="btn btn-lg btn-primary">
          See upcoming dates
        </a>
        <Link to="/pricing" className="btn btn-lg btn-outline">
          Host a session
        </Link>
      </PageHeader>
      <UpcomingProgrammes {...upcoming} />
      <PastEvents />
      <ProgrammesList open={upcoming.programmes ?? []} />
      <Formats />
      <HowItWorks />
      <ContactCTA />
    </>
  );
}
