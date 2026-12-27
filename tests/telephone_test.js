// Banc de L'INTERFACE DU TÉLÉPHONE (src/ui/telephone.js, telephone.css). Retour utilisateur : « c'est trop complexe et risqué à utiliser sur téléphone, et
// on ne comprend pas grand-chose. […] Sur ordinateur, je trouve que ça marche plutôt bien. »
//
// CE QU'IL PROTÈGE, dans l'ordre des trois règles du module :
//   1. tout a un nom, rien ne sort de l'écran, et le popover ne cache jamais la note dont il parle ;
//   2. rien ne se perd par erreur : toucher n'écrit pas, « Lire » ne modifie rien, ce qui efface propose « Annuler » — et n'annule que CE geste ;
//   3. l'ordinateur, la fenêtre étroite à la souris et la tablette gardent leur palette.
// Les robots et les écrans extrêmes sont dans tests/lots/6-tactile/telephone.spec.js.
const creerHarnais = require('./_harness.js');
const { ouvrirApp } = require('./_page.js');
const { check, plan, bilan } = creerHarnais('téléphone');
const DROIT = { width: 390, height: 780 }, COUCHE = { width: 844, height: 390 }, PETIT = { width: 320, height: 568 };

const morceau = (page, instrument = 'guitare') => page.evaluate(async (instrument) => {
    const m = await import('/src/model/score.js'), ed = window.app.editeur;
    ed.nouveau(instrument); while (ed.partition.mesures.length < 6) ed.ajouterMesure(true);
    if (instrument !== 'piano') for (const x of ed.partition.mesures.slice(0, 5)) x.voix[0].evenements = [0, 1, 2, 3].flatMap((c) => [m.creerEvenement({ valeur: 8 }, [m.creerNote(c, c + 3)]), m.creerEvenement({ valeur: 8 }, [m.creerNote(c + 1, 7)])]);
    ed.placerCurseur(1, instrument === 'piano' ? 0 : 2, 1, 0); ed.passe.length = 0; ed.prevenir('document');
}, instrument);
const contenu = (page) => page.evaluate(() => JSON.stringify(window.app.editeur.partition.mesures.map((m) => [m.voix.map((v) => v.evenements.map((e) => [e.duree, e.silence, e.notes.map((n) => ({ ...n, id: 0 }))])), m.signature, m.repriseDebut, m.volta, m.barre])));
const curseur = (page) => page.evaluate(() => ({ ...window.app.editeur.curseur }));
const tiroir = async (page, cle) => { if (!(await page.locator(`[data-tiroir="${cle}"].ouvert`).count())) await page.locator(`.tel-outil[data-tiroir="${cle}"]`).tap(); await page.waitForTimeout(120); };
const caseDe = (page, id) => page.locator(`#tel-tiroir [data-action="${id}"]`);
const message = (page) => page.evaluate(() => { const m = window.app.el.message; return m.classList.contains('visible') ? m.textContent : ''; });
const lieu = (page, mesure, evenement, corde) => page.evaluate(([mesure, evenement, corde]) => {
    const p = window.app.page, a = p.ancrages.evenements.find((x) => x.mesure === mesure && x.evenement === evenement && x.voix === 0), b = document.querySelector('#feuille svg').getBoundingClientRect(), k = b.width / p.largeur;
    return { x: b.x + a.x * k, y: b.y + (a.yTab + corde * (p.geo.ST ?? p.geo.S)) * k };
}, [mesure, evenement, corde]);
/** La case du curseur est-elle dans la partie visible de la partition ? Lu sur l'écran, pas dans le calcul de l'application. */
const curseurVisible = (page) => page.evaluate(() => {
    const { curseur: c } = window.app.editeur, p = window.app.page, a = p.ancrages.evenements.find((x) => x.mesure === c.mesure && x.evenement === c.evenement && x.voix === c.voix);
    const b = document.querySelector('#feuille svg').getBoundingClientRect(), z = document.getElementById('zone-partition').getBoundingClientRect(), k = b.width / p.largeur;
    const y = b.y + (a.yTab != null ? a.yTab + c.corde * (p.geo.ST ?? p.geo.S) : a.yPortee) * k; return y > z.top && y < z.bottom;
});

const ESSAIS = {
    async noms() {
        const { page, erreurs, fermer } = await ouvrirApp({ viewport: DROIT, hasTouch: true, isMobile: true }); await morceau(page);
        check(await page.locator('#barre-outils').isHidden(), 'la palette aux 26 boutons ne s\'affiche plus au téléphone');
        check((await page.locator('.tel-outil .tel-nom').allInnerTexts()).join() === 'Durée,Effets,Mesure,Repères,Morceau', 'cinq outils, nommés en toutes lettres');
        const musique = await page.evaluate(() => document.getElementById('zone-partition').clientHeight); check(musique >= 480, `la musique garde au moins 480 px sur 780 au repos (${musique})`);
        const sur = await page.evaluate(() => { const z = document.getElementById('zone-partition').getBoundingClientRect(); return [...document.querySelectorAll('.dpad-flottant button')].filter((b) => { const r = b.getBoundingClientRect(); return r.top < z.bottom || r.width < 40 || r.height < 44; }).length; });
        check(sur === 0, 'les quatre flèches ne sont plus sur la musique, et font la taille d\'un doigt');
        for (const cle of ['duree', 'effets', 'mesure', 'reperes', 'morceau']) {
            await tiroir(page, cle);
            const muettes = await page.evaluate(() => [...document.querySelectorAll('#tel-tiroir .tel-tuile')].filter((b) => !b.hidden && (!b.querySelector('.tel-nom').textContent.trim() || !(b.querySelector('svg, .apercu-texte-gras, .apercu-texte-leger') || b.querySelector('.tel-valeur')?.textContent))).length);
            const n = await page.locator('#tel-tiroir .tel-tuile:visible').count();
            check(n >= 6 && muettes === 0, `« ${cle} » : ${n} cases, chacune avec son dessin et son nom`);
            check(await curseurVisible(page), `« ${cle} » ouvert, la case du curseur reste visible`);
            const f = await page.evaluate(() => { const t = document.getElementById('tel-tiroir'), b = document.querySelector('.tel-outil.ouvert').getBoundingClientRect(), r = t.getBoundingClientRect(); return Math.abs(r.x + parseFloat(t.style.getPropertyValue('--fleche')) - (b.x + b.width / 2)); });
            check(f < 1.5, `la pointe du popover montre bien le bouton « ${cle} »`);
        }
        check(await page.locator('.pave-tactile').isHidden(), 'un popover sans rapport avec les chiffres prend leur place');
        await tiroir(page, 'duree'); check(await page.locator('.pave-tactile').isVisible(), 'celui des durées les laisse : on choisit une figure et on tape');
        await page.locator('#tel-tiroir .panneau-ok').tap(); check(await page.locator('#tel-tiroir').isHidden(), '« OK » referme le popover');
        await tiroir(page, 'duree'); await page.locator('.tel-outil[data-tiroir="duree"]').tap(); check(await page.locator('#tel-tiroir').isHidden(), 'et rappuyer sur son bouton aussi');
        check(erreurs.length === 0, 'aucune erreur ' + erreurs.join(' / ')); await fermer();
    },
    async gestes() {
        const { page, erreurs, fermer } = await ouvrirApp({ viewport: DROIT, hasTouch: true, isMobile: true }); await morceau(page);
        const ev = () => page.evaluate(() => { const e = window.app.editeur.evenementCourant(); return { v: e.duree.valeur, p: e.duree.points, n: e.duree.nolet?.dans, s: e.silence, notes: e.notes.map((n) => n.frette) }; });
        await tiroir(page, 'duree'); await caseDe(page, 'duree16').tap(); check((await ev()).v === 16, '« Double » change bien la figure'); await caseDe(page, 'duree8').tap();
        check(await caseDe(page, 'duree8').evaluate((b) => b.classList.contains('actif') && b.getAttribute('aria-pressed') === 'true'), 'la figure en cours est allumée');
        await page.locator('#btn-annuler').tap(); await page.locator('#btn-annuler').tap();
        // L'effet rejoint la note quand le doigt est tombé une corde à côté.
        await page.evaluate(() => window.app.telephone.fermer()); const p = await lieu(page, 1, 2, 0); await page.touchscreen.tap(p.x, p.y); await page.waitForTimeout(80);
        check((await curseur(page)).corde === 0 && !(await ev()).notes.includes(0), 'le curseur va sur la corde vide touchée, sans rien y écrire');
        await tiroir(page, 'effets'); check((await curseur(page)).corde === 1, 'ouvrir « Effets » fait rejoindre la note voisine');
        await caseDe(page, 'bend').tap(); check(await page.evaluate(() => !!window.app.editeur.noteCourante().bend), '« Bend » se pose sur elle'); check(await page.locator('.tel-outil[data-tiroir="effets"]').evaluate((b) => b.classList.contains('allume')), 'et une pastille le dit sur le bouton');
        await page.locator('#btn-annuler').tap();
        const vide = await page.evaluate(() => { window.app.editeur.placerCurseur(5, 0, 0, 0); return document.querySelector('.tel-tiroir .tel-aide').hidden; });
        check(!vide && await page.locator('.tel-inerte').count() === 1, 'sans note, le popover le dit au lieu de quatorze cases muettes');
        await page.evaluate(() => window.app.editeur.placerCurseur(1, 2, 1, 0));
        // Reprises, mesures, morceau.
        await tiroir(page, 'reperes'); await caseDe(page, 'repriseDebut').tap(); check(await page.evaluate(() => window.app.editeur.mesureCourante().repriseDebut), '« Début reprise » pose la reprise'); await page.locator('#btn-annuler').tap();
        await tiroir(page, 'mesure'); check((await page.locator('#tel-tiroir .panneau-titre').innerText()) === 'Mesure 2 sur 6', 'le popover dit de quelle mesure il parle');
        await caseDe(page, 'copier').tap(); check(await caseDe(page, 'coller').isVisible(), '« Coller après » apparaît une fois une mesure copiée');
        await caseDe(page, 'coller').tap(); check(await page.evaluate(() => window.app.editeur.partition.mesures.length) === 7, 'et colle en insérant, sans rien écraser'); await page.locator('#btn-annuler').tap();
        await caseDe(page, 'boucle').tap(); check(await page.evaluate(() => window.app._mesureEnBoucle()) && (await caseDe(page, 'boucle').innerText()).includes('Ôter'), '« En boucle » pose la boucle, puis propose de l\'ôter'); await caseDe(page, 'boucle').tap();
        await page.evaluate(() => { const ed = window.app.editeur; ed.placerCurseur(0, 0, 0, 0); ed.appliquerDuree(2); }); await page.waitForTimeout(80);
        check(await page.locator('.tel-alerte').isVisible() && /de trop|il manque/.test(await page.locator('.tel-alerte').innerText()) && (await page.locator('#tel-contexte').innerText()).includes('trop longue'), 'une mesure mal remplie est expliquée, avec de quoi la corriger');
        await caseDe(page, 'absorberDette').tap(); check(await page.locator('.tel-alerte').isHidden(), '« Raccourcir la suite » la remet juste, et l\'avis s\'en va');
        await tiroir(page, 'morceau'); await caseDe(page, 'signature').tap(); check(await page.locator('#panneau-signature').isVisible(), 'la signature ouvre son panneau'); await page.locator('#panneau-signature .panneau-ok').tap();
        await caseDe(page, 'instrument').tap(); check(await page.locator('#fenetre-reglages .reglages-page.actif[data-onglet="Morceau"]').isVisible(), '« Guitare » mène à l\'accordage, sur la bonne page des Réglages');
        await page.locator('#fenetre-reglages [data-fermer]').first().tap();
        await page.locator('#tel-vue').tap(); const avant = await page.evaluate(() => window.app.interligne); await page.locator('#panneau-vue .tel-loupe').nth(1).tap(); await page.locator('#panneau-vue [data-valeur="2"]').tap();
        check(await page.evaluate(() => [window.app.interligne, window.app.mesuresParLigne].join()) === `${avant + 1},2`, '« Vue » agrandit la musique et choisit les mesures par ligne'); await page.locator('#panneau-vue .panneau-ok').tap();
        await page.locator('#btn-metronome-options').tap(); await page.locator('#panneau-metronome [role="switch"]').first().tap(); check(await page.locator('#btn-metronome-options').evaluate((b) => b.classList.contains('tel-allume')), 'le métronome se règle dans son panneau, et son bouton s\'allume');
        check(erreurs.length === 0, 'aucune erreur ' + erreurs.join(' / ')); await fermer();
    },
    async garde() {
        const { page, erreurs, fermer } = await ouvrirApp({ viewport: DROIT, hasTouch: true, isMobile: true }); await morceau(page); const depart = await contenu(page);
        // Ce qui efface : à part, en rouge, et réversible sur place.
        await tiroir(page, 'mesure'); const [sup, aj] = [await caseDe(page, 'supprimerMesure').boundingBox(), await caseDe(page, 'ajouterMesure').boundingBox()];
        check(sup.y - (aj.y + aj.height) > 50, 'au moins une rangée sépare « Supprimer » de « Ajouter »'); check(await page.locator('#tel-tiroir .tel-rouge').count() === 2, 'les deux gestes qui effacent sont en rouge');
        for (const [id, mots] of [['supprimerMesure', 'La mesure 2 est supprimée'], ['viderSuite', 'Fin de la mesure effacée']]) {
            await caseDe(page, id).tap(); check((await message(page)).startsWith(mots) && await contenu(page) !== depart, `« ${id} » dit ce qu'il a fait`);
            await page.locator('.message button').tap(); check(await contenu(page) === depart, '… et « Annuler » rend tout');
        }
        await tiroir(page, 'morceau'); await page.locator('#tel-tiroir [data-action="transposerHaut"]').tap(); check(/Tout le morceau/.test(await message(page)), 'transposer dit que c\'est TOUT le morceau'); await page.locator('.message button').tap(); check(await contenu(page) === depart, '… et se défait');
        // « Annuler » ne vise que SON geste : dès qu'on fait autre chose, il s'en va.
        await tiroir(page, 'mesure'); await caseDe(page, 'viderSuite').tap(); await tiroir(page, 'duree'); await page.locator('#pave-tactile .btn-case').nth(5).tap(); await page.waitForTimeout(250);
        check(await message(page) === '', 'l\'offre d\'annuler disparaît dès le geste suivant'); while (await page.locator('#btn-annuler').isEnabled()) await page.locator('#btn-annuler').tap();
        check(await contenu(page) === depart, 'la flèche du haut ramène au départ');
        // La dernière mesure ne se supprime pas en silence.
        await page.evaluate(() => { window.app.editeur.nouveau('guitare'); while (window.app.editeur.partition.mesures.length > 1) window.app.editeur.supprimerMesure(); }); await tiroir(page, 'mesure'); await caseDe(page, 'supprimerMesure').tap();
        check(/seule mesure/.test(await message(page)), 'la seule mesure reste, et on dit pourquoi');
        // LIRE.
        await morceau(page); await page.locator('[data-mode="lire"]').tap(); await page.waitForTimeout(150);
        check(await page.locator('#telephone').isHidden() && await page.locator('#pave-tactile').isHidden(), '« Lire » range tous les outils d\'écriture');
        const musique = await page.evaluate(() => document.getElementById('zone-partition').clientHeight); check(musique > 660, `et la musique prend tout l'écran (${musique} px)`);
        const avantLire = await contenu(page); check(!(await page.locator('#btn-annuler').isVisible()), 'la flèche « Annuler », qui modifie aussi, n\'y est plus');
        await page.evaluate(() => document.getElementById('zone-partition').focus()); for (const k of ['7', 'Delete', 'Control+z', 'ArrowRight', 'b', 'Control+v', 'Control+d']) await page.keyboard.press(k);
        check(await contenu(page) === avantLire && !(await page.locator('.voile:not([hidden])').count()), 'un clavier branché n\'y écrit rien non plus');
        await page.keyboard.press('7'); check(/touche « Écrire »/.test(await message(page)), '… et l\'application dit pourquoi, au lieu de paraître en panne');
        await page.evaluate(() => { document.getElementById('zone-partition').scrollTop = 0; }); await page.waitForTimeout(150);
        const t = await page.locator('.en-tete-champ').first().boundingBox(); await page.touchscreen.tap(t.x + t.width / 2, t.y + t.height / 2); await page.waitForTimeout(100); check(await page.locator('#panneau-en-tete').isHidden(), 'le titre ne s\'y modifie pas');
        const p = await lieu(page, 0, 3, 2); await page.evaluate(({ x, y }) => document.getElementById('feuille').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: x, clientY: y })), p);
        const menu = await page.locator('#menu-contextuel button').allInnerTexts(); check(menu.length === 3 && !menu.some((x) => /Supprimer|Insérer|Coller/.test(x)), 'l\'appui long n\'y propose que d\'écouter, ou de passer en écriture');
        await page.locator('#menu-contextuel button', { hasText: 'Écrire ici' }).tap(); await page.waitForTimeout(150); check(await page.locator('#pave-tactile').isVisible() && (await curseur(page)).evenement === 3, '« Écrire ici » rouvre les outils sur cette note');
        // L'appui long, en écriture : court, et sans suppression de mesure sous le pouce.
        const q = await lieu(page, 0, 3, 2); await page.evaluate(({ x, y }) => document.getElementById('feuille').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: x, clientY: y })), q);
        const long = await page.locator('#menu-contextuel button').allInnerTexts(); check(long.length <= 11 && long[0] === 'Supprimer la note' && !long.some((x) => /Supprimer cette mesure/.test(x)), `l'appui long tient en ${long.length} entrées`);
        await page.locator('#menu-contextuel button', { hasText: 'Cette mesure…' }).tap(); check(await page.locator('#tel-tiroir[data-tiroir="mesure"]').isVisible(), 'et renvoie au popover de la mesure');
        await page.locator('[data-mode="lire"]').tap(); await page.reload(); await page.waitForFunction(() => window.app?.page); await page.waitForTimeout(200); check(await page.locator('#telephone').isHidden(), 'le mode choisi se retrouve à la réouverture');
        check(erreurs.length === 0, 'aucune erreur ' + erreurs.join(' / ')); await fermer();
    },
    async piano() {
        const { page, erreurs, fermer } = await ouvrirApp({ viewport: DROIT, hasTouch: true, isMobile: true }); await morceau(page, 'piano');
        check(await page.locator('.tel-clavier').isVisible() && await page.locator('#pave-tactile .btn-chiffre:visible').count() === 0, 'au piano, un clavier remplace les chiffres, qui n\'y écrivaient rien');
        const z = await page.locator('#zone-partition').boundingBox(); for (const f of [0.3, 0.45, 0.6]) { await page.touchscreen.tap(z.x + z.width * 0.45, z.y + z.height * f); await page.waitForTimeout(60); }
        check(await page.evaluate(() => window.app.editeur.partition.mesures.every((m) => m.voix.every((v) => v.evenements.every((e) => !e.notes.length)))), 'toucher la portée n\'y écrit aucune note'); await page.evaluate(() => window.app.editeur.placerCurseur(1, 0, 0, 0));
        const notes = () => page.evaluate(() => window.app.editeur.evenementCourant().notes.map((n) => n.frette).sort((a, b) => a - b).join());
        for (const k of [0, 4, 7]) await page.locator(`.tel-clavier [data-note="${k}"]`).tap(); check(await notes() === '60,64,67', 'trois touches font l\'accord do mi sol, au do du milieu');
        check(await page.locator('.tel-clavier .actif').count() === 3 && (await page.locator('#tel-contexte').innerText()).includes('do4 mi4 sol4'), 'les touches enfoncées et la ligne du dessus le montrent');
        await page.locator('.tel-clavier [data-note="4"]').tap(); check(await notes() === '60,67', 'retoucher une note la retire');
        await page.locator('.tel-piano-plus').tap(); await page.locator('.tel-clavier [data-note="1"]').tap({ position: { x: 8, y: 12 } }); check(await notes() === '60,67,73', 'une octave plus haut, une touche noire');
        await page.locator('.tel-piano-main').tap(); check((await curseur(page)).voix === 1 && (await page.locator('#tel-contexte').innerText()).includes('main gauche'), '« Main » passe à la gauche');
        await page.locator('.tel-clavier [data-note="0"]').tap(); check(await notes() === '48', 'qui commence une octave plus bas');
        check(erreurs.length === 0, 'aucune erreur ' + erreurs.join(' / ')); await fermer();
    },
    async formats() {
        for (const [nom, viewport] of [['couché', COUCHE], ['petit', PETIT], ['360 × 640', { width: 360, height: 640 }]]) {
            const { page, erreurs, fermer } = await ouvrirApp({ viewport, hasTouch: true, isMobile: true }); await morceau(page); const maux = [];
            for (const cle of [null, 'duree', 'effets', 'mesure', 'reperes', 'morceau']) {
                if (cle) await tiroir(page, cle);
                maux.push(...await page.evaluate((cle) => {
                    const d = [], W = innerWidth, H = innerHeight;
                    for (const b of document.querySelectorAll('#telephone button, #pave-tactile button, .transport button, .transport input')) {
                        const r = b.getBoundingClientRect(); if (!r.width || !b.checkVisibility()) continue; const nom = `${cle || 'repos'} : ${b.dataset.action || b.dataset.pave || b.id || b.textContent}`;
                        if (r.left < -0.5 || r.right > W + 0.5) d.push(nom + ' sort de l\'écran'); if (!b.closest('.tel-corps') && (r.bottom > H + 0.5 || r.top < 0)) d.push(nom + ' sort en hauteur');
                        const n = b.querySelector('.tel-nom, .tel-segment span'); if (n && n.scrollWidth > n.clientWidth + 1) d.push(nom + ' : nom coupé');
                    }
                    const c = document.querySelector('.tel-corps'); if (c && c.scrollWidth > c.clientWidth + 1) d.push(cle + ' déborde en largeur');
                    return d;
                }, cle));
                if (!(await curseurVisible(page))) maux.push(`${cle || 'repos'} : curseur caché`);
            }
            check(maux.length === 0, `${nom} : tout tient, tout se lit, le curseur se voit — ${maux.slice(0, 6).join(' ; ')}`);
            const atteint = await (async () => { await tiroir(page, 'mesure'); const b = caseDe(page, 'supprimerMesure'); await b.scrollIntoViewIfNeeded(); return b.isVisible(); })(); check(atteint, `${nom} : le bas du plus long popover s'atteint`);
            if (nom === 'petit') {   // un système PLUS HAUT que la place qui reste : on en montre le bas, mais jamais sans la case du curseur
                await page.evaluate(() => { for (let i = 0; i < 4; i++) window.app.changerZoom(1); window.app.editeur.placerCurseur(2, 0, 0, 0); window.app.telephone.fermer(); }); await tiroir(page, 'reperes'); await page.waitForTimeout(120);
                const [haut, place] = await page.evaluate(() => [window.app.page.ancrages.systemes[2].hauteur, document.getElementById('zone-partition').clientHeight]);
                check(haut > place && await curseurVisible(page), `musique agrandie (système de ${Math.round(haut)} px pour ${place} px) : la case du curseur reste visible`);
            }
            check(erreurs.length === 0, `${nom} : aucune erreur ` + erreurs.join(' / ')); await fermer();
        }
        // On tourne l'appareil avec un popover ouvert, puis on revient.
        const { page, fermer } = await ouvrirApp({ viewport: DROIT, hasTouch: true, isMobile: true }); await morceau(page); await tiroir(page, 'mesure'); await page.setViewportSize(COUCHE); await page.waitForTimeout(450);
        check(await page.locator('#tel-tiroir').isVisible() && await curseurVisible(page), 'tourné, le popover reste ouvert et le curseur visible');
        const [z, t] = [await page.locator('#zone-partition').boundingBox(), await page.locator('#telephone').boundingBox()]; check(t.x >= z.x + z.width - 1 && z.height > 240, 'couché, les outils passent à droite et la musique garde sa hauteur');
        check(await page.evaluate(() => { const b = document.querySelector('.tel-outil.ouvert').getBoundingClientRect(), t = document.getElementById('tel-tiroir'); return Math.abs(t.getBoundingClientRect().x + parseFloat(t.style.getPropertyValue('--fleche')) - b.x - b.width / 2) < 1.5 && document.documentElement.scrollWidth <= innerWidth; }), 'la pointe suit son bouton, et rien ne fait défiler la page en largeur'); await fermer();
    },
    async ailleurs() {
        for (const [nom, o] of [['ordinateur', {}], ['fenêtre étroite à la souris', { viewport: { width: 600, height: 800 } }], ['tablette', { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true }], ['tablette, clavier ouvert', { viewport: { width: 1180, height: 420 }, hasTouch: true, isMobile: true }]]) {
            const { page, fermer } = await ouvrirApp(o);
            const e = await page.evaluate(() => ({ tel: document.body.classList.contains('telephone'), vus: [...document.querySelectorAll('.tel-seul, .tel-ecriture, .tel-clavier, [class*="tel-piano-"], .icone-effacer')].filter((x) => x.checkVisibility()).length, palette: document.getElementById('barre-outils').checkVisibility(), croix: document.getElementById('dpad-flottant').parentElement.className }));
            check(!e.tel && !e.vus && e.palette && e.croix === 'zone-conteneur', `${nom} : rien ne change (${JSON.stringify(e)})`); await fermer();
        }
        // Au piano de l'ordinateur, le clic écrit toujours.
        const { page, fermer } = await ouvrirApp(); await morceau(page, 'piano'); const vide = await contenu(page), s = await page.evaluate(() => { const p = window.app.page, a = p.ancrages.evenements.find((x) => x.mesure === 0), b = document.querySelector('#feuille svg').getBoundingClientRect(); return { x: b.x + a.x, y: b.y + a.yPortee + 2 * p.geo.S }; });
        await page.mouse.click(s.x, s.y); await page.waitForTimeout(100); check(await contenu(page) !== vide, 'au piano sur ordinateur, cliquer la portée écrit toujours'); await fermer();
    },
};
(async () => {
    const seuls = process.argv.slice(2), noms = Object.keys(ESSAIS).filter((n) => !seuls.length || seuls.includes(n)); if (!seuls.length) plan(92);
    // Deux navigateurs à la fois : la campagne en lance déjà trois en parallèle.
    const file = [...noms], suite = async () => { while (file.length) { const n = file.shift(); try { await ESSAIS[n](); } catch (e) { check(false, `« ${n} » s'est arrêté : ${e.message.split('\n').slice(0, 3).join(' ')}`); } } };
    await Promise.all([suite(), suite()]); bilan();
})();
