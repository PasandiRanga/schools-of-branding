import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import jsQR from "jsqr";
import { Camera } from "lucide-react";
import { supabase, errorMessage } from "../../lib/supabase";
import CustomerPass from "../../components/CustomerPass";
import { readCode, type RegistrationWithEvent } from "../../lib/registrations";

export default function AdminCheckIn() {
  const [code, setCode] = useState("");
  const [row, setRow] = useState<RegistrationWithEvent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [camera, setCamera] = useState(false);
  const [busy, setBusy] = useState(false);

  const find = useCallback(async (text: string) => {
    setError(null);
    const clean = readCode(text);
    if (!clean) return setError("That isn't a Schools of Branding pass. Check the code and try again.");
    setBusy(true);
    const { data, error } = await supabase
      .from("registrations").select("*, programmes(*)").eq("pass_code", clean).maybeSingle();
    setBusy(false);
    if (error) return setError(errorMessage(error));
    if (!data) return setError(`No customer has the pass ${clean}.`);
    setCode("");
    setRow(data as RegistrationWithEvent);
  }, []);

  return (
    <div className="app-page--narrow" style={{ margin: "0 auto" }}>
      <h1 className="app-title">Scan passes</h1>
      <p className="app-sub">Scan a customer's QR code to see their name and payment, then check them in.</p>

      {row ? (
        <div style={{ marginTop: "1.4rem" }}>
          <CustomerPass key={row.id} row={row} onChange={setRow} door />
          <button className="btn btn-lg btn-primary btn-block" style={{ marginTop: "1rem" }} onClick={() => setRow(null)}>Next customer</button>
        </div>
      ) : (
        <>
          <div className="card" style={{ marginTop: "1.4rem" }}>
            {camera ? (
              <Scanner paused={busy} onCode={find} onError={(t) => { setCamera(false); setError(t); }} />
            ) : (
              <button className="btn btn-lg btn-primary btn-block" onClick={() => { setError(null); setCamera(true); }}>
                <Camera size={18} /> Scan with camera
              </button>
            )}
            {camera && <button className="btn btn-md btn-soft btn-block" style={{ marginTop: "0.8rem" }} onClick={() => setCamera(false)}>Stop camera</button>}
          </div>
          {error && <div className="alert alert-error" role="alert" style={{ marginTop: "1rem" }}>{error}</div>}
          <form className="card" style={{ marginTop: "1.2rem" }} onSubmit={(e: FormEvent) => { e.preventDefault(); find(code); }}>
            <div className="field">
              <label htmlFor="code">Or type the pass code</label>
              <input id="code" className="mono" placeholder="SOB-XXXXXXXXXX" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} />
            </div>
            <button className="btn btn-lg btn-outline btn-block" disabled={busy || !code.trim()}>{busy ? "Looking…" : "Find customer"}</button>
          </form>
        </>
      )}
    </div>
  );
}

function Scanner({ onCode, onError, paused }: { onCode: (t: string) => void; onError: (t: string) => void; paused: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const latest = useRef({ onCode, onError, paused });
  latest.current = { onCode, onError, paused };

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer = 0;
    let last = { text: "", at: 0 };
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;

    const look = () => {
      const v = video.current;
      if (stopped || !v) return;
      if (v.videoWidth && !latest.current.paused) {
        const scale = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
        canvas.width = Math.round(v.videoWidth * scale);
        canvas.height = Math.round(v.videoHeight * scale);
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const text = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" })?.data;
        // don't repeat the same unknown code many times a second
        if (text && (text !== last.text || Date.now() - last.at > 3000)) {
          last = { text, at: Date.now() };
          latest.current.onCode(text);
        }
      }
      timer = window.setTimeout(look, 150);
    };

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("unsupported");
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (stopped) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        video.current!.srcObject = s;
        await video.current!.play();
        look();
      } catch (err) {
        if (stopped) return;
        latest.current.onError(
          (err as Error).name === "NotAllowedError"
            ? "The camera is blocked. Allow camera access for this site in your browser, or type the pass code."
            : "We couldn't open a camera on this device. Type the pass code instead.",
        );
      }
    })();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return <video ref={video} className="scanner" playsInline muted aria-label="Camera view" />;
}
