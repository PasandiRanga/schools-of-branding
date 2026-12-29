import { Link } from "react-router-dom";
import PageHeader from "../components/PageHeader";
import { Pricing as Plans } from "../components/Sections";
import FAQ from "../components/FAQ";
import ContactCTA from "../components/ContactCTA";
import { HOST_FAQS } from "../data/content";

/** For organisers who want to invite Schools of Branding. Joining a programme lives on /programmes. */
export default function Pricing() {
  return (
    <>
      <PageHeader
        title="Bring us to"
        highlight="your people"
        sub="For schools, universities, companies and communities who want to host a Schools of Branding session. Tell us what you need and we'll send you a quote."
      >
        <Link to="/contact?topic=Hosting%20a%20session#message-form" className="btn btn-lg btn-primary">
          Invite us
        </Link>
        <Link to="/programmes#upcoming" className="btn btn-lg btn-outline">
          Join a session instead
        </Link>
      </PageHeader>
      <Plans />
      <FAQ items={HOST_FAQS} />
      <ContactCTA host />
    </>
  );
}
