import { fr } from "@codegouvfr/react-dsfr";

const LOGOUT_PATH = "/api/auth/proconnect-logout";

// A native anchor triggers a full document navigation. next/link would prefetch or
// client-navigate this route (see proconnect-logout GET prefetch guard) and the
// cross-origin redirect to ProConnect is blocked by connect-src.
export function LogoutLink({ id }: { id?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-html-link-for-pages -- full navigation required for SLO logout
    <a id={id} className={fr.cx("fr-btn", "fr-icon-logout-box-r-line")} href={LOGOUT_PATH}>
      Se déconnecter
    </a>
  );
}
