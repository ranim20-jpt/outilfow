"use server";

import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { ROLES, STATUTS_COMMANDE, STATUTS_LIVRAISON } from "@/lib/constants";
import { envoyerEmailBienvenue, envoyerEmailCommandePrete, envoyerEmailFacture, envoyerEmailRappelPaiement } from "@/lib/email";
import { enregistrerHistoriqueCommande } from "@/lib/historique";
import { changerStatutLivraison } from "@/lib/livraison";
import { enregistrerMouvementStock, notifierStock } from "@/lib/stock";
import { back, fnum, fstr } from "@/lib/utils";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function enregistrerProduit(fd: FormData) {
  await requireUser(["ADMIN"]);
  const id = Number(fd.get("id")) || null;
  const page = id ? `/admin/produits/${id}` : "/admin/produits/nouveau";

  const nom = fstr(fd, "nom");
  const codeStq = fstr(fd, "codeStq");
  const categorieId = Number(fd.get("categorieId"));
  if (!nom || !codeStq || !categorieId) back(page, "Nom, code article et catégorie sont obligatoires.");

  const prixDetail = fnum(fd, "prixDetail");
  const prixGros = fnum(fd, "prixGros");
  if ((prixDetail !== null && prixDetail < 0) || (prixGros !== null && prixGros < 0)) {
    back(page, "Les prix ne peuvent pas être négatifs.");
  }
  if (prixDetail !== null && prixGros !== null && prixGros > prixDetail) {
    back(page, "Le prix de gros doit être inférieur ou égal au prix de détail.");
  }
  if (prixGros !== null && prixDetail === null) {
    back(page, "Renseignez le prix de détail avant de définir un prix de gros.");
  }

  const data = {
    nom,
    codeStq,
    categorieId,
    description: fstr(fd, "description") || null,
    image: fstr(fd, "image") || null,
    unite: fstr(fd, "unite") || "pièce",
    prixDetail,
    prixGros,
    quantiteMinGros: Math.max(1, Math.floor(fnum(fd, "quantiteMinGros") ?? 10)),
    quantiteStock: Math.max(0, Math.floor(fnum(fd, "quantiteStock") ?? 0)),
    seuilAlerte: Math.max(0, Math.floor(fnum(fd, "seuilAlerte") ?? 5)),
    actif: fd.get("actif") === "on",
  };

  const produit = await prisma.$transaction(async (tx) => {
    if (id) {
      const avant = await tx.produit.findUnique({ where: { id } });
      const p = await tx.produit.update({ where: { id }, data });
      if (avant && avant.quantiteStock !== p.quantiteStock) {
        await enregistrerMouvementStock(tx, {
          produitId: p.id,
          type: "AJUSTEMENT",
          quantite: p.quantiteStock - avant.quantiteStock,
          stockApres: p.quantiteStock,
          motif: "Modification du produit",
        });
      }
      return p;
    }
    const p = await tx.produit.create({ data });
    if (p.quantiteStock > 0) {
      await enregistrerMouvementStock(tx, {
        produitId: p.id,
        type: "ENTREE",
        quantite: p.quantiteStock,
        stockApres: p.quantiteStock,
        motif: "Stock initial",
      });
    }
    return p;
  });
  if (data.actif && data.prixDetail !== null) await notifierStock(prisma, produit.id);
  back("/admin/produits", "Produit enregistré.", "ok");
}

/** Modification rapide du stock depuis la liste des produits, avec journalisation. */
export async function ajusterStock(fd: FormData) {
  const admin = await requireUser(["ADMIN"]);
  const produitId = Number(fd.get("produitId"));
  const quantite = Math.floor(fnum(fd, "quantite") ?? NaN);
  const motif = fstr(fd, "motif") || null;
  if (!Number.isFinite(quantite) || quantite < 0) back("/admin/produits", "Quantité de stock invalide.");

  const produit = await prisma.$transaction(async (tx) => {
    const avant = await tx.produit.findUnique({ where: { id: produitId } });
    if (!avant) throw new Error("Produit introuvable.");
    const p = await tx.produit.update({ where: { id: produitId }, data: { quantiteStock: quantite } });
    const delta = p.quantiteStock - avant.quantiteStock;
    if (delta !== 0) {
      await enregistrerMouvementStock(tx, {
        produitId,
        type: delta > 0 ? "ENTREE" : "AJUSTEMENT",
        quantite: delta,
        stockApres: p.quantiteStock,
        motif: motif ?? (delta > 0 ? "Réapprovisionnement" : "Ajustement manuel"),
        userId: admin.id,
      });
      await notifierStock(tx, produitId);
    }
    return p;
  }).catch((e) => (e instanceof Error ? e.message : "Erreur."));

  if (typeof produit === "string") back("/admin/produits", produit);
  back("/admin/produits", `Stock de « ${produit.nom} » mis à jour (${produit.quantiteStock}).`, "ok");
}

export async function supprimerProduit(fd: FormData) {
  await requireUser(["ADMIN"]);
  const id = Number(fd.get("id"));
  const utilise = await prisma.ligneCommande.count({ where: { produitId: id } });
  if (utilise > 0) {
    await prisma.produit.update({ where: { id }, data: { actif: false } });
    back("/admin/produits", "Produit déjà commandé : il a été désactivé (archivé) au lieu d’être supprimé.", "ok");
  }
  await prisma.produit.delete({ where: { id } });
  back("/admin/produits", "Produit supprimé.", "ok");
}

export async function enregistrerVenteFlash(fd: FormData) {
  await requireUser(["ADMIN"]);
  const page = "/admin/ventes-flash";
  const produitId = Number(fd.get("produitId"));
  const prixPromo = fnum(fd, "prixPromo");
  const debutStr = fstr(fd, "dateDebut");
  const finStr = fstr(fd, "dateFin");
  const active = fd.get("active") !== null;

  const produit = await prisma.produit.findUnique({ where: { id: produitId } });
  if (!produit || !produit.actif) back(page, "Produit introuvable ou archivé.");
  if (produit.prixDetail === null) {
    back(page, "Ce produit n’a pas de prix de détail : impossible de créer une vente flash.");
  }
  if (prixPromo === null || prixPromo <= 0) back(page, "Saisissez un prix promotionnel valide.");
  if (prixPromo >= produit.prixDetail) {
    back(page, "Le prix promotionnel doit être inférieur au prix de détail.");
  }

  const dateDebut = debutStr ? new Date(debutStr) : new Date();
  const dateFin = finStr ? new Date(finStr) : null;
  if (!dateFin || Number.isNaN(dateDebut.getTime()) || Number.isNaN(dateFin.getTime())) {
    back(page, "Dates invalides.");
  }
  if (dateFin.getTime() <= dateDebut.getTime()) {
    back(page, "La date de fin doit être après la date de début.");
  }

  const existante = await prisma.venteFlash.findUnique({ where: { produitId } });
  const dejaEnCours =
    existante !== null &&
    existante.active &&
    existante.dateDebut.getTime() <= Date.now() &&
    existante.dateFin.getTime() > Date.now();

  await prisma.venteFlash.upsert({
    where: { produitId },
    update: { prixPromo, dateDebut, dateFin, active },
    create: { produitId, prixPromo, dateDebut, dateFin, active },
  });

  // Une notification client est créée uniquement quand la vente flash démarre.
  if (!dejaEnCours) {
    await prisma.notification.create({
      data: {
        type: "PROMO",
        cible: "CLIENT",
        produitId,
        titre: "Vente flash",
        message: `${produit.nom} à ${prixPromo.toFixed(3)} DT au lieu de ${produit.prixDetail.toFixed(3)} DT, jusqu’au ${dateFin.toLocaleString("fr-FR")}.`,
      },
    });
  }
  back(page, "Vente flash enregistrée.", "ok");
}

export async function basculerVenteFlash(fd: FormData) {
  await requireUser(["ADMIN"]);
  const id = Number(fd.get("id"));
  const vente = await prisma.venteFlash.findUnique({ where: { id } });
  if (!vente) back("/admin/ventes-flash", "Vente flash introuvable.");
  await prisma.venteFlash.update({ where: { id }, data: { active: !vente.active } });
  back(
    "/admin/ventes-flash",
    vente.active ? "Vente flash désactivée." : "Vente flash réactivée.",
    "ok",
  );
}

export async function supprimerVenteFlash(fd: FormData) {
  await requireUser(["ADMIN"]);
  await prisma.venteFlash.delete({ where: { id: Number(fd.get("id")) } });
  back("/admin/ventes-flash", "Vente flash supprimée.", "ok");
}

export async function creerCategorie(fd: FormData) {
  await requireUser(["ADMIN"]);
  const nom = fstr(fd, "nom");
  if (!nom) back("/admin/produits", "Le nom de la catégorie est obligatoire.");
  if (await prisma.categorie.findUnique({ where: { nom } })) back("/admin/produits", "Cette catégorie existe déjà.");
  await prisma.categorie.create({ data: { nom } });
  back("/admin/produits", "Catégorie créée.", "ok");
}

export async function renommerCategorie(fd: FormData) {
  await requireUser(["ADMIN"]);
  const id = Number(fd.get("id"));
  const nom = fstr(fd, "nom");
  if (!nom) back("/admin/produits", "Le nom de la catégorie est obligatoire.");

  const categorie = await prisma.categorie.findUnique({ where: { id } });
  if (!categorie) back("/admin/produits", "Catégorie introuvable.");
  const existante = await prisma.categorie.findUnique({ where: { nom } });
  if (existante && existante.id !== id) back("/admin/produits", "Une autre catégorie porte déjà ce nom.");

  await prisma.categorie.update({ where: { id }, data: { nom } });
  back("/admin/produits", "Catégorie renommée.", "ok");
}

export async function supprimerCategorie(fd: FormData) {
  await requireUser(["ADMIN"]);
  const id = Number(fd.get("id"));
  const categorie = await prisma.categorie.findUnique({
    where: { id },
    include: { _count: { select: { produits: true } } },
  });
  if (!categorie) back("/admin/produits", "Catégorie introuvable.");
  if (categorie._count.produits > 0) {
    back(
      "/admin/produits",
      `Impossible de supprimer cette catégorie : ${categorie._count.produits} produit(s) l’utilisent encore.`,
    );
  }
  await prisma.categorie.delete({ where: { id } });
  back("/admin/produits", "Catégorie supprimée.", "ok");
}

export async function changerStatutCommande(fd: FormData) {
  await requireUser(["ADMIN"]);
  const id = Number(fd.get("commandeId"));
  const statut = fstr(fd, "statut");
  if (!STATUTS_COMMANDE.some((s) => s.value === statut)) back("/admin/commandes", "Statut invalide.");

  try {
    await prisma.$transaction(async (tx) => {
      const c = await tx.commande.findUnique({
        where: { id },
        include: { lignes: true, livraison: true },
      });
      if (!c) throw new Error("Commande introuvable.");
      if (c.statut === "ANNULEE" && statut !== "ANNULEE") {
        throw new Error("Une commande annulée ne peut pas être réactivée (le stock a été restitué).");
      }
      if (statut === "ANNULEE" && c.statut !== "ANNULEE") {
        if (c.statut === "TERMINEE" || c.livraison?.statut === "LIVREE") {
          throw new Error("Impossible d’annuler une commande déjà livrée ou terminée.");
        }
        // L'annulation restitue le stock
        for (const l of c.lignes) {
          const p = await tx.produit.update({
            where: { id: l.produitId },
            data: { quantiteStock: { increment: l.quantite } },
            select: { quantiteStock: true },
          });
          await enregistrerMouvementStock(tx, {
            produitId: l.produitId,
            type: "ANNULATION",
            quantite: l.quantite,
            stockApres: p.quantiteStock,
            motif: `Annulation commande #${id}`,
          });
          await notifierStock(tx, l.produitId);
        }
      }
      await tx.commande.update({ where: { id }, data: { statut } });
      await enregistrerHistoriqueCommande(tx, id, statut);
    });
  } catch (e) {
    back("/admin/commandes", e instanceof Error ? e.message : "Erreur.");
  }
  if (statut === "PRETE") {
    await envoyerEmailCommandePrete(id).catch(() => null);
  }
  back("/admin/commandes", `Commande #${id} mise à jour.`, "ok");
}

export async function affecterLivreur(fd: FormData) {
  await requireUser(["ADMIN"]);
  const commandeId = Number(fd.get("commandeId"));
  const livreurId = Number(fd.get("livreurId"));
  const livraison = await prisma.livraison.findUnique({ where: { commandeId } });
  if (!livraison) back("/admin/commandes", "Cette commande n’est pas à livrer.");
  const livreur = await prisma.user.findFirst({
    where: { id: livreurId, role: "LIVREUR", actif: true, disponible: true },
  });
  if (!livreur) back("/admin/commandes", "Choisissez un livreur actif et disponible.");
  await prisma.livraison.update({
    where: { id: livraison.id },
    data: { livreurId: livreur.id, dateAffectation: new Date() },
  });
  back("/admin/commandes", `Commande #${commandeId} affectée à ${livreur.prenom} ${livreur.nom}.`, "ok");
}

export async function changerStatutLivraisonAdmin(fd: FormData) {
  await requireUser(["ADMIN"]);
  const livraisonId = Number(fd.get("livraisonId"));
  const statut = fstr(fd, "statut");
  if (!STATUTS_LIVRAISON.some((s) => s.value === statut)) back("/admin/commandes", "Statut invalide.");
  let commandeId: number;
  try {
    commandeId = await prisma.$transaction((tx) => changerStatutLivraison(tx, livraisonId, statut));
  } catch (e) {
    back("/admin/commandes", e instanceof Error ? e.message : "Erreur.");
  }
  if (statut === "LIVREE") {
    const mail = await envoyerEmailFacture(commandeId).catch((e) => ({
      sent: false as const,
      reason: e instanceof Error ? e.message : "Erreur e-mail",
    }));
    if (mail.sent) back("/admin/commandes", "Livraison marquée comme livrée. Facture envoyée par e-mail au client.", "ok");
    back(
      "/admin/commandes",
      `Livraison marquée comme livrée, mais la facture n’a pas été envoyée par e-mail : ${mail.reason ?? "raison inconnue"}.`,
      "ok",
    );
  }
  back("/admin/commandes", "Statut de livraison mis à jour.", "ok");
}

export async function creerUtilisateur(fd: FormData) {
  await requireUser(["ADMIN"]);
  const role = fstr(fd, "role");
  const email = fstr(fd, "email").toLowerCase();
  const motDePasse = String(fd.get("motDePasse") ?? "");
  if (!ROLES.some((r) => r === role)) back("/admin/utilisateurs", "Rôle invalide.");
  if (!fstr(fd, "nom") || !fstr(fd, "prenom")) back("/admin/utilisateurs", "Nom et prénom sont obligatoires.");
  if (!EMAIL.test(email)) back("/admin/utilisateurs", "Adresse e-mail invalide.");
  if (motDePasse.length < 6) back("/admin/utilisateurs", "Mot de passe : 6 caractères minimum.");
  if (await prisma.user.findUnique({ where: { email } })) back("/admin/utilisateurs", "Cet e-mail est déjà utilisé.");
  const latRaw = fstr(fd, "latitude").replace(",", ".");
  const lngRaw = fstr(fd, "longitude").replace(",", ".");
  const latitude = latRaw === "" ? null : Number(latRaw);
  const longitude = lngRaw === "" ? null : Number(lngRaw);
  if ((latitude !== null && !Number.isFinite(latitude)) || (longitude !== null && !Number.isFinite(longitude))) {
    back("/admin/utilisateurs", "Coordonn?es GPS invalides.");
  }
  if ((latitude === null) !== (longitude === null)) {
    back("/admin/utilisateurs", "Renseignez la latitude et la longitude ensemble.");
  }
  await prisma.user.create({
    data: {
      nom: fstr(fd, "nom"),
      prenom: fstr(fd, "prenom"),
      email,
      role,
      telephone: fstr(fd, "telephone") || null,
      adresse: fstr(fd, "adresse") || null,
      latitude,
      longitude,
      motDePasse: await bcrypt.hash(motDePasse, 10),
    },
  });
  const mail = await envoyerEmailBienvenue({
    email,
    prenom: fstr(fd, "prenom"),
    role,
    motDePasse,
  }).catch((e) => ({ sent: false as const, reason: e instanceof Error ? e.message : "Erreur e-mail" }));
  back(
    "/admin/utilisateurs",
    mail.sent
      ? `Utilisateur créé. Un e-mail de confirmation a été envoyé à ${email}.`
      : `Utilisateur créé, mais l’e-mail de confirmation n’a pas pu être envoyé : ${mail.reason ?? "raison inconnue"}.`,
    "ok",
  );
}

export async function basculerActif(fd: FormData) {
  const admin = await requireUser(["ADMIN"]);
  const id = Number(fd.get("id"));
  if (id === admin.id) back("/admin/utilisateurs", "Vous ne pouvez pas désactiver votre propre compte.");
  const u = await prisma.user.findUnique({ where: { id } });
  if (!u) back("/admin/utilisateurs", "Utilisateur introuvable.");
  await prisma.user.update({ where: { id }, data: { actif: !u.actif } });
  back("/admin/utilisateurs", u.actif ? "Compte désactivé." : "Compte réactivé.", "ok");
}

export async function basculerDisponible(fd: FormData) {
  await requireUser(["ADMIN"]);
  const id = Number(fd.get("id"));
  const u = await prisma.user.findUnique({ where: { id } });
  if (!u || u.role !== "LIVREUR") back("/admin/utilisateurs", "Livreur introuvable.");
  await prisma.user.update({ where: { id }, data: { disponible: !u.disponible } });
  back(
    "/admin/utilisateurs",
    u.disponible ? "Livreur marqué comme indisponible." : "Livreur marqué comme disponible.",
    "ok",
  );
}

export async function marquerNotificationsLues() {
  await requireUser(["ADMIN"]);
  await prisma.notification.updateMany({ where: { lue: false, cible: "ADMIN" }, data: { lue: true } });
  back("/admin", "Notifications marquées comme lues.", "ok");
}

export async function publierAnnonce(fd: FormData) {
  await requireUser(["ADMIN"]);
  const message = fstr(fd, "message");
  const titre = fstr(fd, "titre") || null;
  const type = fstr(fd, "type") === "PROMO" ? "PROMO" : "ANNONCE";
  if (!message) back("/admin", "Le message de l’annonce est obligatoire.");
  await prisma.notification.create({ data: { type, titre, message, cible: "CLIENT", lue: false } });
  back("/admin", "Annonce publiée pour les clients.", "ok");
}

export async function supprimerNotification(fd: FormData) {
  await requireUser(["ADMIN"]);
  const id = Number(fd.get("id"));
  await prisma.notification.delete({ where: { id } }).catch(() => null);
  back("/admin", "Notification supprimée.", "ok");
}

export async function repondreReclamation(fd: FormData) {
  await requireUser(["ADMIN"]);
  const id = Number(fd.get("id"));
  const statut = fstr(fd, "statut") || "EN_COURS";
  const reponse = fstr(fd, "reponse").slice(0, 2000) || null;
  const allowed = ["OUVERTE", "EN_COURS", "RESOLUE", "FERMEE"];
  if (!allowed.includes(statut)) back("/admin/reclamations", "Statut invalide.");
  await prisma.reclamation.update({ where: { id }, data: { statut, reponse } });
  back("/admin/reclamations", "R?clamation mise ? jour.", "ok");
}

export async function enregistrerCodePromo(fd: FormData) {
  await requireUser(["ADMIN"]);
  const page = "/admin/codes-promo";
  const code = fstr(fd, "code").toUpperCase().replace(/\s+/g, "");
  const type = fstr(fd, "type") === "MONTANT" ? "MONTANT" : "POURCENTAGE";
  const valeur = fnum(fd, "valeur");
  const debutStr = fstr(fd, "dateDebut");
  const finStr = fstr(fd, "dateFin");
  const maxStr = fstr(fd, "utilisationMax");
  const actif = fd.get("actif") !== null;

  if (!/^[A-Z0-9_-]{3,24}$/.test(code)) {
    back(page, "Le code doit contenir 3 à 24 lettres, chiffres, tirets ou underscores.");
  }
  if (valeur === null || valeur <= 0) back(page, "Saisissez une valeur valide.");
  if (type === "POURCENTAGE" && valeur > 100) back(page, "Le pourcentage ne peut pas dépasser 100 %.");
  const dateDebut = debutStr ? new Date(debutStr) : new Date();
  const dateFin = finStr ? new Date(finStr) : null;
  if (Number.isNaN(dateDebut.getTime()) || (dateFin && Number.isNaN(dateFin.getTime()))) {
    back(page, "Dates invalides.");
  }
  if (dateFin && dateFin.getTime() <= dateDebut.getTime()) {
    back(page, "La date de fin doit être après la date de début.");
  }
  const utilisationMax = maxStr === "" ? null : Math.floor(Number(maxStr));
  if (utilisationMax !== null && (!Number.isFinite(utilisationMax) || utilisationMax < 1)) {
    back(page, "Limite d’utilisation invalide.");
  }
  if (await prisma.codePromo.findUnique({ where: { code } })) {
    back(page, `Le code ${code} existe déjà.`);
  }

  await prisma.codePromo.create({
    data: { code, type, valeur, dateDebut, dateFin, utilisationMax, actif },
  });
  back(page, `Code promo ${code} créé.`, "ok");
}

export async function basculerCodePromo(fd: FormData) {
  await requireUser(["ADMIN"]);
  const p = await prisma.codePromo.findUnique({ where: { id: Number(fd.get("id")) } });
  if (!p) back("/admin/codes-promo", "Code promo introuvable.");
  await prisma.codePromo.update({ where: { id: p.id }, data: { actif: !p.actif } });
  back("/admin/codes-promo", p.actif ? `Code ${p.code} désactivé.` : `Code ${p.code} réactivé.`, "ok");
}

export async function supprimerCodePromo(fd: FormData) {
  await requireUser(["ADMIN"]);
  const id = Number(fd.get("id"));
  const utilise = await prisma.commande.count({ where: { codePromoId: id } });
  if (utilise > 0) {
    await prisma.codePromo.update({ where: { id }, data: { actif: false } });
    back("/admin/codes-promo", "Ce code a déjà été utilisé : il a été désactivé au lieu d’être supprimé.", "ok");
  }
  await prisma.codePromo.delete({ where: { id } });
  back("/admin/codes-promo", "Code promo supprimé.", "ok");
}

export async function relancerPaiement(fd: FormData) {
  await requireUser(["ADMIN"]);
  const commandeId = Number(fd.get("commandeId"));
  const c = await prisma.commande.findUnique({ where: { id: commandeId } });
  if (!c) back("/admin/commandes", "Commande introuvable.");
  if (c.paiementStatut === "PAYE") back("/admin/commandes", "Cette commande est déjà payée.");
  const mail = await envoyerEmailRappelPaiement(commandeId).catch((e) => ({
    sent: false as const,
    reason: e instanceof Error ? e.message : "Erreur e-mail",
  }));
  if (mail.sent) back("/admin/commandes", `Rappel de paiement envoyé pour la commande #${commandeId}.`, "ok");
  back("/admin/commandes", `E-mail non envoyé : ${mail.reason ?? "raison inconnue"}.`);
}

export async function repondreRetour(fd: FormData) {
  await requireUser(["ADMIN"]);
  const id = Number(fd.get("id"));
  const statut = fstr(fd, "statut") || "DEMANDE";
  const reponse = fstr(fd, "reponse").slice(0, 2000) || null;
  const allowed = ["DEMANDE", "ACCEPTE", "REFUSE", "TERMINE"];
  if (!allowed.includes(statut)) back("/admin/retours", "Statut invalide.");
  await prisma.retour.update({ where: { id }, data: { statut, reponse } });
  back("/admin/retours", "Demande de retour mise ? jour.", "ok");
}
