# OutilFlow — Quincaillerie Bochtiba

Plateforme web de vente en gros et au détail, gestion des stocks, commandes et livraisons.
Next.js 15 (App Router, Server Actions) · TypeScript · Prisma 6 · SQLite · authentification JWT par rôles.

## Installation

Prérequis : Node.js 20 ou plus récent.

```bash
npm install            # installe les dépendances et génère le client Prisma
copy .env.example .env # (ou cp .env.example .env) configuration locale
npm run dev            # http://localhost:3000
```

La base de démonstration `prisma/dev.db` et les **211 photos produits** (`public/produits/`) sont
versionnées : un clone affiche donc les mêmes produits, photos, commandes, livraisons, ventes flash
et comptes que la base de développement, sans aucune étape d’import.

Le fichier `.env` contient `DATABASE_URL`, `AUTH_SECRET` et, si souhaité, les paramètres SMTP pour
l’envoi des e-mails. Il n’est pas versionné : copie `.env.example` vers `.env` sur un clone.
Avant un vrai déploiement, remplace `AUTH_SECRET` par une longue valeur aléatoire (`openssl rand -base64 32`).

Pour repartir d’une base vierge : `npm run setup` (`prisma db push` puis `prisma db seed`).
Le seed lit `public/produits/` et rattache à chaque article sa photo `public/produits/<id>-....jpg`
(avec image de repli si le fichier est absent).

> `npm run setup` (le seed) **réinitialise toute la base et efface les commandes de démonstration**.

## Déploiement gratuit avec un lien public

L’application utilise une base SQLite (`prisma/dev.db`) et les photos de `public/produits/` :
elle doit donc tourner sur un hébergement avec système de fichiers accessible en écriture.

### Option 1 — Lien public immédiat depuis votre PC (sans compte)

```bash
npm run build
npm run start
npx -y localtunnel --port 3000
```

Le lien `https://….loca.lt` affiché peut être envoyé à toute personne ; le premier visiteur clique
une fois sur « Continue ». Le PC doit rester allumé et connecté à Internet pendant l’utilisation.
Le lien change à chaque relance de localtunnel.

### Option 2 — Lien permanent gratuit sur Render

1. Créer un compte gratuit sur https://render.com et connecter le dépôt GitHub.
2. Choisir « New → Web Service » → dépôt `outilfow` : `render.yaml` est détecté automatiquement.
3. Renseigner les variables demandées : `APP_URL` (ex. `https://outilflow.onrender.com`),
   `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, et pour les e-mails `BREVO_API_KEY` +
   `SMTP_FROM` (adresse vérifiée dans Brevo). `AUTH_SECRET` est générée automatiquement.
   L’offre gratuite Render bloque les ports SMTP 25/465/587 : l’envoi passe donc par l’API
   HTTPS Brevo (gratuite jusqu’à 300 e-mails/jour, sans nom de domaine ni carte bancaire).
   En local, laisser `BREVO_API_KEY` vide pour utiliser directement le SMTP (`SMTP_*`).
4. Dans le tableau de bord Stripe, ajouter le webhook
   `https://<votre-service>.onrender.com/api/stripe/webhook`.

> L’offre gratuite Render utilise un disque temporaire : la base et les photos versionnées sont
> restaurées à chaque redéploiement ou redémarrage. Pour conserver durablement les commandes
> et les photos ajoutées ensuite, utiliser un serveur avec disque persistant (VPS) ou migrer
> vers une base cloud et un stockage d’images externe.

## Paiement en ligne par carte bancaire

Le choix « Payer maintenant par carte bancaire » crée une session de paiement hébergée
(`lib/stripe.ts`, `app/actions/paiement.ts`) : la carte est saisie sur la page sécurisée du
prestataire, aucune donnée bancaire n’est stockée par l’application. Les montants sont envoyés
en **TND** (3 décimales, millimes), frais de livraison inclus.

1. Crée un compte marchand et récupère la clé secrète de test (`sk_test_…`) dans *Développeurs > Clés API*.
2. Ajoute dans `.env` : `STRIPE_SECRET_KEY="sk_test_…"`, puis redémarre `npm run dev`.
   Par défaut les montants sont envoyés en **TND** (`STRIPE_CURRENCY="tnd"`). Si le compte de test ne
   prend pas en charge le TND (erreur `Invalid currency: tnd`), mets `STRIPE_CURRENCY="eur"` ou
   `"usd"` dans `.env` (montant envoyé à 1:1 pour la démonstration).
3. Pour la confirmation automatique même si le client ferme l’onglet, lance l’écouteur de webhooks
   en local :
   ```bash
   npx stripe listen --forward-to localhost:3000/api/stripe/webhook
   ```
   et copie le secret `whsec_…` affiché dans `STRIPE_WEBHOOK_SECRET`.
4. Carte de test : `4242 4242 4242 4242`, date d’expiration future, CVC au choix.

Une fois le paiement confirmé (page de retour vérifiée ou webhook signé), la commande passe à `PAYE`,
la facture `FAC-AAAA-000id` est générée et envoyée par e-mail. Le paiement à la livraison ou au
retrait reste disponible : le client reçoit alors un code QR à présenter au livreur, dont le scan
confirme la livraison, le paiement et l’envoi de la facture.

## Comptes de démonstration

| Rôle | E-mail | Mot de passe |
| --- | --- | --- |
| Administrateur | admin@outilflow.tn | Admin123! |
| Livreur | livreur1@outilflow.tn | Livreur123! |
| Livreur | livreur2@outilflow.tn | Livreur123! |
| Client particulier | client@outilflow.tn | Client123! |
| Client professionnel | pro@outilflow.tn | Pro12345! |

## Fonctionnalités (selon le cahier des charges)

- **Utilisateurs** : inscription (particulier ou professionnel), connexion, profil, rôles, désactivation de comptes.
- **Catalogue** : 13 catégories et 211 articles importés de `quincaillerie_projet.sql`, recherche par nom, filtre par catégorie et par prix, tri, pagination.
- **Tarification automatique** : le prix de gros s’applique aux comptes professionnels dès que la quantité atteint la quantité minimale du produit (fonction `calculerPrix` dans `lib/pricing.ts`). Le panier indique combien d’unités manquent pour atteindre le prix de gros.
- **Ventes flash** : prix promotionnel limité dans le temps sur un produit (modèle `VenteFlash`, un enregistrement par produit). Le prix promo remplace le prix normal — détail ou gros — s’il est plus avantageux, et s’applique automatiquement au panier et aux commandes. Affichage avec compte à rebours sur l’accueil, le catalogue et la fiche produit ; notification `PROMO` aux clients au démarrage. Gestion depuis `/admin/ventes-flash`.
- **Stock** : décrémenté automatiquement à la validation de la commande, dans une transaction protégée contre les ventes concurrentes ; restitué en cas d’annulation ; notifications de stock faible et de rupture.
- **Panier et commandes** : quantités, retrait en magasin ou livraison (adresse et frais), historique des commandes.
- **Livraison** : 5 statuts (En attente, En préparation, En cours de livraison, Livrée, Échec de livraison) avec historique ; l’administrateur affecte un livreur ; le livreur ne voit et ne modifie que ses livraisons.
- **Administration** : tableau de bord (chiffre d’affaires, ventes détail et gros, compteurs, stock, meilleures ventes, stock faible, commandes en attente, livraisons en cours), CRUD produits et catégories, commandes, utilisateurs.

## Hypothèses à connaître

Le dump SQL fourni ne contient qu’un seul prix par article et aucun stock. Le seed ajoute donc des **valeurs de démonstration** :

- prix de gros = 85 % du prix de détail ;
- quantité minimale de gros : 50 si le prix est inférieur à 5 DT, 20 si inférieur à 20 DT, sinon 10 ;
- stock initial entre 20 et 99, avec quelques articles en stock faible ou en rupture pour la démonstration ;
- seuil d’alerte : 5 ;
- frais de livraison fixes : 7 DT (`FRAIS_LIVRAISON` dans `lib/constants.ts`) ;
- les prix du catalogue sont hors TVA (colonne `prix_htva_tnd`).

Données à corriger dans la source : 8 articles n’ont pas de prix (affichés « Sur demande », non commandables en ligne) et 4 lignes portent un code article en double (`code_en_double`). Le code `80190710020680` a 14 chiffres.

Modifie ces valeurs depuis l’espace administrateur (Produits) ou dans `prisma/seed.ts`.

## Structure

```
app/                    pages (App Router)
  actions/              Server Actions : auth, panier, admin, livreur
  admin/                tableau de bord, produits, commandes, utilisateurs
  livreur/              espace livreur
  produits/ panier/ commandes/ profil/ connexion/ inscription/
  components/           Header, Flash, StockBadge, ProduitForm, AdminNav
lib/                    auth (JWT), pricing, stock, livraison, panier, constantes
prisma/                 schema.prisma, seed.ts, catalogue.json (extrait du SQL)
middleware.ts           première barrière d’accès par rôle
```

Sécurité : mots de passe hachés (bcrypt), session JWT en cookie httpOnly, rôle vérifié dans le middleware **et** dans chaque page et action serveur.

## Passer à MySQL / MariaDB (XAMPP)

Dans `prisma/schema.prisma`, remplace `provider = "sqlite"` par `"mysql"`, mets
`DATABASE_URL="mysql://root:@localhost:3306/outilflow"` dans `.env`, puis relance `npm run setup`.
