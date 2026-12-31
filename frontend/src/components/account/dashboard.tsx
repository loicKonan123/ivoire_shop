import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ShieldCheck,
  CheckCircle2,
  LoaderCircle,
  LogOut,
  MapPin,
  MessageCircle,
  Pencil,
  Plus,
  Send,
  Store,
} from "lucide-react";
import { api, ApiError, type Shop, type ShopInput, type User } from "@/lib/api";
import { categories } from "@/lib/catalog";
import { useSession } from "@/components/session-provider";
import { Button } from "@/components/ui/button";
import { ErrorNotice, Loading, errorMessage } from "./feedback";
import { CorrectionNotice } from "../correction-notice";
import { ShopForm } from "./shop-form";

const statusDetails = {
  draft: { label: "Brouillon", style: "bg-stone-100 text-stone-700" },
  correction: { label: "À corriger", style: "bg-orange-50 text-orange-900" },
  pending: { label: "En attente de validation", style: "bg-orange-50 text-orange-900" },
  suspended: { label: "Suspendue", style: "bg-red-50 text-red-900" },
  published: { label: "Publiée", style: "bg-emerald-50 text-emerald-900" },
};

type Editor = Shop | "new" | null;

export function Dashboard({ user }: { user: User }) {
  const { logout, refresh } = useSession();
  const heading = useRef<HTMLHeadingElement>(null);
  const [shops, setShops] = useState<Shop[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [editor, setEditor] = useState<Editor>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    api.myShops().then(
      (rows) => {
        if (active) setShops(rows);
      },
      (cause) => {
        if (!active) return;
        if (cause instanceof ApiError && cause.status === 401) void refresh();
        setLoadError(errorMessage(cause));
      },
    );
    return () => {
      active = false;
    };
  }, [attempt, refresh]);

  useEffect(() => {
    if (editor) heading.current?.focus();
  }, [editor]);

  function edit(target: Editor) {
    setNotice("");
    setError("");
    setEditor(target);
  }

  async function run(action: string, execute: () => Promise<void>) {
    if (busy) return;
    setBusy(action);
    setNotice("");
    setError("");
    try {
      await execute();
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) void refresh();
      setError(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  }

  function save(input: ShopInput) {
    if (!editor) return;
    void run("save", async () => {
      const saved =
        editor === "new" ? await api.createShop(input) : await api.updateShop(editor.id, input);
      setShops((rows) => [saved, ...(rows ?? []).filter((row) => row.id !== saved.id)]);
      setEditor(null);
      setNotice("Brouillon enregistré. Envoyez-le pour validation dès qu’il est prêt.");
    });
  }

  function submit(shop: Shop) {
    void run(shop.id, async () => {
      const updated = await api.submitShop(shop.id);
      setShops((rows) => (rows ?? []).map((row) => (row.id === updated.id ? updated : row)));
      setNotice("Vitrine envoyée. Elle sera visible dans l’annuaire après validation.");
    });
  }

  const newButton = (
    <Button disabled={!!busy} onClick={() => edit("new")} className="h-11 rounded-xl">
      <Plus aria-hidden /> Nouvelle vitrine
    </Button>
  );

  return (
    <div className="mt-8 grid items-start gap-8 lg:mt-12 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-12">
      <div className="min-w-0 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1
            ref={heading}
            tabIndex={-1}
            className="scroll-mt-28 font-display text-4xl tracking-tight outline-none sm:text-5xl"
          >
            {editor === "new"
              ? "Nouvelle vitrine"
              : editor
                ? "Modifier la vitrine"
                : "Mes vitrines"}
          </h1>
          {!editor && !!shops?.length && newButton}
        </div>
        {notice && (
          <p role="status" className="flex items-start gap-3 rounded-xl bg-emerald-50 p-4 text-sm">
            <CheckCircle2 size={18} aria-hidden className="shrink-0" /> {notice}
          </p>
        )}
        {loadError && (
          <div className="space-y-4">
            <ErrorNotice message={loadError} />
            <Button
              onClick={() => {
                setLoadError("");
                setAttempt((n) => n + 1);
              }}
            >
              Réessayer
            </Button>
          </div>
        )}
        {!loadError && !shops && <Loading>Chargement des vitrines…</Loading>}
        {!editor && error && <ErrorNotice message={error} />}
        {editor ? (
          <ShopForm
            shop={editor === "new" ? undefined : editor}
            busy={!!busy}
            onSave={save}
            onCancel={() => edit(null)}
            error={error}
          />
        ) : shops?.length === 0 ? (
          <section className="rounded-[20px] border border-[#e6e6dd] bg-white px-6 py-12 text-center">
            <Store
              aria-hidden
              className="mx-auto mb-4 text-[#c64d1b]"
              size={36}
              strokeWidth={1.5}
            />
            <h2 className="font-display text-3xl">Votre première vitrine</h2>
            <p className="mx-auto mt-3 mb-4 max-w-sm text-muted-foreground">
              Vous êtes commerçant ? Présentez votre activité en quelques lignes. Votre vitrine
              reste privée jusqu’à sa validation.
            </p>
            {newButton}
            <p className="mt-6 border-t pt-5 text-sm">
              <Link href="/" className="font-semibold underline underline-offset-4">
                Trouver un commerce à contacter
              </Link>
            </p>
          </section>
        ) : (
          shops?.map((shop) => {
            const status = statusDetails[shop.status];
            const category = categories.find((option) => option.id === shop.category);
            return (
              <article
                key={shop.id}
                className="rounded-[20px] border border-[#e6e6dd] bg-white p-5 sm:p-7"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="flex flex-wrap items-center gap-x-2 text-sm text-[#52665d]">
                    <MapPin size={16} aria-hidden />
                    <span className="wrap-anywhere">{shop.city}</span>
                    <span aria-hidden>·</span>
                    {category?.label ?? shop.category}
                  </p>
                  <span className={`rounded-full px-3 py-1 text-xs font-medium ${status.style}`}>
                    {shop.local_preview ? "Aperçu local · non vérifié" : status.label}
                  </span>
                </div>
                <h2 className="mt-5 font-display text-3xl wrap-anywhere">{shop.name}</h2>
                <p className="mt-2 leading-relaxed wrap-anywhere whitespace-pre-line text-[#52665d]">
                  {shop.description}
                </p>
                <CorrectionNotice reason={shop.correction_reason} />
                {shop.status === "suspended" ? (
                  <div className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-950">
                    <p className="font-semibold">Motif de suspension</p>
                    <p className="mt-1 wrap-anywhere whitespace-pre-line">
                      {shop.suspension_reason}
                    </p>
                    <p className="mt-3">
                      La vitrine est retirée de l’annuaire. Les modifications et les nouveaux
                      messages sont bloqués jusqu’à sa remise en ligne par un administrateur.
                    </p>
                  </div>
                ) : (
                  <div className="mt-6 flex flex-wrap gap-3 border-t border-[#e6e6dd] pt-5">
                    <Button
                      variant="outline"
                      className="h-11 w-full rounded-xl sm:w-auto"
                      onClick={() => edit(shop)}
                      disabled={!!busy}
                    >
                      <Pencil aria-hidden />{" "}
                      {shop.status === "correction" ? "Corriger la vitrine" : "Modifier"}
                    </Button>
                    {shop.status === "draft" && (
                      <Button
                        className="h-11 w-full rounded-xl sm:w-auto"
                        onClick={() => submit(shop)}
                        disabled={!!busy}
                      >
                        {busy === shop.id ? (
                          <LoaderCircle className="motion-safe:animate-spin" aria-hidden />
                        ) : (
                          <Send aria-hidden />
                        )}
                        Envoyer pour validation
                      </Button>
                    )}
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
      <aside className="min-w-0 rounded-[20px] border border-[#e6e6dd] bg-white p-6">
        <h2 className="text-xs font-bold tracking-[0.14em] text-[#b24418] uppercase">Mon compte</h2>
        <p className="mt-3 font-semibold wrap-anywhere">{user.name}</p>
        <p className="mt-1 text-sm wrap-anywhere text-[#52665d]">{user.email}</p>
        {user.is_admin && (
          <Button variant="outline" asChild className="mt-5 h-11 w-full rounded-xl">
            <Link href="/admin" prefetch={false}>
              <ShieldCheck aria-hidden />
              Administration
            </Link>
          </Button>
        )}
        <Button asChild className="mt-3 h-11 w-full rounded-xl">
          <Link href="/messages">
            <MessageCircle aria-hidden /> Mes messages
          </Link>
        </Button>
        <Button
          variant="outline"
          disabled={!!busy}
          className="mt-3 h-11 w-full rounded-xl"
          onClick={() => void run("logout", logout)}
        >
          {busy === "logout" ? (
            <LoaderCircle className="motion-safe:animate-spin" aria-hidden />
          ) : (
            <LogOut aria-hidden />
          )}
          Se déconnecter
        </Button>
      </aside>
    </div>
  );
}
