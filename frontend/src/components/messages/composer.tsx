import { useId, useState, type FormEvent } from "react";
import { LoaderCircle, Send } from "lucide-react";
import { ApiError } from "@/lib/api";
import { useSession } from "@/components/session-provider";
import { ErrorNotice, errorMessage } from "@/components/account/feedback";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface Props {
  onSend: (text: string) => Promise<void>;
  disabled?: boolean;
}

export function Composer({ onSend, disabled }: Props) {
  const id = useId();
  const { refresh } = useSession();
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || sending || !draft.trim()) return;
    setSending(true);
    setError("");
    try {
      await onSend(draft.trim());
      setDraft("");
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) await refresh();
      setError(errorMessage(cause));
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={submit} aria-busy={sending} className="space-y-3">
      <Label htmlFor={id}>Votre message</Label>
      <Textarea
        id={id}
        required
        readOnly={sending}
        value={draft}
        maxLength={2000}
        className="max-h-36 min-h-20 resize-none rounded-xl p-3"
        onChange={(event) => setDraft(event.target.value)}
        aria-describedby={id + "-length"}
      />
      {error && <ErrorNotice message={error} />}
      <div className="flex items-center justify-between gap-2">
        <span id={id + "-length"} className="text-sm text-muted-foreground">
          {draft.length} / 2 000
        </span>
        <Button
          type="submit"
          disabled={disabled || sending || !draft.trim()}
          className="h-11 rounded-xl"
        >
          {sending ? (
            <LoaderCircle className="motion-safe:animate-spin" aria-hidden />
          ) : (
            <Send aria-hidden />
          )}
          Envoyer
        </Button>
      </div>
    </form>
  );
}
