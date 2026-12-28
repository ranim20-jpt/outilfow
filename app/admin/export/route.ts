import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { construireCsv, construirePdf, type Colonne } from "@/lib/export";
import { fmtDate } from "@/lib/format";

export const runtime = "nodejs";

type Rapport = {
  titre: string;
  sousTitre: string;
  fichier: string;
  colonnes: Colonne[];
  lignes: Record<string, unknown>[];
};

export async function GET(req: NextRequest) {
  await requireUser(["ADMIN"]);
  const type = req.nextUrl.searchParams.get("type") ?? "commandes";
  const format = req.nextUrl.searchParams.get("format") === "pdf" ? "pdf" : "csv";
  const maintenant = fmtDate(new Date());

  let rapport: Rapport;

  if (type === "ventes") {
    const ventes = await prisma.ligneCommande.findMany({
      where: { commande: { paiementStatut: "PAYE", statut: { not: "ANNULEE" } } },
      include: {
        produit: true,
        commande: { include: { user: true, codePromo: true } },
      },
      orderBy: { commande: { dateCommande: "desc" } },
    });
    rapport = {
      titre: "Rapport des ventes",
      sousTitre: `Ventes payées · édité le ${maintenant} · ${ventes.length} ligne(s)`,
      fichier: "ventes",
      colonnes: [
        { titre: "Facture", cle: "facture", poids: 1 },
        { titre: "Date paiement", cle: "date", poids: 1.3 },
        { titre: "Client", cle: "client", poids: 1.5 },
        { titre: "Produit", cle: "produit", poids: 2.2 },
        { titre: "Code", cle: "code", poids: 1 },
        { titre: "Qté", cle: "quantite", poids: 0.6 },
        { titre: "P.U. (DT)", cle: "pu", poids: 0.9 },
        { titre: "Montant (DT)", cle: "montant", poids: 1 },
        { titre: "Remise promo (DT)", cle: "remise", poids: 1.1 },
        { titre: "Total commande (DT)", cle: "total", poids: 1.1 },
      ],
      lignes: ventes.map((v) => ({
        facture: v.commande.numeroFacture ?? "",
        date: v.commande.datePaiement ? fmtDate(v.commande.datePaiement) : "",
        client: `${v.commande.user.prenom} ${v.commande.user.nom}`,
        produit: v.produit.nom,
        code: v.produit.codeStq,
        quantite: v.quantite,
        pu: v.prixUnitaire.toFixed(3),
        montant: v.sousTotal.toFixed(3),
        remise: v.commande.remisePromo.toFixed(3),
        total: v.commande.total.toFixed(3),
      })),
    };
  } else if (type === "stocks") {
    const produits = await prisma.produit.findMany({
      include: { categorie: true },
      orderBy: { nom: "asc" },
    });
    rapport = {
      titre: "État des stocks",
      sousTitre: `Inventaire · édité le ${maintenant} · ${produits.length} produit(s)`,
      fichier: "stocks",
      colonnes: [
        { titre: "Code", cle: "code", poids: 1 },
        { titre: "Produit", cle: "produit", poids: 2.4 },
        { titre: "Catégorie", cle: "categorie", poids: 1.3 },
        { titre: "Stock", cle: "stock", poids: 0.7 },
        { titre: "Seuil", cle: "seuil", poids: 0.6 },
        { titre: "État", cle: "etat", poids: 1 },
        { titre: "Prix détail (DT)", cle: "detail", poids: 1 },
        { titre: "Prix gros (DT)", cle: "gros", poids: 1 },
        { titre: "Actif", cle: "actif", poids: 0.6 },
      ],
      lignes: produits.map((p) => ({
        code: p.codeStq,
        produit: p.nom,
        categorie: p.categorie.nom,
        stock: p.quantiteStock,
        seuil: p.seuilAlerte,
        etat: p.quantiteStock <= 0 ? "Rupture" : p.quantiteStock <= p.seuilAlerte ? "Faible" : "OK",
        detail: p.prixDetail === null ? "" : p.prixDetail.toFixed(3),
        gros: p.prixGros === null ? "" : p.prixGros.toFixed(3),
        actif: p.actif ? "Oui" : "Non",
      })),
    };
  } else if (type === "mouvements") {
    const mouvements = await prisma.mouvementStock.findMany({
      include: { produit: true, utilisateur: true },
      orderBy: { date: "desc" },
      take: 2000,
    });
    rapport = {
      titre: "Historique des mouvements de stock",
      sousTitre: `Derniers mouvements · édité le ${maintenant} · ${mouvements.length} ligne(s)`,
      fichier: "mouvements-stock",
      colonnes: [
        { titre: "Date", cle: "date", poids: 1.3 },
        { titre: "Type", cle: "type", poids: 0.9 },
        { titre: "Produit", cle: "produit", poids: 2.2 },
        { titre: "Variation", cle: "quantite", poids: 0.8 },
        { titre: "Stock après", cle: "stockApres", poids: 0.9 },
        { titre: "Motif", cle: "motif", poids: 1.8 },
        { titre: "Utilisateur", cle: "utilisateur", poids: 1.2 },
      ],
      lignes: mouvements.map((m) => ({
        date: fmtDate(m.date),
        type: m.type,
        produit: m.produit.nom,
        quantite: m.quantite > 0 ? `+${m.quantite}` : String(m.quantite),
        stockApres: m.stockApres,
        motif: m.motif ?? "",
        utilisateur: m.utilisateur ? `${m.utilisateur.prenom} ${m.utilisateur.nom}` : "",
      })),
    };
  } else {
    const commandes = await prisma.commande.findMany({
      include: {
        user: true,
        livraison: true,
        codePromo: true,
        _count: { select: { lignes: true } },
      },
      orderBy: { dateCommande: "desc" },
    });
    rapport = {
      titre: "Rapport des commandes",
      sousTitre: `Toutes les commandes · édité le ${maintenant} · ${commandes.length} commande(s)`,
      fichier: "commandes",
      colonnes: [
        { titre: "N°", cle: "id", poids: 0.5 },
        { titre: "Date", cle: "date", poids: 1.3 },
        { titre: "Client", cle: "client", poids: 1.5 },
        { titre: "E-mail", cle: "email", poids: 1.6 },
        { titre: "Articles", cle: "articles", poids: 0.7 },
        { titre: "Vente", cle: "type", poids: 0.8 },
        { titre: "Récupération", cle: "recuperation", poids: 1.1 },
        { titre: "Statut", cle: "statut", poids: 1 },
        { titre: "Paiement", cle: "paiement", poids: 0.9 },
        { titre: "Facture", cle: "facture", poids: 1.1 },
        { titre: "Total (DT)", cle: "total", poids: 0.9 },
      ],
      lignes: commandes.map((c) => ({
        id: c.id,
        date: fmtDate(c.dateCommande),
        client: `${c.user.prenom} ${c.user.nom}`,
        email: c.user.email,
        articles: c._count.lignes,
        type: c.typeVente === "GROS" ? "Gros" : "Détail",
        recuperation: c.modeRecuperation === "LIVRAISON" ? "Livraison" : "Retrait",
        statut: c.statut,
        paiement: c.paiementStatut === "PAYE" ? "Payée" : "Impayée",
        facture: c.numeroFacture ?? "",
        total: c.total.toFixed(3),
      })),
    };
  }

  if (format === "pdf") {
    const buffer = await construirePdf(rapport);
    const nom = `outilflow-${rapport.fichier}.pdf`;
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${nom}"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const csv = construireCsv(rapport.colonnes, rapport.lignes);
  const nom = `outilflow-${rapport.fichier}.csv`;
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${nom}"`,
      "Cache-Control": "no-store",
    },
  });
}
