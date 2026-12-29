import { MAX_FILE, type FieldType } from "../../server/callfields";
import { shrinkImage } from "./image";

export const ACCEPT: Partial<Record<FieldType, string>> = { image: "image/*", pdf: "application/pdf,.pdf", file: "image/*,application/pdf,.pdf" };
export type Ready = { name: string; blob: Blob };

/** Checks a chosen file and gets it ready to send. Photos are made smaller, so large phone photos fit. */
export async function readyFile(file: File, type: FieldType): Promise<Ready> {
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
    if (type === "image") throw new Error("Choose an image here, not a PDF.");
    if (file.size > MAX_FILE) throw new Error("This PDF is too big (3 MB at most).");
    return { name: file.name, blob: file };
  }
  if (type === "pdf") throw new Error("Choose a PDF here.");
  const blob = await shrinkImage(file);
  return { name: file.name.replace(/\.[a-z0-9]{1,5}$/i, "") + ".jpg", blob };
}
