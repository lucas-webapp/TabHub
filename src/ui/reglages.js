// LES ONGLETS DES RÉGLAGES, comme dans TrainHub (demande de l'utilisateur) : une colonne à gauche, une bande au-dessus sur téléphone.
// Chaque `.reglages-page` porte son `data-onglet` et contient des cartes (`.rubrique`) ; ajouter un réglage, c'est le mettre dans la bonne
// carte de index.html, il n'y a rien à changer ici.
import { icone } from './icons.js';
import { choixMultiples } from './panneau.js';
import { PREFERENCES } from './preferences.js';

const CLE = 'tabhub.ongletReglages';
const ICONES = { Morceau: 'guitare', Écriture: 'crayon', Affichage: 'affichage', Son: 'son', Fichiers: 'dossier', Avancé: 'curseurs' };
// Les pages d'avant le 27/12 : l'onglet retenu sur l'appareil doit mener là où ses réglages sont partis.
const ANCIENNES = { Instrument: 'Morceau', Nouveau: 'Morceau', Apparence: 'Affichage' };

export function brancherOngletsReglages(voile) {
    const barre = voile.querySelector('.reglages-onglets'), corps = voile.querySelector('.reglages-pages');
    const pages = [...corps.querySelectorAll('.reglages-page')], boutons = new Map();
    const montrer = (nom) => {
        // Le dernier onglet regardé se retient ; inconnu, on revient au premier.
        const page = pages.find((p) => p.dataset.onglet === (ANCIENNES[nom] || nom)) || pages[0];
        for (const p of pages) {
            const on = p === page, b = boutons.get(p);
            p.classList.toggle('actif', on); b.classList.toggle('actif', on); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
        }
        corps.scrollTop = 0;
        boutons.get(page).scrollIntoView({ block: 'nearest', inline: 'nearest' });
        try { localStorage.setItem(CLE, page.dataset.onglet); } catch (e) { /* non retenu, sans gravité */ }
    };
    pages.forEach((p, i) => {
        const b = document.createElement('button'), nom = p.dataset.onglet;
        b.type = 'button'; b.className = 'reglages-onglet'; b.id = `onglet-reglages-${i}`; b.dataset.page = nom; b.setAttribute('role', 'tab');
        b.innerHTML = icone(ICONES[nom] || 'reglages'); b.append(Object.assign(document.createElement('span'), { textContent: nom }));
        p.id ||= `page-reglages-${i}`; p.setAttribute('role', 'tabpanel'); p.setAttribute('aria-labelledby', b.id); b.setAttribute('aria-controls', p.id);
        b.addEventListener('click', () => montrer(nom));
        boutons.set(p, b); barre.append(b);
    });
    barre.addEventListener('keydown', (e) => {
        const pas = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key], l = [...boutons.values()].filter((b) => !b.hidden);
        if (!pas) return;
        e.preventDefault(); e.stopPropagation();
        const b = l[(l.indexOf(document.activeElement) + pas + l.length) % l.length];
        montrer(b.dataset.page); b.focus();
    });
    let dernier = null; try { dernier = localStorage.getItem(CLE); } catch (e) { /* le premier */ }
    montrer(dernier);
    return { montrer };
}

/**
 * LES COMMANDES `data-pref` (ui/preferences.js) : un bouton devient un interrupteur, un curseur prend ses bornes de la table, un `<div>` devient
 * des choix côte à côte — on voit les trois réponses sans ouvrir de menu, comme sur TrainHub. Rend `montrer()`, qui remet tout à jour.
 */
export function brancherPreferences(voile, prefs) {
    const rafraichir = [];
    for (const e of voile.querySelectorAll('[data-pref]')) {
        const nom = e.dataset.pref, p = PREFERENCES[nom];
        if (e.matches('.interrupteur')) {
            const montrer = () => e.setAttribute('aria-checked', String(prefs.lire(nom)));
            e.addEventListener('click', () => { prefs.ecrire(nom, !prefs.lire(nom)); montrer(); });
            rafraichir.push(montrer);
        } else if (e.matches('input[type="range"]')) {
            e.min = p.min; e.max = p.max; e.step = p.pas;
            const valeur = e.closest('.ligne-curseur').querySelector('.valeur');
            // En pourcentage de l'origine : « 3,2 interlignes » ne dit rien à personne.
            const montrer = () => { e.value = prefs.lire(nom); valeur.textContent = Math.round(prefs.lire(nom) / p.defaut * 100) + ' %'; e.setAttribute('aria-valuetext', valeur.textContent); };
            e.addEventListener('input', () => { prefs.ecrire(nom, Number(e.value)); montrer(); });
            rafraichir.push(montrer);
        } else {
            const g = choixMultiples('', p.choix, () => prefs.lire(nom), (v) => prefs.ecrire(nom, v), 'reglages-choix');
            g.removeAttribute('aria-label'); g.setAttribute('aria-labelledby', e.getAttribute('aria-labelledby')); g.dataset.pref = nom;
            e.replaceWith(g);
            rafraichir.push(g.montrer);
        }
    }
    const montrer = () => rafraichir.forEach((f) => f());
    montrer();
    return { montrer };
}
