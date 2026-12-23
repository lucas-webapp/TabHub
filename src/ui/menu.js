// UN MENU D'ACTIONS à l'endroit du clic : celui d'une ligne de « Mes morceaux », d'un dossier, d'un onglet. Un seul mécanisme, pour que le
// clavier (flèches, Échap) et la fermeture se comportent partout pareil.

/**
 * @param {HTMLElement} menu le panneau (.menu-contextuel) à remplir
 * @param {(panneau: HTMLElement, ancre: Element|{x:number,y:number}) => void} positionner
 */
export function creerMenu(menu, positionner) {
    let detacher = null;
    function fermer() { if (!detacher) return; detacher(); detacher = null; menu.hidden = true; }
    /** @param {Array} items `{ texte, faire, danger }` ; `null` fait un trait. @param {Function} [surEchap] pour rendre le focus. */
    function ouvrir(ancre, items, surEchap) {
        fermer();
        menu.replaceChildren(...items.map((it) => {
            if (!it) { const hr = document.createElement('hr'); hr.className = 'separateur'; return hr; }
            const b = document.createElement('button');
            b.type = 'button'; b.className = it.danger ? 'menu-danger' : ''; b.textContent = it.texte;
            b.setAttribute('role', 'menuitem');
            b.addEventListener('click', () => { fermer(); it.faire(); });
            return b;
        }));
        menu.hidden = false;
        positionner(menu, ancre);
        const ailleurs = (e) => { if (!menu.contains(e.target)) fermer(); };
        // EN CAPTURE, et on arrête là : sans quoi le même Échap fermerait aussi la fenêtre derrière le menu.
        const touche = (e) => {
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fermer(); surEchap?.(); return; }
            const l = [...menu.querySelectorAll('button')], pas = { ArrowDown: 1, ArrowUp: -1 }[e.key];
            if (pas) { e.preventDefault(); e.stopPropagation(); l[(l.indexOf(document.activeElement) + pas + l.length) % l.length].focus(); }
        };
        document.addEventListener('pointerdown', ailleurs, true);
        document.addEventListener('keydown', touche, true);
        detacher = () => { document.removeEventListener('pointerdown', ailleurs, true); document.removeEventListener('keydown', touche, true); };
        menu.querySelector('button')?.focus({ preventScroll: true });
    }
    return { ouvrir, fermer };
}
