import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { useSession } from "@/components/session-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorNotice, errorMessage } from "./feedback";

export function AuthForm({ registerMode }: { registerMode: boolean }) {
  const { register, login } = useSession();
  const returnToAdmin = useSearchParams().get("retour") === "admin";
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");

  async function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email")).trim();
    const password = String(data.get("password"));
    const name = String(data.get("name") ?? "").trim();
    if (registerMode && name.length < 2) {
      setError("Indiquez un nom d’au moins deux caractères.");
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      if (registerMode) {
        await register({ name, email, password });
        router.replace("/compte");
      } else {
        const profile = await login({ email, password });
        if (returnToAdmin) router.replace(profile.is_admin ? "/admin" : "/compte");
      }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto mt-8 grid max-w-5xl items-center gap-7 md:my-14 md:grid-cols-[1fr_1.1fr] md:gap-12 lg:gap-24">
      <div className="max-w-md">
        <p className="mb-3 text-xs font-bold tracking-[0.16em] text-[#b24418] uppercase">
          Espace personnel
        </p>
        <h1 className="font-display text-4xl leading-[1.04] tracking-tight text-balance sm:text-5xl lg:text-6xl">
          {registerMode ? "Rejoignez Ivoire Shop." : "Retrouvez votre espace."}
        </h1>
        <p className="mt-4 leading-relaxed text-[#52665d] sm:text-lg">
          {registerMode
            ? "Écrivez aux commerçants avec iConnect ou créez gratuitement la vitrine de votre activité."
            : "Consultez vos conversations privées et gérez la publication de vos vitrines."}
        </p>
      </div>
      <section className="rounded-[20px] border border-[#e6e6dd] bg-white p-5 sm:p-8">
        <h2 className="font-display text-3xl">{registerMode ? "Inscription" : "Connexion"}</h2>
        <form className="mt-6 space-y-5" onSubmit={authenticate} aria-busy={submitting}>
          {registerMode && (
            <div className="space-y-2">
              <Label htmlFor="account-name">Votre nom</Label>
              <Input
                id="account-name"
                className="h-12"
                name="name"
                autoComplete="name"
                aria-describedby="name-help"
                required
                minLength={2}
                maxLength={100}
                readOnly={submitting}
              />
              <p id="name-help" className="text-sm text-muted-foreground">
                Ce nom sera visible des commerces que vous contactez.
              </p>
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="account-email">Adresse e-mail</Label>
            <Input
              id="account-email"
              className="h-12"
              type="email"
              name="email"
              autoComplete="email"
              required
              maxLength={254}
              readOnly={submitting}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="account-password">Mot de passe</Label>
            <div className="relative">
              <Input
                id="account-password"
                name="password"
                className="h-12 pr-12"
                type={visible ? "text" : "password"}
                autoComplete={registerMode ? "new-password" : "current-password"}
                minLength={12}
                maxLength={128}
                required
                readOnly={submitting}
                aria-describedby={registerMode ? "password-help" : undefined}
              />
              <button
                className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-lg text-[#52665d] hover:text-[#103f33]"
                type="button"
                aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                onClick={() => setVisible(!visible)}
              >
                {visible ? <EyeOff aria-hidden size={18} /> : <Eye aria-hidden size={18} />}
              </button>
            </div>
            {registerMode && (
              <p id="password-help" className="text-sm text-[#52665d]">
                De 12 à 128 caractères.
              </p>
            )}
          </div>
          {error && <ErrorNotice message={error} />}
          <Button type="submit" className="h-12 w-full" disabled={submitting}>
            {registerMode ? "Créer mon compte" : "Se connecter"}
            {submitting ? (
              <LoaderCircle aria-hidden className="motion-safe:animate-spin" />
            ) : (
              <ArrowRight aria-hidden />
            )}
          </Button>
        </form>
        <p className="mt-6 text-center text-sm text-[#52665d]">
          {registerMode ? "Déjà inscrit ?" : "Première visite ?"}{" "}
          <Link
            className="font-semibold text-[#103f33] underline underline-offset-4"
            href={registerMode ? "/compte" : "/compte?mode=inscription"}
          >
            {registerMode ? "Se connecter" : "Créer un compte"}
          </Link>
        </p>
      </section>
    </div>
  );
}
