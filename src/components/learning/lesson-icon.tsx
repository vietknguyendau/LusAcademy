import { CheckCircle2, ClipboardCheck, FileText, HelpCircle, PlayCircle } from "lucide-react";
import { cn } from "@/lib/utils";

const icons = { video: PlayCircle, text: FileText, checklist: ClipboardCheck, quiz: HelpCircle };

export function LessonIcon({ kind, completed, className }: { kind: keyof typeof icons; completed?: boolean; className?: string }) {
  const Icon = completed ? CheckCircle2 : icons[kind];
  return (
    <span
      className={cn(
        "grid size-10 shrink-0 place-items-center rounded-full",
        completed ? "bg-[#E3F1E8] text-success" : "bg-cream-100 text-navy-800",
        className,
      )}
    >
      <Icon className="size-5" aria-hidden />
    </span>
  );
}
