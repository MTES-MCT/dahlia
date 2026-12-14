import { fr } from "@codegouvfr/react-dsfr";
import { Alert } from "@codegouvfr/react-dsfr/Alert";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/app/lib/auth";
import { PROCONNECT_MFA_DENIED_MESSAGE, PROCONNECT_MFA_ERROR_CODE } from "@/app/lib/proconnect-mfa";
import { ProConnectLoginButton } from "@/app/ui/button/proconnect-login-button";

export const metadata: Metadata = {
  title: "Connexion",
};

type ConnexionPageProps = {
  searchParams: Promise<{ error?: string; error_description?: string }>;
};

export default async function ConnexionPage({ searchParams }: ConnexionPageProps) {
  // Déjà connecté → on n'a rien à faire sur la page de connexion.
  const session = await auth.api.getSession({ headers: await headers() });
  if (session) {
    redirect("/case_files");
  }

  const { error, error_description: errorDescription } = await searchParams;
  const loginErrorMessage =
    error === PROCONNECT_MFA_ERROR_CODE
      ? (errorDescription ?? PROCONNECT_MFA_DENIED_MESSAGE)
      : error
        ? (errorDescription ??
          "La connexion ProConnect a échoué. Réessayez ou contactez un administrateur.")
        : null;

  return (
    <div className={fr.cx("fr-mx-3w", "fr-py-6w")}>
      <h1>Connexion</h1>
      {loginErrorMessage ? (
        <Alert severity="error" title="Connexion impossible" description={loginErrorMessage} />
      ) : null}
      <p>Connectez-vous avec ProConnect pour accéder à DAHL&apos;ia.</p>
      <ProConnectLoginButton />
    </div>
  );
}
