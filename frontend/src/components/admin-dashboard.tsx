"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  CirclePause,
  RefreshCw,
  MessageSquareText,
  Store,
  Users,
} from "lucide-react";
import { api, ApiError, pageSize, type Shop } from "@/lib/api";
import { categories } from "@/lib/catalog";
import { useSession } from "./session-provider";
import { ErrorNotice, Loading, errorMessage } from "./account/feedback";
import { Button } from "./ui/button";
import { CorrectionNotice } from "./correction-notice";
import { PublicationControls } from "./publication-controls";
import { ReviewForm } from "./review-form";

const views = {
  pending: { title: "En attente", badge: "En attente", empty: "Aucune demande en attente" },
  correction: { title: "À corriger", badge: "À corriger", empty: "Aucune correction en cours" },
  suspended: { title: "Suspendues", badge: "Suspendue", empty: "Aucune vitrine suspendue" },
  published: { title: "Publiées", badge: "Publiée", empty: "Aucune vitrine publiée" },
};
type Status = keyof typeof views;
interface ReviewItem extends Shop {
  submission_id: string;
  own: boolean;
  last_suspension_id: number | null;
}
interface Overview {
  accounts: number;
  pending: number;
  correction: number;
  published: number;
  suspended: number;
  items: ReviewItem[];
}
function Queue() {
  const { refresh } = useSession();
  const [status, setStatus] = useState<Status>("pending");
  const [offset, setOffset] = useState(0);
  const [version, setVersion] = useState(0);
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function load(tab: Status, start: number, message = "") {
    setStatus(tab);
    setOffset(start);
    setNotice(message);
    setData(null);
    setError("");
    setVersion((n) => n + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    const path = "/admin/shops?status=" + status + "&limit=" + pageSize + "&offset=" + offset;
    api
      .request<Overview>(path, "GET", undefined, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        if (cause instanceof ApiError && [401, 403].includes(cause.status)) void refresh();
        setError(errorMessage(cause));
      });
    return () => controller.abort();
  }, [status, offset, version, refresh]);

  const stats = [
    { label: "Comptes", count: data?.accounts, icon: Users },
    { label: "En attente", count: data?.pending, icon: ClipboardList },
    { label: "À corriger", count: data?.correction, icon: MessageSquareText },
    { label: "Publiées", count: data?.published, icon: Store },
    { label: "Suspendues", count: data?.suspended, icon: CirclePause },
  ];
  return (
    <main className="mx-auto w-full max-w-6xl px-5 pt-7 pb-16 text-[#103f33] sm:px-8 sm:pt-10">
      <Link
        href="/compte"
        className="inline-flex items-center gap-2 text-sm font-medium hover:underline"
      >
        <ArrowLeft size={16} aria-hidden />
        Mon espace
      </Link>
      <div className="mt-7 flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-4xl tracking-tight sm:text-5xl">Administration</h1>
        <Button variant="outline" className="rounded-xl" onClick={() => load(status, offset)}>
          <RefreshCw aria-hidden />
          Actualiser
        </Button>
      </div>
      <dl className="mt-7 grid grid-cols-2 gap-2 md:grid-cols-5 md:gap-4">
        {stats.map(({ label, count, icon: Icon }) => (
          <div
            key={label}
            className="flex flex-col-reverse gap-2 rounded-2xl border bg-white p-3 first:col-span-2 first:bg-[#103f33] first:text-white md:p-4 md:first:col-span-1 lg:p-6"
          >
            <dt className="text-sm font-medium lg:text-base">{label}</dt>
            <dd className="flex items-center justify-between font-display text-3xl lg:text-4xl">
              {count ?? "–"}
              <Icon size={22} className="max-lg:hidden" aria-hidden />
            </dd>
          </div>
        ))}
      </dl>
      <section className="mt-10 space-y-5" aria-label="Gestion des vitrines">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-3xl">Vitrines</h2>
          <div className="grid w-full grid-cols-2 gap-1 rounded-xl border bg-white p-1 sm:flex sm:w-auto">
            {(Object.keys(views) as Status[]).map((tab) => (
              <Button
                key={tab}
                aria-pressed={status === tab}
                variant={status === tab ? "default" : "ghost"}
                className="rounded-lg px-2 sm:px-4"
                onClick={() => load(tab, 0)}
              >
                {views[tab].title}
              </Button>
            ))}
          </div>
        </div>
        {notice && (
          <p role="status" className="rounded-xl bg-emerald-50 p-4 wrap-anywhere">
            {notice}
          </p>
        )}
        {error && <ErrorNotice message={error} />}
        {!data && !error && <Loading>Chargement des vitrines…</Loading>}
        {data && !data.items.length && (
          <div className="rounded-2xl border bg-white px-5 py-12 text-center">
            <CheckCircle2 className="mx-auto mb-4 text-emerald-700" size={32} aria-hidden />
            <p className="font-display text-2xl">
              {offset ? "Fin de la liste" : views[status].empty}
            </p>
            {!offset && status === "pending" && (
              <p className="mt-2 text-sm text-muted-foreground">
                Les nouvelles demandes des commerçants apparaîtront ici.
              </p>
            )}
          </div>
        )}
        {data?.items.map((item) => {
          const category = categories.find((c) => c.id === item.category);
          const Icon = category?.icon ?? Store;
          const decisionProps = {
            submission: item.submission_id,
            onDecision: (message: string) =>
              load(
                status,
                data.items.length === 1 ? Math.max(0, offset - pageSize) : offset,
                message + " · " + item.name,
              ),
            onError: (cause: unknown) => {
              if (cause instanceof ApiError && [401, 403].includes(cause.status)) void refresh();
            },
          };
          return (
            <article
              key={item.submission_id}
              className="rounded-2xl border bg-white p-5 wrap-anywhere sm:p-7"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-4">
                  <span className="shrink-0 rounded-xl bg-orange-50 p-3 text-brand">
                    <Icon aria-hidden />
                  </span>
                  <div>
                    <h3 className="font-display text-2xl">{item.name}</h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {category?.label} · {item.city}
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-semibold">
                  {item.local_preview ? "Aperçu local · non vérifié" : views[status].badge}
                </span>
              </div>
              <p className="mt-4 whitespace-pre-line">{item.description}</p>
              <p className="mt-3 text-xs text-muted-foreground">Demande {item.submission_id}</p>
              <CorrectionNotice reason={item.correction_reason} />
              {status === "pending" &&
                (item.own ? (
                  <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
                    Vous faites partie de ce commerce. Un autre administrateur doit examiner la
                    demande.
                  </p>
                ) : (
                  <ReviewForm {...decisionProps} />
                ))}
              {item.suspension_reason && (
                <p className="mt-4 rounded-xl bg-red-50 p-4 text-sm whitespace-pre-line text-red-900">
                  <strong className="mb-1 block">Motif de suspension</strong>
                  {item.suspension_reason}
                </p>
              )}
              {(status === "published" || status === "suspended") &&
                !item.local_preview &&
                (item.own ? (
                  <p className="mt-4 text-sm text-muted-foreground">
                    Seul un administrateur extérieur à ce commerce peut modifier sa publication.
                  </p>
                ) : (
                  <PublicationControls
                    {...decisionProps}
                    suspended={status === "suspended"}
                    lastId={item.last_suspension_id}
                  />
                ))}
            </article>
          );
        })}
        {data && (offset > 0 || data[status] > pageSize) && (
          <div className="flex items-center justify-between">
            <Button
              variant="outline"
              disabled={!offset}
              onClick={() => load(status, offset - pageSize)}
            >
              Précédent
            </Button>
            <span className="text-sm">Page {1 + offset / pageSize}</span>
            <Button
              variant="outline"
              disabled={offset + pageSize >= data[status]}
              onClick={() => load(status, offset + pageSize)}
            >
              Suivant
            </Button>
          </div>
        )}
      </section>
    </main>
  );
}

export function AdminDashboard() {
  const { user, loading } = useSession();
  if (loading) return <Loading>Vérification de votre session…</Loading>;
  if (!user?.is_admin)
    return (
      <main className="wrap py-12">
        <Link className="underline" href="/compte">
          Retour à mon espace
        </Link>
      </main>
    );
  return <Queue key={user.id} />;
}
