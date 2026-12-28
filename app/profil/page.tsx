import Link from "next/link";
import Flash from "../components/Flash";
import MotDePasseChamp from "../components/MotDePasseChamp";
import { requireUser } from "@/lib/auth";
import { CLIENT_ROLES, ROLE_LABELS, type Role } from "@/lib/constants";
import { modifierProfil } from "../actions/auth";

type SP = Promise<Record<string, string | undefined>>;

export default async function ProfilPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const user = await requireUser();
  return (
    <>
      <h1>Mon profil</h1>
      <p className="muted">
        {ROLE_LABELS[user.role as Role]} — {user.email}
      </p>
      <Flash error={sp.error} ok={sp.ok} />
      {CLIENT_ROLES.includes(user.role as Role) && (
        <div className="card" style={{ marginBottom: "1rem", display: "grid", gap: ".6rem" }}>
          <strong>Mon espace</strong>
          <div className="row" style={{ gap: ".5rem" }}>
            <Link className="btn secondary small" href="/avis">Mes avis</Link>
            <Link className="btn secondary small" href="/reclamations">Mes réclamations</Link>
            <Link className="btn secondary small" href="/retours">Mes retours</Link>
          </div>
        </div>
      )}
      <form action={modifierProfil} className="stack wide card">
        <div className="row">
          <label>
            Prénom
            <input name="prenom" defaultValue={user.prenom} required />
          </label>
          <label>
            Nom
            <input name="nom" defaultValue={user.nom} required />
          </label>
        </div>
        <div className="row">
          <label>
            Téléphone
            <input name="telephone" defaultValue={user.telephone ?? ""} />
          </label>
          <label>
            Adresse
            <input name="adresse" defaultValue={user.adresse ?? ""} placeholder="Rue, ville..." />
          </label>
        </div>
        <div className="row">
          <label>
            Latitude
            <input name="latitude" type="number" step="any" defaultValue={user.latitude ?? ""} placeholder="36.4510" />
          </label>
          <label>
            Longitude
            <input name="longitude" type="number" step="any" defaultValue={user.longitude ?? ""} placeholder="10.7350" />
          </label>
        </div>
        {user.role === "PROFESSIONNEL" && (
          <div className="row">
            <label>
              Raison sociale
              <input name="raisonSociale" defaultValue={user.raisonSociale ?? ""} />
            </label>
            <label>
              Matricule fiscal
              <input name="matriculeFiscale" defaultValue={user.matriculeFiscale ?? ""} />
            </label>
          </div>
        )}
        <MotDePasseChamp
          id="profil-nouveau-mot-de-passe"
          name="nouveauMotDePasse"
          label="Nouveau mot de passe (laisser vide pour ne pas changer)"
          autoComplete="new-password"
          minLength={6}
          required={false}
        />
        <button className="btn" type="submit">
          Enregistrer
        </button>
      </form>
    </>
  );
}
