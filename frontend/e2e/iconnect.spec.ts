import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { expect, test, type APIRequestContext } from "@playwright/test";

const headers = { Origin: process.env.APP_ORIGIN ?? "http://127.0.0.1:3000" };

async function register(request: APIRequestContext, name: string) {
  const email = randomUUID() + "@example.com";
  const signup = await request.post("/api/v1/auth/register", {
    headers,
    data: { email, name, password: randomUUID() },
  });
  expect(signup.status()).toBe(201);
  return email;
}

// Exercise the real review service only in the dedicated, disposable browser database.
function approveFixture(shopId: string, operator: string) {
  const review = (...args: string[]) =>
    execFileSync("python", ["-m", "app.review", ...args], {
      cwd: resolve(process.cwd(), "../backend"),
      encoding: "utf-8",
      env: { ...process.env, IVOIRE_OPERATOR_EMAILS: operator },
    });
  const pending: { id: string; submission_id: string }[] = JSON.parse(review("pending"));
  const submission = pending.find((item) => item.id === shopId);
  if (!submission) throw Error("Soumission absente de la base de test.");
  review(
    "approve",
    submission.submission_id,
    "--operator",
    operator,
    "--reference",
    randomUUID(),
    "--verify-sms",
    "--verify-identity",
    "--verify-business",
    "--verify-location",
    "--verify-payout",
  );
}

async function concurrentContact(request: APIRequestContext, id: string) {
  await register(request, "Deuxième client");
  const replies = await Promise.all(
    ["Horaires ?", "Et le dimanche ?"].map((text) =>
      request.post("/api/v1/shops/" + id + "/messages", { headers, data: { text } }),
    ),
  );
  expect(replies.map((response) => response.status())).toEqual([201, 201]);
  const [first, second] = await Promise.all(replies.map((response) => response.json()));
  expect(first.id).toBe(second.id);
  const result = await request.get("/api/v1/threads/" + first.id + "/messages");
  const history = await result.json();
  expect(history.items).toHaveLength(2);
  expect(history.items.map((message: { text: string }) => message.text)).toEqual(
    expect.arrayContaining(["Horaires ?", "Et le dimanche ?"]),
  );
}

test("un client et le commerce publié peuvent échanger dans leur fil", async ({
  browser,
  page,
  request,
  baseURL,
}) => {
  expect(process.env.APP_ENV).toBe("local");
  expect(new URL(process.env.DATABASE_URL ?? "").pathname).toMatch(/_e2e_test$/);
  expect(new URL(process.env.REDIS_URL ?? "").pathname).toEqual("/2");
  const merchant = await browser.newContext({ baseURL });
  const client = "Client " + randomUUID().slice(0, 8);
  const shop = {
    name: "Vitrine " + randomUUID().slice(0, 8),
    category: "mode",
    city: "Bouaké",
    description: "Atelier de couture et de retouches.",
  };
  try {
    const operator = await register(request, "Opérateur de test");
    await register(merchant.request, "Commerçant");
    await register(page.request, client);
    const created = await merchant.request.post("/api/v1/me/shops", { headers, data: shop });
    expect(created.status()).toBe(201);
    const { id } = await created.json();
    const url = "/api/v1/me/shops/" + id;
    expect((await merchant.request.post(url + "/submit", { headers })).ok()).toBe(true);

    try {
      approveFixture(id, operator);
      await concurrentContact(request, id);
      await page.goto("/");
      const card = page.getByRole("article").filter({ hasText: shop.name });
      await card.getByRole("button", { name: "Écrire sur iConnect" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Votre message").fill("Acceptez-vous les retouches ?");
      await dialog.getByRole("button", { name: "Envoyer" }).click();
      await expect(page).toHaveURL(/\/messages\?fil=/);
      const inbox = await merchant.newPage();
      await inbox.goto("/messages");
      await inbox.getByRole("link").filter({ hasText: client }).first().click();
      await expect(inbox.getByText("Acceptez-vous les retouches ?")).toBeVisible();
      await inbox.getByLabel("Votre message").fill("Oui, le samedi.");
      await inbox.getByRole("button", { name: "Envoyer" }).click();
      await expect(inbox.getByText("Oui, le samedi.")).toBeVisible();
      await page.reload();
      await expect(page.getByText("Oui, le samedi.")).toBeVisible();
    } finally {
      expect((await merchant.request.put(url, { headers, data: shop })).ok()).toBe(true);
    }
    await page.reload();
    await expect(page.getByText("Oui, le samedi.")).toBeVisible();
    await expect(page.getByText(/conversation est en lecture seule/)).toBeVisible();
  } finally {
    await merchant.close();
  }
});
