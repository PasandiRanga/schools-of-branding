import { BookOpen, Camera, GraduationCap, Lightbulb, Megaphone, Monitor, Package, PenTool, Rocket, Share2, Sparkles, Users, type LucideIcon } from "lucide-react";

/** The icons an admin can choose for a programme. */
export const ICONS: Record<string, LucideIcon> = { Sparkles, Megaphone, PenTool, Share2, Package, Rocket, Camera, Lightbulb, BookOpen, GraduationCap, Monitor, Users };
export function ProgrammeIcon({ name, size = 24 }: { name: string | null; size?: number }) {
  const C = ICONS[name ?? ""] ?? Sparkles;
  return <C size={size} strokeWidth={2.2} />;
}
