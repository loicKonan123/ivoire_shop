import { useState, type FormEvent } from "react";
import { History, CirclePause, RotateCcw } from "lucide-react";
import { api } from "@/lib/api";
import { ErrorNotice, errorMessage } from "./account/feedback";
import { Button } from "./ui/button";
import { Textarea } from "./ui/textarea";

interface Decision {
  id: number;
  operator: string;
  reason: string;
  suspended_at: string;
  restored_by: string | null;
  restore_reason: string | null;
  restored_at: string | null;
}

interface Props {
  submission: string;
  suspended: boolean;
  lastId: number | null;
  onDecision: (message: string) => void;
  onError: (cause: unknown) => void;
}

const dates = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Africa/Abidjan",
});

function SuspensionHistory({ path, onError }: Pick<Props, "onError"> & { path: string }) {
  const [rows, setRows] = useState<Decision[]>([]);
  const [more, setMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  async function load() {
    if (loading || !more) return;
    setLoading(true);
    setError("");
    const cursor = rows.at(-1)?.id;
    try {
      const page = await api.request<Decision[]>(
        path + "/suspensions" + (cursor ? "?before=" + cursor : ""),
      );
      setRows((previous) => [...previous, ...page]);
      setMore(page.length === 10);
    } catch (cause) {
      onError(cause);
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }
  return (
    <details
      className="mt-5 text-sm"
      onToggle={(event) => {
        if (event.currentTarget.open && !rows.length && !error) void load();
      }}
    >
      <summary className="cursor-pointer font-semibold">
        <History className="mx-1 inline" aria-hidden size={16} /> Historique des suspensions
      </summary>
      <p className="mt-3 text-xs text-muted-foreground">Version publiée · Heure d’Abidjan</p>
      <ol className="mt-3 space-y-4">
        {rows.map((row) => (
          <li key={row.id} className="space-y-3 border-l-2 pl-4">
            {row.restored_at && (
              <div>
                <p className="font-semibold text-emerald-800">
                  Remise en ligne · {dates.format(new Date(row.restored_at))}
                </p>
                <p className="mt-1 text-muted-foreground">{row.restored_by}</p>
                <p className="whitespace-pre-line">{row.restore_reason}</p>
              </div>
            )}
            <div>
              <p className="font-semibold text-red-800">
                Suspension · {dates.format(new Date(row.suspended_at))}
              </p>
              <p className="mt-1 text-muted-foreground">{row.operator}</p>
              <p className="whitespace-pre-line">{row.reason}</p>
            </div>
          </li>
        ))}
      </ol>
      {error && <ErrorNotice message={error} />}
      {loading ? (
        <p role="status">Chargement…</p>
      ) : (
        more && (
          <Button variant="outline" className="mt-3" onClick={() => void load()}>
            {error ? "Réessayer" : "Voir les décisions précédentes"}
          </Button>
        )
      )}
    </details>
  );
}

export function PublicationControls({ submission, suspended, lastId, onError, onDecision }: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const path = "/admin/shops/" + submission;
  const label = suspended ? "Remettre en ligne" : "Suspendre la vitrine";
  async function decide(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
    if (!reason) {
      setError("Indiquez le motif de votre décision.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api.request(path + (suspended ? "/restore" : "/suspend"), "POST", {
        reason,
        last_suspension_id: lastId,
      });
      onDecision(suspended ? "Vitrine remise en ligne" : "Vitrine suspendue");
    } catch (cause) {
      onError(cause);
      setError(errorMessage(cause));
      setBusy(false);
    }
  }

  return (
    <div className="mt-5 border-t pt-4">
      {!open ? (
        <Button
          variant="outline"
          className={suspended ? "" : "text-red-800"}
          onClick={() => setOpen(true)}
        >
          {suspended ? <RotateCcw aria-hidden /> : <CirclePause aria-hidden />}
          {label}
        </Button>
      ) : (
        <form onSubmit={decide} className="space-y-4 text-sm">
          <p className="font-semibold">{label}</p>
          <p>
            {suspended
              ? "La vitrine validée retrouvera sa place dans l’annuaire. Les échanges iConnect pourront reprendre."
              : "La vitrine quittera l’annuaire. Les conversations iConnect resteront consultables en lecture seule et la fiche ne pourra plus être modifiée."}
          </p>
          <label className="block font-medium">
            {suspended
              ? "Motif de remise en ligne réservé aux administrateurs"
              : "Motif de suspension transmis au commerçant"}
            <Textarea
              className="mt-2 min-h-24 font-normal"
              name="reason"
              required
              maxLength={1000}
              disabled={busy}
            />
          </label>
          {error && <ErrorNotice message={error} />}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant={suspended ? "default" : "destructive"} disabled={busy}>
              {busy
                ? "Traitement…"
                : suspended
                  ? "Confirmer la remise en ligne"
                  : "Confirmer la suspension"}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setOpen(false);
                setError("");
              }}
            >
              Annuler
            </Button>
          </div>
        </form>
      )}
      {lastId !== null && <SuspensionHistory path={path} onError={onError} />}
    </div>
  );
}
