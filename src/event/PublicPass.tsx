import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Download, MapPin } from "lucide-react";
import { mapLink } from "../../server/maps";
import { api, type Ev } from "./api";
import { download, passFile, type PassInfo } from "./pass";

/** The page a guest opens from WhatsApp: their own pass, ready to show or save. */
export default function PublicPass() {
  const { code = "" } = useParams();
  const [file, setFile] = useState<{ file: File; url: string; map: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<PassInfo & Ev & { valid: boolean }>("GET", `/public/pass/${encodeURIComponent(code)}`).then(async (p) => {
      if (!p.valid) return setError("This pass is no longer valid. Please contact Schools of Branding.");
      const f = await passFile(p, p);
      setFile({ file: f, url: URL.createObjectURL(f), map: mapLink(p) });
    }).catch((e) => setError(e.message));
  }, [code]);
  return (
    <main className="ev-public">
      {error ? <div className="card"><h1>Pass not available</h1><p>{error}</p></div> : !file ? <p className="muted">Opening your pass…</p> : <>
        <img src={file.url} alt="Your entry pass with its QR code and register number" />
        <button className="btn btn-lg btn-primary" onClick={() => download(file.file, file.file.name)}><Download size={18} /> Save my pass</button>
        {file.map && <a className="btn btn-lg btn-soft" href={file.map} target="_blank" rel="noreferrer"><MapPin size={18} /> Get directions</a>}
      </>}
    </main>
  );
}
