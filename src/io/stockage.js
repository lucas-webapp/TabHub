// LE STOCKAGE DU NAVIGATEUR PEUT ÊTRE INTERDIT (cookies bloqués, navigation privée stricte) : le seul fait de NOMMER
// `localStorage` lève alors une exception, et l'application s'arrêtait au démarrage sur un écran vide. On pose à sa place un
// stockage en mémoire : tout marche le temps de la séance, rien n'est gardé, et main.js le DIT (voir `stockageInterdit`).
// Importé en PREMIER par main.js : les autres modules nomment `localStorage` sans avoir à s'en méfier.

export const stockageInterdit = (() => {
    try { void window.localStorage.length; return false; } catch (e) { /* interdit */ }
    const memoire = new Map();
    const secours = {
        get length() { return memoire.size; },
        key: (i) => [...memoire.keys()][i] ?? null,
        getItem: (k) => (memoire.has(String(k)) ? memoire.get(String(k)) : null),
        setItem: (k, v) => { memoire.set(String(k), String(v)); },
        removeItem: (k) => { memoire.delete(String(k)); },
        clear: () => memoire.clear(),
    };
    try { Object.defineProperty(window, 'localStorage', { configurable: true, value: secours }); } catch (e) { /* rien de plus à tenter */ }
    return true;
})();
