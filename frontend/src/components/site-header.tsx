"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, ShieldCheck, MessageCircle, Store, UserRound, X } from "lucide-react";
import { useState } from "react";
import { useSession } from "./session-provider";
import { Button } from "./ui/button";

const sections = [
  { href: "/", label: "Accueil" },
  { href: "/#categories", label: "Catégories" },
  { href: "/#commerces", label: "Commerces" },
];

export function SiteHeader() {
  const { user } = useSession();
  const [open, setOpen] = useState(false);
  const home = usePathname() === "/";
  const close = () => setOpen(false);

  return (
    <header
      className="relative z-10 border-b border-black/5 bg-white"
      onKeyDown={(event) => {
        if (event.key === "Escape") close();
      }}
    >
      <div className="wrap flex h-[4.5rem] items-center justify-between gap-3 lg:h-[5.25rem]">
        <Link href="/" onClick={close} className="inline-flex items-center gap-2 whitespace-nowrap">
          <Image
            src="/ivoire.svg"
            alt=""
            width={42}
            height={42}
            unoptimized
            className="w-9 sm:w-11"
          />
          <span className="font-display text-[1.45rem] font-semibold tracking-tight sm:text-[1.65rem]">
            Ivoire<span className="text-brand">Shop</span>
          </span>
        </Link>
        <nav
          aria-label="Navigation principale"
          id="sections"
          className={
            open
              ? "absolute inset-x-0 top-full flex flex-col gap-5 border-t bg-white p-6 shadow-lg lg:static lg:flex-row lg:border-0 lg:p-0 lg:shadow-none"
              : "hidden lg:flex lg:gap-9"
          }
        >
          {sections.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              onClick={close}
              className={
                home && href === "/" ? "font-semibold text-brand" : "font-medium hover:text-brand"
              }
            >
              {label}
            </Link>
          ))}
          {!user && (
            <Link href="/compte?mode=inscription" onClick={close} className="text-brand sm:hidden">
              Ouvrir une vitrine
            </Link>
          )}
        </nav>
        <div className="flex items-center gap-3 sm:gap-6">
          {user?.is_admin && (
            <Link
              href="/admin"
              onClick={close}
              prefetch={false}
              className="inline-flex items-center gap-2 text-sm font-semibold hover:text-brand"
            >
              <ShieldCheck size={19} aria-hidden />
              <span className="max-xl:sr-only">Administration</span>
            </Link>
          )}
          {user && (
            <Link
              href="/messages"
              onClick={close}
              className="inline-flex items-center gap-2 text-sm font-semibold hover:text-brand"
            >
              <MessageCircle size={19} aria-hidden />
              <span className="max-sm:sr-only">iConnect</span>
            </Link>
          )}
          <Link
            href="/compte"
            onClick={close}
            className="inline-flex items-center gap-2 text-sm font-semibold hover:text-brand"
          >
            <UserRound size={18} aria-hidden />
            <span className={user?.is_admin ? "max-[445px]:sr-only" : "max-[380px]:sr-only"}>
              {user ? "Mon espace" : "Connexion"}
            </span>
          </Link>
          {!user && (
            <Button
              asChild
              className="hidden h-11 rounded-full px-5 font-semibold has-[>svg]:px-5 sm:inline-flex"
            >
              <Link href="/compte?mode=inscription" onClick={close}>
                <Store aria-hidden /> Ouvrir une vitrine
              </Link>
            </Button>
          )}
          <button
            className="py-2 lg:hidden"
            onClick={() => setOpen(!open)}
            aria-controls="sections"
            aria-expanded={open}
            aria-label={open ? "Fermer le menu" : "Ouvrir le menu"}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
    </header>
  );
}
