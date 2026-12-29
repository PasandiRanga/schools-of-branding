import { ONLINE_BOOKING, pageLink } from "../config";
import { Link } from "react-router-dom";
import CallButton from "./CallButton";

/** Closing call to action. `host` is the version for people inviting us to run a session. */
export default function ContactCTA({ host = false }: { host?: boolean }) {
  return (
    <section className="section" id="contact">
      <div className="container">
        <div className="cta reveal">
          <h2>{host ? "Not sure what suits your group?" : "Ready to build your brand?"}</h2>
          <p>
            {host
              ? "Tell us who you'd like to teach and what they need. We'll suggest a topic and a format that fits."
              : !ONLINE_BOOKING
              ? "Call us and we'll reserve your seat and send you a QR pass for the event."
              : "Create a free account to join programmes, claim first-come free sessions, get your meeting links and reserve seats for in-person workshops. Have a question first? Reach out, we'd love to help."}
          </p>
          <div className="cta__actions">
            {host ? (
              <Link to={pageLink("/contact?topic=Hosting%20a%20session#message-form")} className="btn btn-lg btn-accent">
                Talk to us
              </Link>
            ) : (
              <>
                {!ONLINE_BOOKING ? (
                  <CallButton className="btn-lg btn-accent" />
                ) : (
                  <Link to="/signup" className="btn btn-lg btn-accent">
                    Create your account
                  </Link>
                )}
                <Link to={pageLink("/contact")} className="btn btn-lg btn-outline">
                  {ONLINE_BOOKING ? "Contact us" : "Send a message"}
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
