import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { api, type HomeData } from "../event/api";

const ProgrammeDetails = lazy(() => import("../components/ProgrammeDetails"));
let last: HomeData | null = null; // shown at once when moving between pages, while a fresh copy loads

/** The programmes and events from the admin area, and the pop-up with one programme's details. */
export function useHomeData(): { data: HomeData | null; failed: boolean; openProgramme: (id: string) => void; details: ReactNode } {
  const [data, setData] = useState(last);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    api<HomeData>("GET", "/public/home").then((d) => { last = d; if (active) setData(d); }, () => active && setFailed(!last));
    return () => { active = false; };
  }, []);
  const shown = data?.programmes.find((p) => p.id === open);
  return {
    data, failed, openProgramme: setOpen,
    details: shown && <Suspense fallback={null}><ProgrammeDetails p={shown} events={data!.next} onClose={() => setOpen(null)} /></Suspense>,
  };
}
