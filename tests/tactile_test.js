// Banc de la SAISIE TACTILE — écrire une tablature au téléphone.
//
// CE QU'IL PROTÈGE. Toute la saisie de TabHub repose sur le clavier : un chiffre tapé EST une case
// (voir edit/keyboard.js). Sur un téléphone, ce geste n'existe pas, et l'application était donc
// littéralement inutilisable — on pouvait lire une tablature, pas en écrire une. Quatre mécanismes
// répondent à ça, et c'est eux que ce banc éprouve :
//   • LE PAVÉ (ui/pave.js) : dix chiffres au doigt, qui passent par le MÊME `saisirChiffre` que le
//     clavier — donc les cases à deux chiffres marchent aussi au doigt. Plus Effacer/Insérer et,
//     À PART, la croix de déplacement — voir « FLOTTANTE » plus bas — pris dans la même table
//     d'actions que le clavier et la barre d'outils.
//   • LE TAP place le curseur, comme un clic.
//   • L'APPUI LONG ouvre le menu contextuel — l'équivalent tactile du clic droit, sans lequel
//     supprimer/insérer sont inatteignables au doigt.
//   • LE GLISSER ne lassote plus : il fait DÉFILER. Sans ça, la partition était impossible à
//     parcourir sur un téléphone (chaque tentative dessinait un rectangle de sélection).
//
// FLOTTANTE (retour utilisateur, capture à l'appui : « il faut sortir les flèches du pavé
// numérique [...] décaler les flèches au-dessus ») : la croix haut/gauche/droite/bas
// (#dpad-flottant) ne vit plus DANS #pave-tactile mais À CÔTÉ, par-dessus la partition (voir
// index.html .zone-conteneur, style.css .dpad-flottant). Deux retours ont ensuite cadré son fond :
// un grand panneau commun « se voit trop », mais sans AUCUN fond « on ne les voit plus assez » — le
// CONTENEUR (toute la croix, coins et centre du 3×3 compris) reste donc sans fond, seule CHAQUE
// FLÈCHE porte le sien, translucide et carré, cantonné à sa propre case. Insensible au défilement de
// la partition (elle reste au même endroit de l'écran, quoi qu'on ait fait défiler dessous).
//
// Playwright émule un vrai téléphone (`hasTouch`, viewport étroit, pointeur grossier) : les gestes
// ci-dessous partent donc réellement en `pointerType: 'touch'`, comme sur l'appareil.

const creerHarnais = require('./_harness.js');
const { ouvrirApp } = require('./_page.js');
const { check, exiger, plan, bilan } = creerHarnais('tactile');

(async () => {
    plan(68);
    // Un iPhone de taille courante, avec le tactile réellement actif — sans quoi
    // `pointerType` resterait 'mouse' et rien de ce qui suit ne serait éprouvé pour de vrai.
    const { page, erreurs, fermer } = await ouvrirApp({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
    });
    try {
        // --- Le pavé est là, tout seul, parce que l'appareil est tactile -------------------------
        const pave = page.locator('#pave-tactile');
        exiger(await pave.isVisible(), 'le pavé de saisie apparaît de lui-même sur un appareil tactile');
        // ONZE touches, pas dix : « ✕ » (la note fantôme) est venue s'ajouter APRÈS le 9, de la même
        // largeur que les chiffres — une note fantôme s'écrit « x » À LA PLACE du chiffre de case
        // (voir engine/layout.js), c'est donc une touche de saisie et pas un effet posé à côté. On
        // vérifie la SUITE exacte plutôt qu'un simple compte : l'ordre porte l'idée, et un compte
        // seul laisserait passer un ✕ glissé entre le 4 et le 5.
        check(await page.evaluate(() =>
            [...document.querySelectorAll('#pave-tactile .rangee-cases .btn-pave')]
                .map(b => b.textContent.trim()).join(' ') === '0 1 2 3 4 5 6 7 8 9 ✕'),
            'il porte les dix chiffres de case (0 à 9), puis la touche « ✕ » de note fantôme');

        // --- Écrire une case au doigt --------------------------------------------------------------
        await page.evaluate(async () => {
            const m = await import('/src/model/score.js');
            const ed = window.app.editeur;
            ed.nouveau('guitare');
            ed.curseur = { mesure: 0, voix: 0, evenement: 0, corde: 0 };
            ed.prevenir('document');
        });
        await page.waitForTimeout(150);

        const caseDu = (n) => page.locator(`#pave-tactile .btn-case:has-text("${n}")`).first();
        // LA CASE ÉCRITE, PAS CELLE SOUS LE CURSEUR. Le chiffre fait avancer le curseur (voir
        // Editeur.saisirChiffre) : lire `evenementCourant()` après coup regarderait la case suivante,
        // encore vide. On vise donc explicitement l'évènement écrit.
        const noteEn = (i) => page.evaluate((i) => {
            const e = window.app.editeur.partition.mesures[0].voix[0].evenements[i];
            return (!e || e.silence || !e.notes.length) ? null : e.notes[0].frette;
        }, i);
        const revenir = () => page.evaluate(() => window.app.editeur.deplacerEvenement(-1));

        await caseDu(5).tap();
        await page.waitForTimeout(120);
        check(await noteEn(0) === 5, 'taper « 5 » sur le pavé pose bien la case 5');

        // Les cases à DEUX chiffres : le pavé passe par le même saisirChiffre que le clavier, donc la
        // même règle joue au doigt — le second chiffre ne complète la case que si l'on est REVENU
        // dessus (la croix flottante sert à ça), sans quoi deux chiffres font deux notes.
        await caseDu(1).tap();
        await page.waitForTimeout(60);
        await revenir();
        await caseDu(2).tap();
        await page.waitForTimeout(120);
        check(await noteEn(1) === 12, 'deux chiffres à la suite, en revenant sur la case, donnent 12 comme au clavier');

        // --- La case posée se voit, en toutes lettres, sur le pavé lui-même ------------------------
        // Sans ce repère, rien au doigt n'indique qu'on peut dépasser 9 : le `title` qui l'explique
        // sur chaque bouton ne s'affiche qu'au survol, un geste qui n'existe pas au doigt (retour
        // utilisateur : « je ne peux pas aller au-dessus de 9 »). Vérifie que le lecteur de case
        // affiche bien « 12 » ci-dessus, pas seulement le modèle — SANS retaper ensuite (la case 12
        // sert encore de fixture à un test plus loin, voir « avant l'effacement »).
        const etatPave = () => page.evaluate(() => document.querySelector('.etat-pave').textContent);
        check((await etatPave()).includes('case 12'), 'le pavé affiche lui-même la case posée (« case 12 »), pas seulement le modèle en coulisse');

        // LA NUMÉROTATION DES CORDES, telle qu'un instrumentiste la dit : la plus FINE est la corde 1.
        // Une première version annonçait « corde 6 » pour le mi aigu — l'inverse exact. Ce libellé
        // vivait dans la barre du bas jusqu'à ce qu'un retour utilisateur l'en retire (« supprimer
        // l'indication qui me dit sur quelle corde je suis positionné ») ; il ne subsiste que sur le
        // pavé, où il a une autre raison d'être : au doigt, les flèches haut/bas agiraient sinon à
        // l'aveugle. C'est donc ICI, en contexte tactile, que la garantie doit désormais tenir.
        await page.evaluate(() => window.app.editeur.placerCurseur(0, 0, 0));
        await page.waitForTimeout(200);
        check(/corde 1\b/.test(await etatPave()), 'le pavé nomme « corde 1 » la plus aiguë, comme un guitariste');
        await page.evaluate(() => window.app.editeur.placerCurseur(0, 0, 5));
        await page.waitForTimeout(200);
        check(/corde 6\b/.test(await etatPave()), 'et « corde 6 » la plus grave');
        await page.evaluate(() => window.app.editeur.placerCurseur(0, 1, 0));
        await page.waitForTimeout(200);

        // --- Se déplacer au doigt, depuis la croix FLOTTANTE (voir l'en-tête du banc) ---------------
        // Plus de préfixe `#pave-tactile` ici : ces boutons vivent désormais dans #dpad-flottant,
        // à part — voir le paragraphe « FLOTTANTE » ci-dessus.
        const curseur = () => page.evaluate(() => ({ ...window.app.editeur.curseur }));
        const avantDeplacement = await curseur();
        await page.locator('button[aria-label="Corde plus grave"]').tap();
        await page.waitForTimeout(120);
        const apresBas = await curseur();
        check(apresBas.corde === avantDeplacement.corde + 1, 'la flèche « bas » de la croix flottante descend bien d\'une corde');

        await page.locator('button[aria-label="Évènement suivant"]').tap();
        await page.waitForTimeout(120);
        const apresDroite = await curseur();
        check(apresDroite.evenement === apresBas.evenement + 1, 'la flèche « droite » avance bien d\'un évènement');

        // --- Effacer au doigt ------------------------------------------------------------------------
        // La case 12 est sur le DEUXIÈME évènement : le « 5 » du début occupe le premier.
        await page.evaluate(() => { window.app.editeur.placerCurseur(0, 1, 0); });
        await page.waitForTimeout(100);
        exiger(await noteEn(1) === 12, 'la case 12 est bien là avant l\'effacement');
        await page.locator('#pave-tactile button[aria-label="Effacer la note"]').first().tap();
        await page.waitForTimeout(120);
        check(await noteEn(1) === null, '« Effacer » du pavé vide bien la case visée');

        // --- Le TAP sur la partition place le curseur ------------------------------------------------
        await page.evaluate(async () => {
            const m = await import('/src/model/score.js');
            const ed = window.app.editeur;
            ed.nouveau('guitare');
            ed.partition.mesures[0].voix[0].evenements = [5, 6, 7].map(f => m.creerEvenement({ valeur: 4 }, [m.creerNote(0, f)]));
            ed.placerCurseur(0, 0, 0);
            ed.prevenir('document');
        });
        await page.waitForTimeout(150);

        const pointDeLaCase = (i) => page.evaluate((i) => {
            const svg = document.querySelector('#feuille svg');
            const b = svg.getBoundingClientRect();
            const a = window.app.page.ancrages.evenements.find(e => e.mesure === 0 && e.evenement === i);
            return {
                x: b.left + ((a.xDebut + a.xFin) / 2 / window.app.page.largeur) * b.width,
                y: b.top + (a.yPortee / window.app.page.hauteur) * b.height,
            };
        }, i);

        let p = await pointDeLaCase(2);
        await page.touchscreen.tap(p.x, p.y);
        await page.waitForTimeout(200);
        check((await curseur()).evenement === 2, 'un TAP sur la partition place le curseur sur la case touchée');

        // --- L'APPUI LONG ouvre le menu contextuel ----------------------------------------------------
        // Joué en évènements de pointeur bruts : `touchscreen.tap` ne sait pas maintenir, et c'est
        // précisément la DURÉE du contact qu'on éprouve ici.
        const menu = page.locator('#menu-contextuel');
        check(!(await menu.isVisible()), 'le menu contextuel est bien fermé avant l\'appui long');

        p = await pointDeLaCase(1);
        await page.evaluate(({ x, y }) => {
            const opts = { pointerType: 'touch', clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true, isPrimary: true };
            document.getElementById('feuille').dispatchEvent(new PointerEvent('pointerdown', opts));
        }, p);
        await page.waitForTimeout(750);   // au-delà des 550 ms de l'appui long
        exiger(await menu.isVisible(), 'un APPUI LONG sur une note ouvre le menu contextuel (équivalent tactile du clic droit)');
        // LES MÊMES ACTIONS QU'AU CLIC DROIT, quel qu'en soit le nombre : c'est l'identité des deux
        // chemins que ce banc garantit, pas un compte qu'il faudrait corriger à chaque action ajoutée
        // (huit à ce jour — voir menu_contextuel_test.js, qui éprouve la LISTE et son ordre). Comparer
        // les deux listes dit la même chose en restant vrai demain.
        const actionsAppuiLong = await menu.locator('button').allTextContents();
        await page.keyboard.press('Escape');
        await page.waitForTimeout(100);
        const p2 = await pointDeLaCase(0);
        await page.mouse.click(p2.x, p2.y, { button: 'right' });
        await page.waitForTimeout(120);
        const actionsClicDroit = await menu.locator('button').allTextContents();
        check(actionsAppuiLong.length > 0 && actionsAppuiLong.join('|') === actionsClicDroit.join('|'),
            `avec exactement les mêmes actions qu'au clic droit (${actionsAppuiLong.length} au total)`);
        // On relâche : le menu doit RESTER ouvert (le doigt levé après un appui long ne l'annule pas).
        await page.evaluate(({ x, y }) => {
            const opts = { pointerType: 'touch', clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true, isPrimary: true };
            window.dispatchEvent(new PointerEvent('pointerup', opts));
        }, p);
        await page.waitForTimeout(150);
        check(await menu.isVisible(), 'et il reste ouvert quand le doigt se lève, le temps de choisir');
        await page.keyboard.press('Escape');
        await page.waitForTimeout(100);

        // LE VRAI LEVER DU DOIGT, cette fois : un contact envoyé au navigateur, qui décide lui-même de ce qui est dessous et y
        // fait naître le clic. Les évènements ci-dessus partent vers `window` et ne pouvaient pas voir le défaut : le menu,
        // poussé SOUS le doigt, recevait ce clic et exécutait l'entrée qui s'y trouvait.
        // Un écran COURT : le menu du téléphone, réduit à l'essentiel, n'est repoussé sous le doigt que là où la place manque.
        const ecran = page.viewportSize(); await page.setViewportSize({ width: ecran.width, height: 480 }); await page.waitForTimeout(250);
        const doigt = await page.context().newCDPSession(page);
        const contact = (type, q) => doigt.send('Input.dispatchTouchEvent', { type, touchPoints: q ? [{ x: q.x, y: q.y }] : [] });
        const mesures = () => page.evaluate(() => JSON.stringify(window.app.editeur.partition.mesures));
        const avantAppui = await mesures();
        // Selon la hauteur du menu, le doigt peut tomber ENTRE deux entrées, où il n'y aurait rien à éprouver : on cherche une case où un bouton est dessous.
        let dessous = false;
        for (let i = 0; i < 4 && !dessous; i++) {
            if (i) { await page.keyboard.press('Escape'); await page.waitForTimeout(100); }
            p = await pointDeLaCase(1); p.y += [0, -8, 8, 16][i];
            await contact('touchStart', p); await page.waitForTimeout(800); await contact('touchEnd'); await page.waitForTimeout(250);
            dessous = await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('#menu-contextuel button'), p);
            if (!await menu.isVisible() || await mesures() !== avantAppui) break;   // le défaut cherché : inutile d'essayer ailleurs
        }
        check(dessous && await menu.isVisible() && await mesures() === avantAppui,
            'LEVER LE DOIGT NE CHOISIT RIEN, alors qu\'une entrée du menu est bien dessous : le menu reste ouvert, le morceau est intact');
        const bas = await menu.evaluate((m) => { const b = m.getBoundingClientRect(); return b.top >= 0 && b.bottom <= window.innerHeight; });
        check(bas, 'et le menu tient en entier dans la hauteur de l\'écran');
        await menu.locator('button', { hasText: 'Insérer une note à droite' }).tap();
        await page.waitForTimeout(200);
        check(!(await menu.isVisible()) && await mesures() !== avantAppui, 'le geste SUIVANT, lui, choisit bien l\'entrée touchée');
        await page.keyboard.press('Control+z');
        await page.setViewportSize(ecran); await page.waitForTimeout(250);

        // --- Le GLISSER ne lassote plus : il défile -----------------------------------------------------
        // Le curseur est relevé ICI, juste avant le glisser : l'appui long ci-dessus l'a lui-même
        // déplacé sur la note visée (ouvrirMenuContextuel place le curseur, comme le clic droit), donc
        // le comparer à sa valeur d'avant le menu ne prouverait rien sur le glisser.
        const curseurAvantGlisser = await curseur();
        const depart = await pointDeLaCase(0);
        await page.evaluate(({ x, y }) => {
            const feuille = document.getElementById('feuille');
            const opts = (cx, cy) => ({ pointerType: 'touch', clientX: cx, clientY: cy, button: 0, bubbles: true, cancelable: true, isPrimary: true });
            feuille.dispatchEvent(new PointerEvent('pointerdown', opts(x, y)));
            window.dispatchEvent(new PointerEvent('pointermove', opts(x + 90, y + 40)));
        }, depart);
        await page.waitForTimeout(120);
        const pendantGlisser = await page.evaluate(() => ({
            lasso: !!document.querySelector('.lasso-selection'),
            selection: window.app.selectionNotes.size,
        }));
        check(!pendantGlisser.lasso, 'GLISSER au doigt ne dessine AUCUN rectangle de sélection — le défilement reste au navigateur');
        check(pendantGlisser.selection === 0, 'et ne sélectionne aucune note');
        await page.evaluate(({ x, y }) => {
            window.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', clientX: x + 90, clientY: y + 40, button: 0, bubbles: true, cancelable: true, isPrimary: true }));
        }, depart);
        await page.waitForTimeout(120);
        const apresGlisser = await curseur();
        check(apresGlisser.evenement === curseurAvantGlisser.evenement && apresGlisser.corde === curseurAvantGlisser.corde,
            'et un glisser ne déplace pas non plus le curseur (ce n\'était pas un tap)');

        // --- Filet de sécurité : sur un écran anormalement court, tout doit rester ATTEIGNABLE --------
        // `100dvh` (voir style.css) suffit sur tout téléphone raisonnable — mais aucune taille de
        // fenêtre FIXE, ici, ne peut rejouer les conditions d'un vrai navigateur mobile (barre
        // d'adresse pas encore rétractée, webview embarquée…) où ce calcul pourrait ne pas suffire.
        // Ce banc éprouve donc le FILET (overflow-y: auto sur body, propagé au scroll de la fenêtre
        // par la règle CSS habituelle body→html), pas le calcul lui-même : sur un viewport délibérément
        // plus court que tout téléphone réel, la barre transport doit rester cliquable par un simple
        // défilement plutôt que rognée sans recours (retour utilisateur : « les boutons dépassent de
        // l'écran en bas », toujours signalé après le premier passage à 100dvh — d'où ce filet).
        // 230px, pas 300 : depuis que la croix de déplacement flotte (retour utilisateur, voir plus
        // bas) au lieu de peser sur la rangée « pave », le châssis fixe (haut+outils+pave+transport)
        // tient désormais dans 300px — il faut viser plus bas pour forcer un VRAI débordement.
        await page.setViewportSize({ width: 390, height: 230 });
        await page.waitForTimeout(150);
        exiger(await page.evaluate(() => document.documentElement.scrollHeight > document.documentElement.clientHeight),
            'sur ce viewport délibérément trop court, le contenu déborde bien pour de vrai (sans quoi ce banc ne prouverait rien)');
        let atteint = false;
        try { await page.click('#tel-vue', { timeout: 2000 }); atteint = true; await page.keyboard.press('Escape'); } catch { /* atteint reste false */ }
        check(atteint, 'malgré le débordement, un bouton de la barre transport reste atteignable (le défilement le révèle)');
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForTimeout(150);

        // --- La croix flottante elle-même : présente, un fond PAR FLÈCHE (jamais commun), insensible
        // au défilement --- (voir le paragraphe « FLOTTANTE » de l'en-tête du banc). Placé ici, APRÈS
        // tout ce qui dépend encore du contenu de la partition (la case 12, les cases 5/6/7…) et AVANT
        // que le pavé ne soit replié (voir juste plus bas) : le remplacer par 30 mesures fraîches,
        // pour avoir de quoi faire défiler, ne doit gêner personne d'autre dans ce banc.
        // SUR UNE TABLETTE : au téléphone la croix descend dans le pavé, à côté des chiffres (tests/telephone_test.js). L'élargir puis revenir éprouve aussi l'aller-retour.
        await page.setViewportSize({ width: 834, height: 1112 }); await page.waitForTimeout(300);
        const dpad = page.locator('#dpad-flottant');
        exiger(await dpad.isVisible(), '#dpad-flottant existe et se montre sur un appareil tactile');
        check(await dpad.locator('button').count() === 4, 'et porte EXACTEMENT ses quatre flèches (haut/gauche/droite/bas)');

        const styleDpad = await page.evaluate(() => {
            const alphaDe = (couleur) => {
                const m = couleur.match(/rgba?\(([^)]+)\)/);
                const parts = m ? m[1].split(',').map(s => parseFloat(s)) : [];
                return parts.length === 4 ? parts[3] : 1;
            };
            const cs = getComputedStyle(document.getElementById('dpad-flottant'));
            const csBouton = getComputedStyle(document.querySelector('#dpad-flottant .btn-pave'));
            return {
                alphaConteneur: alphaDe(cs.backgroundColor),
                position: cs.position,
                alphaBouton: alphaDe(csBouton.backgroundColor),
                fondCantonne: csBouton.backgroundClip === 'content-box' && parseFloat(csBouton.paddingLeft) > 0,
            };
        });
        // Trois retours successifs ont cadré ce point : un grand panneau commun « se voit trop », mais
        // sans AUCUN fond « on ne les voit plus assez », et le fond PAR bouton, une fois réintroduit,
        // « ne prend pas toute la largeur des 4 flèches » — le CONTENEUR (la croix entière, coins et
        // centre du 3×3 compris) reste donc bien sans fond (alpha 0)...
        check(styleDpad.alphaConteneur === 0, 'le conteneur de la croix n\'a lui-même toujours aucun fond — jamais un panneau commun aux quatre flèches');
        check(styleDpad.position === 'absolute', 'et elle flotte (position absolute), jamais couchée dans une rangée de la grille');
        // ...tandis que CHAQUE bouton flèche, lui, porte son propre fond, translucide (ni opaque ni
        // invisible) : « un fond translucide juste derrière les flèches » (retour utilisateur), en
        // carré (voir style.css .dpad-flottant .btn-pave), cantonné à sa propre case du 3×3.
        check(styleDpad.alphaBouton > 0 && styleDpad.alphaBouton < 1,
            'mais CHAQUE flèche porte bien son propre fond, semi-translucide — retour utilisateur explicite');
        // ...et RÉDUIT (padding + background-clip:content-box), pas étalé sur toute la case cliquable
        // (elle, inchangée quelle que soit sa taille du moment — voir style.css) : « qui ne prend pas
        // toute la largeur des 4 flèches » (retour utilisateur).
        check(styleDpad.fondCantonne, 'et ce fond ne prend PAS toute la largeur du bouton, cantonné par un padding — retour utilisateur explicite');

        // La partition, elle, garde SA PROPRE zone de défilement (#zone-partition, à l'intérieur de
        // .zone-conteneur) : la croix ne doit ni la faire défiler à sa place, ni défiler AVEC elle.
        const rectAvantDefilement = await dpad.boundingBox();
        await page.evaluate(async () => {
            const m = await import('/src/model/score.js');
            const ed = window.app.editeur;
            ed.partition.mesures = Array.from({ length: 30 }, () => m.creerMesure({
                voix: [{ evenements: [1, 2, 3, 4].map(f => m.creerEvenement({ valeur: 4 }, [m.creerNote(0, f)])) }],
            }));
            ed.prevenir('document');
            window.app.dessiner();
        });
        await page.waitForTimeout(200);
        await page.evaluate(() => { document.getElementById('zone-partition').scrollTop = 400; });
        await page.waitForTimeout(150);
        const rectApresDefilement = await dpad.boundingBox();
        check(await page.evaluate(() => document.getElementById('zone-partition').scrollTop) === 400,
            'préalable : la partition a bien défilé (sans quoi ce cas ne prouverait rien)');
        check(rectApresDefilement.x === rectAvantDefilement.x && rectApresDefilement.y === rectAvantDefilement.y,
            'et la croix flottante, elle, RESTE AU MÊME ENDROIT de l\'écran — elle ne défile pas avec la partition');

        await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300);

        // --- La préférence : éteindre l'interrupteur replie le pavé, et ça survit au rechargement -----
        await page.evaluate(() => window.app.appliquerPave(false));
        await page.waitForTimeout(150);
        check(!(await pave.isVisible()), 'éteindre l\'interrupteur replie le pavé');
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => window.app && window.app.page, null, { timeout: 20000 });
        await page.waitForTimeout(250);
        check(!(await page.locator('#pave-tactile').isVisible()),
            'et ce choix survit au rechargement : le pavé reste replié');
        // L'interrupteur, lui, se peuple à l'OUVERTURE du panneau (voir remplirReglages) — comme tous
        // les champs de ce panneau. On l'ouvre donc pour le lire, ce qui est aussi le seul moment où
        // l'utilisateur le voit (uniquement sur un appareil tactile, exactement ce que ce banc émule).
        await page.click('#btn-reglages'); await page.click('.reglages-onglet[data-page="Écriture"]');
        await page.waitForTimeout(200);
        check(!(await page.locator('#ligne-pave').isVisible()), 'au téléphone, « Lire / Écrire » remplace ce réglage : une seule commande pour une seule chose');
        await page.setViewportSize({ width: 834, height: 1112 }); await page.waitForTimeout(250);
        check(await page.locator('#ligne-pave').isVisible(),
            'sur une tablette, le réglage du pavé est bien montré dans les Réglages');
        await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(250);
        check((await page.evaluate(() => document.getElementById('champ-pave').getAttribute('aria-checked'))) === 'false',
            'et l\'interrupteur y montre bien « éteint »');

        // --- L'AIDE RYTHMIQUE AU DOIGT : la grille S'ÉTIRE, elle ne défile plus -------------------
        // CE QUE CE BLOC PROTÉGEAIT AVANT, et pourquoi il a changé de mécanisme. L'ancienne grille
        // donnait à chaque case 26px FIXES : une mesure de 4/4 en doubles-croches faisait donc 416px,
        // plus large que n'importe quel téléphone (mesuré : 210px hors écran à 390px de large). Et
        // comme les cases portent `touch-action: none` — le GLISSER y pose une note — un doigt posé
        // dessus ne pouvait pas faire défiler : les dernières cases étaient inatteignables. Deux
        // flèches, les mêmes que la barre d'outils, déplaçaient alors la grille.
        //
        // LA NOUVELLE GRILLE N'A PLUS BESOIN D'ELLES : ses colonnes sont en `1fr`, donc la mesure
        // occupe EXACTEMENT la largeur disponible et ne déborde jamais — c'est le choix qu'a fait
        // HarmoHub pour son propre séquenceur, et pour la même raison (voir style.css .piste-seq).
        // Le prix est mesuré ici plutôt que supposé : les cases sont plus étroites qu'avant (voir le
        // contrôle de largeur ci-dessous), et c'est la HAUTEUR qui prend le relais — 44px au doigt
        // contre 34 sur un écran d'ordinateur.
        //
        // ET LE PREMIER CONTRÔLE CI-DESSOUS A DÉJÀ SERVI : il a débusqué un effondrement complet de
        // la grille sur téléphone. La rangée passe en colonne sous 720px (une mesure par ligne), et
        // son `align-items: flex-start` — posé pour aligner par le haut deux mesures côte à côte —
        // s'appliquait alors à la LARGEUR. Mesuré : une piste de 32px et des cases de 1,9px.
        await page.evaluate(() => { document.querySelector('[data-action="aideRythme"]').click(); });
        await page.waitForTimeout(500);
        exiger(await page.locator('#fenetre-rythme').isVisible(),
            'le bouton « Rythme » de la barre d\'outils ouvre l\'aide au doigt aussi');
        const etatGrille = () => page.evaluate(() => {
            const g = document.getElementById('grille-rythme');
            const cases = [...g.querySelectorAll('.case-seq')];
            const r = cases.map(c => c.getBoundingClientRect());
            const rangees = [...g.querySelectorAll('.rangee-rythme')];
            return {
                deborde: g.scrollWidth - g.clientWidth,
                debordePage: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                fleches: g.querySelectorAll('.fleche-outils').length,
                nbCases: cases.length,
                largeurMin: r.length ? +Math.min(...r.map(x => x.width)).toFixed(1) : 0,
                hauteur: r.length ? +r[0].height.toFixed(1) : 0,
                parRangee: rangees.map(x => x.querySelectorAll('.mesure-seq').length),
                // LA GÉOMÉTRIE, pas la structure : l'empilement sur téléphone est l'affaire du CSS
                // (.rangee-rythme passe en colonne sous 720px), le DOM garde ses deux mesures dans
                // la MÊME rangée. Compter les enfants ne dirait donc rien de ce qu'on voit — c'est
                // le défaut d'une première version de ce contrôle, qui mesurait une quantité dont le
                // mécanisme éprouvé ne décide pas. On lit les rectangles.
                boites: [...g.querySelectorAll('.mesure-seq')]
                    .map(m => { const r = m.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top) }; }),
            };
        });
        const g1 = await etatGrille();
        exiger(g1.nbCases === 16, `une mesure de 4/4 en doubles-croches fait bien seize cases (${g1.nbCases})`);
        check(g1.largeurMin >= 14,
            `au doigt, la case la plus étroite reste visable : ${g1.largeurMin}px de large — l'ancienne `
            + 'grille en donnait 26 mais sortait de l\'écran, celle-ci tient entière');
        check(g1.hauteur >= 40,
            `et c'est la HAUTEUR qui compense ce que la largeur ne peut pas donner : ${g1.hauteur}px `
            + 'au doigt (34 sur un écran d\'ordinateur)');
        check(g1.deborde === 0 && g1.debordePage === 0,
            `la grille ne déborde plus de rien — ni d'elle-même (${g1.deborde}px), ni de la page `
            + `(${g1.debordePage}px) : il n'y a donc plus rien à faire défiler`);
        check(g1.fleches === 0,
            `et les deux flèches de défilement ont disparu avec le débordement qui les justifiait `
            + `(${g1.fleches} flèche(s))`);

        // DEUX MESURES S'EMPILENT sur un téléphone, là où elles se suivent sur un écran large : deux
        // fois seize cases dans 390px ramèneraient chaque colonne sous dix pixels.
        await page.click('#rythme-nb-mesures button:nth-child(2)');
        await page.waitForTimeout(450);
        const g2 = await etatGrille();
        const empilees = g2.boites.length === 2
            && g2.boites[0].x === g2.boites[1].x && g2.boites[1].y > g2.boites[0].y;
        check(empilees,
            'deux mesures S\'EMPILENT au doigt, l\'une sous l\'autre — mesuré aux rectangles : '
            + g2.boites.map(b => `(${b.x},${b.y})`).join(' et ')
            + ' — là où un écran large les met côte à côte');
        check(g2.largeurMin >= 14 && g2.nbCases === 32,
            `et les trente-deux cases gardent leur largeur en s'empilant (${g2.largeurMin}px pour `
            + `${g2.nbCases} cases) — c'est tout l'intérêt d'empiler`);

        // LE GESTE LUI-MÊME, au doigt : un glissé sur la piste pose une note TENUE. C'est le geste
        // principal du séquenceur, et il part ici en `pointerType: 'touch'` comme sur l'appareil.
        //
        // ON VIDE LA GRILLE D'ABORD, et ce n'est pas une précaution de style : l'aide s'ouvre
        // désormais sur le rythme DÉJÀ ÉCRIT dans les mesures visées (voir
        // model/rythme.js#etatDepuisPartition), et ce banc a justement écrit des notes plus haut, au
        // doigt. Sans ce clic, le glissé s'ajouterait à ce rythme-là — ce qui a fait échouer ce
        // contrôle au premier passage, en mesurant une grille qu'on croyait vierge.
        await page.click('#btn-rythme-effacer');
        await page.waitForTimeout(250);
        const bornes = await page.evaluate(() => {
            const cases = [...document.querySelectorAll('.mesure-seq[data-mesure="0"] .case-seq')];
            const b = (i) => { const r = cases[i].getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
            return { a: b(2), b: b(6) };
        });
        await page.evaluate(({ a, b }) => {
            const g = document.getElementById('grille-rythme');
            const o = (p) => ({ pointerType: 'touch', clientX: p.x, clientY: p.y, button: 0, bubbles: true, cancelable: true, isPrimary: true, pointerId: 1 });
            g.dispatchEvent(new PointerEvent('pointerdown', o(a)));
            g.dispatchEvent(new PointerEvent('pointermove', o({ x: (a.x + b.x) / 2, y: a.y })));
            g.dispatchEvent(new PointerEvent('pointermove', o(b)));
            g.dispatchEvent(new PointerEvent('pointerup', o(b)));
        }, bornes);
        await page.waitForTimeout(300);
        const pilule = await page.evaluate(() => [...document.querySelectorAll('.mesure-seq[data-mesure="0"] .note-seq')]
            .map(n => n.style.gridColumn).join(' '));
        check(pilule === '3 / span 5',
            `un GLISSÉ au doigt pose une note tenue sur les cases traversées (« ${pilule || 'aucune'} ») — `
            + 'le geste principal du séquenceur marche au doigt, pas seulement à la souris');
        await page.keyboard.press('Escape');
        await page.waitForTimeout(200);

        // --- PINCER À DEUX DOIGTS ZOOME LA PARTITION, PAS LA PAGE ------------------------------------
        // Retour utilisateur : « lorsque je zoome avec les doigts […], peux-tu modifier le zoom de la
        // partition uniquement ? Actuellement toute la page zoome et dézoome ». Voir
        // main.js#brancherZoomGeste. Le pincement tactile N'EST PAS le `wheel` du pavé tactile (que
        // le banc du zoom éprouve de son côté) : aucun `gesturestart` portable n'existe, il faut
        // suivre les DEUX pointeurs — donc deux chemins à garder, et deux vérifications.
        const pincer = (deDemiEcart, aDemiEcart) => page.evaluate(([d0, d1]) => {
            const zone = document.getElementById('zone-partition');
            const b = zone.getBoundingClientRect();
            const cx = b.left + b.width / 2, cy = b.top + b.height / 2;
            const env = (type, id, x, y) => zone.dispatchEvent(new PointerEvent(type, {
                pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true,
            }));
            const avant = window.app.interligne;
            env('pointerdown', 21, cx - d0, cy); env('pointerdown', 22, cx + d0, cy);
            env('pointermove', 21, cx - d1, cy); env('pointermove', 22, cx + d1, cy);
            const apres = window.app.interligne;
            // ON REFERME EXACTEMENT AU DÉPART : l'interligne doit retrouver sa valeur initiale.
            env('pointermove', 21, cx - d0, cy); env('pointermove', 22, cx + d0, cy);
            const revenu = window.app.interligne;
            env('pointerup', 21, cx - d0, cy); env('pointerup', 22, cx + d0, cy);
            return { avant, apres, revenu };
        }, [deDemiEcart, aDemiEcart]);

        await page.evaluate(() => window.app.changerZoom(9 - window.app.interligne));
        const ouvrir = await pincer(40, 72);
        exiger(ouvrir.apres > ouvrir.avant,
            `écarter les doigts agrandit la partition (${ouvrir.avant} -> ${ouvrir.apres})`);
        // `apres > avant` REPRIS DANS LA CONDITION : sans lui, un zoom qui ne bougerait pas du tout
        // satisferait « revenu == avant » par pure vacuité (mesuré : 9 -> 9 -> 9 passait).
        check(ouvrir.apres > ouvrir.avant && ouvrir.revenu === ouvrir.avant,
            'et REFERMER au même écart rend exactement la taille de départ : l\'interligne suit le rapport des écarts depuis le DÉBUT du geste, il ne dérive pas cran par cran');

        await page.evaluate(() => window.app.changerZoom(12 - window.app.interligne));
        const fermer2 = await pincer(80, 44);
        check(fermer2.apres < fermer2.avant,
            `resserrer les doigts réduit (${fermer2.avant} -> ${fermer2.apres})`);

        // UN SEUL DOIGT NE ZOOME PAS : il défile et pose le curseur (voir plus haut). Le zoom ne
        // commence qu'au SECOND doigt — sans quoi tout glissement de lecture changerait l'échelle.
        const unDoigt = await page.evaluate(() => {
            const zone = document.getElementById('zone-partition');
            const b = zone.getBoundingClientRect();
            const cx = b.left + 60, cy = b.top + 60;
            const env = (type, x, y) => zone.dispatchEvent(new PointerEvent(type, {
                pointerId: 31, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true,
            }));
            const avant = window.app.interligne;
            env('pointerdown', cx, cy);
            for (let d = 0; d <= 160; d += 20) env('pointermove', cx + d, cy);
            env('pointerup', cx + 160, cy);
            return { avant, apres: window.app.interligne };
        });
        exiger(unDoigt.apres === unDoigt.avant,
            'un SEUL doigt qui glisse ne zoome rien — c\'est un défilement, et il doit le rester');

        // ET LE NAVIGATEUR N'A PLUS LE DROIT DE ZOOMER LA PAGE SUR LA PARTITION : `touch-action` y
        // autorise le panoramique et EXCLUT `pinch-zoom`. Sans cette exclusion le zoom natif se
        // superposerait au nôtre, quoi que fasse le JavaScript — `preventDefault` ne suffit pas.
        const gestesPermis = await page.evaluate(() => getComputedStyle(document.getElementById('zone-partition')).touchAction);
        exiger(/pan-x/.test(gestesPermis) && /pan-y/.test(gestesPermis) && !/pinch|auto|manipulation/.test(gestesPermis),
            `la partition laisse défiler et interdit le pincement natif (touch-action: ${gestesPermis})`);
        // LA BANDE DE BOUCLE, ELLE, GARDE `none` — l'ordre des règles dans style.css compte, et cette
        // vérification garde ce que le déplacement de la règle `.zone-partition` pourrait casser.
        const bande = await page.evaluate(() => {
            const b = document.querySelector('.bande-boucle');
            return b ? getComputedStyle(b).touchAction : 'absente';
        });
        check(bande === 'none', `et la bande de boucle garde son \`touch-action: none\` (mesuré : ${bande})`);

        // --- LES CASES À DEUX CHIFFRES SANS REVENIR EN ARRIÈRE (défaut T1-1) ------------------------------------------
        const taper2 = (chiffres, attente = 60) => page.evaluate(async ([chiffres, attente]) => {
            const ed = window.app.editeur; ed.nouveau('guitare'); ed.placerCurseur(0, 0, 0); const b = document.querySelectorAll('#pave-tactile .btn-case'), n0 = ed.pileAnnuler?.length;
            for (const c of chiffres) { b[c].click(); await new Promise(r => setTimeout(r, attente)); }
            const lire = () => ed.partition.mesures[0].voix[0].evenements.map(e => e.notes.map(n => n.frette).join('.') || '_').join(' '), ecrit = lire();
            const cur = ed.curseur.evenement, etat = document.querySelector('.etat-pave').textContent; ed.annuler(); void n0; return { ecrit, cur, etat, apresAnnuler: lire() };
        }, [chiffres, attente]);
        const dix = await taper2([1, 0]), vingtSept = await taper2([2, 7]), lent = await taper2([1, 0], 620), suite = await taper2([1, 2, 5]), zero = await taper2([0, 5]);
        exiger(/^10 _/.test(dix.ecrit) && dix.cur === 1, `« 1 » puis « 0 » enchaînés écrivent la case 10, et le curseur attend la note suivante — ${dix.ecrit}`);
        check(/écrit : 10/.test(dix.etat), `le pavé le dit — « ${dix.etat} »`);
        check(!/1/.test(dix.apresAnnuler), 'un seul « Annuler » efface la case 10 entière — ' + dix.apresAnnuler);
        check(/^2 7 /.test(vingtSept.ecrit), '« 2 » puis « 7 » : pas de case 27, donc deux notes — ' + vingtSept.ecrit);
        check(/^1 0 /.test(lent.ecrit), 'tapés posément, « 1 » et « 0 » restent deux notes — ' + lent.ecrit);
        check(/^12 5 /.test(suite.ecrit), 'le troisième chiffre commence une nouvelle note — ' + suite.ecrit);
        check(/^0 5 /.test(zero.ecrit), 'corde à vide puis 5 : deux notes, jamais « 05 » — ' + zero.ecrit);
        // AU CLAVIER, LA MÊME RÈGLE (demande de l'utilisateur), sauf touche maintenue : une répétition n'est pas un second chiffre.
        await page.evaluate(() => window.app.appliquerPave(true));   // le pavé éteint plus haut, c'est « Lire » : rien ne s'y écrit, au clavier non plus
        const auClavier = (frappes) => page.evaluate(async (frappes) => {
            const ed = window.app.editeur; ed.nouveau('guitare'); ed.placerCurseur(0, 0, 0); window.app.el.zone.focus();
            for (const [key, attente, repeat] of frappes) {
                document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, repeat: !!repeat, bubbles: true, cancelable: true }));
                await new Promise(r => setTimeout(r, attente));
            }
            return ed.partition.mesures[0].voix[0].evenements.map(e => e.notes.map(n => n.frette).join('.') || '_').join(' ');
        }, frappes);
        const cDix = await auClavier([['1', 60], ['0', 0]]), cLent = await auClavier([['1', 620], ['0', 0]]), cMaintenu = await auClavier([['1', 40], ['1', 40, true], ['1', 0, true]]);
        check(/^10 _/.test(cDix), 'au clavier aussi, « 1 » puis « 0 » enchaînés écrivent la case 10 — ' + cDix);
        check(/^1 0 /.test(cLent), 'et tapés posément, deux notes — ' + cLent);
        check(/^1 1 1/.test(cMaintenu), 'une touche maintenue répète la note, jamais une case 11 — ' + cMaintenu);

        // --- LA VOIX 2 (défaut T2-2) : deux touchers sur sa note, ou le menu ------------------------------------------------
        const voix = await page.evaluate(async () => {
            const m = await import('/src/model/score.js'), ed = window.app.editeur; window.app.appliquerPave(true); /* le pavé éteint plus haut, c'est « Lire » : son menu ne propose pas d'écrire */ ed.nouveau('guitare');
            const e = (c, f) => m.creerEvenement({ valeur: 1 }, [m.creerNote(c, f)]); ed.partition.mesures[0].voix = [{ evenements: [e(0, 5)] }, { evenements: [e(4, 3)] }]; ed.placerCurseur(0, 0, 0, 0); ed.prevenir('document');
            await new Promise(r => setTimeout(r, 200)); const a = window.app.page.ancrages.evenements.find(x => x.mesure === 0 && x.voix === 1), s = document.querySelector('#feuille svg').getBoundingClientRect(), k = s.width / window.app.page.largeur;
            return { x: window._x = s.left + a.x * k, y: window._y = s.top + (a.yTab + 4 * window.app.page.geo.ST) * k };
        });
        const ou = () => page.evaluate(() => `${window.app.editeur.curseur.voix}:${window.app.editeur.curseur.corde}`);
        await page.touchscreen.tap(voix.x, voix.y); await page.waitForTimeout(200); const un = await ou(); await page.touchscreen.tap(voix.x, voix.y); await page.waitForTimeout(200); const deux = await ou();
        check(un === '0:4' && deux === '1:4', `toucher la note de l'autre voix garde la voix active, la toucher encore y passe (${un} puis ${deux})`);
        const menuVoix = await page.evaluate(() => { window.app.ouvrirMenuContextuel(new MouseEvent("contextmenu", { clientX: window._x, clientY: window._y })); const b = [...document.querySelectorAll('#menu-contextuel button')].find(x => /Écrire dans la voix/.test(x.textContent)); const t = b?.textContent; b?.click(); return `${t} → ${window.app.editeur.curseur.voix}`; });
        check(menuVoix === 'Écrire dans la voix 1 → 0', 'le menu de l\'appui long y conduit aussi — ' + menuVoix);

        // --- LA PLACE ET LA TAILLE DES TOUCHES (défauts T5-1 et T3-1) -----------------------------------------------------------
        await page.evaluate(() => { window.app.editeur.nouveau('guitare'); window.app.appliquerPave(true); });
        const mesurer = async (width, height) => { await page.setViewportSize({ width, height }); await page.waitForTimeout(300); return page.evaluate(() => ({ zone: Math.round(document.getElementById('zone-partition').getBoundingClientRect().height),
            touches: Math.min(...[...document.querySelectorAll('#pave-tactile button')].filter(b => b.checkVisibility()).map(b => Math.min(b.getBoundingClientRect().width, b.getBoundingClientRect().height))),
            dedans: [...document.querySelectorAll('#pave-tactile button, .dpad-flottant button')].filter(b => b.checkVisibility()).every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 0.5; }) && Math.min(...[...document.querySelectorAll('.dpad-flottant button')].map(b => b.getBoundingClientRect().top)) >= document.getElementById('zone-partition').getBoundingClientRect().top })); };
        for (const [l, h, mini] of [[844, 390, 150], [667, 375, 140], [390, 844, 500], [320, 640, 300]]) {
            const r = await mesurer(l, h);
            check(r.zone >= mini && r.touches >= 40 && r.dedans, `${l}×${h} : ${r.zone} px pour la partition, touches d'au moins ${Math.round(r.touches)} px, rien ne sort`);
        }
        await page.setViewportSize({ width: 390, height: 844 });

        check(erreurs.length === 0, 'aucune erreur JavaScript' + (erreurs.length ? ' — ' + erreurs.join(' | ') : ''));
    } finally { await fermer(); }
    bilan();
})().catch(err => { console.error(err); process.exit(1); });
