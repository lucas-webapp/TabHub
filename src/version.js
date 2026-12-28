// LA PAGE ET LE CODE SONT-ILS DE LA MÊME LIVRAISON ? Importé par main.js avant tout ce qui construit l'application.
//
// Le 28/12, un ordinateur montrait les boutons du téléphone et n'ouvrait plus les Réglages : le navigateur avait ressorti une page (index.html) de
// l'avant-veille et pris le code du jour. Un onglet rouvert le fait, quoi qu'en disent les durées de garde du serveur.
//
// On compare donc le `?v=` que la page demande au numéro écrit ici. S'ils diffèrent, l'application NE DÉMARRE PAS (l'exception arrête main.js) : on
// redemande les fichiers au serveur et on recharge. UNE FOIS par minute au plus, puis on démarre quand même : jamais de boucle, jamais d'écran vide.

/** À changer à chaque livraison, avec les `?v=` d'index.html (tests/hors_connexion_test.js vérifie qu'ils sont égaux). */
export const VERSION = '202612280930';

const PATIENCE = 8000, CLE = 'tabhub.rattrapage';

const deLaPage = () => /[?&]v=(\w+)/.exec(document.querySelector('script[src*="src/main.js"]')?.src || '')?.[1] || null;

/** Vrai si un essai vient d'avoir lieu — ou si l'on ne peut pas le noter : sans mémoire, recharger pourrait tourner en rond. */
function dejaTente() {
    try {
        if (Date.now() - Number(sessionStorage.getItem(CLE) || 0) < 60e3) return true;
        sessionStorage.setItem(CLE, String(Date.now()));
        return false;
    } catch (err) { return true; }
}

if (deLaPage() !== VERSION && navigator.onLine !== false && !dejaTente()) {
    const siens = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => u.startsWith(location.origin));
    const frais = Promise.all([...new Set([location.href.split('#')[0], ...siens])].map((u) => fetch(u, { cache: 'reload' }).catch(() => {})));
    Promise.race([frais, new Promise((ok) => setTimeout(ok, PATIENCE))]).then(() => location.reload());
    throw new Error(`TabHub : page ${deLaPage()} avec le code ${VERSION}, on recharge.`);
}
