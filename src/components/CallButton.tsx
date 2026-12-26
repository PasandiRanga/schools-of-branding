import type { ReactNode } from "react";
import { Phone } from "lucide-react";
import { BUSINESS } from "../data/content";

const TEL = `tel:${BUSINESS.phone.replace(/\D/g, "").replace(/^0/, "+94")}`;

/** The number as plain text that can still be tapped to call. */
export const CallText = ({ className }: { className?: string }) => <a href={TEL} className={className}>Call {BUSINESS.phone}</a>;

/** Registration is by phone for now: a tap calls the number in BUSINESS.phone (src/data/content.ts). */
export default function CallButton({ className, label = "Call", ...rest }: { className: string; label?: ReactNode; onClick?: () => void; "data-delay"?: string }) {
  return (
    <a href={TEL} className={`btn btn-call ${className}`} {...rest}>
      <Phone size={17} /> <span>{label} {BUSINESS.phone}</span>
    </a>
  );
}
