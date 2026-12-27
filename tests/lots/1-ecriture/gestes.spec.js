// LOT 1 — ÉCRITURE, seconde partie : chaque bouton, chaque geste de structure, et l'annulation exacte (E5, E6, E7).
const { test, expect, taper, controler, contenu, choisirSignature, choisirTonalite } = require('../_socle/appli');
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
            if (id === 'annotation' || id === 'accord') { await page.locator('.panneau input').fill('Essai 7'); await page.locator('.panneau-valider').click(); await page.waitForTimeout(80); }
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
        await choisirSignature(page, { battements: 3, unite: 4 }); await choisirTonalite(page, '2|majeur');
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
        await page.evaluate(() => window.app.editeur.placerCurseur(2, 0, 0, 0)); await choisirSignature(page, { battements: +s.split('/')[0], unite: +s.split('/')[1] });
        expect((await hauteurs(page)).flat(3)).toEqual(h); await sain(page, 'signature ' + s, { mesuresJustes: false });
        expect((await contenu(page)).mesures[2].signature).toEqual({ battements: +s.split('/')[0], unite: +s.split('/')[1] });
    });
    test('la tonalité ne change aucune hauteur @unique', async ({ appli: page }) => {
        for (const nom of ['melodie', 'piano', 'extremes']) { await ouvrirMorceau(page, nom); const h = await hauteurs(page); await page.locator('#btn-tonalite').click();
            const toutes = await page.locator('#panneau-tonalite [data-valeur]').evaluateAll((l) => l.map((b) => b.dataset.valeur)); expect(new Set(toutes).size).toBe(30);
            for (const v of toutes) { await choisirTonalite(page, v, { fermer: false }); expect(await hauteurs(page), `${nom} en ${v}`).toEqual(h); expect(await page.evaluate(() => { const m = window.app.editeur.partition.mesures[0]; return `${m.armure}|${m.mode}`; })).toBe(v); } await page.keyboard.press('Escape'); await sain(page, nom); }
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

test.describe('E8 — les effets de manche', () => {
    const effets = (page) => page.evaluate(() => { const e = window.app.editeur.evenementCourant(), n = window.app.editeur.noteCourante(); return [n?.vibrato && 'vibrato', n?.harmonique && 'harmonique', n?.tapping && 'tapping', e.laisserSonner && 'laisserSonner', e.arpege && 'arpege ' + e.arpege].filter(Boolean).join(' '); });
    test('une touche pose, la même retire, et rien ne reste dans le fichier @unique', async ({ appli: page }) => {
        await ouvrirMorceau(page, 'accords'); await page.evaluate(() => window.app.editeur.placerCurseur(0, 0, 5, 0)); const avant = await etat(page);
        for (const [touche, nom] of [['v', 'vibrato'], ['o', 'harmonique'], ['k', 'tapping'], ['l', 'laisserSonner']]) { await taper(page, touche); expect(await effets(page)).toBe(nom); await sain(page, nom); await taper(page, touche); expect(await etat(page), `${nom} retiré : le même morceau qu'avant`).toEqual(avant); }
        await taper(page, 'e'); expect(await effets(page)).toBe('arpege haut'); await taper(page, 'e'); expect(await effets(page)).toBe('arpege bas'); await taper(page, 'e'); expect(await etat(page)).toEqual(avant);
    });
    test('sur une sélection : toutes les notes, accords compris, d\'un seul geste @unique', async ({ appli: page }) => {
        await ouvrirMorceau(page, 'accords'); const avant = await etat(page), vibrees = () => page.evaluate(() => window.app.editeur.partition.mesures[0].voix[0].evenements.map((e) => e.notes.filter((n) => n.vibrato).length));
        await page.evaluate(() => { const a = window.app; a.editeur.partition.mesures[0].voix[0].evenements[0].notes[1].vibrato = true; a.selectionNotes.clear(); a.editeur.partition.mesures[0].voix[0].evenements.forEach((e, i) => e.notes.forEach((n) => a.selectionNotes.add(`0:0:${i}:${n.corde}`))); a.dessiner(); });
        await taper(page, 'v'); expect(await vibrees(), 'un mélange s\'allume en entier').toEqual([6, 5]); await sain(page, 'allumé');
        await taper(page, 'v'); expect(await vibrees()).toEqual([0, 0]); expect(await etat(page)).toEqual(avant);
    });
    test('refus dits, et pas d\'effet de manche au piano @unique', async ({ appli: page }) => {
        const dit = () => page.evaluate(() => document.getElementById('message').textContent); await taper(page, 'v'); expect(await dit()).toMatch(/mets d'abord le curseur/i); await ouvrirMorceau(page, 'melodie'); await taper(page, 'e'); expect(await dit()).toMatch(/au moins deux notes/i);
        await ouvrirMorceau(page, 'piano'); await page.locator('.btn-effets-bascule').click();
        for (const id of ['vibrato', 'harmonique', 'tapping']) await expect(page.locator(`#barre-outils [data-action="${id}"]`)).toBeHidden(); for (const id of ['laisserSonner', 'arpege']) await expect(page.locator(`#barre-outils [data-action="${id}"]`)).toBeVisible();
    });
});

test.describe('E9 — les accords au piano', () => {
    const accord = (page) => page.evaluate(() => { const e = window.app.editeur.evenementCourant(); return e.notes.map((n) => n.frette).sort((a, b) => a - b).join(' ') || '_'; });
    const surAccord = async (page) => { await ouvrirMorceau(page, 'piano'); await page.evaluate(() => window.app.editeur.placerCurseur(1, 4, 0, 0)); };
    test('Suppr efface la note visée, ↑ ↓ la choisissent, le reste de l\'accord ne bouge pas @unique', async ({ appli: page }) => {
        await surAccord(page); const avant = await etat(page); expect(await accord(page)).toBe('72 76 79');
        await taper(page, 'Delete'); expect(await accord(page), 'sans choix, la plus aiguë').toBe('72 76'); await sain(page, 'une note effacée'); await taper(page, 'Control+z'); expect(await etat(page)).toEqual(avant);
        await page.evaluate(() => window.app.editeur.placerCurseur(1, 4, 0, 0)); await taper(page, 'ArrowDown'); await taper(page, 'Delete'); expect(await accord(page), 'celle du milieu').toBe('72 79');
        await taper(page, 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Control+ArrowUp'); expect(await accord(page), 'case +1 : la seule note visée monte').toBe('73 79');
        await taper(page, 'Backspace', 'Backspace'); expect(await accord(page)).toBe('_'); await sain(page, 'accord vidé note à note');
    });
    test('le curseur montre la note visée, à sa hauteur @unique', async ({ appli: page }) => {
        await surAccord(page); const marque = () => page.evaluate(() => { const a = window.app, m = a.marquesCurseur(), t = a.ancrageCurseur().tetes; return { n: m.length, note: t.find((x) => Math.abs(x.y - (m[1].y + m[1].h / 2)) < 1).frette }; });
        expect(await marque()).toEqual({ n: 3, note: 79 }); await taper(page, 'ArrowDown'); expect((await marque()).note).toBe(76); await taper(page, 'ArrowLeft'); expect(await page.evaluate(() => window.app.marquesCurseur().length), 'note seule : pas de marque en plus').toBe(1);
    });
    test('clic droit sur une note de l\'accord : la supprimer, ou l\'accord entier @unique', async ({ appli: page }) => {
        const ouvrir = () => page.evaluate(() => { const a = window.app, e = a.page.ancrages.evenements.find((x) => x.mesure === 1 && x.voix === 0 && x.evenement === 4), b = document.querySelector('#feuille svg').getBoundingClientRect(), k = b.width / a.page.largeur; a.ouvrirMenuContextuel({ preventDefault() {}, clientX: b.left + e.x * k, clientY: b.top + e.tetes.find((t) => t.frette === 76).y * k }); });
        await surAccord(page); await ouvrir(); await page.locator('#menu-contextuel button', { hasText: /^Supprimer [A-G]/ }).click(); expect(await accord(page)).toBe('72 79');
        await surAccord(page); await ouvrir(); await page.locator('#menu-contextuel button', { hasText: 'Supprimer l\'accord entier' }).click(); expect(await page.evaluate(() => window.app.editeur.partition.mesures[1].voix[0].evenements.flatMap((e) => e.notes).length)).toBe(4); await sain(page, 'accord entier');
    });
    test('un accord tenu : chaque note sa liaison, une seule attaque chacune, et le lasso choisit des notes @unique', async ({ appli: page }) => {
        const r = await page.evaluate(async () => {
            const M = await import('/src/model/score.js'), X = await import('/src/io/musicxml.js'), I = await import('/src/io/midi.js'), ed = window.app.editeur; ed.nouveau('piano');
            const acc = (lien) => M.creerEvenement({ valeur: 1 }, [60, 64, 67].map((h) => M.creerNote(0, h, { lien })));
            ed.partition.mesures[0].voix[0].evenements = [acc('tie')]; ed.partition.mesures[1].voix[0].evenements = [acc(null)]; ed.prevenir('document');
            await window.app.lecteur.demarrer(); window.app.lecteur.programmer(ed.partition); const xml = X.genererMusicXML(ed.partition);
            return { liens: ed.partition.mesures[0].voix[0].evenements[0].notes.map((n) => n.lien), sons: window.app.lecteur._evenements.map((e) => [e.debut, e.duree]), arcs: window.app.page.primitives.filter((p) => p.t === 'courbe').length,
                debuts: (xml.match(/<tie type="start"/g) || []).length, fins: (xml.match(/<tie type="stop"/g) || []).length, midi: [...I.genererMidi?.(ed.partition) || []].filter((o) => o === 0x90).length };
        });
        expect(r.liens).toEqual(['tie', 'tie', 'tie']); expect(r.sons).toEqual([[0, 8], [0, 8], [0, 8]]); expect(r.arcs, 'un arc par note').toBeGreaterThanOrEqual(3); expect([r.debuts, r.fins]).toEqual([3, 3]);
        const b = await page.evaluate(() => { const a = window.app, e = a.page.ancrages.evenements[0], z = document.querySelector('#feuille svg').getBoundingClientRect(), k = z.width / a.page.largeur, y = (h) => z.top + e.tetes.find((t) => t.frette === h).y * k, x = z.left + e.x * k; return { x, haut: y(67), milieu: y(64) }; });
        await page.mouse.move(b.x - 9, b.haut - 14); await page.mouse.down(); await page.mouse.move(b.x + 9, (b.haut + b.milieu) / 2 + (b.milieu - b.haut) / 1.5, { steps: 6 }); await page.mouse.up();
        expect(await page.evaluate(() => window.app.selectionNotes.size)).toBe(2); await taper(page, 'Delete'); expect(await page.evaluate(() => window.app.editeur.partition.mesures[0].voix[0].evenements[0].notes.map((n) => n.frette))).toEqual([60]); await sain(page, 'lasso au piano');
    });
});

test('le lasso ne surligne aucun texte de l\'application, et les champs restent sélectionnables @unique', async ({ appli: page }) => {
    await page.evaluate(() => { const e = window.app.editeur; e.nouveau('guitare6'); e.placerCurseur(0, 0, 0, 0); }); await taper(page, '5'); await page.waitForTimeout(320); await taper(page, '7');
    const b = await page.locator('#zone-partition').boundingBox(), feuille = await page.locator('#feuille svg').boundingBox(), surligne = () => page.evaluate(() => String(getSelection()).trim());
    const L = page.viewportSize().width, H = page.viewportSize().height;
    // Départ dans la partition, au-dessus de la première portée ; arrivée dans chaque coin, au-delà des barres.
    for (const [nom, x, y] of [['en bas à droite', L - 5, H - 5], ['en haut à gauche', 5, 5], ['dans la partition', feuille.x + feuille.width * 0.9, b.y + b.height * 0.8]]) {
        await page.mouse.move(feuille.x + feuille.width / 2, b.y + 30); await page.mouse.down();
        await page.mouse.move((feuille.x + x) / 2, (b.y + y) / 2, { steps: 5 }); await page.mouse.move(x, y, { steps: 8 });
        expect(await page.locator('.lasso-selection').count(), 'c\'est bien un lasso').toBe(1);
        expect(await surligne(), `glisser ${nom}`).toBe(''); await page.mouse.up(); expect(await surligne(), `relâché ${nom}`).toBe('');
    }
    const bloques = await page.evaluate(() => [...document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]):not([type=color]), textarea')]
        .filter((c) => getComputedStyle(c).userSelect === 'none').map((c) => c.id || c.className));
    expect(bloques, 'champs où l\'on ne pourrait plus sélectionner son texte').toEqual([]);
});
