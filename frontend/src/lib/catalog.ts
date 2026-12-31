import {
  Footprints,
  Gem,
  HeartPulse,
  Scissors,
  Shirt,
  ShoppingBasket,
  Smartphone,
  Store,
  Utensils,
  type LucideIcon,
} from "lucide-react";

interface Category {
  id: string;
  label: string;
  icon: LucideIcon;
  image: string;
}

export const categories: Category[] = [
  {
    id: "restaurant",
    label: "Restaurants",
    icon: Utensils,
    image: "/categories/storefront-0.webp",
  },
  {
    id: "coiffure",
    label: "Coiffure & beauté",
    icon: Scissors,
    image: "/categories/storefront-1.webp",
  },
  { id: "mode", label: "Mode", icon: Shirt, image: "/categories/storefront-2.webp" },
  {
    id: "electronique",
    label: "Électronique",
    icon: Smartphone,
    image: "/categories/storefront-3.webp",
  },
  { id: "bijoux", label: "Bijoux", icon: Gem, image: "/categories/storefront-4.webp" },
  {
    id: "chaussures",
    label: "Chaussures",
    icon: Footprints,
    image: "/categories/storefront-5.webp",
  },
  { id: "sante", label: "Bien-être", icon: HeartPulse, image: "/categories/storefront-6.webp" },
  {
    id: "produits",
    label: "Alimentation",
    icon: ShoppingBasket,
    image: "/categories/storefront-7.webp",
  },
  { id: "autres", label: "Autres commerces", icon: Store, image: "/categories/storefront-8.webp" },
];

export const cities = [
  "Abidjan",
  "Abengourou",
  "Bouaké",
  "Daloa",
  "Divo",
  "Gagnoa",
  "Korhogo",
  "Man",
  "San-Pédro",
  "Yamoussoukro",
];
