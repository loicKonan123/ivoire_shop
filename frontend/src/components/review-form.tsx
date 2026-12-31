import { useState, type FormEvent } from "react";
import { ShieldCheck, Send } from "lucide-react";
import { api } from "@/lib/api";
import { ErrorNotice, errorMessage } from "./account/feedback";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";

const checks = [
  ["sms", "Numéro de téléphone confirmé par SMS"],
  ["identity", "Identité du responsable vérifiée"],
  ["business", "Existence du commerce vérifiée"],
  ["location", "Adresse du commerce vérifiée"],
  ["payout", "Coordonnées de paiement vérifiées"],
];

export function ReviewForm({
  submission,
  onDecision,
  onError,
}: {
  submission: string;
  onDecision: (message: string) => void;
  onError: (cause: unknown) => void;
}) {
  const [correction, setCorrection] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function decide(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const path = "/admin/shops/" + submission;
      if (correction) {
        const reason = String(form.get("reason") ?? "").trim();
        if (!reason) throw new Error("Précisez les modifications demandées.");
        await api.request(path + "/request-changes", "POST", { reason });
        onDecision("Corrections demandées");
      } else {
        await api.request(path + "/approve", "POST", {
          reference: form.get("reference"),
          checks: form.getAll("checks"),
        });
        onDecision("Vitrine publiée");
      }
    } catch (cause) {
      onError(cause);
      setError(errorMessage(cause));
      setBusy(false);
    }
  }
  return (
    <details className="mt-4 border-t pt-4">
      <summary className="w-fit cursor-pointer font-semibold text-brand">
        Examiner la demande
      </summary>
      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Décision">
        {[false, true].map((change) => (
          <Button
            key={String(change)}
            disabled={busy}
            type="button"
            variant={correction === change ? "default" : "outline"}
            aria-pressed={correction === change}
            onClick={() => {
              setCorrection(change);
              setError("");
            }}
          >
            {change ? "Demander des corrections" : "Approuver"}
          </Button>
        ))}
      </div>
      <form className="mt-5 space-y-5 text-sm" onSubmit={decide}>
        {correction ? (
          <fieldset disabled={busy}>
            <label className="block font-semibold">
              Motif à transmettre au commerçant
              <Textarea
                className="mt-2 min-h-28 font-normal"
                required
                maxLength={1000}
                name="reason"
                placeholder="Indiquez ce qui doit être corrigé avant la publication."
              />
            </label>
            <p className="mt-2 text-muted-foreground">
              Ce message sera visible dans l’espace du commerçant et par les administrateurs. Évitez
              les données personnelles.
            </p>
          </fieldset>
        ) : (
          <fieldset disabled={busy} className="space-y-3">
            <legend className="mb-3 font-semibold">
              Confirmez les contrôles réalisés hors du site pour cette version.
            </legend>
            {checks.map(([value, label]) => (
              <label key={value} className="flex items-center gap-3">
                <input
                  required
                  name="checks"
                  type="checkbox"
                  value={value}
                  className="size-4 shrink-0 accent-emerald-900"
                />
                {label}
              </label>
            ))}
            <label className="mt-5 block max-w-md font-medium">
              Référence du dossier externe
              <Input
                className="mt-2"
                name="reference"
                required
                minLength={3}
                maxLength={128}
                pattern="[a-zA-Z0-9][a-zA-Z0-9._\-]{2,127}"
                title="De 3 à 128 caractères, commencez par une lettre ou un chiffre. Points, tirets et tirets bas acceptés."
              />
            </label>
          </fieldset>
        )}
        {error && <ErrorNotice message={error} />}
        <Button disabled={busy} type="submit" className="h-11 rounded-xl">
          {correction ? <Send aria-hidden /> : <ShieldCheck aria-hidden />}
          {busy ? "Traitement…" : correction ? "Envoyer la demande" : "Valider et publier"}
        </Button>
      </form>
    </details>
  );
}
