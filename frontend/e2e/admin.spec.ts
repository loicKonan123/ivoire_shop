import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

test("seul un administrateur peut examiner et publier la demande d’un autre commerce", async ({
  page,
  browser,
  baseURL,
}) => {
  const headers = { Origin: baseURL! };
  const credentials = { email: randomUUID() + "@example.com", password: randomUUID() };
  const signup = await page.request.post("/api/v1/auth/register", {
    headers,
    data: { ...credentials, name: "Opérateur" },
  });
  const { id } = await signup.json();
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/compte$/);
  await expect(page.getByRole("heading", { name: "Mes vitrines" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Administration" })).toHaveCount(0);

  const merchant = await browser.newPage({ baseURL });
  const request = merchant.request;
  await request.post("/api/v1/auth/register", {
    headers,
    data: { name: "Commerce", email: randomUUID() + "@example.com", password: randomUUID() },
  });
  const data = {
    name: "Atelier " + randomUUID().slice(0, 8),
    city: "Bouaké",
    category: "mode",
    description: "Atelier de couture et de retouches.",
  };
  const shop = await request.post("/api/v1/me/shops", { headers, data });
  const url = "/api/v1/me/shops/" + (await shop.json()).id;
  expect((await request.post(url + "/submit", { headers })).ok()).toBe(true);
  try {
    execFileSync("python", ["-m", "app.manage_admin", "grant", id], {
      cwd: resolve(process.cwd(), "../backend"),
    });
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/compte\?retour=admin$/);
    await page.locator("#account-email").fill(credentials.email);
    await page.locator("#account-password").fill(credentials.password);
    await page.getByRole("button", { name: "Se connecter" }).click();
    await expect(page.getByRole("heading", { name: "Administration" })).toBeVisible();
    const card = page.getByRole("article").filter({ hasText: data.name });
    await card.getByText("Examiner la demande").click();
    const reason = "Précisez les services disponibles le samedi.";
    await card.getByRole("button", { name: "Demander des corrections" }).click();
    await card.getByLabel("Motif à transmettre au commerçant").fill(reason);
    await card.getByRole("button", { name: "Envoyer la demande" }).click();
    await expect(page.getByText("Corrections demandées · " + data.name)).toBeVisible();
    await page.getByRole("button", { name: "À corriger" }).click();
    await expect(card.getByText(reason)).toBeVisible();
    await merchant.goto("/compte");
    await expect(merchant.getByText(reason)).toBeVisible();
    await expect(merchant.getByRole("button", { name: "Envoyer pour validation" })).toHaveCount(0);
    await merchant.getByRole("button", { name: "Corriger la vitrine" }).click();
    await expect(merchant.getByText(reason)).toBeVisible();
    const corrected = "Retouches disponibles le samedi de 10 h à 14 h.";
    await merchant.locator("#shop-description").fill(corrected);
    await merchant.getByRole("button", { name: "Enregistrer les corrections" }).click();
    await merchant.getByRole("button", { name: "Envoyer pour validation" }).click();
    await expect(merchant.getByText("En attente de validation")).toBeVisible();
    await page.getByRole("button", { name: "En attente" }).click();
    await expect(card.getByText(corrected)).toBeVisible();
    await card.getByText("Examiner la demande").click();
    const boxes = card.getByRole("checkbox");
    await expect(boxes).toHaveCount(5);
    for (const check of await boxes.all()) await check.check();
    await card.getByLabel("Référence du dossier externe").fill(randomUUID());
    await card.getByRole("button", { name: "Valider et publier" }).click();
    await expect(page.getByText("Vitrine publiée · " + data.name)).toBeVisible();
    await page.getByRole("button", { name: "Publiées" }).click();
    await expect(card).toBeVisible();
    const suspension = "Vérification complémentaire du justificatif.";
    await card.getByRole("button", { name: "Suspendre la vitrine" }).click();
    await card.getByLabel("Motif de suspension transmis au commerçant").fill(suspension);
    await card.getByRole("button", { name: "Confirmer la suspension" }).click();
    await expect(page.getByText("Vitrine suspendue · " + data.name)).toBeVisible();
    await merchant.reload();
    await expect(merchant.getByText(suspension)).toBeVisible();
    await expect(merchant.getByRole("button", { name: "Modifier" })).toHaveCount(0);
    await page.getByRole("button", { name: "Suspendues" }).click();
    await card.getByRole("button", { name: "Remettre en ligne" }).click();
    const restoredReason = "Justificatif confirmé par le service de validation.";
    await card
      .getByLabel("Motif de remise en ligne réservé aux administrateurs")
      .fill(restoredReason);
    await card.getByRole("button", { name: "Confirmer la remise en ligne" }).click();
    await expect(page.getByText("Vitrine remise en ligne · " + data.name)).toBeVisible();
    await merchant.reload();
    await expect(merchant.getByRole("button", { name: "Modifier" })).toBeVisible();
    await expect(merchant.getByText(restoredReason)).toHaveCount(0);
    await page.getByRole("button", { name: "Publiées" }).click();
    await card.getByText("Historique des suspensions").click();
    await expect(card.getByText(restoredReason)).toBeVisible();
    await expect(card.getByText(suspension)).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  } finally {
    const restored = await request.put(url, { headers, data });
    await merchant.close();
    if (restored.status() !== 409) expect(restored.ok()).toBe(true);
  }
});
