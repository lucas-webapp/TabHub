// CE QUE TOUS LES LOTS PARTAGENT : ouvrir l'application, refuser toute erreur silencieuse, et `controler`, la vérification de fond
// rejouée après chaque geste. Un test importe `test` et `expect` d'ici, jamais de Playwright directement.
const { test: base, expect } = require('playwright/test');
const fs = require('fs');
const path = require('path');

const EXTERNES = /gstatic\.com|googleapis\.com|firebaseapp|firebaseio|tonejs\.github\.io/;

const test = base.extend({
    /** Les erreurs JavaScript de la page. Vérifiées toutes seules à la fin de CHAQUE test ; un test qui en attend une vide la liste. */
    erreurs: [async ({ context }, use) => {
        const erreurs = [];
        // Rien ne sort de la machine : ni Firebase, ni les polices, ni le piano (servi par le lot « son » quand il en a besoin).
        await context.route(EXTERNES, (r) => r.abort());
        context.on('page', (p) => {
            p.on('pageerror', (e) => erreurs.push('exception : ' + e.message));
            p.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|ERR_BLOCKED/.test(m.text())) erreurs.push('console : ' + m.text()); });
        });
        await use(erreurs);
        expect(erreurs, 'aucune erreur JavaScript pendant le test').toEqual([]);
    }, { auto: true }],

    /** L'application ouverte et prête, sur un morceau vide. */
    appli: async ({ page, erreurs }, use) => { await ouvrir(page); await use(page); },
});

async function ouvrir(page) {
    await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
    await prete(page);
}
async function prete(page) {
    await page.waitForFunction(() => window.app && window.app.page, null, { timeout: 20_000 });
    await page.waitForTimeout(200);
}

/** Le faux nuage des bancs (tests/_firebase_factice.js), à poser AVANT d'ouvrir l'application. */
async function avecNuage(page, docs = {}) {
    await page.addInitScript({ content: fs.readFileSync(path.join(__dirname, '../../_firebase_factice.js'), 'utf8') });
    await page.addInitScript((docs) => {
        window.__backend = window.FirebaseFactice.creerBackend();
        Object.assign(window.__backend.docs, docs);
        window.firebase = window.FirebaseFactice.creerFirebase(window.__backend, { uid: 'u1', nom: 'Testeur' });
    }, docs);
}

/** Comme `taper`, mais en laissant passer la demi-seconde après un 1 ou un 2 suivi d'un chiffre : enchaînés, ils feraient une case 10 à 24. */
async function taperPose(page, ...touches) {
    const l = touches.flat();
    for (let i = 0; i < l.length; i++) {
        await taper(page, l[i]);
        if (/^[12]$/.test(l[i]) && /^\d$/.test(l[i + 1] ?? '')) await page.waitForTimeout(520);
    }
}

/** Des touches de clavier dans la partition. Le focus est donné par programme : un clic déplacerait le curseur. */
async function taper(page, ...touches) {
    await page.evaluate(() => document.getElementById('zone-partition').focus());
    for (const t of touches.flat()) await page.keyboard.press(t);
    await page.waitForTimeout(60);
}

/** Le contenu musical seul, sans identifiants ni dates : deux états égaux ici sont le même morceau. */
function contenu(page) {
    return page.evaluate(() => {
        const net = (v) => (Array.isArray(v) ? v.map(net) : v && typeof v === 'object'
            ? Object.fromEntries(Object.entries(v).filter(([k]) => !['id', 'creeLe', 'modifieLe'].includes(k)).map(([k, x]) => [k, net(x)])) : v);
        return net(JSON.parse(JSON.stringify(window.app.editeur.partition)));
    });
}

/** Les cases écrites, voix par voix : « 5 » note, « _ » silence, « 0/3+1/3 » accord — pour des attentes lisibles. */
function cases(page, iMesure = 0, iVoix = 0) {
    return page.evaluate(([m, v]) => window.app.editeur.partition.mesures[m].voix[v].evenements.map((e) =>
        (e.silence || !e.notes.length ? '_' : e.notes.map((n) => `${n.corde}/${n.frette}`).sort().join('+'))), [iMesure, iVoix]);
}

/**
 * LE CONTRÔLE DE FOND : la liste des incohérences de l'état courant (vide = sain). Il compare trois choses qui doivent toujours dire
 * pareil — le morceau, la page calculée, et ce qui est réellement dessiné — et vérifie que le morceau est lui-même possible.
 */
function controler(page, { mesuresJustes = true } = {}) {
    return page.evaluate(async ({ mesuresJustes }) => {
        const M = await import('/src/model/score.js');
        const D = await import('/src/model/duration.js');
        const app = window.app, ed = app.editeur, p = ed.partition, d = [];
        const max = p.piste.instrument === 'piano' ? 127 : 24;
        const ids = new Set(); let doubles = 0;
        if (!p.mesures.length) d.push('le morceau n\'a plus aucune mesure');
        p.mesures.forEach((m, iM) => m.voix.forEach((v, iV) => {
            const ou = `mesure ${iM + 1}, voix ${iV + 1}`;
            if (!v.evenements.length) d.push(`${ou} : voix vide, sans même un silence`);
            let total = 0;
            v.evenements.forEach((e, iE) => {
                const noires = D.dureeEnNoires(e.duree);
                if (!(noires > 0) || !Number.isFinite(noires)) d.push(`${ou}, n° ${iE + 1} : durée impossible ${JSON.stringify(e.duree)}`);
                total += noires;
                if (e.silence && e.notes.length) d.push(`${ou}, n° ${iE + 1} : un silence qui porte des notes`);
                if (ids.has(e.id)) doubles++;
                ids.add(e.id);
                const vues = new Set();
                for (const n of e.notes) {
                    if (!Number.isInteger(n.frette) || n.frette < 0 || n.frette > max) d.push(`${ou} : case impossible ${n.frette}`);
                    const cle = p.piste.instrument === 'piano' ? n.frette : n.corde;
                    if (vues.has(cle)) d.push(`${ou}, n° ${iE + 1} : deux notes sur la même corde`);
                    vues.add(cle);
                    if (p.piste.instrument !== 'piano' && !(n.corde >= 0 && n.corde < M.nbCordes(p))) d.push(`${ou} : corde impossible ${n.corde}`);
                }
            });
            const capacite = M.capaciteMesure(p, iM);
            if (mesuresJustes && Math.abs(total - capacite) > 1e-6) d.push(`${ou} : ${+total.toFixed(4)} temps écrits pour ${capacite}`);
        }));
        if (doubles) d.push(`${doubles} évènement(s) portent l'identifiant d'un autre`);
        const c = ed.curseur, voix = p.mesures[c.mesure]?.voix[c.voix];
        if (!voix || !voix.evenements[c.evenement]) d.push(`curseur hors du morceau ${JSON.stringify(c)}`);

        // La page dessinée : celle qu'on obtiendrait en repartant de zéro ? (Sinon l'écran montre un état périmé.)
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const vus = app.page.ancrages.evenements.length;
        const reels = p.mesures.reduce((n, m) => n + m.voix.reduce((k, v) => k + v.evenements.length, 0), 0);
        if (vus !== reels) d.push(`l'écran a placé ${vus} évènements, le morceau en a ${reels}`);
        const mauvais = app.page.primitives.filter((q) => Object.values(q).some((x) => typeof x === 'number' && !Number.isFinite(x)));
        if (mauvais.length) d.push(`${mauvais.length} dessin(s) à une position impossible (${JSON.stringify(mauvais[0]).slice(0, 90)})`);
        const svg = document.querySelector('#feuille svg');
        if (!svg) d.push('la partition n\'est plus dessinée');
        else if (/NaN|undefined|Infinity/.test(svg.outerHTML)) d.push('le dessin contient NaN, undefined ou Infinity');
        return d.slice(0, 8);
    }, { mesuresJustes });
}

/** Le rectangle à l'écran d'un évènement (coordonnées de la fenêtre), pour cliquer là où l'utilisateur cliquerait. */
function lieu(page, mesure, evenement, corde = 0, voix = 0) {
    return page.evaluate(async ({ mesure, evenement, corde, voix }) => {
        const app = window.app;
        const a = app.page.ancrages.evenements.find((x) => x.mesure === mesure && x.evenement === evenement && x.voix === voix);
        const mettre = () => { const svg = document.querySelector('#feuille svg'), b = svg.getBoundingClientRect(), k = b.width / app.page.largeur;
            return { x: b.left + a.x * k, y: b.top + ((a.yTab ?? a.yPortee) + corde * app.page.geo.ST) * k, yPortee: b.top + a.yPortee * k }; };
        const zone = document.getElementById('zone-partition'), z = zone.getBoundingClientRect(), l = mettre();
        if (l.y < z.top + 20 || l.y > z.bottom - 20) { zone.scrollTop += l.y - (z.top + z.height / 2); await new Promise((r) => setTimeout(r, 150)); }
        if (l.x < z.left + 5 || l.x > z.right - 5) { zone.scrollLeft += l.x - (z.left + z.width / 2); await new Promise((r) => setTimeout(r, 150)); }
        return mettre();
    }, { mesure, evenement, corde, voix });
}

/** Choisit une signature comme on le fait : le bouton, la grille (puis le découpage), ou le champ « Autre », et OK. */
async function choisirSignature(page, { battements, unite, groupes }) {
    await (await commande(page, 'signature')).click(); const p = page.locator('#panneau-signature'), b = p.locator(`.panneau-signatures [data-valeur="${battements}/${unite}"]`);
    if (await b.count()) { await b.click(); const g = groupes && p.locator(`.panneau-decoupages [data-valeur="${groupes.join('+')}"]`); if (g) await g.click(); }
    else { await p.locator('input').fill(`${groupes ? groupes.join('+') : battements}/${unite}`); await p.locator('input').press('Enter'); }
    await p.locator('.panneau-ok').click(); await page.waitForTimeout(60);
}

/** Choisit une tonalité dans son panneau (« armure|mode »), et le laisse ouvert ou le ferme. */
async function choisirTonalite(page, valeur, { fermer = true } = {}) {
    if (!(await page.locator('#panneau-tonalite').isVisible())) await (await commande(page, 'tonalite')).click();
    await page.locator(`#panneau-tonalite [data-valeur="${valeur}"]`).click();
    if (fermer) await page.keyboard.press('Escape'); await page.waitForTimeout(60);
}

/**
 * LA MÊME COMMANDE, OÙ QU'ELLE SOIT : un bouton de la palette, ou une case d'un popover au téléphone (src/ui/telephone.js). Un test dit ce qu'il veut
 * faire, pas où c'est rangé ; ses vérifications restent les mêmes sur les cinq écrans.
 */
const OU = {
    signature: ['morceau', '#btn-signature'], tonalite: ['morceau', '#btn-tonalite'], aideRythme: ['duree', '#barre-outils [data-action="aideRythme"]'],
    annotation: ['reperes', '#barre-outils [data-action="annotation"]'], accord: ['reperes', '#barre-outils [data-action="accord"]'],
};
const estTelephone = (page) => page.evaluate(() => document.body.classList.contains('telephone'));
async function commande(page, nom) {
    const [tiroir, ailleurs] = OU[nom]; if (!(await estTelephone(page))) return page.locator(ailleurs);
    if (!(await page.locator(`#tel-tiroir[data-tiroir="${tiroir}"]`).isVisible())) await page.locator(`.tel-outil[data-tiroir="${tiroir}"]`).click();
    return page.locator(`#tel-tiroir [data-action="${nom}"]`);
}
/** Ce que la commande affiche de l'état du morceau (« 7/8 », « Cm »). */
const affiche = async (page, nom) => { const b = await commande(page, nom); return (await estTelephone(page)) ? b.locator('.tel-valeur') : b; };

module.exports = { commande, affiche, estTelephone, choisirTonalite, choisirSignature, test, expect, ouvrir, prete, avecNuage, taper, taperPose, contenu, cases, controler, lieu };
