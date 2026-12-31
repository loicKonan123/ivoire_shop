import { useState, type FormEvent } from "react";
import { CircleAlert, LoaderCircle, Save } from "lucide-react";
import { categories, cities } from "@/lib/catalog";
import type { Shop, ShopInput } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CorrectionNotice } from "../correction-notice";
import { ErrorNotice } from "./feedback";

type ShopFormProps = {
  shop?: Shop;
  busy: boolean;
  error: string;
  onSave: (input: ShopInput) => void;
  onCancel: () => void;
};

export function ShopForm({ shop, busy, error, onSave, onCancel }: ShopFormProps) {
  const [name, setName] = useState(shop?.name ?? "");
  const [city, setCity] = useState(shop?.city ?? "");
  const [category, setCategory] = useState(shop?.category ?? "");
  const [description, setDescription] = useState(shop?.description ?? "");
  const [validation, setValidation] = useState("");
  const input = { name: name.trim(), city: city.trim(), category, description: description.trim() };
  const unchanged =
    shop &&
    shop.name === input.name &&
    shop.city === input.city &&
    shop.category === input.category &&
    shop.description === input.description;
  const returnToDraft = shop && (shop.status === "published" || shop.status === "pending");

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || unchanged) return;
    if (input.name.length < 2 || input.city.length < 2) {
      setValidation("Indiquez au moins deux caractères pour le nom et la ville.");
    } else if (input.description.length < 10) {
      setValidation("Présentez votre activité en 10 caractères minimum.");
    } else {
      setValidation("");
      onSave(input);
    }
  }

  return (
    <form
      onSubmit={save}
      aria-busy={busy}
      className="space-y-6 rounded-[20px] border border-[#e6e6dd] bg-white p-5 sm:p-8"
    >
      <CorrectionNotice reason={shop?.correction_reason} />
      <p className="text-sm leading-relaxed text-[#52665d]">
        Ces informations apparaîtront dans l’annuaire après validation. Tous les champs sont
        obligatoires.
      </p>
      <div className="space-y-2">
        <Label htmlFor="shop-name">Nom du commerce</Label>
        <Input
          id="shop-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoComplete="organization"
          required
          minLength={2}
          maxLength={100}
          readOnly={busy}
          className="h-12"
        />
      </div>
      <div className="grid gap-6 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="shop-category">Activité</Label>
          <select
            id="shop-category"
            required
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            disabled={busy}
            className="h-12 w-full min-w-0 rounded-md border border-input bg-white px-3 shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
          >
            <option value="" disabled>
              Choisir une activité
            </option>
            {categories.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="shop-city">Ville</Label>
          <Input
            id="shop-city"
            value={city}
            onChange={(event) => setCity(event.target.value)}
            list="shop-cities"
            autoComplete="address-level2"
            required
            minLength={2}
            maxLength={80}
            readOnly={busy}
            className="h-12"
          />
          <datalist id="shop-cities">
            {cities.map((value) => (
              <option key={value} value={value} />
            ))}
          </datalist>
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="shop-description">Description</Label>
        <Textarea
          id="shop-description"
          required
          minLength={10}
          maxLength={1000}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          aria-describedby="description-help"
          readOnly={busy}
          className="min-h-36 py-3"
        />
        <p
          id="description-help"
          className="flex flex-wrap justify-between gap-2 text-sm text-[#52665d]"
        >
          <span>10 caractères minimum</span>
          <span>{description.length} / 1 000</span>
        </p>
      </div>
      {returnToDraft && (
        <p className="flex items-start gap-3 rounded-xl bg-orange-50 p-4 text-sm text-orange-900">
          <CircleAlert aria-hidden size={18} className="shrink-0" />
          {shop.status === "published"
            ? "Enregistrer ces modifications retirera la vitrine de l’annuaire. Vous devrez la renvoyer pour validation."
            : "Enregistrer ces modifications annulera la demande en cours. Vous devrez renvoyer la vitrine pour validation."}
        </p>
      )}
      {(validation || error) && <ErrorNotice message={validation || error} />}
      <div className="flex flex-col gap-3 sm:flex-row-reverse">
        <Button type="submit" className="h-11 rounded-xl" disabled={busy || unchanged}>
          {busy ? (
            <LoaderCircle aria-hidden className="motion-safe:animate-spin" />
          ) : (
            <Save aria-hidden />
          )}
          {shop?.status === "correction"
            ? "Enregistrer les corrections"
            : returnToDraft
              ? "Remettre en brouillon"
              : "Enregistrer le brouillon"}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-11 rounded-xl"
          disabled={busy}
          onClick={onCancel}
        >
          Annuler
        </Button>
      </div>
    </form>
  );
}
