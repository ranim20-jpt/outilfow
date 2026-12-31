import nodemailer from "nodemailer";
import { prisma } from "@/lib/db";
import { ENTREPRISE, MODES_PAIEMENT, ROLE_LABELS, TVA_TAUX, labelOf, type Role } from "@/lib/constants";
import { dt, fmtDate } from "@/lib/format";
import { montantHT } from "@/lib/facture";
import { contenuQrLigne, qrDataUrl } from "@/lib/qr";

/** Un serveur e-mail injoignable (ex. ports SMTP bloqués) ne doit jamais bloquer l'action de l'utilisateur. */
const DELAI_ENVOI_MS = 6500;

type EnvoiResult = { sent: boolean; reason?: string };

type ConfigMail =
  | { mode: "api"; from: string; nom: string; adresse: string; apiKey: string }
  | {
      mode: "smtp";
      from: string;
      host: string;
      port: number;
      secure: boolean;
      auth?: { user: string; pass: string };
    };

function smtpConfig(): ConfigMail | null {
  const apiKey = process.env.BREVO_API_KEY;
  const fromBrut = process.env.SMTP_FROM || process.env.SMTP_USER || "";
  const m = fromBrut.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  const nom = m ? m[1].replace(/^["']|["']$/g, "") : "OutilFlow";
  const adresse = m ? m[2] : fromBrut.trim();
  const from = fromBrut.includes("<") ? fromBrut : adresse;

  // Render (offre gratuite) bloque les ports SMTP 25/465/587 : l'API HTTPS Brevo
  // permet d'envoyer les mails gratuitement sans serveur ni nom de domaine.
  if (apiKey && adresse) {
    return { mode: "api", from, nom: nom || "OutilFlow", adresse, apiKey };
  }

  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || "587");
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const secure = process.env.SMTP_SECURE === "true" || port === 465;
  if (!host || !from) return null;
  return {
    mode: "smtp",
    from,
    host,
    port,
    secure,
    auth: user && pass ? { user, pass } : undefined,
  };
}

/** Envoie un e-mail via l'API HTTPS (Brevo) si configurée, sinon par SMTP. */
async function envoyerMail(cfg: ConfigMail, message: { to: string; subject: string; html: string; text: string }) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const delai = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error("Le serveur e-mail ne répond pas (délai dépassé)."));
    }, DELAI_ENVOI_MS);
  });
  // Évite un rejet non géré si l'envoi se termine avant le délai.
  delai.catch(() => null);
  try {
    await Promise.race([envoyerUnMail(cfg, message, controller.signal), delai]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function envoyerUnMail(
  cfg: ConfigMail,
  message: { to: string; subject: string; html: string; text: string },
  signal: AbortSignal,
) {
  if (cfg.mode === "api") {
    const r = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": cfg.apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        sender: { name: cfg.nom, email: cfg.adresse },
        to: [{ email: message.to }],
        subject: message.subject,
        htmlContent: message.html,
        textContent: message.text,
      }),
      signal,
    });
    if (!r.ok) {
      throw new Error(`API e-mail (${r.status}) : ${(await r.text()).slice(0, 200)}`);
    }
    return;
  }

  const transport = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: cfg.auth,
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 6000,
  });
  signal.addEventListener("abort", () => { try { transport.close(); } catch { /* ignore */ } }, { once: true });
  try {
    await transport.sendMail({ from: cfg.from, ...message });
  } finally {
    try { transport.close(); } catch { /* ignore */ }
  }
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Rendu HTML de la facture envoyée par e-mail (identique à la facture imprimée). */
export async function factureHtml(c: {
  id: number;
  numeroFacture: string;
  datePaiement: Date;
  dateCommande: Date;
  modeRecuperation: string;
  modePaiement: string | null;
  total: number;
  user: { prenom: string; nom: string; email: string; telephone: string | null; adresse: string | null; raisonSociale: string | null; matriculeFiscale: string | null };
  lignes: { id: number; quantite: number; prixUnitaire: number; sousTotal: number; produit: { nom: string; codeStq: string; unite: string } }[];
  livraison: { adresseLivraison: string; ville: string | null; gouvernorat: string | null; fraisLivraison: number } | null;
}) {
  const sousTotal = c.lignes.reduce((s, l) => s + l.sousTotal, 0);
  const frais = c.livraison?.fraisLivraison ?? 0;
  const totalHT = montantHT(c.total);
  const tva = Math.round((c.total - totalHT) * 1000) / 1000;
  const rows = await Promise.all(
    c.lignes.map(async (l) => {
      const qr = await qrDataUrl(
        contenuQrLigne({ commandeId: c.id, ligneId: l.id, codeStq: l.produit.codeStq }),
        68,
      );
      return `<tr>
        <td style="padding:8px;border-bottom:1px solid #e5e7eb">${escapeHtml(l.produit.nom)}<div style="color:#6b7280;font-size:12px">${escapeHtml(l.produit.codeStq)} · ${escapeHtml(l.produit.unite)}</div></td>
        <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:right">${l.quantite}</td>
        <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:right">${dt(l.prixUnitaire)}</td>
        <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:right">${dt(l.sousTotal)}</td>
        <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:center"><img src="${qr}" alt="QR produit" width="68" height="68" style="display:inline-block;width:68px;height:68px" /></td>
      </tr>`;
    }),
  );
  const corpsLignes = rows.join("");

  const adresseLivraison = c.livraison
    ? [c.livraison.adresseLivraison, c.livraison.ville, c.livraison.gouvernorat].filter(Boolean).join(", ")
    : "Retrait en magasin";

  return `<!doctype html><html><body style="margin:0;background:#f4f6f8;font-family:Arial,sans-serif;color:#1f2937">
  <div style="max-width:720px;margin:24px auto;background:#fff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden">
    <div style="padding:24px;background:#0e2a3a;color:#fff">
      <h1 style="margin:0 0 4px;font-size:24px">${escapeHtml(ENTREPRISE.nom)}</h1>
      <div style="font-size:13px;opacity:.9">${escapeHtml(ENTREPRISE.adresse)} · ${escapeHtml(ENTREPRISE.telephone)} · ${escapeHtml(ENTREPRISE.email)}</div>
    </div>
    <div style="padding:24px">
      <p style="margin:0 0 16px">Bonjour ${escapeHtml(c.user.prenom)} ${escapeHtml(c.user.nom)},</p>
      <p style="margin:0 0 20px">Votre commande a été livrée. Vous trouverez ci-dessous votre facture.</p>
      <table style="width:100%;border-collapse:collapse;margin-bottom:20px;font-size:14px"><tr>
        <td style="vertical-align:top;padding:0 12px 0 0"><div style="color:#6b7280;font-size:12px;text-transform:uppercase">Facture</div><strong>${escapeHtml(c.numeroFacture)}</strong><div style="color:#6b7280;font-size:13px">${fmtDate(c.datePaiement)}</div></td>
        <td style="vertical-align:top;padding:0 12px"><div style="color:#6b7280;font-size:12px;text-transform:uppercase">Client</div><strong>${escapeHtml(c.user.prenom)} ${escapeHtml(c.user.nom)}</strong>${c.user.raisonSociale ? `<div>${escapeHtml(c.user.raisonSociale)}</div>` : ""}<div style="color:#6b7280;font-size:13px">${escapeHtml(c.user.email)}</div></td>
        <td style="vertical-align:top"><div style="color:#6b7280;font-size:12px;text-transform:uppercase">Livraison / paiement</div><div style="font-size:13px">${escapeHtml(adresseLivraison)}</div><div style="color:#6b7280;font-size:13px">${escapeHtml(labelOf(MODES_PAIEMENT, c.modePaiement ?? ""))}</div></td>
      </tr></table>
      <table style="width:100%;border-collapse:collapse;font-size:14px">
        <thead><tr style="background:#f6f8fa"><th style="padding:8px;text-align:left">Désignation</th><th style="padding:8px;text-align:right">Qté</th><th style="padding:8px;text-align:right">P.U.</th><th style="padding:8px;text-align:right">Montant</th><th style="padding:8px;text-align:center">QR produit</th></tr></thead>
        <tbody>${corpsLignes}</tbody>
      </table>
      <table style="width:320px;max-width:100%;margin-left:auto;margin-top:16px;font-size:14px;border-collapse:collapse">
        <tr><td style="padding:4px 0;color:#6b7280">Sous-total</td><td style="padding:4px 0;text-align:right">${dt(sousTotal)}</td></tr>
        ${frais > 0 ? `<tr><td style="padding:4px 0;color:#6b7280">Frais de livraison</td><td style="padding:4px 0;text-align:right">${dt(frais)}</td></tr>` : ""}
        <tr><td style="padding:4px 0;color:#6b7280">Total HT</td><td style="padding:4px 0;text-align:right">${dt(totalHT)}</td></tr>
        <tr><td style="padding:4px 0;color:#6b7280">TVA ${Math.round(TVA_TAUX * 100)}% (incluse)</td><td style="padding:4px 0;text-align:right">${dt(tva)}</td></tr>
        <tr><td style="padding:8px 0;border-top:2px solid #0e2a3a;font-weight:700">Total TTC payé</td><td style="padding:8px 0;border-top:2px solid #0e2a3a;text-align:right;font-weight:700">${dt(c.total)}</td></tr>
      </table>
      <div style="margin-top:28px;display:flex;justify-content:flex-end">
        <div style="min-width:240px;text-align:center">
          <div style="font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:#6b7280;font-weight:700;margin-bottom:4px">Signature et cachet</div>
          <div style="font-family:'Brush Script MT','Segoe Script','Lucida Handwriting',cursive;font-size:27px;color:#1f3642;line-height:1.2;margin:10px 0 4px">${escapeHtml(ENTREPRISE.nom)}</div>
          <div style="height:1px;background:#8a9aa5;margin:8px 0 5px"></div>
          <div style="color:#6b7280;font-size:12px">${escapeHtml(ENTREPRISE.nom)}</div>
        </div>
      </div>
      <p style="margin:24px 0 0;color:#6b7280;font-size:13px">Merci de votre confiance. Ceci est une facture générée automatiquement par OutilFlow.</p>
    </div>
  </div></body></html>`;
}

/** Envoie le lien de réinitialisation du mot de passe. */
export async function envoyerEmailReinitialisation({
  email,
  prenom,
  lien,
}: {
  email: string;
  prenom: string;
  lien: string;
}): Promise<EnvoiResult> {
  const cfg = smtpConfig();
  if (!cfg) return { sent: false, reason: "Configuration SMTP manquante (SMTP_HOST/SMTP_FROM)." };

  const html = `<!doctype html><html><body style="margin:0;background:#f4f6f8;font-family:Arial,sans-serif;color:#1f2937">
  <div style="max-width:620px;margin:24px auto;background:#fff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden">
    <div style="padding:24px;background:#0e2a3a;color:#fff">
      <h1 style="margin:0 0 4px;font-size:22px">${escapeHtml(ENTREPRISE.nom)}</h1>
      <div style="font-size:13px;opacity:.9">${escapeHtml(ENTREPRISE.adresse)} · ${escapeHtml(ENTREPRISE.telephone)}</div>
    </div>
    <div style="padding:24px">
      <p style="margin:0 0 12px">Bonjour ${escapeHtml(prenom)},</p>
      <p style="margin:0 0 16px">Vous avez demandé à réinitialiser le mot de passe de votre compte <strong>${escapeHtml(email)}</strong>.</p>
      <p style="margin:0 0 20px"><a href="${escapeHtml(lien)}" style="display:inline-block;background:#c2620f;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:700">Choisir un nouveau mot de passe</a></p>
      <p style="margin:0 0 8px;color:#6b7280;font-size:13px">Ce lien est valable <strong>1 heure</strong> et ne peut être utilisé qu’une seule fois.</p>
      <p style="margin:0;color:#6b7280;font-size:13px">Si vous n’êtes pas à l’origine de cette demande, ignorez ce message : votre mot de passe actuel reste inchangé.</p>
    </div>
  </div></body></html>`;

  try {
    await envoyerMail(cfg, {
      to: email,
      subject: `Réinitialisation de votre mot de passe - ${ENTREPRISE.nom}`,
      html,
      text: `Bonjour ${prenom},\n\nRéinitialisez votre mot de passe avec ce lien (valable 1 heure) :\n${lien}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez ce message.\n${ENTREPRISE.nom}`,
    });
    return { sent: true };
  } catch (e) {
    return { sent: false, reason: e instanceof Error ? e.message : "Erreur d’envoi" };
  }
}

/** Envoie un e-mail de confirmation à l'adresse réelle saisie à la création du compte. */
export async function envoyerEmailBienvenue({
  email,
  prenom,
  role,
  motDePasse,
}: {
  email: string;
  prenom: string;
  role: string;
  motDePasse?: string;
}): Promise<EnvoiResult> {
  const cfg = smtpConfig();
  if (!cfg) return { sent: false, reason: "Configuration SMTP manquante (SMTP_HOST/SMTP_FROM)." };

  const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
  const roleLabel = ROLE_LABELS[role as Role] ?? role;
  const html = `<!doctype html><html><body style="margin:0;background:#f4f6f8;font-family:Arial,sans-serif;color:#1f2937">
  <div style="max-width:620px;margin:24px auto;background:#fff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden">
    <div style="padding:24px;background:#0e2a3a;color:#fff">
      <h1 style="margin:0 0 4px;font-size:22px">${escapeHtml(ENTREPRISE.nom)}</h1>
      <div style="font-size:13px;opacity:.9">${escapeHtml(ENTREPRISE.adresse)} · ${escapeHtml(ENTREPRISE.telephone)}</div>
    </div>
    <div style="padding:24px">
      <p style="margin:0 0 12px">Bonjour ${escapeHtml(prenom)},</p>
      <p style="margin:0 0 16px">Votre compte <strong>${escapeHtml(roleLabel)}</strong> a bien été créé sur OutilFlow avec l’adresse <strong>${escapeHtml(email)}</strong>.</p>
      ${motDePasse ? `<p style="margin:0 0 16px">Mot de passe initial : <strong>${escapeHtml(motDePasse)}</strong><br><span style="color:#6b7280;font-size:13px">Pensez à le modifier depuis votre profil après la première connexion.</span></p>` : ""}
      <p style="margin:0 0 20px"><a href="${escapeHtml(appUrl)}/connexion" style="display:inline-block;background:#c2620f;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:700">Se connecter</a></p>
      <p style="margin:0;color:#6b7280;font-size:13px">Vous pouvez dès maintenant commander au détail ou en gros, choisir la livraison ou le retrait, et retrouver vos factures dans votre espace client.</p>
    </div>
    <div style="padding:14px 24px;background:#f6f8fa;color:#6b7280;font-size:12px;border-top:1px solid #e5e7eb">
      Cet e-mail a été envoyé automatiquement par OutilFlow. Si vous n’êtes pas à l’origine de cette inscription, ignorez ce message.
    </div>
  </div></body></html>`;

  try {
    await envoyerMail(cfg, {
      to: email,
      subject: `Bienvenue chez ${ENTREPRISE.nom} - votre compte est créé`,
      html,
      text: `Bonjour ${prenom},\n\nVotre compte ${roleLabel} a bien été créé avec l'adresse ${email}.${motDePasse ? `\nMot de passe initial : ${motDePasse}` : ""}\n\nConnectez-vous : ${appUrl}/connexion\n\n${ENTREPRISE.nom}`,
    });
    return { sent: true };
  } catch (e) {
    return { sent: false, reason: e instanceof Error ? e.message : "Erreur d’envoi" };
  }
}

/** Envoie la facture par e-mail au client après livraison/payement. */
export async function envoyerEmailFacture(commandeId: number): Promise<EnvoiResult> {
  const cfg = smtpConfig();
  if (!cfg) return { sent: false, reason: "Configuration SMTP manquante (SMTP_HOST/SMTP_FROM)." };

  const c = await prisma.commande.findUnique({
    where: { id: commandeId },
    include: {
      user: true,
      lignes: { include: { produit: true }, orderBy: { id: "asc" } },
      livraison: true,
    },
  });
  if (!c) return { sent: false, reason: "Commande introuvable." };
  if (!c.user.email) return { sent: false, reason: "Le client n’a pas d’adresse e-mail." };
  if (c.paiementStatut !== "PAYE" || !c.numeroFacture || !c.datePaiement) {
    return { sent: false, reason: "La commande n’est pas payée ou la facture n’est pas générée." };
  }

  const html = await factureHtml({
    id: c.id,
    numeroFacture: c.numeroFacture,
    datePaiement: c.datePaiement,
    dateCommande: c.dateCommande,
    modeRecuperation: c.modeRecuperation,
    modePaiement: c.modePaiement,
    total: c.total,
    user: c.user,
    lignes: c.lignes,
    livraison: c.livraison,
  });

  try {
    await envoyerMail(cfg, {
      to: c.user.email,
      subject: `Votre facture ${c.numeroFacture} - ${ENTREPRISE.nom}`,
      html,
      text: `Bonjour ${c.user.prenom} ${c.user.nom},\n\nVotre commande #${c.id} a été livrée.\nFacture : ${c.numeroFacture}\nTotal TTC : ${dt(c.total)}\nDate : ${fmtDate(c.datePaiement)}\n\nMerci de votre confiance.\n${ENTREPRISE.nom}`,
    });
    return { sent: true };
  } catch (e) {
    return { sent: false, reason: e instanceof Error ? e.message : "Erreur d’envoi" };
  }
}

function modeleNotification(html: string): string {
  return `<!doctype html><html><body style="margin:0;background:#f4f6f8;font-family:Arial,sans-serif;color:#1f2937">
  <div style="max-width:620px;margin:24px auto;background:#fff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden">
    <div style="padding:24px;background:#0e2a3a;color:#fff">
      <h1 style="margin:0 0 4px;font-size:22px">${escapeHtml(ENTREPRISE.nom)}</h1>
      <div style="font-size:13px;opacity:.9">${escapeHtml(ENTREPRISE.adresse)} · ${escapeHtml(ENTREPRISE.telephone)}</div>
    </div>
    <div style="padding:24px">${html}</div>
    <div style="padding:14px 24px;background:#f6f8fa;color:#6b7280;font-size:12px;border-top:1px solid #e5e7eb">
      Cet e-mail a été envoyé automatiquement par OutilFlow.
    </div>
  </div></body></html>`;
}

async function envoyerMessageCommande(params: {
  commandeId: number;
  sujet: string;
  intro: string;
  bouton: string;
}): Promise<EnvoiResult> {
  const cfg = smtpConfig();
  if (!cfg) return { sent: false, reason: "Configuration SMTP manquante (SMTP_HOST/SMTP_FROM)." };
  const c = await prisma.commande.findUnique({ where: { id: params.commandeId }, include: { user: true } });
  if (!c) return { sent: false, reason: "Commande introuvable." };
  const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
  const lien = `${appUrl}/commandes/${c.id}`;
  const html = modeleNotification(`
    <p style="margin:0 0 12px">Bonjour ${escapeHtml(c.user.prenom)} ${escapeHtml(c.user.nom)},</p>
    <p style="margin:0 0 18px">${escapeHtml(params.intro)}</p>
    <p style="margin:0 0 18px"><a href="${escapeHtml(lien)}" style="display:inline-block;background:#c2620f;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:700">${escapeHtml(params.bouton)}</a></p>
    <p style="margin:0;color:#6b7280;font-size:13px">Référence : commande #${c.id} · Total : ${dt(c.total)}</p>
  `);
  try {
    await envoyerMail(cfg, {
      to: c.user.email,
      subject: `${params.sujet} - Commande #${c.id} - ${ENTREPRISE.nom}`,
      html,
      text: `Bonjour ${c.user.prenom} ${c.user.nom},\n\n${params.intro}\n\n${lien}\n\n${ENTREPRISE.nom}`,
    });
    return { sent: true };
  } catch (e) {
    return { sent: false, reason: e instanceof Error ? e.message : "Erreur d’envoi" };
  }
}

/** Relance automatique lorsque la commande est prête (retrait ou livraison). */
export async function envoyerEmailCommandePrete(commandeId: number): Promise<EnvoiResult> {
  return envoyerMessageCommande({
    commandeId,
    sujet: "Votre commande est prête",
    intro:
      "Votre commande est prête. Vous pouvez consulter son statut et procéder au paiement en ligne depuis votre espace client.",
    bouton: "Voir ma commande",
  });
}

/** Rappel de paiement pour une commande non encore acquittée. */
export async function envoyerEmailRappelPaiement(commandeId: number): Promise<EnvoiResult> {
  return envoyerMessageCommande({
    commandeId,
    sujet: "Rappel : paiement de votre commande",
    intro:
      "Nous vous rappelons que votre commande n'est pas encore payée. Réglez-la en ligne ou lors de la livraison / du retrait pour obtenir votre facture.",
    bouton: "Payer ma commande",
  });
}
