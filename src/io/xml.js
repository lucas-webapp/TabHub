// Se promener dans un XML sans se soucier de ce qui manque : un nœud absent n'a ni enfant ni texte.
export const enfants = (n, nom) => (n ? [...n.children].filter((c) => !nom || c.localName === nom) : []);
export const enfant = (n, nom) => { for (let c = n?.firstElementChild; c; c = c.nextElementSibling) if (c.localName === nom) return c; return null; };
export const descendre = (n, ...chemin) => { for (const nom of chemin) n = enfant(n, nom); return n || null; };
export const texte = (n, ...chemin) => descendre(n, ...chemin)?.textContent.trim() ?? '';
