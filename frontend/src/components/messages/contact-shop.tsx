"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Dialog } from "radix-ui";
import { MessageCircle, X } from "lucide-react";
import type { Shop } from "@/lib/api";
import { messages } from "@/lib/messages";
import { useSession } from "@/components/session-provider";
import { Button } from "@/components/ui/button";
import { Composer } from "./composer";

export function ContactShop({ shop }: { shop: Shop }) {
  const { user, loading } = useSession();
  const router = useRouter();

  async function contact(text: string) {
    const thread = await messages.contact(shop.id, text);
    router.push("/messages?fil=" + encodeURIComponent(thread.id));
  }

  return (
    <Dialog.Root key={user?.id}>
      <Dialog.Trigger asChild>
        <Button disabled={loading} className="mt-5 h-11 rounded-xl">
          <MessageCircle aria-hidden /> Écrire sur iConnect
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-foreground/40" />
        <Dialog.Content
          className="fixed top-1/2 left-1/2 z-50 max-h-[90dvh] w-[92%] max-w-lg
          -translate-x-1/2 -translate-y-1/2 space-y-5 overflow-auto rounded-[20px] bg-white p-6 shadow-xl sm:p-8"
        >
          <Dialog.Title className="pr-8 font-display text-2xl wrap-anywhere">
            Écrire à {shop.name}
          </Dialog.Title>
          <Dialog.Close asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Fermer"
              className="absolute top-4 right-4"
            >
              <X aria-hidden />
            </Button>
          </Dialog.Close>
          <Dialog.Description className="text-muted-foreground wrap-anywhere">
            {user
              ? "Le commerce verra votre nom de compte (« " +
                user.name +
                " »). Votre adresse e-mail reste privée."
              : "Connectez-vous, puis revenez sur cette vitrine pour envoyer un message privé."}
          </Dialog.Description>
          {user ? (
            <Composer onSend={contact} />
          ) : (
            <Button asChild className="h-11 rounded-xl">
              <Link href="/compte">Se connecter</Link>
            </Button>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
