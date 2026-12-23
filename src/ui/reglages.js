// LES ONGLETS DES RÉGLAGES, comme dans TrainHub (demande de l'utilisateur) : une colonne à gauche, une bande au-dessus sur téléphone.
// Chaque `.rubrique` de la fenêtre qui porte `data-onglet` est une page ; ajouter un réglage, c'est le mettre dans la bonne page de
// index.html, il n'y a rien à changer ici.
import { icone } from './icons.js';

const CLE = 'tabhub.ongletReglages';
const ICONES = { Instrument: 'guitare', Son: 'son', Affichage: 'affichage', Nouveau: 'plus', Fichiers: 'dossier', Apparence: 'palette', Avancé: 'curseurs' };

export function brancherOngletsReglages(voile) {
    const barre = voile.querySelector('.reglages-onglets'), corps = voile.querySelector('.reglages-pages');
    const pages = [...corps.querySelectorAll('.rubrique[data-onglet]')], boutons = new Map();
    const montrer = (nom) => {
        // Le dernier onglet regardé se retient ; s'il n'existe plus ici (Apparence sans verre.js), on revient au premier.
        const page = pages.find((p) => p.dataset.onglet === nom && !p.hidden) || pages[0];
        for (const p of pages) {
            const on = p === page, b = boutons.get(p);
            p.classList.toggle('actif', on); b.classList.toggle('actif', on); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
            b.hidden = p.hidden;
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
