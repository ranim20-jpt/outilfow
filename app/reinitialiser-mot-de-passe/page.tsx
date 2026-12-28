import Link from "next/link";
import Flash from "../components/Flash";
import MotDePasseChamp from "../components/MotDePasseChamp";
import { reinitialiserMotDePasse } from "../actions/auth";

type SP = Promise<Record<string, string | undefined>>;

export default async function ReinitialiserMotDePassePage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const token = sp.token ?? "";
  return (
    <>
      <h1>Nouveau mot de passe</h1>
      <Flash error={sp.error} ok={sp.ok} />
      {token ? (
        <form action={reinitialiserMotDePasse} className="stack card">
          <input type="hidden" name="token" value={token} />
          <MotDePasseChamp id="reset-mot-de-passe" name="motDePasse" label="Nouveau mot de passe" autoComplete="new-password" minLength={6} />
          <MotDePasseChamp id="reset-confirmation" name="confirmation" label="Confirmation" autoComplete="new-password" minLength={6} />
          <button className="btn" type="submit">
            Réinitialiser le mot de passe
          </button>
        </form>
      ) : (
        <p className="flash error">Lien de réinitialisation invalide ou incomplet.</p>
      )}
      <p className="muted small">
        <Link href="/connexion">Retour à la connexion</Link>
      </p>
    </>
  );
}
