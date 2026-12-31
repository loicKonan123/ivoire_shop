import Image from "next/image";
import { ChevronDown, MapPin, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cities } from "@/lib/catalog";

interface Props {
  query: string;
  city: string;
  onQuery: (query: string) => void;
  onCity: (city: string) => void;
  onSubmit: () => void;
}

export function SearchHero({ query, city, onQuery, onCity, onSubmit }: Props) {
  return (
    <section className="market-hero">
      <div className="market-art">
        <Image
          src="/marche.png"
          alt=""
          fill
          priority
          className="object-cover object-right"
          sizes="(max-width: 767px) 100vw, 77vw"
        />
      </div>
      <div className="wrap pt-9 md:py-14 lg:py-[4.4rem]">
        <div className="mb-5 flex items-center gap-2.5 text-xs font-bold tracking-[.17em] uppercase">
          <span
            aria-hidden
            className="flex h-[15px] w-[23px] overflow-hidden rounded-[3px] bg-white"
          >
            <span className="w-1/3 bg-[#f58333]" />
            <span className="ml-auto w-1/3 bg-[#1b9561]" />
          </span>
          Côte d’Ivoire
        </div>
        <h1 className="market-title font-display">
          Le marché ivoirien,
          <br />
          <em className="font-normal text-brand">près de chez vous.</em>
        </h1>
        <p className="mt-5 mb-7 max-w-[28rem] text-base text-[#344d42] md:max-w-[23rem] lg:text-lg xl:max-w-[27rem]">
          Trouvez les commerces et artisans de votre ville et échangez directement avec eux.
        </p>
        <form
          role="search"
          className="market-search"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          <label className="flex items-center gap-2.5 pr-2">
            <Search className="shrink-0 text-muted-foreground" size={21} aria-hidden />
            <input
              type="search"
              value={query}
              maxLength={100}
              aria-label="Commerce ou service"
              placeholder="Commerce, activité…"
              onChange={(e) => onQuery(e.target.value)}
              className="h-10 w-full min-w-0 text-base placeholder:text-muted-foreground"
            />
          </label>
          <label className="relative flex items-center min-[571px]:border-l min-[571px]:pl-4">
            <MapPin size={19} className="pointer-events-none absolute" aria-hidden />
            <select
              value={city}
              aria-label="Ville"
              onChange={(e) => onCity(e.target.value)}
              className="h-10 w-full appearance-none truncate pr-8 pl-6 text-sm font-medium"
            >
              <option value="">Toutes les villes</option>
              {cities.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3" size={16} aria-hidden />
          </label>
          <Button
            type="submit"
            className="h-11 rounded-full bg-[#cd501a] px-5 font-semibold hover:bg-[#af3d0f] lg:h-12 lg:px-7"
          >
            Rechercher
          </Button>
        </form>
      </div>
    </section>
  );
}
