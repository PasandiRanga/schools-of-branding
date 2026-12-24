import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

/** Photo grid. Click a photo to see it large; arrow keys move between photos. */
export default function Gallery({ photos, title }: { photos: string[]; title: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [at, setAt] = useState<number | null>(null);
  const step = (d: number) => setAt((i) => (i === null ? i : (i + d + photos.length) % photos.length));

  useEffect(() => {
    const el = dialog.current;
    if (at !== null && el && !el.open) el.showModal();
  }, [at]);

  return (
    <>
      <div className="gallery">
        {photos.map((src, i) => (
          <button type="button" key={src} onClick={() => setAt(i)} aria-label={`Open photo ${i + 1} of ${photos.length}`}>
            <img src={src} alt={`${title}, photo ${i + 1}`} loading="lazy" />
          </button>
        ))}
      </div>
      <dialog
        ref={dialog}
        className="lightbox"
        aria-label={`Photos from ${title}`}
        onClose={() => setAt(null)}
        onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") step(1);
          if (e.key === "ArrowLeft") step(-1);
        }}
      >
        {at !== null && (
          <>
            <img src={photos[at]} alt={`${title}, photo ${at + 1}`} />
            <button type="button" className="lightbox__x" onClick={() => dialog.current?.close()} aria-label="Close"><X size={22} /></button>
            {photos.length > 1 && (
              <>
                <button type="button" className="lightbox__prev" onClick={() => step(-1)} aria-label="Previous photo"><ChevronLeft size={24} /></button>
                <button type="button" className="lightbox__next" onClick={() => step(1)} aria-label="Next photo"><ChevronRight size={24} /></button>
              </>
            )}
          </>
        )}
      </dialog>
    </>
  );
}
