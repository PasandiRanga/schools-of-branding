import { useState, type FormEvent } from "react";
import { api, ApiError, due, lkr, METHODS, num, type Call, type Guest, type Method } from "./api";
import { ErrorBox, Field, Modal } from "./ui";

/** What someone has paid and still owes, in words and amounts. */
export function Money({ g }: { g: { price: number; paid: number } }) {
  const owed = due(g);
  if (g.price === 0) return <span>Free</span>;
  if (!owed) return <span>Paid in full<small>{lkr(g.price)}</small></span>;
  return <span>{g.paid > 0 ? `${lkr(g.paid)} paid` : "Nothing paid"}<small className="ev-due">{lkr(owed)} due</small></span>;
}
export const MethodField = ({ value, onChange }: { value: Method; onChange: (m: Method) => void }) => (
  <Field label="Paid by"><select value={value} onChange={(e) => onChange(e.target.value as Method)}>{Object.entries(METHODS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
);

type Choice = "none" | "half" | "full" | "other";
/** Asks how much was received: half, the full price or another amount. `must` leaves out "Not paid", and `before` is what they had paid already. */
export function usePaid(price: number, { must = false, before = 0 } = {}) {
  const [pay, setPay] = useState<Choice | null>(must ? null : "none");
  const [other, setOther] = useState("");
  const [method, setMethod] = useState<Method>("bank_transfer");
  const left = due({ price, paid: before });
  const paid = price === 0 || !pay || pay === "none" ? 0 : pay === "full" ? left : pay === "half" ? Math.round(price * 50) / 100 : Number(other) || 0;
  const choices: [Choice, string][] = [["none", "Not paid"], ["half", "Half"], ["full", before ? "The balance" : "Full"], ["other", "Other amount"]];
  const box = price > 0 && (
    <fieldset className="ev-pay"><legend>{must ? "How much did they pay?" : "Paid so far"}</legend>
      <div className="ev-seg">{choices.filter(([k]) => !(k === "none" && must) && !(k === "half" && before)).map(([k, l]) => <label key={k}><input type="radio" name="pay" checked={pay === k} onChange={() => setPay(k)} /><span>{l}</span></label>)}</div>
      {pay && pay !== "none" && <div className="field-row">
        <Field label="Amount received (LKR)"><input type="number" min={0.01} max={left} step="0.01" inputMode="decimal" required readOnly={pay !== "other"} value={pay === "other" ? other : paid} onChange={(e) => setOther(e.target.value)} /></Field>
        <MethodField value={method} onChange={setMethod} /></div>}
      <p className="ev-sum"><span>Paid <b>{lkr(before + paid)}</b></span><span>Balance <b>{lkr(Math.max(0, left - paid))}</b></span></p>
    </fieldset>
  );
  return { paid, method, box };
}

/** Records a payment from the call list. It is the same payment the guest list and the Payments page show. */
export function PayModal({ k, onClose, onDone, onStale }: { k: Call; onClose: () => void; onDone: (g: Guest) => void; onStale: (why: string) => void }) {
  const { paid, method, box } = usePaid(k.price!, { must: true, before: k.paid });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try { onDone(await api<Guest>("POST", `/guests/${k.guest_id}/payment`, { amount: paid, method, paid: k.paid })); return; } catch (x) {
      if (x instanceof ApiError && x.status === 409) { onStale(x.message); return; }
      setError((x as Error).message);
    }
    setBusy(false);
  }
  return (
    <Modal title={`Payment from ${k.name}`} sub={`Guest No. ${num(k.guest_number!)}. It shows on the guest list and the Payments page too.`} onClose={onClose}>
      <form onSubmit={save}>
        {box}
        <ErrorBox text={error} />
        <div className="ev-foot"><button type="button" className="btn btn-md btn-soft" onClick={onClose}>Cancel</button><button className="btn btn-md btn-primary" disabled={busy || !paid}>{busy ? "Saving…" : "Record payment"}</button></div>
      </form>
    </Modal>
  );
}
