import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Check, Phone } from "lucide-react";
import { BUSINESS } from "../data/content";

const TEL = `tel:${BUSINESS.phone.replace(/\D/g, "").replace(/^0/, "+94")}`;

/** On a phone the link calls the number in BUSINESS.phone (src/data/content.ts). With a mouse it copies the number instead. */
function useContact(onClick?: () => void) {
  const [note, setNote] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function click(e: MouseEvent) {
    onClick?.();
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    e.preventDefault();
    let text = "Number copied";
    try { await navigator.clipboard.writeText(BUSINESS.phone); } catch { text = BUSINESS.phone; } // copying blocked: show it
    setNote(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNote(null), 3000);
  }
  return { note, click };
}

/** The same link as plain text. */
export function CallText({ className, label = "Contact us" }: { className?: string; label?: string }) {
  const { note, click } = useContact();
  return <a href={TEL} className={className} onClick={click}><span aria-live="polite">{note ?? label}</span></a>;
}

export default function CallButton({ className, onClick, ...rest }: { className: string; onClick?: () => void; "data-delay"?: string }) {
  const { note, click } = useContact(onClick);
  return (
    <a href={TEL} className={`btn btn-call ${className}`} onClick={click} {...rest}>
      {note ? <Check size={17} /> : <Phone size={17} />} <span aria-live="polite">{note ?? "Contact us"}</span>
    </a>
  );
}
