import { expect, test } from "@playwright/test";

test("les recherches combinent ville, activité et catégorie", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Aucune vitrine publiée pour le moment")).toBeVisible();
  await page.getByLabel("Commerce ou service").fill("atelier");
  await page.getByRole("combobox", { name: "Ville" }).selectOption("Bouaké");
  await page.getByRole("button", { name: "Rechercher" }).click();
  await expect(page.getByText("Aucun commerce trouvé")).toBeVisible();

  const sent = page.waitForRequest(
    (request) => new URL(request.url()).searchParams.get("category") === "mode",
  );
  await page.getByRole("button", { name: "Mode", exact: true }).click();
  const query = new URL((await sent).url()).searchParams;
  expect(query.get("q")).toEqual("atelier");
  expect(query.get("city")).toEqual("Bouaké");
  await page.getByRole("button", { name: "Effacer les filtres" }).click();
  await expect(page.getByText("Aucune vitrine publiée pour le moment")).toBeVisible();
  await expect(page.getByLabel("Commerce ou service")).toHaveValue("");
  await expect(page.getByRole("combobox", { name: "Ville" })).toHaveValue("");
  expect(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth)).toBe(true);
});

test("un échec de chargement donne accès à une nouvelle tentative", async ({ page }) => {
  await page.route("**/api/v1/shops?*", (route) => route.abort(), { times: 1 });
  await page.goto("/");
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "temporairement indisponible",
  );
  await page.getByRole("button", { name: "Réessayer" }).click();
  await expect(page.getByText("Aucune vitrine publiée pour le moment")).toBeVisible();
});
