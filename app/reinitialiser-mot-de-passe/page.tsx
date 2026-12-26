import Link from "next/link";
import Flash from "../components/Flash";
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
          <label>
            Nouveau mot de passe
            <input
              type="password"
              name="motDePasse"
              required
              minLength={6}
              autoComplete="new-password"
            />
          </label>
          <label>
            Confirmation
            <input
              type="password"
              name="confirmation"
              required
              minLength={6}
              autoComplete="new-password"
            />
          </label>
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
