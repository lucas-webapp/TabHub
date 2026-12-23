// LOT 1 — ÉCRITURE, seconde partie : chaque bouton, chaque geste de structure, et l'annulation exacte (E5, E6, E7).
const { test, expect, taper, controler, contenu } = require('../_socle/appli');
const { ouvrirMorceau, CORDES } = require('../_socle/corpus');

const sain = async (page, ou, o) => expect(await controler(page, o), ou).toEqual([]);
/** Clique un bouton de la palette, en ouvrant son panneau s'il est replié. Rend faux s'il n'est pas proposé ici. */
async function cliquer(page, id) {
    const b = page.locator(`#barre-outils [data-action="${id}"]`);
    if (await b.evaluate((x) => x.hidden)) return false;
    if (!(await b.isVisible())) {
        const g = await b.evaluate((x) => x.closest('.groupe-outils').dataset.groupe);
        await page.locator(g === 'effet' ? '.btn-effets-bascule' : '.btn-reperes-bascule').click();
    }
    await b.click(); await page.waitForTimeout(80);
    return true;
}
const etat = async (page) => { const { meta, piste, mesures } = await contenu(page); return { meta, piste, mesures }; };
/** Les hauteurs réelles, évènement par évènement, recalculées d'ici (accordage du morceau, capo compris). */
const hauteurs = (page) => page.evaluate(() => { const p = window.app.editeur.partition, c = p.piste.accordage.cordes, k = p.piste.capo || 0;
    return p.mesures.map((m) => m.voix.map((v) => v.evenements.map((e) => e.notes.map((n) => (n.horsManche ? n.hauteurVoulue : (c.length ? c[n.corde] : 0) + n.frette + k)).sort((a, b) => a - b)))); });

test.describe('E5 — chaque bouton, puis Annuler et Rétablir', () => {
    const PLACES = [['melodie', 1, 2, 1], ['rythmes', 0, 1, 0], ['rythmes', 3, 0, 0], ['effets', 0, 2, 2], ['effets', 3, 1, 3], ['deux_voix', 0, 1, 0], ['accords', 0, 0, 2], ['reprises', 1, 0, 1], ['levee', 0, 0, 1]];
    for (const [nom, iM, iE, corde] of PLACES) test(`palette entière sur « ${nom} », mesure ${iM + 1}, n° ${iE + 1} @unique`, async ({ appli: page }) => {
        test.setTimeout(180_000);
        const ids = await page.locator('#barre-outils [data-action]').evaluateAll((l) => l.map((b) => b.dataset.action));
        expect(ids.length).toBeGreaterThan(30);
        const defauts = [];
        for (const id of ids) {
            await ouvrirMorceau(page, nom); await page.evaluate(([m, e, c]) => window.app.editeur.placerCurseur(m, e, c, 0), [iM, iE, corde]);
            const avant = await etat(page);
            if (!(await cliquer(page, id))) continue;
            if (id === 'annotation' || id === 'accord') { await page.locator('#fenetre-dialogue input').fill('Essai 7'); await page.locator('#fenetre-dialogue [data-choix="__ok"]').click(); await page.waitForTimeout(80); }
            if (id === 'aideRythme') { await page.locator('#fenetre-rythme [data-fermer]').first().click(); await page.waitForTimeout(80); }
            const juste = await page.evaluate(() => window.app.editeur.partition.mesures.every((_, i) => window.app.editeur.partition.mesures[i].voix.every((__, v) => Math.abs(window.app.editeur.ecartMesure(i, v)) < 1e-6)));
            const annonce = await page.evaluate(() => document.getElementById('message').textContent.trim());
            if (!juste && !annonce) defauts.push(`${id} : mesure faussée sans un mot`);
            for (const d of await controler(page, { mesuresJustes: false })) defauts.push(`${id} : ${d}`);
            const apres = await etat(page);
            if (JSON.stringify(apres) === JSON.stringify(avant)) continue;
            await page.locator('#btn-annuler').click(); await page.waitForTimeout(60);
            if (JSON.stringify(await etat(page)) !== JSON.stringify(avant)) defauts.push(`${id} : Annuler ne rend pas le morceau d'avant`);
            await page.locator('#btn-retablir').click(); await page.waitForTimeout(60);
            if (JSON.stringify(await etat(page)) !== JSON.stringify(apres)) defauts.push(`${id} : Rétablir ne rend pas le morceau d'après`);
            for (const d of await controler(page, { mesuresJustes: false })) defauts.push(`${id}, après Annuler et Rétablir : ${d}`);
        }
        expect(defauts).toEqual([]);
    });
});

test.describe('E6 — les mesures', () => {
    const notesDe = (page) => page.evaluate(() => window.app.editeur.partition.mesures.map((m) => m.voix[0].evenements.map((e) => e.notes.map((n) => n.corde + '/' + n.frette).join('+') || '_').join(' ')));
    test('ajouter, supprimer @unique', async ({ appli: page }) => {
        await ouvrirMorceau(page, 'melodie'); const avant = await notesDe(page);
        await page.evaluate(() => window.app.editeur.placerCurseur(1, 0, 0, 0)); await taper(page, 'Alt+m');
        const n = await notesDe(page); expect(n.length).toBe(5); expect(n[2]).toMatch(/^[_ ]+$/); expect([n[0], n[1], n[3], n[4]]).toEqual(avant); await sain(page, 'ajoutée');
        await taper(page, 'Alt+Backspace'); expect(await notesDe(page)).toEqual(avant); await sain(page, 'supprimée');
        for (let i = 0; i < 6; i++) await taper(page, 'Alt+Backspace');
        expect((await notesDe(page)).length, 'il reste toujours une mesure').toBe(1); await sain(page, 'presque tout supprimé');
    });
    test('supprimer la première mesure garde signature et tonalité @unique', async ({ appli: page }) => {
        await ouvrirMorceau(page, 'reprises');
        await page.locator('select[aria-label="Signature rythmique"]').selectOption('3/4'); await page.locator('select[aria-label="Tonalité"]').selectOption('2|majeur');
        await page.evaluate(() => window.app.editeur.placerCurseur(0, 0, 0, 0)); await taper(page, 'Alt+Backspace');
        const m = (await contenu(page)).mesures[0]; expect({ s: m.signature, a: m.armure }).toEqual({ s: { battements: 3, unite: 4 }, a: 2 });
    });
    test('copier puis coller remplace, ou insère, sans toucher au reste @unique', async ({ appli: page }) => {
        await ouvrirMorceau(page, 'melodie'); const a = await notesDe(page);
        await page.evaluate(() => window.app.editeur.placerCurseur(1, 0, 0, 0)); await taper(page, 'Control+c', 'Control+ArrowRight', 'Control+v');
        expect(await notesDe(page)).toEqual([a[0], a[1], a[1], a[3]]); await sain(page, 'collée');
        await taper(page, 'Control+z'); expect(await notesDe(page)).toEqual(a);
        await taper(page, 'Control+Home', 'Control+Shift+v'); const n = await notesDe(page); expect(n.length).toBe(5); expect(n.filter((x) => x === a[1]).length).toBe(2);
        expect(n.filter((x, i) => i !== n.indexOf(a[1]))).toEqual(a); await sain(page, 'insérée');
    });
    test('coller une mesure à 6/8 dans du 5/4 ne dérègle pas la suite @unique', async ({ appli: page }) => {
        await ouvrirMorceau(page, 'signatures'); await page.evaluate(() => window.app.editeur.placerCurseur(1, 0, 0, 0)); await taper(page, 'Control+c', 'Control+End', 'Control+Shift+v'); await sain(page, 'signatures mêlées');
    });
    for (const s of ['2/4', '3/4', '5/4', '6/4', '3/8', '6/8', '7/8', '9/8', '12/8', '2/2']) test(`changer pour ${s} au milieu : aucune note perdue, l'écart se voit ou n'existe pas @unique`, async ({ appli: page }) => {
        await ouvrirMorceau(page, 'melodie'); const h = (await hauteurs(page)).flat(3);
        await page.evaluate(() => window.app.editeur.placerCurseur(2, 0, 0, 0)); await page.locator('select[aria-label="Signature rythmique"]').selectOption(s);
        expect((await hauteurs(page)).flat(3)).toEqual(h); await sain(page, 'signature ' + s, { mesuresJustes: false });
        expect((await contenu(page)).mesures[2].signature).toEqual({ battements: +s.split('/')[0], unite: +s.split('/')[1] });
    });
    test('la tonalité ne change aucune hauteur @unique', async ({ appli: page }) => {
        for (const nom of ['melodie', 'piano', 'extremes']) { await ouvrirMorceau(page, nom); const h = await hauteurs(page), sel = page.locator('select[aria-label="Tonalité"]');
            for (const v of await sel.locator('option').evaluateAll((l) => l.map((o) => o.value))) { await sel.selectOption(v); expect(await hauteurs(page), `${nom} en ${v}`).toEqual(h); } await sain(page, nom); }
    });
});

test.describe('E7 — transposer, accorder, capodastre', () => {
    for (const nom of ['melodie', 'accords', 'basse', 'piano', 'extremes', 'piano_extremes', 'deux_voix']) test(`« ${nom} » : +12 puis −12, et −5 puis +5 @unique`, async ({ appli: page }) => {
        await ouvrirMorceau(page, nom); const h = await hauteurs(page), a = (await contenu(page)).mesures.map((m) => m.armure);
        for (const [n, premier, retour] of [[12, 'transposerHaut', 'transposerBas'], [5, 'transposerBas', 'transposerHaut']]) {
            const s = premier === 'transposerHaut' ? 1 : -1;
            for (let i = 0; i < n; i++) await cliquer(page, premier);
            expect(await hauteurs(page), `${s * n} demi-tons`).toEqual(h.map((m) => m.map((v) => v.map((e) => e.map((x) => x + s * n))))); await sain(page, 'transposé');
            const tonique = (x) => (((7 * x) % 12) + 12) % 12;      // la tonalité monte d'autant que les notes
            expect((await contenu(page)).mesures.map((m) => (m.armure === null ? null : tonique(m.armure)))).toEqual(a.map((x) => (x === null ? null : (tonique(x) + s * n + 24) % 12)));
            for (let i = 0; i < n; i++) await cliquer(page, retour);
            expect(await hauteurs(page), 'retour au départ').toEqual(h); expect((await contenu(page)).mesures.map((m) => m.armure), 'tonalité de départ').toEqual(a); await sain(page, 'revenu');
        }
    });
    test('accordages et capodastre : aucune note perdue, la tablature reste @unique', async ({ appli: page }) => {
        for (const nom of ['melodie', 'accords', 'basse']) {
            await ouvrirMorceau(page, nom); const m = (await contenu(page)).mesures;
            await page.locator('#btn-reglages').click(); const sel = page.locator('#champ-accordage'), capo = page.locator('#champ-capo');
            const ids = (await sel.locator('option').evaluateAll((l) => l.map((o) => o.value))).filter((v) => v !== 'personnalise'); expect(ids.length).toBeGreaterThan(2);
            for (const id of ids) { await sel.selectOption(id); expect((await contenu(page)).mesures, id).toEqual(m); }
            await sel.selectOption('standard'); if (!(await capo.isVisible())) await page.locator('#repli-instrument-avance summary').click(); await capo.selectOption('3'); expect((await contenu(page)).mesures).toEqual(m);
            const c = CORDES[nom === 'basse' ? 'basse4' : 'guitare'][m[0].voix[0].evenements[0].notes[0].corde];
            expect(await page.evaluate(() => window.app.editeur.partition.piste.accordage.cordes[window.app.editeur.partition.mesures[0].voix[0].evenements[0].notes[0].corde])).toBe(c);
            await capo.selectOption('0'); await page.locator('#fenetre-reglages .btn-plein[data-fermer]').click(); await sain(page, nom);
        }
    });
});
