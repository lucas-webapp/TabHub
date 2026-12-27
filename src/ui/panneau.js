// LES PETITS PANNEAUX DE RÉGLAGE — le pendant TabHub des popovers de TrainHub (script.js#openHarmPop) : à côté du bouton sur ordinateur,
// en feuille au bas de l'écran sur téléphone. La partition reste visible, alors qu'une fenêtre la cachait pour une seule question.
//
// CE QUI CHANGE PAR RAPPORT À TRAINHUB, et pourquoi :
//   - l'ancre peut être un POINT ou la note écrite : beaucoup de questions naissent sur la partition, pas sur un bouton ;
//   - les touches s'arrêtent au panneau : ici, un chiffre ou une flèche tapés à côté ÉCRIRAIENT dans le morceau ;
//   - la feuille se lève au-dessus du clavier de l'écran, qui couvrait le champ qu'on remplissait ;
//   - il se replace quand la fenêtre change de taille, et rend le focus à ce qui l'a ouvert.

const etroit = () => window.matchMedia?.('(max-width: 720px)').matches ?? false;
let ouvert = null;

export function el(balise, classe, texte) {
    const e = document.createElement(balise);
    if (classe) e.className = classe;
    if (texte != null) e.textContent = texte;
    if (balise === 'button') e.type = 'button';
    return e;
}

export function fermerPanneau() { ouvert?.fermer(); }
export function panneauOuvert() { return !!ouvert; }

/** Le rectangle d'une ancre : un élément, ou un point `{x, y}`. Un élément caché ou absent ouvre le panneau au centre. */
function rectDe(ancre) {
    const r = ancre?.getBoundingClientRect?.();
    if (r && (r.width || r.height)) return r;
    const x = ancre?.x ?? innerWidth / 2, y = ancre?.y ?? innerHeight / 3;
    return { left: x, right: x, top: y, bottom: y };
}

/**
 * @param {Element|{x:number,y:number}} ancre
 * @param {{titre:string, id?:string, construire:(corps:HTMLElement, ctl:object)=>void, surFermer?:Function, question?:boolean, clair?:boolean, retour?:Function}} o
 *        `clair` : ne pas assombrir la partition derrière (on y juge l'effet du réglage). `question` : une croix au lieu de « OK », car fermer n'y répond pas. `retour` : où rendre le focus.
 * @returns {{fermer:Function, corps:HTMLElement, placer:Function}|null} `null` si le même panneau était ouvert : le bouton le referme.
 */
export function ouvrirPanneau(ancre, o) {
    const meme = ouvert && o.id && ouvert.id === o.id;
    fermerPanneau();
    if (meme) return null;
    const fond = el('div', 'panneau-fond' + (o.clair ? ' panneau-fond-clair' : '')), p = el('div', 'panneau');
    p.setAttribute('role', 'dialog'); p.setAttribute('aria-modal', 'true'); p.setAttribute('aria-label', o.titre); p.tabIndex = -1;
    if (o.id) p.id = o.id;
    const tete = el('div', 'panneau-tete'), corps = el('div', 'panneau-corps');
    tete.append(el('div', 'panneau-titre', o.titre));
    const fin = el('button', o.question ? 'panneau-croix' : 'btn-neutre panneau-ok', o.question ? '✕' : 'OK');
    if (o.question) fin.setAttribute('aria-label', 'Annuler');
    tete.append(fin); p.append(tete, corps);

    let clos = false;
    const fermer = () => {
        if (clos) return;
        clos = true; ouvert = null;
        document.removeEventListener('keydown', touche, true);
        window.removeEventListener('resize', placer); window.visualViewport?.removeEventListener('resize', placer);
        p.remove(); fond.remove();
        if (ancre instanceof Element) ancre.setAttribute('aria-expanded', 'false');
        o.surFermer?.();
        o.retour?.();
    };
    const ctl = { id: o.id, corps, fermer, placer };

    function placer() {
        const feuille = etroit(), vv = window.visualViewport;
        p.classList.toggle('panneau-feuille', feuille); fond.classList.toggle('panneau-fond-feuille', feuille);
        p.style.left = p.style.top = p.style.maxHeight = p.style.bottom = '';
        if (feuille) {
            const clavier = vv ? Math.max(0, innerHeight - vv.height - vv.offsetTop) : 0;
            if (clavier > 60) { p.style.bottom = clavier + 8 + 'px'; p.style.maxHeight = vv.height - 16 + 'px'; }
            return;
        }
        const r = rectDe(ancre), dessous = innerHeight - r.bottom - 14, dessus = r.top - 14;
        const enBas = dessous >= Math.min(p.offsetHeight, 320) || dessous >= dessus;
        p.style.maxHeight = Math.max(160, enBas ? dessous : dessus) + 'px';
        p.style.left = Math.max(8, Math.min(innerWidth - p.offsetWidth - 8, r.left)) + 'px';
        p.style.top = Math.max(8, Math.min(innerHeight - p.offsetHeight - 8, enBas ? r.bottom + 6 : r.top - 6 - p.offsetHeight)) + 'px';
    }

    // EN CAPTURE, avant le clavier de la partition : Échap y arrête la lecture, un chiffre y écrit une case.
    function touche(e) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); fermer(); return; }
        if (e.key === 'Tab') {
            const l = [...p.querySelectorAll('button, input, select')].filter((x) => !x.disabled && x.offsetParent);
            const i = l.indexOf(document.activeElement), n = e.shiftKey ? (i <= 0 ? l.length - 1 : i - 1) : (i + 1) % l.length;
            e.preventDefault(); e.stopImmediatePropagation(); l[n]?.focus(); return;
        }
        if (!p.contains(e.target)) { e.preventDefault(); e.stopImmediatePropagation(); p.focus(); }
    }
    p.addEventListener('keydown', (e) => e.stopPropagation());
    p.addEventListener('contextmenu', (e) => { if (e.target.tagName !== 'INPUT') e.preventDefault(); });
    // AU CLIC ET NON À L'APPUI : fermé dès l'appui, le relâchement tombait sur la partition et y déplaçait le curseur.
    fond.addEventListener('pointerdown', (e) => e.preventDefault());
    fond.addEventListener('click', fermer);
    fond.addEventListener('contextmenu', (e) => { e.preventDefault(); fermer(); });
    fin.addEventListener('click', fermer);

    ouvert = ctl;
    o.construire(corps, ctl);
    document.body.append(fond, p);
    if (ancre instanceof Element) ancre.setAttribute('aria-expanded', 'true');
    placer();
    document.addEventListener('keydown', touche, true);
    window.addEventListener('resize', placer); window.visualViewport?.addEventListener('resize', placer);
    if (!p.contains(document.activeElement)) (p.querySelector('[data-focus]') ?? p).focus({ preventScroll: true });
    return ctl;
}

/** Une ligne de réglage : son nom au-dessus, sa commande dessous. */
export function ligne(nom, ...contenu) {
    const l = el('div', 'panneau-ligne');
    if (nom) l.append(el('div', 'panneau-nom', nom));
    l.append(...contenu);
    return l;
}

/** Un interrupteur à droite de son nom, le même que dans les Réglages. */
export function interrupteur(nom, lire, basculer) {
    const l = el('div', 'panneau-bascule'), b = el('button', 'interrupteur');
    b.setAttribute('role', 'switch'); b.setAttribute('aria-label', nom);
    b.append(el('span', 'interrupteur-curseur'));
    const montrer = () => b.setAttribute('aria-checked', String(!!lire()));
    b.addEventListener('click', () => { basculer(); montrer(); });
    l.append(el('span', '', nom), b); montrer();
    return l;
}

/** Des choix côte à côte, dont un seul est allumé. @param {Array<[string|number, string, string?]>} choix valeur, libellé, infobulle */
export function choixMultiples(nom, choix, lire, poser, classe = '') {
    const g = el('div', 'panneau-choix ' + classe);
    g.setAttribute('role', 'group'); g.setAttribute('aria-label', nom);
    const boutons = choix.map(([valeur, texte, bulle]) => {
        const b = el('button', 'panneau-segment', texte);
        b.dataset.valeur = String(valeur); if (bulle) b.title = bulle;
        b.addEventListener('click', () => { poser(valeur); g.montrer(); });
        return b;
    });
    g.append(...boutons);
    g.montrer = () => { const v = String(lire()); for (const b of boutons) { const a = b.dataset.valeur === v; b.classList.toggle('actif', a); b.setAttribute('aria-pressed', String(a)); } };
    g.montrer();
    return g;
}

/**
 * UNE QUESTION POSÉE SUR PLACE, à la place de la fenêtre au milieu de l'écran. Même contrat que ui/dialogue.js#saisir : le texte saisi, ou
 * `null` si on renonce — le vide et le renoncement sont deux réponses. `nombre` ajoute − et + : au doigt, on répond sans ouvrir le clavier.
 */
export function saisirSurPlace(ancre, { titre, texte, etiquette, valeur = '', placeholder = '', libelleOk = 'Valider', nombre = null, retour }) {
    return new Promise((resolve) => {
        let reponse = null;
        ouvrirPanneau(ancre, {
            titre, question: true, retour, surFermer: () => resolve(reponse),
            construire(corps, ctl) {
                const champ = el('input', 'champ panneau-champ');
                champ.type = 'text'; champ.value = valeur; champ.placeholder = placeholder; champ.maxLength = 200;
                champ.setAttribute('aria-label', etiquette || titre); champ.autocomplete = 'off';
                const valider = () => { reponse = champ.value; ctl.fermer(); };
                champ.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); valider(); } });
                const ok = el('button', 'btn-plein panneau-valider', libelleOk);
                ok.addEventListener('click', valider);
                if (texte) corps.append(el('p', 'panneau-aide', texte));
                const rang = el('div', 'panneau-rang');
                if (nombre) {
                    champ.inputMode = 'numeric'; champ.classList.add('panneau-champ-nombre');
                    const pas = (d) => { const b = el('button', 'btn-neutre panneau-pas', d < 0 ? '−' : '+'); b.setAttribute('aria-label', d < 0 ? 'Un de moins' : 'Un de plus');
                        b.addEventListener('click', () => { champ.value = String(Math.max(nombre.min, Math.min(nombre.max, (parseInt(champ.value, 10) || 0) + d))); }); return b; };
                    rang.append(pas(-1), champ, pas(1));
                } else rang.append(champ);
                rang.append(ok); corps.append(rang);
                // Un nombre se règle avec − et + : au doigt, ouvrir le clavier d'office cacherait la partition pour rien.
                if (!nombre || !window.matchMedia?.('(pointer: coarse)').matches) setTimeout(() => { champ.focus({ preventScroll: true }); champ.select(); }, 0); else ok.dataset.focus = '';
            },
        });
    });
}
