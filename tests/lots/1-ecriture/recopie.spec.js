// RECOPIER UNE PARTITION QU'ON A SOUS LES YEUX (25/12). Un utilisateur n'arrivait pas à recopier six mesures de basse : le point d'un silence passait
// aux notes suivantes sans se voir, « Silence » ne faisait rien, un clic au milieu d'un silence ramenait à son début, « 2 » puis « 4 » devenait 24.
// La même partition (corpus « recopie ») est donc réécrite ICI par toutes les façons de s'y prendre, avec les vrais boutons, et comparée au modèle.
const { estTelephone, test, expect, taper, controler } = require('../_socle/appli');
const { MODELE, outil, allume, figure, corde, note } = require('../_socle/recopie');

const mot = (e) => `${e.valeur}${e.point ? '.' : ''}:${e.notes.length ? e.notes.map((n) => (n.ghost ? 'x' : `${n.corde}/${n.frette}`)).join('+') : 'r'}${e.staccato ? '!s' : ''}`;
const ATTENDU = MODELE.map((m) => m.map(mot).join(' '));
/** Les notes seules, avec leur place : ce qui compte quand on écrit dans le désordre (les silences, eux, se découpent tout seuls). */
const places = (mesures) => mesures.map((m) => { let t = 0; const l = []; for (const e of m) { if (e.notes.length) l.push(`${t} ${mot(e)}`); t += e.noires; } return l.join(' | '); });

const lu = (page) => page.evaluate(async () => {
    const D = await import('/src/model/duration.js');
    return window.app.editeur.partition.mesures.map((m) => m.voix[0].evenements.map((e) => ({ valeur: e.duree.valeur, point: !!e.duree.points, noires: D.dureeEnNoires(e.duree), staccato: !!e.staccato, notes: e.notes.map((n) => ({ corde: n.corde, frette: n.frette, ghost: !!n.ghost })) })));
});
const neuf = (page, mesures = 1) => page.evaluate((n) => { const e = window.app.editeur; e.nouveau('basse4'); e.definirTonalite(4, 'majeur'); while (e.partition.mesures.length < n) e.ajouterMesure(); e.placerCurseur(0, 0, 0, 0); }, mesures);
for (const [nom, silence] of [['le bouton Silence', (page) => outil(page, 'silence').click()], ['la touche R', (page) => taper(page, 'r')], ['la flèche', (page) => taper(page, 'ArrowRight')]]) {
    test(`au fil de la lecture, les silences avec ${nom} @unique`, async ({ appli: page }) => {
        await neuf(page);
        for (const m of MODELE) for (const e of m) {
            // À la flèche, on passe un silence DESSINÉ : la figure se choisit donc à chaque fois, même déjà allumée (les gestes de la vidéo du 27/12).
            if (!e.notes.length && nom === 'la flèche') await outil(page, 'duree' + e.valeur).click();
            await figure(page, e);
            if (!e.notes.length) { await silence(page); continue; }
            await corde(page, e.notes[0].corde); await note(page, e.notes[0]);
            if (e.staccato) { await taper(page, 'Alt+s'); expect(await allume(page, 'staccato'), 'le bouton montre l\'effet posé').toBe(true); }
        }
        // Passés à la flèche, les silences se découpent tout seuls : seules les places des notes comptent.
        if (nom === 'la flèche') expect(places((await lu(page)).slice(0, 6))).toEqual(places(MODELE));
        else expect((await lu(page)).slice(0, 6).map((m) => m.map(mot).join(' '))).toEqual(ATTENDU);
        expect(await controler(page)).toEqual([]);
    });
}

/** Un clic à l'instant `t` d'une mesure, sur une corde : au point exact du dessin où cet instant tombe. */
async function cliquer(page, mesure, t, corde) {
    const p = await page.evaluate(async ({ mesure, t, corde }) => {
        const app = window.app, D = await import('/src/model/duration.js'), evts = app.editeur.partition.mesures[mesure].voix[0].evenements;
        let debut = 0, i = 0; while (i < evts.length - 1 && debut + D.dureeEnNoires(evts[i].duree) <= t + 1e-6) debut += D.dureeEnNoires(evts[i++].duree);
        const zone = document.getElementById('zone-partition'), z = zone.getBoundingClientRect(), a = app.page.ancrages.evenements.find((x) => x.mesure === mesure && x.evenement === i && x.voix === 0);
        const dans = (t - debut) / D.dureeEnNoires(evts[i].duree), x = dans > 1e-6 ? a.xDebut + (a.xFin - a.xDebut) * dans : a.x;
        const ou = () => { const b = document.querySelector('#feuille svg').getBoundingClientRect(), k = b.width / app.page.largeur; return { x: b.left + x * k, y: b.top + (a.yTab + corde * app.page.geo.ST) * k }; };
        if (ou().y < z.top + 40 || ou().y > z.bottom - 40) { zone.scrollTop += ou().y - (z.top + z.height / 2); await new Promise((r) => setTimeout(r, 200)); }
        return ou();
    }, { mesure, t, corde });
    await page.mouse.click(p.x, p.y);
}

/** Le clic a manqué de peu (la place est sous le signe du silence, par exemple) : les flèches avancent d'une figure DANS le silence, comme on le ferait. */
async function ajuster(page, mesure, t) {
    const ou = () => page.evaluate(async () => { const D = await import('/src/model/duration.js'), c = window.app.editeur.curseur, v = window.app.editeur.partition.mesures[c.mesure].voix[0].evenements; return { m: c.mesure, t: v.slice(0, c.evenement).reduce((x, e) => x + D.dureeEnNoires(e.duree), 0) + (c.decalage || 0) }; });
    let p = await ou(), n = 0;
    // Huit au plus : dans une mesure VIDE, la pause est dessinée sur le temps 2½, et cliquer dessus écrit au premier temps.
    for (; n < 8 && Math.abs(p.t - t) > 1e-6; n++) { await taper(page, p.t < t ? 'ArrowRight' : 'ArrowLeft'); p = await ou(); }
    expect(p, `mesure ${mesure + 1}, temps ${t} : la place s'atteint d'un clic et de quelques flèches`).toEqual({ m: mesure, t });
}

for (const [ordre, ranger] of [['de droite à gauche', (l) => l.reverse()], ['au hasard', (l) => { let s = 7; return l.map((x) => [s = (s * 16807) % 2147483647, x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]); }]]) {
    for (const avant of [true, false]) test(`à la souris dans les silences, ${ordre}, la figure choisie ${avant ? 'avant' : 'après'} le clic @unique`, async ({ appli: page }) => {
        test.setTimeout(120_000); await neuf(page, 6);
        const l = MODELE.flatMap((m, i) => { let t = 0; return m.map((e) => { const x = { i, t, e }; t += e.noires; return x; }); }).filter((x) => x.e.notes.length);
        for (const { i, t, e } of ranger(l)) {
            if (avant) await figure(page, e);
            const vide = (await lu(page))[i].length === 1; await cliquer(page, i, t, e.notes[0].corde); await figure(page, e);
            // Sur la pause d'une mesure vide, le clic vise le premier temps et la figure y découpe les silences : ils se voient, on clique alors où il faut.
            if (vide && !avant) await cliquer(page, i, t, e.notes[0].corde);
            await ajuster(page, i, t); await note(page, e.notes[0]);
            if (e.staccato) await taper(page, 'Alt+s');
        }
        expect(places((await lu(page)).slice(0, 6))).toEqual(places(MODELE));
        expect(await controler(page)).toEqual([]);
    });
}

test('des croches écrites trop vite, puis chaque figure corrigée : ni note perdue, ni mesure fausse @unique', async ({ appli: page }) => {
    await neuf(page);
    const l = MODELE[3].slice(0, 8), jouees = l.filter((e) => e.notes.length);
    for (const e of l) { if (!e.notes.length) { await taper(page, 'r'); continue; } await corde(page, e.notes[0].corde); await note(page, e.notes[0]); }
    const suite = async () => (await lu(page)).flatMap((m) => m.filter((e) => e.notes.length).map((e) => mot(e).split(':')[1]));
    const avant = await suite(); expect(avant).toEqual(jouees.map((e) => mot({ ...e, staccato: false }).split(':')[1]));
    for (let k = 0; k < avant.length; k++) {
        await page.evaluate((n) => { const e = window.app.editeur; let i = -1; const v = e.partition.mesures[0].voix[0].evenements.findIndex((x) => x.notes.length && ++i === n); e.placerCurseur(0, v, 0, 0); }, k);
        await figure(page, jouees[k]);
    }
    expect(await suite()).toEqual(avant);
    expect((await lu(page))[0].filter((e) => e.notes.length).map((e) => e.valeur)).toEqual(jouees.map((e) => e.valeur));
    expect(await controler(page)).toEqual([]);
});

test('le curseur venu tout seul sur une note déjà écrite : une figure ne la change pas, un effet va à la note qu\'on vient d\'écrire @unique', async ({ appli: page }) => {
    await neuf(page); await outil(page, 'duree8').click(); await taper(page, '5', '7', 'ArrowLeft', 'ArrowLeft', '3');
    await outil(page, 'duree16').click(); await taper(page, 'Alt+s');
    expect((await lu(page))[0].slice(0, 2).map(mot)).toEqual(['8:0/3!s', '8:0/7']);
    expect(await allume(page, 'duree16')).toBe(true);
    await taper(page, '9'); expect((await lu(page))[0].slice(0, 3).map(mot), 'la figure choisie s\'écrit à la frappe').toEqual(['8:0/3!s', '16:0/9', '16:r']);
    // Déplacé par l'utilisateur, en revanche, le curseur désigne la note : la figure la change tout de suite.
    await taper(page, 'ArrowLeft', 'ArrowLeft'); await outil(page, 'duree4').click(); expect(mot((await lu(page))[0][0])).toBe('4:0/3!s');
});

test('cliquer sur le signe d\'un silence vise son début, au bout sa dernière place, et les flèches avancent dedans @unique', async ({ appli: page }) => {
    await neuf(page); await outil(page, 'duree2').click();
    const ici = () => page.evaluate(() => { const c = window.app.editeur.curseur; return [c.mesure, c.evenement, c.decalage || 0]; });
    const en = (part) => page.evaluate((part) => { const a = window.app.page.ancrages.evenements[0], b = document.querySelector('#feuille svg').getBoundingClientRect(), k = b.width / window.app.page.largeur; return { x: b.left + (part === null ? a.x : a.xDebut + (a.xFin - a.xDebut) * part) * k, y: b.top + a.yTab * k }; }, part);
    await page.evaluate(() => { window.app.editeur.dureeCourante = { valeur: 16, points: 0, nolet: null }; });
    let p = await en(null); await page.mouse.click(p.x, p.y); expect(await ici()).toEqual([0, 0, 0]);
    p = await en(0.995); await page.mouse.click(p.x, p.y); expect(await ici(), 'au bout d\'une blanche, on n\'est pas ramené au début').toEqual([0, 0, 1.75]);
    await taper(page, 'ArrowLeft'); expect(await ici()).toEqual([0, 0, 1.5]);
    await taper(page, 'ArrowRight', 'ArrowRight'); expect(await ici(), 'puis on en sort').toEqual([0, 1, 0]);
});

test('« 2 4 2 4 » sur la même corde, à bonne allure, fait quatre notes ; « 22 » d\'un élan fait la case 22 @unique', async ({ appli: page }) => {
    await neuf(page); await outil(page, 'duree16').click(); await page.evaluate(() => document.getElementById('zone-partition').focus());
    for (const c of '2424') { await page.keyboard.press(c); await page.waitForTimeout(340); }
    await page.keyboard.press('2'); await page.keyboard.press('2');
    expect((await lu(page))[0].filter((e) => e.notes.length).map((e) => e.notes[0].frette)).toEqual([2, 4, 2, 4, 22]);
});

test('la palette dit la vérité : ce qu\'elle allume sur un silence est ce qui s\'écrit @unique', async ({ appli: page }) => {
    await neuf(page);
    for (const v of [4, 8, 16]) for (const point of [true, false, true]) {
        await figure(page, { valeur: v, point });
        const montre = { v, point: await allume(page, 'point'), valeur: await allume(page, 'duree' + v) };
        expect(montre).toEqual({ v, point, valeur: true });
        const n = await page.evaluate(() => ({ ...window.app.editeur.curseur })); await taper(page, '5');
        expect(await page.evaluate((c) => { const d = window.app.editeur.partition.mesures[c.mesure].voix[0].evenements[c.evenement].duree; return { valeur: d.valeur, point: !!d.points }; }, n)).toEqual({ valeur: v, point });
    }
});

test('les gestes de la vidéo du 27/12 : de silence en silence à la flèche, figure puis point, effacer et reprendre @unique', async ({ appli: page }) => {
    await neuf(page); await outil(page, 'duree16').click();
    const mesure = async () => (await lu(page))[0].map(mot).join(' '), ici = () => page.evaluate(() => { const c = window.app.editeur.curseur; return [c.mesure, c.evenement, c.decalage || 0]; });
    await taper(page, 'ArrowDown', 'ArrowDown', '4', '4', 'ArrowRight'); expect(await ici(), 'la flèche va au silence dessiné ensuite').toEqual([0, 3, 0]);
    await outil(page, 'duree8').click(); await outil(page, 'point').click(); const pose = await mesure(); await taper(page, 'ArrowRight');
    expect(await ici(), 'puis à celui d\'après').toEqual([0, 4, 0]);
    await taper(page, '5', 'Backspace'); expect(await mesure(), 'effacer la note rend la mesure d\'avant, le demi-soupir pointé compris').toBe(pose);
    await outil(page, 'duree16').click(); await taper(page, '2'); await page.waitForTimeout(320); await taper(page, '4', '4');
    await outil(page, 'duree8').click(); await outil(page, 'duree4').click(); await outil(page, 'point').click(); await taper(page, 'ArrowRight');
    expect(await mesure()).toBe(ATTENDU[0]); expect(await ici()).toEqual([1, 0, 0]); expect(await controler(page)).toEqual([]);
});

test('mesure vide : le repère montre où la note ira, cliquer sur la pause écrit au premier temps, et le cadre est centré sur la corde @unique', async ({ appli: page }) => {
    await neuf(page, 2); await outil(page, 'duree16').click(); await page.evaluate(() => window.app.editeur.placerCurseur(1, 0, 0, 0));
    const lire = () => page.evaluate(() => { const app = window.app, g = app.page.geo, a = app.ancrageCurseur(), m = app.marquesCurseur().filter((r) => r.couleur === 'var(--curseur)'), c = app.editeur.curseur;
        const h = Math.min(...m.map((r) => r.y)), b = Math.max(...m.map((r) => r.y + r.h)), x = (Math.min(...m.map((r) => r.x)) + Math.max(...m.map((r) => r.x + r.w))) / 2;
        const f = document.querySelector('#feuille svg').getBoundingClientRect(), k = f.width / app.page.largeur;
        return { centre: ((h + b) / 2 - (a.yTab + c.corde * g.ST)) / g.ST, repere: x, pause: a.x, S: g.S, ecran: { x: f.left + a.x * k, y: f.top + (a.yTab + 2 * g.ST) * k }, k, ou: [c.evenement, c.decalage || 0, c.corde] }; });
    const vide = await lire(); expect(Math.abs(vide.centre), 'centré sur la corde').toBeLessThan(0.02); expect(vide.pause - vide.repere, 'au début, pas sur la pause').toBeGreaterThan(3 * vide.S);
    for (const ecart of [-1.1, 0, 1.1]) { await page.mouse.click(vide.ecran.x + ecart * vide.S * vide.k, vide.ecran.y); expect((await lire()).ou, `clic à ${ecart} interligne de la pause`).toEqual([0, 0, 2]); }
    const avant = (await lire()).repere; await taper(page, '4'); await taper(page, 'ArrowLeft');
    expect(Math.abs((await lire()).pause - avant), 'la note est tombée là où était le repère').toBeLessThan(vide.S);
});

test('une nouvelle version en ligne se signale, et « Recharger » la charge @unique', async ({ appli: page }) => {
    const revenir = () => page.evaluate(() => window.dispatchEvent(new Event('focus'))), message = page.locator('.message.visible', { hasText: 'nouvelle version' });
    await revenir(); await page.waitForTimeout(400); await expect(message, 'même version : rien').toHaveCount(0);
    await page.reload(); await page.waitForFunction(() => window.app?.page);
    await page.route(/controle=/, async (r) => { const x = await r.fetch(); await r.fulfill({ response: x, body: (await x.text()).replace(/main\.js\?v=\w+/, 'main.js?v=209912312359') }); });
    await revenir(); await expect(message).toBeVisible();
    await page.evaluate(() => { window.__avant = true; }); await message.getByText('Recharger').click();
    await page.waitForFunction(() => window.app?.page && !window.__avant);
});

test('recopier les deux premières mesures au doigt @doigt', async ({ appli: page }) => {
    test.setTimeout(120_000); await neuf(page);
    // Au téléphone, le popover « Durée » reste ouvert au-dessus des chiffres : on choisit la figure et on tape, sans jamais le refermer.
    const tel = await estTelephone(page); if (tel) await page.locator('.tel-outil[data-tiroir="duree"]').tap();
    const outil = (page, id) => page.locator(`${tel ? '#tel-tiroir' : '#barre-outils'} [data-action="${id}"]`), allume = (page, id) => outil(page, id).evaluate((b) => b.classList.contains('actif'));
    const toucher = async (id) => { const b = outil(page, id); await b.evaluate((x) => x.scrollIntoView({ inline: 'center', block: 'nearest' })); await b.tap(); };
    for (const m of MODELE.slice(0, 2)) for (const e of m) {
        if (!(await allume(page, 'duree' + e.valeur))) await toucher('duree' + e.valeur);
        if ((await allume(page, 'point')) !== e.point) await toucher('point');
        if (!e.notes.length) { await toucher('silence'); continue; }
        const n = e.notes[0], ici = await page.evaluate(() => window.app.editeur.curseur.corde);
        for (let k = 0; k < Math.abs(n.corde - ici); k++) await page.locator(n.corde > ici ? '.dpad-bas' : '.dpad-haut').tap();
        await page.locator('#pave-tactile .btn-case').nth(n.frette).tap(); if (n.frette === 2) await page.waitForTimeout(320);
    }
    expect((await lu(page)).slice(0, 2).map((m) => m.map(mot).join(' '))).toEqual(ATTENDU.slice(0, 2).map((x) => x.replaceAll('!s', '')));
    expect(await controler(page)).toEqual([]);
});
