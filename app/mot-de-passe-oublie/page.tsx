import Link from "next/link";
import Flash from "../components/Flash";
import { demanderReinitialisation } from "../actions/auth";

type SP = Promise<Record<string, string | undefined>>;

export default async function MotDePasseOubliePage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  return (
    <>
      <h1>Mot de passe oublié</h1>
      <p className="muted">
        Saisissez l’adresse e-mail de votre compte. Nous vous enverrons un lien pour choisir un
        nouveau mot de passe.
      </p>
      <Flash error={sp.error} ok={sp.ok} />
      <form action={demanderReinitialisation} className="stack card">
        <label>
          E-mail
          <input type="email" name="email" required autoComplete="email" />
        </label>
        <button className="btn" type="submit">
          Envoyer le lien
        </button>
        <p className="muted small">
          <Link href="/connexion">Retour à la connexion</Link>
        </p>
      </form>
    </>
  );
}
