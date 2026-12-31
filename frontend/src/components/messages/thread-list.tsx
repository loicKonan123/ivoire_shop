import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { ApiError } from "@/lib/api";
import { formatMessageDate, messages, threadPageSize, type Inbox } from "@/lib/messages";
import { useSession } from "@/components/session-provider";
import { ErrorNotice, Loading, errorMessage } from "@/components/account/feedback";
import { Button } from "@/components/ui/button";

interface Props {
  page: number;
  selected: string;
  revision: number;
  onRefresh: () => void;
}

export function ThreadList({ page, selected, revision, onRefresh }: Props) {
  const { refresh } = useSession();
  const [inbox, setInbox] = useState<Inbox>();
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    messages
      .list(page, controller.signal)
      .then((data) => {
        setInbox(data);
        setError("");
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        if (cause instanceof ApiError && cause.status === 401) void refresh();
        setError(errorMessage(cause));
      });
    return () => controller.abort();
  }, [page, refresh, revision]);

  return (
    <section
      aria-label="Liste des conversations"
      className="min-w-0 overflow-hidden rounded-[20px] border bg-white"
    >
      <div className="flex items-center justify-between gap-2 border-b p-4">
        <h2 className="font-display text-xl">Conversations</h2>
        <Button
          variant="ghost"
          size="icon"
          className="rounded-full"
          aria-label="Actualiser la liste"
          onClick={onRefresh}
        >
          <RefreshCw aria-hidden />
        </Button>
      </div>
      {error && (
        <div className="m-4">
          <ErrorNotice message={error} />
        </div>
      )}
      {!inbox && !error && <Loading>Chargement…</Loading>}
      {inbox && (
        <>
          {!inbox.items.length && (
            <div className="space-y-4 p-6 text-sm text-muted-foreground">
              <p>{page > 1 ? "Cette page est vide." : "Vous n’avez pas encore de conversation."}</p>
              <Link
                className="inline-block font-semibold text-foreground underline underline-offset-4"
                href={page > 1 ? "/messages" : "/#commerces"}
              >
                {page > 1 ? "Revenir à la première page" : "Découvrir les commerces"}
              </Link>
            </div>
          )}
          <div className="max-h-[58dvh] divide-y overflow-y-auto">
            {inbox.items.map((thread) => (
              <Link
                key={thread.id}
                href={{ pathname: "/messages", query: { fil: thread.id, page } }}
                aria-current={thread.id === selected ? "page" : undefined}
                className="block space-y-1 p-4 wrap-anywhere hover:bg-accent focus-visible:-outline-offset-4 aria-current:bg-secondary"
              >
                <span className="block font-semibold">{thread.other_name}</span>
                {thread.as_owner && <span className="block text-sm">Pour {thread.shop_name}</span>}
                <time className="block text-xs text-muted-foreground" dateTime={thread.updated_at}>
                  {formatMessageDate(thread.updated_at)}
                </time>
              </Link>
            ))}
          </div>
          {inbox.total > threadPageSize && (
            <nav
              aria-label="Pages de conversations"
              className="flex items-center justify-between border-t p-4 text-sm"
            >
              {page > 1 && (
                <Button asChild size="icon" variant="outline">
                  <Link href={"/messages?page=" + (page - 1)} aria-label="Page précédente">
                    <ChevronLeft />
                  </Link>
                </Button>
              )}
              <span>
                Page {page} sur {Math.ceil(inbox.total / threadPageSize)}
              </span>
              {page * threadPageSize < inbox.total && (
                <Button asChild size="icon" variant="outline">
                  <Link href={"/messages?page=" + (page + 1)} aria-label="Page suivante">
                    <ChevronRight />
                  </Link>
                </Button>
              )}
            </nav>
          )}
        </>
      )}
    </section>
  );
}
