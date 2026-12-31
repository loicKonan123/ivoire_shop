export interface User {
  is_admin: boolean;
  id: string;
  name: string;
  email: string;
}

export interface Credentials {
  email: string;
  password: string;
}

export interface ShopInput {
  name: string;
  city: string;
  category: string;
  description: string;
}

export interface Shop extends ShopInput {
  id: string;
  local_preview: boolean;
  status: "draft" | "pending" | "correction" | "published" | "suspended";
  suspension_reason?: string | null;
  correction_reason?: string | null;
}

export interface Search {
  q: string;
  city: string;
  category: string;
  offset: number;
}

export interface Directory {
  items: Shop[];
  total: number;
}

export const pageSize = 12;

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

class IvoireApi {
  constructor(private readonly base: string) {}

  async request<T>(path: string, method = "GET", data?: object, signal?: AbortSignal): Promise<T> {
    const timeout = AbortSignal.timeout(15_000);
    let response: Response;
    try {
      response = await fetch(this.base + path, {
        method,
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        mode: "same-origin",
        credentials: "same-origin",
        cache: "no-store",
        headers: data ? { "Content-Type": "application/json" } : undefined,
        body: data ? JSON.stringify(data) : undefined,
      });
    } catch {
      throw new ApiError(0, "Connexion au service impossible. Réessayez dans un instant.");
    }

    if (response.status === 204) return undefined as T;
    const body = await response.json().catch(() => null);
    if (!response.ok || body === null) {
      const message =
        typeof body?.detail === "string"
          ? body.detail
          : "Le service est momentanément indisponible. Réessayez dans un instant.";
      throw new ApiError(response.status, message);
    }
    return body;
  }

  async currentUser() {
    try {
      return await this.request<User>("/auth/me");
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    }
  }

  login(input: Credentials) {
    return this.request<User>("/auth/login", "POST", input);
  }

  register(input: Credentials & { name: string }) {
    return this.request<User>("/auth/register", "POST", input);
  }

  logout() {
    return this.request<void>("/auth/logout", "POST");
  }

  myShops() {
    return this.request<Shop[]>("/me/shops");
  }

  createShop(input: ShopInput) {
    return this.request<Shop>("/me/shops", "POST", input);
  }

  updateShop(id: string, input: ShopInput) {
    return this.request<Shop>("/me/shops/" + encodeURIComponent(id), "PUT", input);
  }

  submitShop(id: string) {
    return this.request<Shop>("/me/shops/" + encodeURIComponent(id) + "/submit", "POST");
  }

  findShops({ q, city, category, offset }: Search, signal: AbortSignal) {
    const query = new URLSearchParams({ offset: String(offset), limit: String(pageSize) });
    if (q) query.set("q", q);
    if (city) query.set("city", city);
    if (category) query.set("category", category);
    return this.request<Directory>("/shops?" + query, "GET", undefined, signal);
  }
}

export const api = new IvoireApi("/api/v1");
