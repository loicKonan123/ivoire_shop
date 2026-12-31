import Link from "next/link";
import { ArrowLeft, ArrowRight, MapPin, SearchX, Store } from "lucide-react";
import { useEffect, useState } from "react";
import { api, type Directory, type Search, pageSize, type Shop } from "@/lib/api";
import { categories } from "@/lib/catalog";
import { Button } from "@/components/ui/button";
import { useSession } from "@/components/session-provider";
import { ContactShop } from "@/components/messages/contact-shop";

function ShopCard({ shop }: { shop: Shop }) {
  const category = categories.find((item) => item.id === shop.category);
  const Icon = category?.icon ?? Store;

  return (
    <article className="flex min-w-0 flex-col rounded-[20px] border bg-white p-6 wrap-anywhere">
      <p className="flex items-center gap-2 text-sm font-semibold text-brand">
        <Icon size={18} aria-hidden /> {category?.label}
      </p>
      {shop.local_preview && (
        <span className="mt-3 self-start rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-900">
          Aperçu local · non vérifié
        </span>
      )}
      <h3 className="mt-4 font-display text-2xl">{shop.name}</h3>
      <p className="mt-2 flex items-center gap-1.5 text-sm font-medium">
        <MapPin size={16} aria-hidden className="shrink-0" /> {shop.city}
      </p>
      <p className="mt-4 mb-6 flex-1 whitespace-pre-line text-muted-foreground">
        {shop.description}
      </p>
      <ContactShop shop={shop} />
    </article>
  );
}

interface Props {
  search: Search;
  changePage: (offset: number) => void;
  filtered: boolean;
}

type ResultState =
  { state: "loading" } | { state: "error" } | { state: "ready"; directory: Directory };

export function Results({ search, changePage, filtered }: Props) {
  const { user } = useSession();
  const [result, setResult] = useState<ResultState>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api.findShops(search, controller.signal).then(
      (directory) => {
        if (!controller.signal.aborted) setResult({ state: "ready", directory });
      },
      () => {
        if (!controller.signal.aborted) setResult({ state: "error" });
      },
    );
    return () => controller.abort();
  }, [search, attempt]);

  if (result.state === "loading") return <p role="status">Recherche en cours…</p>;

  if (result.state === "error") {
    return (
      <div role="alert" className="rounded-2xl border bg-white p-6">
        <p>L’annuaire est temporairement indisponible.</p>
        <Button
          className="mt-4"
          onClick={() => {
            setResult({ state: "loading" });
            setAttempt(attempt + 1);
          }}
        >
          Réessayer
        </Button>
      </div>
    );
  }

  const { items, total } = result.directory;
  if (!items.length) {
    const noMatch = filtered || search.offset > 0;
    const Icon = noMatch ? SearchX : Store;
    return (
      <div role="status" className="rounded-[20px] border bg-white px-4 py-12 text-center">
        <Icon aria-hidden className="mx-auto mb-3 text-brand" size={36} strokeWidth={1.5} />
        <h3 className="font-display text-2xl">
          {noMatch ? "Aucun commerce trouvé" : "Aucune vitrine publiée pour le moment"}
        </h3>
        {noMatch ? (
          <p className="mt-3 text-muted-foreground">
            Essayez un autre mot ou élargissez votre recherche.
          </p>
        ) : (
          <Button asChild variant="link" className="mt-3">
            <Link href={user ? "/compte" : "/compte?mode=inscription"}>
              {user ? "Gérer mes vitrines" : "Présenter mon commerce"} <ArrowRight aria-hidden />
            </Link>
          </Button>
        )}
        {search.offset > 0 && (
          <Button className="mt-3" onClick={() => changePage(0)}>
            Revenir au début
          </Button>
        )}
      </div>
    );
  }
  return (
    <>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((shop) => (
          <ShopCard key={shop.id} shop={shop} />
        ))}
      </div>
      {total > pageSize && (
        <nav className="mt-6 flex items-center justify-center gap-4" aria-label="Résultats">
          <Button
            aria-label="Page précédente"
            variant="outline"
            disabled={search.offset === 0}
            onClick={() => changePage(search.offset - pageSize)}
          >
            <ArrowLeft />
          </Button>
          <span>
            {search.offset + 1} à {search.offset + items.length} sur {total}
          </span>
          <Button
            aria-label="Page suivante"
            variant="outline"
            disabled={search.offset + pageSize >= total}
            onClick={() => changePage(search.offset + pageSize)}
          >
            <ArrowRight />
          </Button>
        </nav>
      )}
    </>
  );
}
