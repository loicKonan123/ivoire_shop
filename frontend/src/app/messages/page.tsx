"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { ArrowLeft, MessagesSquare } from "lucide-react";
import { useSession } from "@/components/session-provider";
import { ErrorNotice, Loading } from "@/components/account/feedback";
import { Conversation } from "@/components/messages/conversation";
import { ThreadList } from "@/components/messages/thread-list";
import { Button } from "@/components/ui/button";

function Mailbox() {
  const params = useSearchParams();
  const selected = params.get("fil") ?? "";
  const pageNumber = Number(params.get("page"));
  const page = Number.isSafeInteger(pageNumber) && pageNumber > 0 ? pageNumber : 1;
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision((value) => value + 1);

  return (
    <div className="grid min-w-0 items-start gap-5 md:grid-cols-[minmax(15rem,32%)_minmax(0,1fr)]">
      <div className={selected ? "hidden md:block" : ""}>
        <ThreadList
          key={page}
          selected={selected}
          page={page}
          revision={revision}
          onRefresh={refresh}
        />
      </div>
      {selected ? (
        <div className="min-w-0">
          <Link
            href={"/messages?page=" + page}
            className="mb-4 inline-flex items-center gap-2 text-sm font-semibold hover:underline md:hidden"
          >
            <ArrowLeft size={16} aria-hidden /> Toutes les conversations
          </Link>
          <Conversation id={selected} key={selected} onChange={refresh} />
        </div>
      ) : (
        <div className="hidden min-h-80 place-content-center gap-4 rounded-[20px] border bg-white p-8 text-center md:grid">
          <MessagesSquare aria-hidden size={36} className="mx-auto text-brand" />
          <h2 className="font-display text-2xl">Vos échanges privés</h2>
          <p className="max-w-sm text-muted-foreground">
            Ouvrez une conversation ou écrivez à un commerce depuis sa vitrine.
          </p>
        </div>
      )}
    </div>
  );
}

export default function MessagesPage() {
  const { user, loading, error, refresh } = useSession();
  const wait = <Loading>Ouverture de la messagerie…</Loading>;

  return (
    <main className="wrap max-w-6xl py-8 md:py-12">
      <h1 className="mb-6 font-display text-4xl tracking-tight sm:text-5xl">iConnect</h1>
      {loading ? (
        wait
      ) : error ? (
        <div className="space-y-4">
          <ErrorNotice message={error} />
          <Button onClick={() => void refresh()}>Réessayer</Button>
        </div>
      ) : user ? (
        <Suspense fallback={wait}>
          <Mailbox key={user.id} />
        </Suspense>
      ) : (
        <div className="space-y-5 rounded-[20px] border bg-white p-6">
          <p>Connectez-vous pour retrouver vos conversations privées.</p>
          <Button asChild>
            <Link href="/compte">Se connecter</Link>
          </Button>
        </div>
      )}
    </main>
  );
}
