// LOT 6 — L'INTERFACE DU TÉLÉPHONE, poussée à bout (src/ui/telephone.js ; ses règles une à une : tests/telephone_test.js).
// Des doigts au hasard, tous les écrans, toutes les cases de tous les popovers, et un vrai morceau écrit sans clavier.
// Taille et tactile d'un Android et d'un iPhone, moteur Chromium : ce n'est PAS Safari.
const { test, expect, cases, controler, lieu, prete, contenu } = require('../_socle/appli');
const { ouvrirMorceau } = require('../_socle/corpus');
test.beforeEach(({}, info) => { test.skip(info.project.name === 'tablette', 'la tablette garde la palette'); });

const OUTILS = ['duree', 'effets', 'mesure', 'reperes', 'morceau'];
const ouvrirOutil = async (page, cle) => { const b = page.locator(`.tel-outil[data-tiroir="${cle}"]`); if (!/ouvert/.test(await b.getAttribute('class'))) await b.tap(); await expect(page.locator(`#tel-tiroir[data-tiroir="${cle}"]`)).toBeVisible(); };
const agir = async (page, cle, id) => { await ouvrirOutil(page, cle); await page.locator(`#tel-tiroir [data-action="${id}"]`).tap(); };
const taperCase = (page, n) => page.locator('#pave-tactile .btn-chiffre').nth(n).tap();
const fleche = (page, f) => page.locator(`.dpad-${f}`).tap();
/** Tout refermer : panneaux, menus, fenêtres. Le robot ne doit pas finir enfermé, et le test non plus. */
const refermer = (page) => page.evaluate(() => { document.querySelectorAll('.panneau-ok').forEach((b) => b.closest('.panneau') && b.click()); document.querySelectorAll('.voile:not([hidden]) [data-fermer]').forEach((b) => b.checkVisibility() && b.click()); window.app.fermerMenuContextuel?.(); });
/** Sur une note suivie d'une autre sur la même corde : c'est là que hammer-on, slide et liaison ont un sens. */
const surUneNote = (page) => page.evaluate(() => { const ed = window.app.editeur; for (let m = 1; m < ed.partition.mesures.length; m++) { const es = ed.partition.mesures[m].voix[0].evenements; for (let i = 0; i + 1 < es.length; i++) for (const n of es[i].notes) if (es[i + 1].notes.some((x) => x.corde === n.corde)) return ed.placerCurseur(m, i, n.corde, 0); } throw new Error('pas deux notes de suite sur une corde'); });
/** Un hasard REJOUABLE : un robot rouge doit pouvoir être relancé à l'identique. */
const hasard = (graine) => () => { graine = (graine * 1664525 + 1013904223) % 4294967296; return graine / 4294967296; };
const toutAnnuler = async (page) => { for (let i = 0; i < 600 && await page.evaluate(() => window.app.editeur.passe.length); i++) await page.evaluate(() => document.getElementById('btn-annuler').click()); };

for (const nom of ['melodie', 'basse', 'deux_voix', 'piano']) test(`TEL — cent touchers au hasard sur la partition de « ${nom} » n'y écrivent rien @doigt`, async ({ appli: page }) => {
    await ouvrirMorceau(page, nom); const avant = await contenu(page), z = await page.locator('#zone-partition').boundingBox(), h = hasard(7);
    for (let i = 0; i < 100; i++) { await page.touchscreen.tap(z.x + 3 + h() * (z.width - 6), z.y + 3 + h() * (z.height - 6)); if (i % 20 === 19) { await refermer(page); await page.evaluate((y) => { const c = document.getElementById('zone-partition'); c.scrollTop = y * c.scrollHeight; }, h()); } }
    await refermer(page); expect(await contenu(page)).toEqual(avant);
});

for (const nom of ['rythmes', 'piano']) test(`TEL — en « Lire », deux cents touchers PARTOUT ne changent pas une note de « ${nom} » @doigt`, async ({ appli: page }) => {
    await ouvrirMorceau(page, nom); await page.locator('[data-mode="lire"]').tap(); const notes = async () => (await contenu(page)).mesures, avant = await notes(), v = page.viewportSize(), h = hasard(11);
    const haut = await page.evaluate(() => document.getElementById('zone-partition').getBoundingClientRect().top);
    for (let i = 0; i < 200; i++) {
        // Sous la barre du haut (Fichiers ouvre un autre morceau : c'est son métier) et hors du bouton « Écrire ».
        const x = h() * v.width, y = haut + 2 + h() * (v.height - haut - 4); // Le navigateur RAMÈNE un toucher voisin sur le bouton le plus proche : la zone écartée dépasse donc le bouton de 16 px.
        if (await page.evaluate(([x, y]) => { const r = document.querySelector('[data-mode="ecrire"]').getBoundingClientRect(), t = document.elementFromPoint(x, y); return (x > r.left - 16 && x < r.right + 16 && y > r.top - 16) || /Écrire ici|Tous les réglages/.test(t?.closest('button')?.textContent || ''); }, [x, y])) continue;
        await page.touchscreen.tap(x, y); if (i % 10 === 9) await refermer(page);
    }
    await refermer(page); await page.evaluate(() => window.app.lecteur.arreter?.()); expect(await notes()).toEqual(avant); await expect(page.locator('#telephone')).toBeHidden();
});

for (const [nom, graine, couche] of [['melodie', 3], ['accords', 5], ['deux_voix', 8], ['piano', 13], ['effets', 21, true], ['piano', 34, true]]) test(`TEL — un robot appuie sur tous les outils de « ${nom} »${couche ? ', téléphone couché' : ''} : le morceau reste sain, et tout s'annule @doigt`, async ({ appli: page }) => {
    test.setTimeout(120_000); if (couche) { const v = page.viewportSize(); await page.setViewportSize({ width: Math.max(v.height, 740), height: Math.min(v.width, 400) }); } await ouvrirMorceau(page, nom); await page.evaluate(() => { window.app.editeur.passe.length = 0; }); const avant = await contenu(page), h = hasard(graine), suite = [];
    for (let i = 0; i < 140; i++) {
        const cible = await page.evaluate((r) => { const l = [...document.querySelectorAll('#telephone button, #pave-tactile button, #dpad-flottant button, .panneau button:not(.panneau-ok), #menu-contextuel button')].filter((b) => { if (!b.checkVisibility()) return false; const q = b.getBoundingClientRect(), e = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2); return e && b.contains(e); }); const b = l[Math.floor(r * l.length)]; if (!b) return null; const q = b.getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2, nom: b.dataset.action || b.dataset.pave || b.dataset.tiroir || b.textContent.trim() }; }, h());
        if (!cible) { await refermer(page); continue; } suite.push(cible.nom); await page.touchscreen.tap(cible.x, cible.y);
        if (i % 7 === 6) { await refermer(page); expect(await controler(page, { mesuresJustes: false }), `après ${suite.slice(-8).join(' → ')}`).toEqual([]); }
    }
    await refermer(page); await page.evaluate(() => window.app.lecteur.arreter?.()); const passe = await page.evaluate(() => window.app.editeur.passe.length); expect(passe, 'le robot a vraiment travaillé').toBeGreaterThan(15);
    await toutAnnuler(page); expect(await contenu(page), `défait depuis ${suite.join(' → ')}`).toEqual(avant);
});

test('TEL — toucher deux fois de suite un outil, « OK » ou « Annuler » n\'atteint rien derrière @doigt', async ({ appli: page }) => {
    await ouvrirMorceau(page, 'melodie'); const avant = await contenu(page);
    for (const cle of OUTILS) for (const quoi of [`.tel-outil[data-tiroir="${cle}"]`, '#tel-tiroir .panneau-ok']) {
        if (quoi.startsWith('#')) await ouvrirOutil(page, cle); const b = await page.locator(quoi).boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
        await page.touchscreen.tap(x, y); await page.touchscreen.tap(x, y); await page.touchscreen.tap(x, y); expect(await contenu(page), `${cle}, ${quoi}`).toEqual(avant); await page.evaluate(() => window.app.telephone.fermer()); await refermer(page);
    }
});

test('TEL — chaque case de chaque popover fait quelque chose, le montre, et se défait @doigt', async ({ appli: page }) => {
    test.setTimeout(120_000); const muettes = [], indefaites = []; let n = 0;
    for (const cle of OUTILS) {
        await ouvrirMorceau(page, 'melodie'); await page.evaluate(() => { window.app.editeur.passe.length = 0; }); await surUneNote(page); await ouvrirOutil(page, cle);
        for (const id of await page.evaluate(() => [...document.querySelectorAll('#tel-tiroir [data-action]')].filter((b) => !b.hidden && b.checkVisibility()).map((b) => b.dataset.action))) {
            n++; await surUneNote(page); await page.evaluate(() => window.app.el.message.classList.remove('visible')); await ouvrirOutil(page, cle);
            const etat = () => page.evaluate(() => JSON.stringify([window.app.editeur.partition.mesures, window.app.editeur.partition.meta, window.app.editeur.partition.boucle ?? window.app.lecteur.boucle ?? null, window.app.editeur.curseur, !!document.querySelector('.panneau'), document.getElementById('panneau-en-tete')?.checkVisibility(), window.app._mesureEnBoucle(), !!document.querySelector('.voile:not([hidden])'), window.app.el.message.classList.contains('visible'), document.querySelector('#menu-contextuel')?.checkVisibility(), window.app.editeur.dureeVisee(), document.querySelectorAll('#tel-tiroir [data-action]:not([hidden])').length, document.activeElement?.tagName]));
            const [c0, e0] = [await contenu(page), await etat()]; const b = page.locator(`#tel-tiroir [data-action="${id}"]`); await b.scrollIntoViewIfNeeded(); await b.tap(); await page.waitForTimeout(60);
            if (await etat() === e0) muettes.push(`${cle}/${id}`); await refermer(page); await page.keyboard.press('Escape'); await toutAnnuler(page); if (JSON.stringify(await contenu(page)) !== JSON.stringify(c0)) indefaites.push(`${cle}/${id}`);
        }
    }
    expect(n, 'cases essayées').toBeGreaterThan(45); expect(muettes, 'cases qui ne font rien').toEqual([]); expect(indefaites, 'gestes qu\'« Annuler » ne défait pas').toEqual([]);
});

test('TEL — de 320 à 430 px, debout et couché : rien ne sort, rien ne se chevauche, tout se touche @doigt', async ({ appli: page }, info) => {
    test.setTimeout(150_000); const maux = [], tailles = info.project.name === 'iphone' ? [[320, 568], [375, 667], [390, 664], [393, 852], [667, 375], [844, 390]] : [[340, 650], [360, 640], [412, 915], [430, 932], [740, 360], [932, 430]];
    for (const nom of ['melodie', 'piano', 'deux_voix']) { await ouvrirMorceau(page, nom); for (const [width, height] of tailles) {
        await page.evaluate(() => window.app.telephone.fermer()); await page.setViewportSize({ width, height }); await page.waitForTimeout(260); await page.evaluate(() => window.app.editeur.placerCurseur(1, 0, 0, 0));
        for (const cle of ['repos', ...OUTILS]) {
            if (cle !== 'repos') await ouvrirOutil(page, cle); await page.waitForTimeout(60);
            maux.push(...(await page.evaluate(() => {
                const d = [], W = innerWidth, H = innerHeight, tous = [];
                for (const b of document.querySelectorAll('.barre-haut button, #telephone button, #pave-tactile button, #dpad-flottant button, .transport button, .transport input')) {
                    const q = b.getBoundingClientRect(); if (!q.width || !b.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue; const nom = b.dataset.action || b.dataset.pave || b.id || b.dataset.note || b.textContent.trim(), dansPopover = b.closest('.tel-corps');
                    if (q.left < -0.5 || q.right > W + 0.5) d.push(`${nom} sort en largeur`); if (!dansPopover && (q.top < -0.5 || q.bottom > H + 0.5)) d.push(`${nom} sort en hauteur (${Math.round(q.bottom)} > ${H})`);
                    if (b.closest('#telephone, #pave-tactile, #dpad-flottant') && !b.closest('.tel-clavier') && ((e) => q.height + e < 37.5 || q.width + e < 34)(b.closest('.zone-conteneur') ? 14 : 0 /* la croix transparente répond 7 px autour d'elle */)) d.push(`${nom} trop petit (${Math.round(q.width)}×${Math.round(q.height)})`);
                    const t = b.querySelector('.tel-nom'); if (t && (t.scrollWidth > t.clientWidth + 1 || t.getBoundingClientRect().bottom > q.bottom + 1)) d.push(`${nom} : nom coupé`);
                    // « Blanch-e » : un mot seul qui passe sur deux lignes est coupé n'importe où. Les traits d'union et les césures voulues restent permis.
                    if (t && !/[\s\u00AD-]/.test(t.textContent.trim()) && t.getBoundingClientRect().height > 1.6 * parseFloat(getComputedStyle(t).lineHeight)) d.push(`${nom} : mot cassé`);
                    if (!dansPopover && !b.closest('.tel-clavier')) tous.push([nom, q]);
                }
                for (let i = 0; i < tous.length; i++) for (let j = i + 1; j < tous.length; j++) { const [a, p] = tous[i], [b, q] = tous[j]; if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1) d.push(`${a} sur ${b}`); }
                const app = window.app, c = app.editeur.curseur, a = app.page.ancrages.evenements.find((x) => x.mesure === c.mesure && x.evenement === c.evenement && x.voix === c.voix), s = document.querySelector('#feuille svg').getBoundingClientRect(), z = document.getElementById('zone-partition').getBoundingClientRect();
                const y = s.y + (a.yTab != null ? a.yTab + c.corde * (app.page.geo.ST ?? app.page.geo.S) : a.yPortee) * s.width / app.page.largeur; if (y < z.top || y > z.bottom) d.push(`curseur caché (${Math.round(y)} hors de ${Math.round(z.top)}–${Math.round(z.bottom)})`);
                if (document.documentElement.scrollWidth > W) d.push('la page défile en largeur'); return d;
            })).map((x) => `${nom} ${width}×${height} ${cle} : ${x}`));
        }
    } }
    expect([...new Set(maux)].slice(0, 30)).toEqual([]);
});

test('TEL — écrire, corriger, structurer et retrouver un vrai morceau, au doigt seulement @doigt', async ({ appli: page }) => {
    await page.evaluate(() => { window.app.editeur.nouveau('guitare'); while (window.app.editeur.partition.mesures.length > 1) window.app.editeur.supprimerMesure(); window.app.editeur.passe.length = 0; });
    // Mesure 1 : croches 5 7 8 7, puis deux noires ; un bend sur le 8, un palm mute sur la première.
    await agir(page, 'duree', 'duree8'); for (const n of [5, 7, 8, 7]) await taperCase(page, n);   // le curseur avance tout seul
    await agir(page, 'duree', 'duree4'); await page.locator('#tel-tiroir .panneau-ok').tap(); await fleche(page, 'bas'); await taperCase(page, 5); await taperCase(page, 8);
    const p = await lieu(page, 0, 2, 0); await page.touchscreen.tap(p.x, p.y); await agir(page, 'effets', 'bend'); await refermer(page); const q = await lieu(page, 0, 0, 0); await page.touchscreen.tap(q.x, q.y); await agir(page, 'effets', 'palmMute');
    expect(await cases(page)).toEqual(['0/5', '0/7', '0/8', '0/7', '1/5', '1/8']); expect(await page.evaluate(() => { const e = window.app.editeur.partition.mesures[0].voix[0].evenements; return [!!e[2].notes[0].bend, !!e[0].palmMute, e[4].duree.valeur]; })).toEqual([true, true, 4]);
    // Une faute, corrigée ; une mesure ajoutée, répétée, et le tout en reprise.
    await taperCase(page, 9); expect((await cases(page))[0]).toBe('0/9'); await page.locator('#btn-annuler').tap(); expect((await cases(page))[0]).toBe('0/5');
    const combien = () => page.evaluate(() => window.app.editeur.partition.mesures.length), avant = await combien();   // la dernière note a ouvert la mesure suivante
    await agir(page, 'mesure', 'dupliquerMesure'); await expect.poll(combien).toBe(avant + 1); expect(await cases(page, 1)).toEqual(await cases(page, 0));
    await page.evaluate(() => window.app.editeur.placerCurseur(0, 0, 0, 0)); await agir(page, 'reperes', 'repriseDebut'); await page.evaluate(() => window.app.editeur.placerCurseur(1, 0, 0, 0)); await agir(page, 'reperes', 'repriseFin');
    await agir(page, 'morceau', 'tempo'); await page.locator('#panneau-tempo input').first().fill('96'); await page.locator('#panneau-tempo .panneau-ok').tap(); await page.evaluate(() => window.app.telephone.fermer());
    expect(await controler(page)).toEqual([]); await page.locator('[data-mode="lire"]').tap(); await page.locator('#btn-jouer').tap(); await expect.poll(() => page.evaluate(() => window.app.lecteur.etat)).toBe('lecture'); await page.locator('#btn-stop').tap();
    const ecrit = await contenu(page); expect(ecrit.meta.tempo).toBe(96); expect([ecrit.mesures[0].repriseDebut, !!ecrit.mesures[1].repriseFin]).toEqual([true, true]);
    await page.waitForTimeout(900); await page.reload(); await prete(page); expect((await contenu(page)).mesures, 'retrouvé à la réouverture').toEqual(ecrit.mesures); await expect(page.locator('#telephone'), 'toujours en lecture').toBeHidden();
});

test('TEL — tourner l\'appareil dans tous les états ne perd ni le popover, ni la note, ni un outil @doigt', async ({ appli: page }) => {
    await ouvrirMorceau(page, 'long'); const v = page.viewportSize(), couche = { width: Math.max(v.height, 660), height: Math.min(v.width, 430) }, avant = await contenu(page); await page.evaluate(() => window.app.editeur.placerCurseur(9, 0, 1, 0));
    for (const cle of OUTILS) { await ouvrirOutil(page, cle); for (const t of [couche, v]) { await page.setViewportSize(t); await page.waitForTimeout(420); await expect(page.locator(`#tel-tiroir[data-tiroir="${cle}"]`), `${cle}, ${t.width} px`).toBeVisible();
        expect(await page.evaluate(() => { const app = window.app, c = app.editeur.curseur, a = app.ancrageCurseur(), s = document.querySelector('#feuille svg').getBoundingClientRect(), z = document.getElementById('zone-partition').getBoundingClientRect(), y = s.y + a.yTab + c.corde * (app.page.geo.ST ?? app.page.geo.S); return c.mesure === 9 && y > z.top && y < z.bottom; }), `${cle}, ${t.width} px : la mesure 10 reste sous les yeux`).toBe(true); } }
    // Élargie jusqu'à ne plus être un téléphone, l'interface d'avant revient entière.
    await page.setViewportSize({ width: 1180, height: 820 }); await page.waitForTimeout(400); await expect(page.locator('#barre-outils')).toBeVisible(); await expect(page.locator('#telephone')).toBeHidden(); expect(await page.evaluate(() => document.getElementById('dpad-flottant').parentElement.className)).toBe('zone-conteneur');
    await page.setViewportSize(v); await page.waitForTimeout(400); await expect(page.locator('#telephone')).toBeVisible(); expect(await contenu(page)).toEqual(avant);
});
