import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUp, RefreshCw } from "lucide-react";
import { ApiError } from "@/lib/api";
import { formatMessageDate, messages, type HistoryPage, type Message } from "@/lib/messages";
import { ErrorNotice, Loading, errorMessage } from "@/components/account/feedback";
import { useSession } from "@/components/session-provider";
import { Button } from "@/components/ui/button";
import { Composer } from "./composer";

interface Props {
  id: string;
  onChange: () => void;
}

export function Conversation({ id, onChange }: Props) {
  const { refresh } = useSession();
  const [history, setHistory] = useState<HistoryPage>();
  const [sent, setSent] = useState<Message[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const feed = useRef<HTMLDivElement>(null);
  const oldScroll = useRef<{ top: number; height: number } | null>(null);
  const active = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    active.current = controller;
    messages
      .history(id, controller.signal)
      .then(setHistory)
      .catch((cause) => {
        if (controller.signal.aborted) return;
        if (cause instanceof ApiError && cause.status === 401) void refresh();
        setError(errorMessage(cause));
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [id, refresh]);

  useLayoutEffect(() => {
    const node = feed.current;
    if (!node) return;
    const old = oldScroll.current;
    node.scrollTop = old ? old.top + node.scrollHeight - old.height : node.scrollHeight;
    oldScroll.current = null;
  }, [history, sent]);

  async function load(older = false) {
    const signal = active.current?.signal;
    if (!signal || signal.aborted) return;
    setError("");
    setBusy(true);
    try {
      if (older && history) {
        const page = await messages.history(id, signal, history.items[0].id);
        const node = feed.current;
        if (node) oldScroll.current = { top: node.scrollTop, height: node.scrollHeight };
        setHistory({ ...page, items: [...page.items, ...history.items] });
      } else {
        const page = await messages.latest(id, signal, history);
        setHistory(page);
        setSent((current) =>
          current.filter((message) => message.id > (page.items.at(-1)?.id ?? 0)),
        );
      }
    } catch (cause) {
      if (signal.aborted) return;
      if (cause instanceof ApiError && cause.status === 401) await refresh();
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function send(text: string) {
    setBusy(true);
    try {
      const message = await messages.send(id, text);
      // A failed follow-up read must not invite the user to resend a committed message.
      setSent((current) => [...current, message]);
      onChange();
      await load();
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) await load();
      throw cause;
    } finally {
      setBusy(false);
    }
  }

  const thread = history?.thread;
  return (
    <section aria-label="Conversation" className="min-w-0 rounded-[20px] border bg-white">
      <div className="flex items-center justify-between gap-3 border-b p-4 sm:px-6">
        <div className="min-w-0 wrap-anywhere">
          <h2 className="font-display text-2xl">{thread?.other_name || "Conversation"}</h2>
          {thread?.as_owner && (
            <p className="text-sm text-muted-foreground">Pour {thread.shop_name}</p>
          )}
        </div>
        <Button
          variant="outline"
          size="icon"
          disabled={busy}
          aria-label="Actualiser la conversation"
          className="rounded-full"
          onClick={() => void load()}
        >
          <RefreshCw className={busy ? "motion-safe:animate-spin" : ""} aria-hidden />
        </Button>
      </div>
      {error && (
        <div className="m-4">
          <ErrorNotice message={error} />
        </div>
      )}
      {!history && busy && <Loading>Ouverture de la conversation…</Loading>}
      {history && (
        <>
          <div
            ref={feed}
            role="log"
            aria-label="Messages"
            tabIndex={0}
            className="h-[clamp(14rem,42dvh,30rem)] space-y-4 overflow-y-auto bg-background/60 p-4 sm:p-6"
          >
            {history.has_more && (
              <Button
                variant="outline"
                className="mx-auto flex rounded-full"
                disabled={busy}
                onClick={() => void load(true)}
              >
                <ArrowUp aria-hidden /> Messages précédents
              </Button>
            )}
            {[...history.items, ...sent].map((item) => (
              <div
                key={item.id}
                className={"w-fit max-w-[88%] sm:max-w-[78%] " + (item.mine ? "ml-auto" : "")}
              >
                <p
                  dir="auto"
                  className={
                    "rounded-2xl px-4 py-3 whitespace-pre-wrap wrap-anywhere " +
                    (item.mine
                      ? "rounded-br-sm bg-primary text-white"
                      : "rounded-bl-sm border bg-white")
                  }
                >
                  <span className="sr-only">
                    {item.mine ? "Vous" : history.thread.other_name} ·{" "}
                  </span>
                  <span>{item.text}</span>
                </p>
                <time
                  dateTime={item.created_at}
                  className={
                    "mt-1 block text-xs text-muted-foreground " + (item.mine ? "text-right" : "")
                  }
                >
                  {formatMessageDate(item.created_at)}
                </time>
              </div>
            ))}
          </div>
          <div className="border-t p-4 sm:p-6">
            {history.thread.can_send ? (
              <Composer onSend={send} disabled={busy} />
            ) : (
              <p className="text-sm text-muted-foreground" role="status">
                Cette vitrine n’est plus publiée. La conversation est en lecture seule.
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
