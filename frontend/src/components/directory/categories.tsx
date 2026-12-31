import Image from "next/image";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { categories } from "@/lib/catalog";
import { Button } from "@/components/ui/button";

interface Props {
  selected: string;
  onSelect: (category: string) => void;
}

export function Categories({ selected, onSelect }: Props) {
  const rail = useRef<HTMLDivElement>(null);
  const [ends, setEnds] = useState({ first: true, last: false });

  useEffect(() => {
    const node = rail.current!;
    const update = () =>
      setEnds({
        first: node.scrollLeft < 1,
        last: node.scrollWidth - node.clientWidth - node.scrollLeft < 1,
      });
    const observer = new ResizeObserver(update);
    observer.observe(node);
    node.addEventListener("scroll", update);
    return () => {
      observer.disconnect();
      node.removeEventListener("scroll", update);
    };
  }, []);

  function move(direction: number) {
    const node = rail.current!;
    node.scrollBy({
      left: direction * node.clientWidth * 0.8,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }

  return (
    <section
      id="categories"
      aria-labelledby="categories-title"
      className="wrap pt-9 pb-12 lg:pt-12"
    >
      <div className="mb-6 flex items-center justify-between gap-3">
        <h2
          id="categories-title"
          className="font-display text-[1.55rem] font-medium tracking-tight sm:text-[2rem]"
        >
          <span className="hidden sm:inline">Explorer par catégorie</span>
          <span className="sm:hidden">Catégories</span>
        </h2>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="icon"
            className="rounded-full bg-white"
            disabled={ends.first}
            aria-label="Catégories précédentes"
            onClick={() => move(-1)}
          >
            <ArrowLeft />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="rounded-full bg-white"
            disabled={ends.last}
            aria-label="Catégories suivantes"
            onClick={() => move(1)}
          >
            <ArrowRight />
          </Button>
        </div>
      </div>
      <div className="categories-rail" ref={rail}>
        {categories.map(({ id, label, image }) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === selected}
            onClick={() => onSelect(selected === id ? "" : id)}
            className="group self-start rounded-2xl text-center text-[.94rem] font-semibold hover:text-brand aria-pressed:text-brand"
          >
            <span
              className="relative mb-3 block aspect-[1.35] overflow-hidden rounded-2xl bg-stone-200
              group-aria-pressed:ring-3 group-aria-pressed:ring-brand group-aria-pressed:ring-inset"
            >
              <Image
                src={image}
                alt=""
                fill
                sizes="(max-width: 600px) 40vw, 210px"
                className="object-cover motion-safe:transition-transform motion-safe:duration-300 group-hover:scale-105 group-aria-pressed:scale-95 group-aria-pressed:rounded-xl"
              />
            </span>
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}
