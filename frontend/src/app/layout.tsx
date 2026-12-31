import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/fraunces/wght-italic.css";
import "./globals.css";
import { SessionProvider } from "@/components/session-provider";
import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = {
  icons: { icon: "/ivoire.svg" },
  title: "Ivoire Shop — Les commerces de Côte d’Ivoire",
  description:
    "Trouvez les commerces et services de votre ville ou présentez votre activité dans l’annuaire Ivoire Shop.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr">
      <body className="flex min-h-dvh flex-col">
        <SessionProvider>
          <SiteHeader />
          {children}
          <footer className="mt-auto border-t py-7 text-sm text-muted-foreground">
            <div className="wrap flex flex-wrap items-center justify-between gap-3">
              <span>Ivoire Shop · Côte d’Ivoire</span>
              <Link href="/compte" className="hover:underline">
                Espace commerçant
              </Link>
            </div>
          </footer>
        </SessionProvider>
      </body>
    </html>
  );
}
