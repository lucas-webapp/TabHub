// L'enregistrement automatique dans le navigateur (groupe 3 de tests/reports/bugs.md) : rien ne doit se perdre sans un mot.
//   • recharger juste après une frappe la garde ; mais une page SANS changement en attente n'écrit rien en partant ;
//   • plus de place : on prévient une fois par panne, et l'état affiché redevient « activé » dès que ça remarche ;
//   • stockage interdit : l'application s'ouvre, le dit, et n'annonce jamais « Enregistré » ;
//   • brouillon illisible : mis de côté, annoncé, téléchargeable dans Réglages.
const fs = require('fs');
const creerHarnais = require('./_harness.js');
const { ouvrirApp, taper, URL_BASE } = require('./_page.js');
const { check, exiger, plan, bilan } = creerHarnais('brouillon');
const CLE = 'tabhub.brouillon', ABIME = 'tabhub.brouillon.illisible';

(async () => {
    plan(18);
    const { page, contexte, erreurs, fermer } = await ouvrirApp();
    const pret = (p) => p.waitForFunction(() => window.app && window.app.page, null, { timeout: 20000 });
    const cases = (p) => p.evaluate(() => window.app.editeur.partition.mesures.flatMap(m => m.voix.flatMap(v => v.evenements.flatMap(e => e.notes.map(n => n.frette)))).join());
    const message = (p) => p.evaluate(() => document.getElementById('message').textContent);
    const etat = (p) => p.evaluate(() => document.getElementById('etat-brouillon').textContent);
    try {
        // --- 1. La dernière frappe -------------------------------------------------------------------------
        await page.evaluate(() => { document.getElementById('zone-partition').focus(); window.app.editeur.saisirChiffre(5); });
        await page.reload({ waitUntil: 'domcontentloaded' }); await pret(page);
        exiger(await cases(page) === '5', 'recharger juste après une frappe la garde — ' + await cases(page));
        // Changer d'application (iOS) : la page est masquée, puis gelée ; la minuterie n'arrivera jamais.
        const masque = await page.evaluate((CLE) => {
            Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
            window.app.editeur.definirTempo(77);
            document.dispatchEvent(new Event('visibilitychange'));
            const lu = JSON.parse(localStorage.getItem(CLE)).onglets[0].meta.tempo;
            delete document.visibilityState;
            return { lu, minuterie: window.app._minuterieBrouillon };
        }, CLE);
        check(masque.lu === 77, 'passer à une autre application écrit ce qui attendait — ' + masque.lu);
        check(masque.minuterie === null, 'et ne l\'écrira pas une seconde fois');
        // SANS changement en attente : le brouillon d'une autre fenêtre (ou d'une version antérieure) reste ce qu'il est.
        const intact = await page.evaluate((CLE) => {
            const avant = localStorage.getItem(CLE), autre = avant.replace('"tempo":77', '"tempo":99');
            localStorage.setItem(CLE, autre);
            window.dispatchEvent(new Event('pagehide'));
            const ok = localStorage.getItem(CLE) === autre && autre !== avant;
            localStorage.setItem(CLE, avant);
            return ok;
        }, CLE);
        exiger(intact, 'une page qui part SANS changement en attente n\'écrit rien');

        // --- 2. Plus de place ------------------------------------------------------------------------------
        await page.evaluate(() => {
            window.__vrai = Storage.prototype.setItem; window.__messages = [];
            const m = window.app.message.bind(window.app); window.app.message = (t, d) => { window.__messages.push(t); return m(t, d); };
            Storage.prototype.setItem = () => { throw new DOMException('plein', 'QuotaExceededError'); };
        });
        await taper(page, ['Digit3']); await page.waitForTimeout(850);
        const place = () => page.evaluate(() => window.__messages.filter(t => /plus de place/.test(t)).length);
        exiger(await place() === 1, 'plus de place pendant la frappe : on prévient — ' + await message(page));
        await taper(page, ['Digit4']); await page.waitForTimeout(850);
        check(await place() === 1, 'une seule fois : pas un message par frappe');
        await page.evaluate(() => { Storage.prototype.setItem = window.__vrai; });
        await taper(page, ['Digit5']); await page.waitForTimeout(850);
        check(/^activé — /.test(await etat(page)), 'la place revient : l\'état redevient « activé » — ' + await etat(page));
        await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('plein', 'QuotaExceededError'); }; });
        await taper(page, ['Digit6']); await page.waitForTimeout(850);
        check(await place() === 2, 'et une NOUVELLE panne prévient de nouveau');
        await page.evaluate(() => { Storage.prototype.setItem = window.__vrai; });

        // --- 3. Brouillon illisible ------------------------------------------------------------------------
        await page.waitForTimeout(800);
        const abime = '{"v":2,"actif":0,"onglets":[{"meta":{"titre":"Perdu';
        const p2 = await contexte.newPage();
        await page.goto('about:blank');
        await p2.route('**/vide-brouillon', r => r.fulfill({ contentType: 'text/html', body: 'vide' }));
        await p2.goto(URL_BASE + '/vide-brouillon');
        await p2.evaluate(([c, v]) => localStorage.setItem(c, v), [CLE, abime]);
        await p2.goto(URL_BASE + '/index.html', { waitUntil: 'domcontentloaded' }); await pret(p2);
        check(/mis de côté/.test(await message(p2)), 'brouillon illisible : c\'est dit — ' + await message(p2));
        await taper(p2, ['Digit7']); await p2.waitForTimeout(850);
        exiger(await p2.evaluate((c) => localStorage.getItem(c), ABIME) === abime, 'et gardé tel quel, même après de nouvelles frappes');
        check(await p2.evaluate((c) => JSON.parse(localStorage.getItem(c)).onglets.length, CLE) === 1, 'pendant que le nouveau travail s\'enregistre à sa place');
        await p2.click('#btn-reglages'); await p2.click('.reglages-onglet[data-page="Fichiers"]');
        check(await p2.isVisible('#btn-brouillon-abime'), 'Réglages propose de le télécharger');
        const attente = p2.waitForEvent('download');
        await p2.click('#btn-brouillon-abime');
        check(fs.readFileSync(await (await attente).path(), 'utf8') === abime, 'et le fichier téléchargé est le texte exact');
        await p2.evaluate((c) => localStorage.removeItem(c), ABIME);
        await p2.reload({ waitUntil: 'domcontentloaded' }); await pret(p2);
        await p2.click('#btn-reglages'); await p2.click('.reglages-onglet[data-page="Fichiers"]');
        check(!(await p2.isVisible('#ligne-brouillon-abime')), 'la ligne n\'existe pas quand il n\'y a rien de côté');
        await p2.close();

        // --- 4. Stockage interdit --------------------------------------------------------------------------
        const p3 = await contexte.newPage();
        p3.on('pageerror', e => erreurs.push('exception (interdit) : ' + e.message));
        await p3.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('interdit', 'SecurityError'); } }); });
        await p3.goto(URL_BASE + '/index.html', { waitUntil: 'domcontentloaded' });
        await pret(p3);
        check(/interdit l'enregistrement/.test(await message(p3)), 'stockage interdit : l\'application s\'ouvre et le dit — ' + await message(p3));
        await taper(p3, ['Digit7']);
        check(await cases(p3) === '7', 'on peut écrire');
        await p3.keyboard.press('Control+s'); await p3.waitForTimeout(200);
        check(!/^Enregistré/.test(await message(p3)) && await etat(p3) === 'indisponible', 'et « Enregistré » n\'est jamais annoncé — ' + await message(p3));

        check(erreurs.length === 0, 'aucune erreur JavaScript' + (erreurs.length ? ' — ' + erreurs.join(' | ') : ''));
    } finally { await fermer(); }
    bilan();
})().catch(err => { console.error(err); process.exit(1); });
