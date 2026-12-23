// LE MESSAGE ÉPHÉMÈRE TIENT DANS SON CADRE, ET LE CADRE DANS L'ÉCRAN.
//
// Retour utilisateur, vu d'abord sur HarmoHub : « des fois le texte dépasse de l'encadré, c'est la même chose pour TrainHub et
// TabHub ». Une boîte fixe posée en `left: 50%` SANS largeur ne reçoit que la place à sa droite : la moitié de la fenêtre, quel que
// soit son `max-width`. Sur un téléphone de 390 px, une phrase s'écrasait donc en colonne de 195 px, et un nom de fichier sans espace
// sortait de l'écran des deux côtés. On mesure les deux textes, à trois largeurs, plus un mot court qui doit rester petit.

const { ouvrirApp } = require('./_page');
const { check, exiger, plan, bilan } = require('./_harness')('message éphémère : le texte tient dans son cadre');

const PHRASE = 'Aucun fichier exporté depuis 12 jours — ce travail n\'existe que dans ce navigateur. '
    + 'Pense à enregistrer une copie sur ton disque avant de fermer.';
const SANS_ESPACE = 'Enregistré_dans_le_dossier_TabHub_Etude_en_mi_mineur_version_longue_pour_guitare_2026-12-23_copie.json';

const ECRANS = [
    ['ordinateur 1320', { viewport: { width: 1320, height: 880 } }],
    ['fenêtre 1024', { viewport: { width: 1024, height: 800 } }],
    ['téléphone 390', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }],
];

/** Affiche `texte` par la vraie porte de l'application, puis mesure la boîte et chacune des lignes du texte. */
async function mesurer(page, texte) {
    await page.evaluate(t => window.app.message(t, 60000), texte);
    await page.waitForTimeout(350);     // la transition d'apparition (0,16 s) déplace la boîte
    return page.evaluate(() => {
        const e = document.getElementById('message');
        const r = e.getBoundingClientRect();
        const plage = document.createRange();
        plage.selectNodeContents(e);
        const rects = [...plage.getClientRects()];
        const cs = getComputedStyle(e);
        return {
            visible: e.classList.contains('visible') && r.width > 0,
            gauche: Math.round(r.left), droite: Math.round(r.right), largeur: Math.round(r.width),
            centre: Math.round((r.left + r.right) / 2), fenetre: document.documentElement.clientWidth,
            deborde: e.scrollWidth - e.clientWidth,
            lignes: new Set(rects.map(x => Math.round(x.top))).size,
            // Un texte aligné à gauche fait partir toutes ses lignes du même bord.
            departs: new Set(rects.map(x => Math.round(x.left))).size,
            interligne: parseFloat(cs.lineHeight) / parseFloat(cs.fontSize),
        };
    });
}

(async () => {
    // 3 écrans × (1 exigence + 10 vérifications) + l'absence d'erreur JavaScript.
    plan(34);
    const erreurs = [];
    for (const [nom, options] of ECRANS) {
        const app = await ouvrirApp(options);
        try {
            const long = await mesurer(app.page, PHRASE);
            const plafond = Math.min(480, long.fenetre * 0.92);
            exiger(long.visible, `${nom} : le message s'affiche`);
            check(long.gauche >= 0 && long.droite <= long.fenetre, `${nom} : le cadre est entier à l'écran (${long.gauche} → ${long.droite} sur ${long.fenetre})`);
            check(long.deborde <= 1, `${nom} : la phrase ne dépasse pas du cadre (${long.deborde} px)`);
            check(Math.abs(long.largeur - plafond) <= 2, `${nom} : une longue phrase prend toute la largeur permise (${long.largeur} px pour ${Math.round(plafond)})`);
            check(long.lignes >= 2, `${nom} : elle passe à la ligne (${long.lignes} lignes)`);
            check(Math.abs(long.centre - long.fenetre / 2) <= 2, `${nom} : le cadre est centré (centre à ${long.centre} px sur ${long.fenetre})`);
            check(long.departs > 1, `${nom} : le texte est centré DANS son cadre (${long.departs} bords de départ)`);
            check(long.interligne >= 1.3, `${nom} : l'interligne est aéré (${long.interligne.toFixed(2)})`);

            const bloc = await mesurer(app.page, SANS_ESPACE);
            check(bloc.gauche >= 0 && bloc.droite <= bloc.fenetre, `${nom} : un nom de fichier sans espace reste à l'écran (${bloc.gauche} → ${bloc.droite} sur ${bloc.fenetre})`);
            check(bloc.deborde <= 1, `${nom} : et ne dépasse pas du cadre (${bloc.deborde} px)`);

            const court = await mesurer(app.page, 'Enregistré');
            check(court.lignes === 1 && court.largeur < 220, `${nom} : un mot court garde un petit cadre, sur une ligne (${court.largeur} px)`);
            erreurs.push(...app.erreurs);
        } finally {
            await app.fermer();
        }
    }
    check(erreurs.length === 0, `aucune erreur JavaScript (${erreurs.slice(0, 2).join(' | ') || 'rien'})`);
    bilan();
})().catch(e => { console.error('FATAL', e); process.exit(1); });
