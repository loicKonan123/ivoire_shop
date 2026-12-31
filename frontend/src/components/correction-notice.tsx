import { MessageSquareText } from "lucide-react";

export function CorrectionNotice({ reason }: { reason?: string | null }) {
  if (!reason) return null;
  return (
    <div className="mt-4 flex items-start gap-3 rounded-xl bg-orange-50 p-4 text-sm text-orange-950">
      <MessageSquareText aria-hidden size={18} className="mt-0.5 shrink-0" />
      <div className="min-w-0">
        <p className="font-semibold">Corrections demandées</p>
        <p className="mt-1 leading-relaxed wrap-anywhere whitespace-pre-line">{reason}</p>
      </div>
    </div>
  );
}
