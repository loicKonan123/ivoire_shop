import { CircleAlert, LoaderCircle } from "lucide-react";

export function errorMessage(error: unknown) {
  return error instanceof Error && error.message
    ? error.message
    : "Une erreur est survenue. Réessayez dans un instant.";
}

export function ErrorNotice({ message }: { message: string }) {
  return (
    <p
      role="alert"
      className="flex items-start gap-3 rounded-xl bg-red-50 p-4 text-sm text-red-800"
    >
      <CircleAlert aria-hidden className="mt-0.5 shrink-0" size={17} />
      {message}
    </p>
  );
}

export function Loading({ children }: { children: string }) {
  return (
    <p role="status" className="flex items-center justify-center gap-3 py-16 text-sm">
      <LoaderCircle aria-hidden className="motion-safe:animate-spin" size={19} />
      {children}
    </p>
  );
}
