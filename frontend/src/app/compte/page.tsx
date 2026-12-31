"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AuthForm } from "@/components/account/auth-form";
import { Dashboard } from "@/components/account/dashboard";
import { ErrorNotice, Loading } from "@/components/account/feedback";
import { useSession } from "@/components/session-provider";
import { Button } from "@/components/ui/button";

function Account() {
  const { user, loading, error, refresh } = useSession();
  const mode = useSearchParams().get("mode");

  if (loading) return <Loading>Ouverture de votre espace…</Loading>;
  if (error) {
    return (
      <div className="mx-auto max-w-lg space-y-5 py-12">
        <h1 className="font-display text-4xl">Accès à votre espace</h1>
        <ErrorNotice message={error} />
        <Button onClick={() => void refresh()}>Réessayer</Button>
      </div>
    );
  }
  if (user) return <Dashboard key={user.id} user={user} />;

  return <AuthForm key={mode} registerMode={mode === "inscription"} />;
}

export default function AccountPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-5 pt-7 pb-16 text-[#103f33] sm:px-8 sm:pt-10">
      <Link
        href="/"
        className="inline-flex items-center gap-2 text-sm font-medium hover:underline focus-visible:underline"
      >
        <ArrowLeft aria-hidden size={16} />
        Retour à l’annuaire
      </Link>
      <Suspense fallback={<Loading>Ouverture de votre espace…</Loading>}>
        <Account />
      </Suspense>
    </main>
  );
}
