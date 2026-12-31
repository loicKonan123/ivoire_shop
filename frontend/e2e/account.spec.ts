import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("une vitrine reste privée après son envoi pour validation", async ({ page }) => {
  const email = `vitrine-${randomUUID()}@example.com`;
  const password = randomUUID();
  const name = `Atelier ${randomUUID().slice(0, 8)}`;
  const account = page.getByRole("main");
  const emailField = account.getByLabel("Adresse e-mail");
  const passwordField = account.getByLabel("Mot de passe", { exact: true });
  const logout = account.getByRole("button", { name: "Se déconnecter" });
  const pending = account.getByText("En attente de validation", { exact: true });

  await page.goto("/compte");
  await account.getByRole("link", { name: "Créer un compte" }).click();
  await account.getByLabel("Votre nom").fill("Compte de test");
  await emailField.fill(email);
  await passwordField.fill(password);
  await account.getByRole("button", { name: "Créer mon compte" }).click();
  await expect(account.getByRole("heading", { name: "Mes vitrines" })).toBeVisible();
  await account.getByRole("button", { name: "Nouvelle vitrine" }).click();
  await account.getByLabel("Nom du commerce").fill(name);
  await account.getByLabel("Activité", { exact: true }).selectOption("mode");
  await account.getByLabel("Ville", { exact: true }).fill("Abidjan");
  await account.getByLabel("Description").fill("Confection et retouches de vêtements.");
  await account.getByRole("button", { name: "Enregistrer le brouillon" }).click();
  await expect(account.getByText("Brouillon", { exact: true })).toBeVisible();
  await expect(account.getByRole("heading", { name })).toBeVisible();

  await account.getByRole("button", { name: "Modifier" }).click();
  await account.getByLabel("Ville", { exact: true }).fill("Bouaké");
  await account.getByRole("button", { name: "Enregistrer le brouillon" }).click();
  await account.getByRole("button", { name: "Envoyer pour validation" }).click();
  await expect(pending).toBeVisible();
  await page.reload();
  await expect(pending).toBeVisible();
  await expect(account.getByText("Bouaké", { exact: true })).toBeVisible();
  await expect(account.getByRole("button", { name: "Envoyer pour validation" })).toHaveCount(0);
  await account.getByRole("button", { name: "Modifier" }).click();
  await expect(account.getByText(/annulera la demande en cours/)).toBeVisible();
  await expect(account.getByRole("button", { name: "Remettre en brouillon" })).toBeDisabled();
  await account.getByRole("button", { name: "Annuler" }).click();
  await expect(pending).toBeVisible();

  await logout.click();
  await expect(account.getByRole("heading", { name: "Connexion" })).toBeVisible();
  await page.reload();
  await emailField.fill(email);
  await passwordField.fill(password);
  await account.getByRole("button", { name: "Se connecter" }).click();
  await expect(account.getByRole("heading", { name })).toBeVisible();
  await expect(pending).toBeVisible();
  await logout.click();
  await expect(account.getByRole("heading", { name: "Connexion" })).toBeVisible();
  await account.getByRole("link", { name: "Retour à l’annuaire" }).click();
  await expect(page.getByText("Aucune vitrine publiée pour le moment")).toBeVisible();
  await expect(page.getByText(name)).toHaveCount(0);
});
