import { api } from "./api";

export interface Thread {
  id: string;
  shop_name: string;
  other_name: string;
  as_owner: boolean;
  can_send: boolean;
  updated_at: string;
}

export interface Message {
  id: number;
  text: string;
  mine: boolean;
  created_at: string;
}

export interface Inbox {
  items: Thread[];
  total: number;
}

export interface HistoryPage {
  thread: Thread;
  items: Message[];
  has_more: boolean;
}

export const threadPageSize = 25;

class MessagesApi {
  list(page: number, signal: AbortSignal) {
    const offset = (page - 1) * threadPageSize;
    return api.request<Inbox>(
      `/threads?offset=${offset}&limit=${threadPageSize}`,
      "GET",
      undefined,
      signal,
    );
  }

  contact(shopId: string, text: string) {
    return api.request<Thread>(`/shops/${encodeURIComponent(shopId)}/messages`, "POST", { text });
  }

  send(threadId: string, text: string) {
    return api.request<Message>(this.path(threadId), "POST", { text });
  }

  history(threadId: string, signal: AbortSignal, before?: number) {
    const query = new URLSearchParams({ limit: "50" });
    if (before !== undefined) query.set("before", String(before));
    return api.request<HistoryPage>(this.path(threadId) + "?" + query, "GET", undefined, signal);
  }

  // Several pages may arrive between two refreshes. Read back to the known cursor.
  async latest(
    threadId: string,
    signal: AbortSignal,
    previous?: HistoryPage,
  ): Promise<HistoryPage> {
    const head = await this.history(threadId, signal);
    const cursor = previous?.items.at(-1)?.id;
    if (!previous || cursor === undefined) return head;

    const pages = [head.items];
    let page = head;
    while (page.has_more && page.items[0]?.id > cursor) {
      page = await this.history(threadId, signal, page.items[0].id);
      pages.push(page.items);
    }
    const incoming = pages
      .reverse()
      .flat()
      .filter((item) => item.id > cursor);
    return { ...previous, thread: head.thread, items: [...previous.items, ...incoming] };
  }

  private path(id: string) {
    return `/threads/${encodeURIComponent(id)}/messages`;
  }
}

export const messages = new MessagesApi();

export function formatMessageDate(iso: string) {
  return new Date(iso).toLocaleString("fr-CI", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Abidjan",
  });
}
