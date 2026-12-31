"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Categories } from "@/components/directory/categories";
import { Results } from "@/components/directory/results";
import { SearchHero } from "@/components/directory/search-hero";
import { Button } from "@/components/ui/button";
import { categories } from "@/lib/catalog";
import type { Search } from "@/lib/api";

const initial: Search = { q: "", city: "", category: "", offset: 0 };

export default function Home() {
  const [query, setQuery] = useState("");
  const [city, setCity] = useState("");
  const [search, setSearch] = useState(initial);

  function apply(category: string) {
    setSearch({ q: query.trim(), city, category, offset: 0 });
    document.getElementById("commerces")?.focus({ preventScroll: false });
    document.getElementById("commerces")?.scrollIntoView({ block: "start" });
  }

  function reset() {
    setQuery("");
    setCity("");
    setSearch(initial);
  }

  const categoryLabel = categories.find((category) => category.id === search.category)?.label;
  const filters = [search.q, search.city, categoryLabel].filter(Boolean).join(" · ");

  return (
    <main>
      <SearchHero
        query={query}
        city={city}
        onQuery={setQuery}
        onCity={setCity}
        onSubmit={() => apply(search.category)}
      />
      <Categories selected={search.category} onSelect={apply} />
      <section
        className="wrap border-t pt-9 pb-20 outline-none"
        id="commerces"
        tabIndex={-1}
        aria-labelledby="directory-title"
      >
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <h2
            className="font-display text-[1.7rem] font-medium tracking-tight sm:text-[2rem]"
            id="directory-title"
          >
            {filters ? "Résultats de recherche" : "Tous les commerces"}
          </h2>
          {filters && (
            <Button
              variant="outline"
              className="h-auto max-w-full rounded-xl bg-white whitespace-normal"
              onClick={reset}
              aria-label="Effacer les filtres"
            >
              <span className="wrap-anywhere">{filters}</span> <X />
            </Button>
          )}
        </div>
        <Results
          key={JSON.stringify(search)}
          search={search}
          filtered={!!filters}
          changePage={(offset) => {
            setSearch({ ...search, offset });
            document.getElementById("commerces")?.scrollIntoView();
          }}
        />
      </section>
    </main>
  );
}
