import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AdminDashboard } from "@/components/admin-dashboard";
import { ErrorNotice } from "@/components/account/feedback";

export const metadata = {
  title: "Administration · Ivoire Shop",
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  const jar = await cookies();
  const session = jar.get("__Host-ivoire_session") ?? jar.get("ivoire_session");
  const login = "/compte?retour=admin";
  if (!session || !/^[a-zA-Z0-9_-]+$/.test(session.value)) redirect(login);

  const api = new URL(process.env.API_INTERNAL_URL ?? "http://127.0.0.1:8000");
  const response = await fetch(new URL("/api/v1/auth/me", api), {
    headers: { cookie: session.name + "=" + session.value },
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  if (response?.status === 401) redirect(login);
  if (!response?.ok)
    return (
      <main className="wrap py-12">
        <ErrorNotice message="Vérification de session indisponible. Rechargez la page dans un instant." />
      </main>
    );
  const profile = await response.json();
  if (profile.is_admin !== true) redirect("/compte");

  return <AdminDashboard />;
}
