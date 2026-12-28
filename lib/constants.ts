export const ROLES = ["PARTICULIER", "PROFESSIONNEL", "ADMIN", "LIVREUR"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  PARTICULIER: "Client particulier",
  PROFESSIONNEL: "Client professionnel",
  ADMIN: "Administrateur",
  LIVREUR: "Livreur",
};

export const CLIENT_ROLES: Role[] = ["PARTICULIER", "PROFESSIONNEL"];

// Frais fixes de livraison (en DT)
export const FRAIS_LIVRAISON = 7;

// Taux de TVA appliqué sur les factures (19 % en Tunisie)
export const TVA_TAUX = 0.19;

// Informations affichées en en-tête des factures
export const ENTREPRISE = {
  nom: "Quincaillerie Bochtiba",
  adresse: "Nabeul, Tunisie",
  telephone: "70 000 000",
  email: "contact@outilflow.tn",
} as const;

export const STATUTS_PAIEMENT: readonly Option[] = [
  { value: "IMPAYE", label: "Non payée" },
  { value: "PAYE", label: "Payée" },
];

export const STATUTS_RECLAMATION: readonly Option[] = [
  { value: "OUVERTE", label: "Ouverte" },
  { value: "EN_COURS", label: "En cours" },
  { value: "RESOLUE", label: "Résolue" },
  { value: "FERMEE", label: "Fermée" },
];

export const STATUTS_RETOUR: readonly Option[] = [
  { value: "DEMANDE", label: "Demandé" },
  { value: "ACCEPTE", label: "Accepté" },
  { value: "REFUSE", label: "Refusé" },
  { value: "TERMINE", label: "Terminé" },
];

// EN_LIGNE : carte bancaire (simulation) · A_LIVRAISON / AU_RETRAIT : espèces
export const MODES_PAIEMENT: readonly Option[] = [
  { value: "EN_LIGNE", label: "Carte bancaire en ligne" },
  { value: "A_LIVRAISON", label: "Paiement à la livraison" },
  { value: "AU_RETRAIT", label: "Paiement au retrait en magasin" },
];

// Les 24 gouvernorats de Tunisie (le gouvernorat sert à répartir les livraisons)
export const GOUVERNORATS = [
  "Ariana",
  "Béja",
  "Ben Arous",
  "Bizerte",
  "Gabès",
  "Gafsa",
  "Jendouba",
  "Kairouan",
  "Kasserine",
  "Kébili",
  "Le Kef",
  "Mahdia",
  "La Manouba",
  "Médenine",
  "Monastir",
  "Nabeul",
  "Sfax",
  "Sidi Bouzid",
  "Siliana",
  "Sousse",
  "Tataouine",
  "Tozeur",
  "Tunis",
  "Zaghouan",
] as const;

export const GOUVERNORAT_NABEUL = "Nabeul";

// Position de la quincaillerie (point de départ de la tournée)
export const ENTREPRISE_GPS = { latitude: 36.456, longitude: 10.737 };

export type Option = { value: string; label: string };

export const STATUTS_LIVRAISON: readonly Option[] = [
  { value: "EN_ATTENTE", label: "En attente" },
  { value: "EN_PREPARATION", label: "En préparation" },
  { value: "EN_COURS", label: "En cours de livraison" },
  { value: "LIVREE", label: "Livrée" },
  { value: "ECHEC", label: "Échec de livraison" },
];

export const STATUTS_COMMANDE: readonly Option[] = [
  { value: "EN_ATTENTE", label: "En attente" },
  { value: "EN_PREPARATION", label: "En préparation" },
  { value: "PRETE", label: "Prête" },
  { value: "TERMINEE", label: "Terminée" },
  { value: "ANNULEE", label: "Annulée" },
];

export const UNITES = ["pièce", "paire", "paquet", "boîte", "carton", "mètre", "kg"];

export const PAGE_SIZE = 24;

export const labelOf = (list: readonly Option[], value: string) =>
  list.find((o) => o.value === value)?.label ?? value;
