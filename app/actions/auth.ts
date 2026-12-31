"use server";

import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { createSession, destroySession, requireUser } from "@/lib/auth";
import { envoyerEmailBienvenue, envoyerEmailReinitialisation } from "@/lib/email";
import { back, fstr } from "@/lib/utils";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESET_MINUTES = 60;

/** Envoie un lien de réinitialisation valable 1 heure à l'adresse du compte. */
export async function demanderReinitialisation(fd: FormData) {
  const email = fstr(fd, "email").toLowerCase();
  if (!EMAIL.test(email)) back("/mot-de-passe-oublie", "Adresse e-mail invalide.");

  const user = await prisma.user.findUnique({ where: { email } });
  // Message générique : on n'indique pas si un compte existe avec cet e-mail.
  if (!user || !user.actif) {
    redirect(
      `/mot-de-passe-oublie?ok=${encodeURIComponent(
        "Si un compte existe avec cet e-mail, un lien de réinitialisation vient d’être envoyé.",
      )}`,
    );
  }

  const token = crypto.randomBytes(32).toString("hex");
  await prisma.user.update({
    where: { id: user.id },
    data: {
      resetToken: token,
      resetTokenExpires: new Date(Date.now() + RESET_MINUTES * 60 * 1000),
    },
  });

  const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
  const lien = `${appUrl}/reinitialiser-mot-de-passe?token=${token}`;
  const mail = await envoyerEmailReinitialisation({ email, prenom: user.prenom, lien }).catch(
    (e) => ({ sent: false as const, reason: e instanceof Error ? e.message : "Erreur e-mail" }),
  );
  if (!mail.sent) {
    back(
      "/mot-de-passe-oublie",
      `Le lien n’a pas pu être envoyé par e-mail : ${mail.reason ?? "raison inconnue"}. Réessayez plus tard.`,
    );
  }
  redirect(
    `/mot-de-passe-oublie?ok=${encodeURIComponent(
      `Un e-mail de réinitialisation a été envoyé à ${email}. Le lien est valable ${RESET_MINUTES} minutes.`,
    )}`,
  );
}

/** Vérifie le jeton reçu par e-mail et enregistre le nouveau mot de passe. */
export async function reinitialiserMotDePasse(fd: FormData) {
  const token = fstr(fd, "token");
  const motDePasse = String(fd.get("motDePasse") ?? "");
  const confirmation = String(fd.get("confirmation") ?? "");
  const cible = `/reinitialiser-mot-de-passe?token=${encodeURIComponent(token)}`;

  if (!token) back("/mot-de-passe-oublie", "Lien de réinitialisation invalide.");
  if (motDePasse.length < 6) back(cible, "Le mot de passe doit contenir au moins 6 caractères.");
  if (motDePasse !== confirmation) back(cible, "Les deux mots de passe ne correspondent pas.");

  const user = await prisma.user.findUnique({ where: { resetToken: token } });
  if (!user || !user.resetTokenExpires || user.resetTokenExpires.getTime() < Date.now()) {
    back("/mot-de-passe-oublie", "Ce lien est invalide ou expiré. Demandez un nouveau lien.");
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      motDePasse: await bcrypt.hash(motDePasse, 10),
      resetToken: null,
      resetTokenExpires: null,
    },
  });
  redirect(
    `/connexion?ok=${encodeURIComponent("Mot de passe réinitialisé. Vous pouvez maintenant vous connecter.")}`,
  );
}

export async function inscription(fd: FormData) {
  const role = fstr(fd, "role");
  const nom = fstr(fd, "nom");
  const prenom = fstr(fd, "prenom");
  const email = fstr(fd, "email").toLowerCase();
  const motDePasse = String(fd.get("motDePasse") ?? "");
  const confirmation = String(fd.get("confirmation") ?? "");
  const raisonSociale = fstr(fd, "raisonSociale");
  const matriculeFiscale = fstr(fd, "matriculeFiscale");

  if (role !== "PARTICULIER" && role !== "PROFESSIONNEL") back("/inscription", "Type de compte invalide.");
  if (!nom || !prenom) back("/inscription", "Nom et prénom sont obligatoires.");
  if (!EMAIL.test(email)) back("/inscription", "Adresse e-mail invalide.");
  if (motDePasse.length < 6) back("/inscription", "Le mot de passe doit contenir au moins 6 caractères.");
  if (motDePasse !== confirmation) back("/inscription", "Les deux mots de passe ne correspondent pas.");
  if (role === "PROFESSIONNEL" && (!raisonSociale || !matriculeFiscale)) {
    back("/inscription", "Raison sociale et matricule fiscal sont obligatoires pour un compte professionnel.");
  }
  if (await prisma.user.findUnique({ where: { email } })) {
    back("/inscription", "Un compte existe déjà avec cet e-mail.");
  }

  const user = await prisma.user.create({
    data: {
      nom,
      prenom,
      email,
      motDePasse: await bcrypt.hash(motDePasse, 10),
      role,
      telephone: fstr(fd, "telephone") || null,
      adresse: fstr(fd, "adresse") || null,
      raisonSociale: role === "PROFESSIONNEL" ? raisonSociale : null,
      matriculeFiscale: role === "PROFESSIONNEL" ? matriculeFiscale : null,
    },
  });
  // Session créée AVANT l'e-mail : l'utilisateur est connecté immédiatement,
  // même si le serveur d'e-mails est lent ou injoignable.
  await createSession(user);
  const mail = await envoyerEmailBienvenue({ email, prenom, role }).catch((e) => ({
    sent: false as const,
    reason: e instanceof Error ? e.message : "Erreur e-mail",
  }));
  redirect(
    `/profil?ok=${encodeURIComponent(
      mail.sent
        ? `Compte créé : vous êtes connecté. Un e-mail de confirmation a été envoyé à ${email}.`
        : `Compte créé : vous êtes connecté. L’e-mail de confirmation n’a pas pu être envoyé : ${mail.reason ?? "raison inconnue"}.`,
    )}`,
  );
}

export async function connexion(fd: FormData) {
  const email = fstr(fd, "email").toLowerCase();
  const motDePasse = String(fd.get("motDePasse") ?? "");
  const next = fstr(fd, "next");

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !(await bcrypt.compare(motDePasse, user.motDePasse))) {
    back("/connexion", "E-mail ou mot de passe incorrect.");
  }
  if (!user.actif) back("/connexion", "Ce compte est désactivé. Contactez la quincaillerie.");

  await createSession(user);
  if (user.role === "ADMIN") redirect("/admin");
  if (user.role === "LIVREUR") redirect("/livreur");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/produits");
}

export async function deconnexion() {
  await destroySession();
  redirect("/");
}

export async function modifierProfil(fd: FormData) {
  const user = await requireUser();
  const nom = fstr(fd, "nom");
  const prenom = fstr(fd, "prenom");
  if (!nom || !prenom) back("/profil", "Nom et prénom sont obligatoires.");

  const nouveauMdp = String(fd.get("nouveauMotDePasse") ?? "");
  if (nouveauMdp && nouveauMdp.length < 6) {
    back("/profil", "Le nouveau mot de passe doit contenir au moins 6 caractères.");
  }
  const latRaw = fstr(fd, "latitude").replace(",", ".");
  const lngRaw = fstr(fd, "longitude").replace(",", ".");
  const latitude = latRaw === "" ? null : Number(latRaw);
  const longitude = lngRaw === "" ? null : Number(lngRaw);
  if ((latitude !== null && !Number.isFinite(latitude)) || (longitude !== null && !Number.isFinite(longitude))) {
    back("/profil", "Coordonn?es GPS invalides.");
  }
  if ((latitude === null) !== (longitude === null)) {
    back("/profil", "Renseignez la latitude et la longitude ensemble.");
  }
  await prisma.user.update({
    where: { id: user.id },
    data: {
      nom,
      prenom,
      telephone: fstr(fd, "telephone") || null,
      adresse: fstr(fd, "adresse") || null,
      latitude,
      longitude,
      ...(user.role === "PROFESSIONNEL"
        ? {
            raisonSociale: fstr(fd, "raisonSociale") || user.raisonSociale,
            matriculeFiscale: fstr(fd, "matriculeFiscale") || user.matriculeFiscale,
          }
        : {}),
      ...(nouveauMdp ? { motDePasse: await bcrypt.hash(nouveauMdp, 10) } : {}),
    },
  });
  back("/profil", "Profil mis à jour.", "ok");
}
