import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import nodemailer from "nodemailer";

// Chargement simple du .env (sans dépendance supplémentaire).
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envFile = path.join(root, ".env");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m || line.trim().startsWith("#")) continue;
    const value = m[2].replace(/^["']|["']$/g, "");
    if (process.env[m[1]] === undefined) process.env[m[1]] = value;
  }
}

const host = process.env.SMTP_HOST;
const port = Number(process.env.SMTP_PORT || "587");
const secure = process.env.SMTP_SECURE === "true" || port === 465;
const user = process.env.SMTP_USER;
const pass = process.env.SMTP_PASS;
const from = process.env.SMTP_FROM || user;
const to = process.argv[2];

console.log("Hôte SMTP :", host || "(non défini)");
console.log("Port      :", port);
console.log("Expéditeur:", from || "(non défini)");

if (!host || !user || !pass || !to) {
  console.error(
    "\nUsage : node scripts/test-email.mjs destination@exemple.com\n" +
      "Vérifie SMTP_HOST, SMTP_USER et SMTP_PASS dans .env.",
  );
  process.exit(1);
}

try {
  const transport = nodemailer.createTransport({ host, port, secure, auth: { user, pass } });
  await transport.verify();
  const info = await transport.sendMail({
    from,
    to,
    subject: "OutilFlow - test d'envoi de facture",
    text: "Ceci est un e-mail de test envoyé depuis la configuration SMTP d'OutilFlow.",
    html: "<h1>OutilFlow</h1><p>Ceci est un e-mail de test envoyé depuis la configuration SMTP d'OutilFlow.</p>",
  });
  console.log("E-mail envoyé :", info.messageId);
} catch (e) {
  console.error("Échec de l'envoi :", e instanceof Error ? e.message : e);
  process.exit(1);
}
