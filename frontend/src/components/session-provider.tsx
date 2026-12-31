"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api, type Credentials, type User } from "@/lib/api";

interface Session {
  user: User | null;
  loading: boolean;
  error: string | null;
  login: (input: Credentials) => Promise<User>;
  register: (input: Credentials & { name: string }) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const generation = useRef(0);
  const channel = useRef<BroadcastChannel | null>(null);

  const refresh = useCallback(async () => {
    const pending = ++generation.current;
    const result = await api.currentUser().then(
      (profile) => ({ profile, message: null }),
      () => ({ profile: null, message: "Impossible de vérifier votre session pour le moment." }),
    );
    if (generation.current !== pending) return;
    setUser(result.profile);
    setError(result.message);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
    if (typeof BroadcastChannel === "undefined") return;
    channel.current = new BroadcastChannel("ivoire-session");
    channel.current.onmessage = refresh;
    return () => channel.current?.close();
  }, [refresh]);

  function changeUser(profile: User | null) {
    generation.current++;
    setUser(profile);
    setError(null);
    setLoading(false);
    channel.current?.postMessage("updated");
  }

  return (
    <SessionContext.Provider
      value={{
        user,
        error,
        loading,
        refresh,
        login: async (input) => {
          const profile = await api.login(input);
          changeUser(profile);
          return profile;
        },
        register: async (input) => changeUser(await api.register(input)),
        logout: async () => {
          await api.logout();
          changeUser(null);
        },
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const session = useContext(SessionContext);
  if (!session) throw new Error("Contexte de session manquant.");
  return session;
}
