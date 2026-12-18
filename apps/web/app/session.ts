import Keycloak from "keycloak-js";

const redirectUri = "http://localhost:18761/";
let pending: Promise<Keycloak> | undefined;

async function initialize() {
  const client = new Keycloak({
    url: "http://localhost:18762",
    realm: "reconcile",
    clientId: "reconcile-web",
  });
  await client.init({ pkceMethod: "S256", flow: "standard", checkLoginIframe: false, redirectUri });
  return client;
}

// React Strict Mode can mount twice. Consume a redirect code only once.
export function session() {
  return pending ??= initialize();
}

export const destination = { redirectUri };
