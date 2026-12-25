// RECOPIER LA PARTITION DE RÉFÉRENCE « recopie » avec les vrais boutons et les vraies touches. Sert au lot 1 (est-ce bien écrit ?) et au lot 2 (l'entend-on ?).
const { taper } = require('./appli');
const { MORCEAUX, mesuresDe } = require('./corpus');

const MODELE = mesuresDe(MORCEAUX.recopie).map((v) => v[0]);
const outil = (page, id) => page.locator(`#barre-outils [data-action="${id}"]`);
const allume = (page, id) => outil(page, id).evaluate((b) => b.classList.contains('actif'));
/** Choisir une figure EN REGARDANT LES BOUTONS, comme un utilisateur : c'est ce qu'ils montrent qui décide s'il faut toucher au point. */
async function figure(page, e) {
    if (!(await allume(page, 'duree' + e.valeur))) await outil(page, 'duree' + e.valeur).click();
    if ((await allume(page, 'point')) !== e.point) await outil(page, 'point').click();
}
async function corde(page, c) { const ici = await page.evaluate(() => window.app.editeur.curseur.corde); await taper(page, ...Array(Math.abs(c - ici)).fill(c > ici ? 'ArrowDown' : 'ArrowUp')); }
/** Une case, puis le temps d'une main : deux chiffres collés feraient une case 10 à 24. */
async function note(page, n) { await taper(page, n.ghost ? 'x' : String(n.frette)); if (/^[12]$/.test(n.frette)) await page.waitForTimeout(n.frette === 1 ? 520 : 320); }

/** Tout le morceau, dans l'ordre, depuis la première mesure. */
async function recopier(page) {
    for (const m of MODELE) for (const e of m) {
        await figure(page, e);
        if (!e.notes.length) { await outil(page, 'silence').click(); continue; }
        await corde(page, e.notes[0].corde); await note(page, e.notes[0]);
        if (e.staccato) await taper(page, 'Alt+s');
    }
}

module.exports = { MODELE, outil, allume, figure, corde, note, recopier };
