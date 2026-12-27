// Banc des RÉGLAGES REFAITS (27/12). Retour utilisateur : « ajouter des paramètres très utiles (distance interligne, paramètres exports PDF comme
// sur harmohub…) », « travaille le design », « enlève les paramètres inutiles », « range mieux les paramètres, au plus logique ».
//
// CE QU'IL PROTÈGE : 1. le rangement (des pages, des cartes, aucun doublon) ; 2. que CHAQUE réglage neuf change vraiment ce qu'il annonce, qu'il
// est retenu, et que sa valeur d'origine redonne la partition d'avant ; 3. qu'une valeur abîmée sur l'appareil ne casse rien ; 4. que le PDF
// imprime ce qui est coché, dans l'aperçu COMME dans le fichier.
const creerHarnais = require('./_harness.js');
const { ouvrirApp } = require('./_page.js');
const { check, exiger, plan, bilan } = creerHarnais('préférences et contenu du PDF');

const VERROU = () => {      // un faux verrou d'écran, qui compte ; le navigateur le relâche en quittant la page
    window.verrous = { pris: 0, tenus: 0 };
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => {
        window.verrous.pris++; window.verrous.tenus++;
        const v = new EventTarget(); v.release = async () => { if (v.rendu) return; v.rendu = true; window.verrous.tenus--; v.dispatchEvent(new Event('release')); }; window.dernierVerrou = v; return v;
    } } });
};
const pret = (page) => page.waitForFunction(() => window.app?.page && window.app.ongletsReglages);
const ouvre = async (page, onglet) => { await page.click('#btn-reglages'); await page.click(`.reglages-onglet[data-page="${onglet}"]`); await page.waitForTimeout(80); };
const ferme = async (page) => { await page.click('#fenetre-reglages .btn-plein[data-fermer]'); await page.waitForTimeout(80); };
const glisser = (page, id, v) => page.evaluate(([id, v]) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input')); }, [id, v]);
/** Ce que la partition montre : écart entre lignes, écart portée-tablature, taille des chiffres, numéros écrits. */
const mesure = (page) => page.evaluate(() => {
    const p = window.app.page, S = p.geo.S, [a, b] = p.ancrages.systemes, t = p.primitives.filter((x) => x.t === 'texte');
    return {
        lignes: (b.y - a.y - a.hauteur) / S, tab: (a.yTab - a.yPortee) / S - 4,
        chiffre: Math.max(...t.filter((x) => x.s === '7').map((x) => x.taille)) / S,
        numeros: t.filter((x) => x.couleur === 'discret' && /^\d+$/.test(x.s)).length, systemes: p.ancrages.systemes.length, mesures: window.app.editeur.partition.mesures.length,
    };
});
const morceau = (page) => page.evaluate(async () => {
    const m = await import('/src/model/score.js'), ed = window.app.editeur;
    ed.nouveau('guitare'); Object.assign(ed.partition.meta, { titre: 'Étude', artiste: 'Sor' });
    while (ed.partition.mesures.length < 24) ed.ajouterMesure(true);
    for (const x of ed.partition.mesures) x.voix[0].evenements = [0, 1, 2, 3].map((c) => m.creerEvenement({ valeur: 4 }, [m.creerNote(c, 7)]));
    ed.partition.mesures[0].annotation = 'Couplet'; ed.partition.mesures[5].annotation = 'Refrain'; ed.partition.mesures[1].voix[0].evenements[0].accord = 'Am';
    ed.prevenir('document');
});

(async () => {
    plan(40);
    const A = await ouvrirApp({ viewport: { width: 1320, height: 900 }, avant: [`(${VERROU})()`] }), { page } = A;
    try {
        await morceau(page); await page.waitForTimeout(200);

        // ===== 1. LE RANGEMENT =========================================================================================================
        await page.click('#btn-reglages');
        const cartes = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.reglages-page')].map((p) => [p.dataset.onglet, [...p.querySelectorAll(':scope > .rubrique > h3')].map((h) => h.textContent)])));
        exiger(Object.values(cartes).every((c) => c.length > 0), 'chaque page est faite de cartes titrées');
        check(cartes.Morceau.join() === 'Morceau ouvert,Prochains morceaux' && cartes.Écriture.join() === 'Écrire les notes' && cartes.Son.join() === 'Volumes,Pendant la lecture', 'le morceau, l\'écriture et le son ont chacun leurs cartes — ' + JSON.stringify(cartes));
        check(await page.evaluate(() => { const ou = (id) => document.getElementById(id).closest('.reglages-page').dataset.onglet; return [ou('champ-avance-auto'), ou('champ-pave'), ou('champ-verre'), ou('neuf-tempo')].join(); }) === 'Écriture,Écriture,Affichage,Morceau', 'ce qui était mal rangé a trouvé sa page');
        check(await page.evaluate(() => !document.getElementById('champ-metronome-subdivision') && !document.getElementById('champ-mesures-decompte')), 'les doublons du panneau du métronome sont partis');
        check(await page.evaluate(() => [...document.querySelectorAll('#fenetre-reglages :is(select, input, button.interrupteur)')].every((e) => e.labels?.length || e.getAttribute('aria-labelledby') || e.getAttribute('aria-label'))), 'chaque commande a un nom, relié à elle');
        await ferme(page);
        for (const [ancien, neuf] of [['Apparence', 'Affichage'], ['Nouveau', 'Morceau']]) {
            await page.evaluate((a) => localStorage.setItem('tabhub.ongletReglages', a), ancien); await page.reload(); await pret(page);
            check(await page.evaluate(() => document.querySelector('.reglages-page.actif').dataset.onglet) === neuf, `l'onglet « ${ancien} » retenu avant mène à « ${neuf} »`);
        }
        await morceau(page); await page.waitForTimeout(200);

        // ===== 2. L'ESPACEMENT ET LES NUMÉROS, À L'ÉCRAN ================================================================================
        const base = await mesure(page);
        exiger(Math.abs(base.lignes - 3.2) < 0.01 && Math.abs(base.tab - 4.6) < 0.01 && Math.abs(base.chiffre - 1.42) < 0.01 && base.numeros === base.mesures, 'sans rien toucher : la mise en page d\'avant — ' + JSON.stringify(base));
        await ouvre(page, 'Affichage');
        await glisser(page, 'champ-ecart-lignes', 8); await glisser(page, 'champ-ecart-tab', 7.6);
        await page.click('.reglages-choix[data-pref="chiffres"] [data-valeur="grande"]'); await page.click('.reglages-choix[data-pref="numeros"] [data-valeur="lignes"]');
        const large = await mesure(page);
        check(Math.abs(large.lignes - 8) < 0.01, `les lignes de musique s'écartent (${large.lignes.toFixed(2)} interlignes)`);
        check(Math.abs(large.tab - 7.6) < 0.01, `la tablature s'éloigne de la portée (${large.tab.toFixed(2)})`);
        check(large.chiffre > base.chiffre * 1.15, `les chiffres grossissent (${base.chiffre.toFixed(2)} → ${large.chiffre.toFixed(2)})`);
        check(large.numeros === large.systemes && large.systemes < large.mesures, `un numéro par ligne (${large.numeros} pour ${large.systemes} lignes)`);
        check(await page.evaluate(() => document.querySelector('#champ-ecart-lignes').closest('.ligne-curseur').querySelector('.valeur').textContent) === '250 %', 'le curseur dit où il en est, par rapport à l\'origine');
        await page.click('.reglages-choix[data-pref="numeros"] [data-valeur="non"]'); check((await mesure(page)).numeros === 0, 'ou aucun numéro');
        await page.reload(); await pret(page); await morceau(page); await page.waitForTimeout(150);
        const relu = await mesure(page); check(Math.abs(relu.lignes - 8) < 0.01 && Math.abs(relu.tab - 7.6) < 0.01 && relu.numeros === 0 && relu.chiffre === large.chiffre, 'tout est retenu au rechargement');
        await ouvre(page, 'Affichage'); await page.click('#btn-espacement-origine');
        const retour = await mesure(page); check(Math.abs(retour.lignes - 3.2) < 0.01 && Math.abs(retour.tab - 4.6) < 0.01 && retour.chiffre === base.chiffre && await page.inputValue('#champ-ecart-tab') === '4.6', '« Valeurs d\'origine » rend l\'espacement d\'avant, curseurs compris');
        check(retour.numeros === 0, 'sans toucher aux numéros, qui sont dans une autre carte');
        await ferme(page);
        await page.evaluate(() => { for (const [k, v] of Object.entries({ ecartLignes: '900', ecartTab: 'NaN', chiffres: 'énorme', numeros: '{', suivreLecture: 'x' })) localStorage.setItem('tabhub.' + k, v); });
        await page.reload(); await pret(page); await morceau(page); await page.waitForTimeout(150);
        const abime = await mesure(page); check(abime.lignes <= 9.01 && Math.abs(abime.tab - 4.6) < 0.01 && abime.chiffre === base.chiffre && abime.numeros === abime.mesures && await page.evaluate(() => window.app.prefs.lire('suivreLecture')) === true, 'des valeurs abîmées sur l\'appareil sont ramenées dans les bornes');
        await page.evaluate(() => { for (const k of ['ecartLignes', 'numeros', 'chiffres', 'ecartTab', 'suivreLecture']) localStorage.removeItem('tabhub.' + k); }); await page.reload(); await pret(page); await morceau(page);

        // ===== 3. ÉCRIRE ET ÉCOUTER =====================================================================================================
        const apercus = async () => { await page.evaluate(() => { window.nb = 0; window.app.lecteur.apercu = () => { window.nb++; }; window.app.el.zone.focus(); }); await page.keyboard.press('5'); await page.waitForTimeout(120); return page.evaluate(() => window.nb); };
        check(await apercus() === 1, 'une note écrite s\'entend');
        await ouvre(page, 'Écriture'); await page.click('#champ-apercu-saisie'); await ferme(page); check(await apercus() === 0, 'sauf si on ne le veut pas');
        const jouer = async () => { await page.evaluate(() => { window.app.el.zone.scrollTop = 0; window.app.lecteur.position = 0; }); await page.click('#btn-stop'); await page.click('#btn-jouer'); await page.waitForFunction(() => window.app.lecteur.etat === 'lecture'); await page.waitForTimeout(250); };
        const defile = () => page.evaluate(async () => { const z = window.app.el.zone; z.scrollTop = 0; const s = window.app.page.ancrages.systemes.at(-1); window.app.faireDefilerVers(null, s.yPortee, s.yBas); await new Promise((r) => setTimeout(r, 500)); return z.scrollTop; });
        const verrous = () => page.evaluate(() => window.verrous);
        await jouer(); check((await verrous()).tenus === 1, 'pendant la lecture, l\'écran est tenu allumé');
        await page.evaluate(async () => { await window.dernierVerrou.release(); document.dispatchEvent(new Event('visibilitychange')); await new Promise((r) => setTimeout(r, 60)); });
        check((await verrous()).tenus === 1 && (await verrous()).pris === 2, 'et repris au retour sur la page, où le navigateur l\'avait rendu');
        await page.click('#btn-stop'); await page.waitForTimeout(100); check((await verrous()).tenus === 0, 'à l\'arrêt, il est rendu');
        check(await defile() > 100, 'la partition suit la musique');
        await ouvre(page, 'Son'); await page.click('#champ-suivre-lecture'); await page.click('#champ-ecran-allume'); await ferme(page);
        check(await defile() === 0, 'réglage éteint : elle reste où on l\'a mise');
        await jouer(); check((await verrous()).tenus === 0, 'réglage éteint : l\'écran suit la veille de l\'appareil'); await page.click('#btn-stop');

        // ===== 4. CE QUI FIGURE SUR LE PDF ==============================================================================================
        await ouvre(page, 'Fichiers'); await page.click('#btn-reglages-pdf'); await page.waitForTimeout(300);
        check(await page.evaluate(() => document.getElementById('fenetre-reglages').hidden && !document.getElementById('fenetre-pdf').hidden), 'Réglages > Fichiers mène à l\'aperçu du PDF');
        /** La feuille vue, et le fichier réellement écrit. */
        const feuille = () => page.evaluate(async () => {
            const { construirePdf, preparerPdf } = await import('/src/io/pdf.js'), o = window.app._optionsPdf(), P = window.app.editeur.partition;
            const svg = document.querySelector('#pdf-feuille svg'), textes = [...svg.querySelectorAll('text')].map((t) => t.textContent), r = construirePdf(P, o), g = preparerPdf(P, o);
            return { textes, l: +svg.getAttribute('width'), h: +svg.getAttribute('height'), pl: Math.round(r.pdf.internal.pageSize.getWidth()), n: r.nbPages, vu: document.getElementById('pdf-compteur').textContent,
                cordes: g.page.geo.cordes, zone: g.page.geo.hauteurPortee / g.page.geo.S, octets: r.pdf.output(), debuts: g.feuilles.map((f) => f.systemes[0].premiereMesure), chiffre: Math.max(...g.page.primitives.filter((x) => x.s === '7').map((x) => x.taille), 0) };
        });
        const choisir = async (id, v) => { await page.selectOption('#' + id, v); await page.waitForTimeout(80); return feuille(); };
        const bascule = async (id) => { await page.click('#' + id); await page.waitForTimeout(80); return feuille(); };
        const f0 = await feuille();
        exiger(f0.l === 210 && f0.cordes === 6 && f0.zone === 4 && f0.textes.includes('Étude') && f0.textes.includes('= 120') && f0.textes.includes('2') && f0.textes.some((t) => /^1 \/ \d$/.test(t)), 'd\'origine : portée et tablature, titre, tempo, numéros de mesure et de page');
        const pays = await choisir('pdf-orientation', 'paysage'); check(pays.l === 297 && pays.h === 210 && pays.pl === 297 && pays.vu.endsWith('/ ' + pays.n), `paysage : la feuille ET le fichier sont couchés (${pays.pl} mm, ${pays.n} pages)`); await choisir('pdf-orientation', 'portrait');
        const portee = await choisir('pdf-contenu', 'portee'), tab = await choisir('pdf-contenu', 'tab');
        check(portee.cordes === 0 && portee.zone === 4 && tab.cordes === 6 && tab.zone !== 4, 'la portée seule, ou la tablature seule');
        await page.evaluate(() => { window.app.tabSeule = true; }); const tout = await choisir('pdf-contenu', 'tout'), ecran = await choisir('pdf-contenu', 'ecran'); await page.evaluate(() => { window.app.tabSeule = false; });
        check(tout.zone === 4 && ecran.zone !== 4, '« Portée et tablature » l\'imprime même en tablature seule à l\'écran, « Comme à l\'écran » la suit');
        const sansTitre = await bascule('pdf-avec-titres'); check(!sansTitre.textes.includes('Étude') && !sansTitre.textes.includes('Sor') && sansTitre.textes.includes('= 120'), 'sans titre ni artiste');
        const sansTempo = await bascule('pdf-avec-tempo'); check(!sansTempo.textes.includes('= 120') && !sansTempo.textes.some((t) => /majeur/.test(t)), 'sans tempo ni tonalité');
        const sansPage = await bascule('pdf-numeros-pages'); check(f0.n > 1 && sansPage.n > 1 && !sansPage.textes.some((t) => /^\d \/ \d$/.test(t)) && sansPage.octets.length < sansTempo.octets.length, 'sans numéros de page, dans l\'aperçu et dans le fichier');
        const sansNumero = await choisir('pdf-numeros', 'non'), gros = await choisir('pdf-chiffres', 'grande'); check(!sansNumero.textes.includes('2') && gros.chiffre > f0.chiffre * 1.15, 'sans numéros de mesure ; des chiffres plus grands');
        const partie = await bascule('pdf-partie-page'); check(partie.debuts.includes(5) && partie.debuts.length === partie.n && await page.evaluate(() => !window.app.editeur.partition.mesures[5].sautAvant), `une page par partie : le refrain (mesure 6) ouvre une page, sans toucher au morceau (${partie.debuts})`);
        await page.evaluate(() => { window.app.fermerFenetres(); window.app.ouvrirApercuPdf(); }); const garde = await feuille(); check(garde.octets.length === partie.octets.length && !garde.textes.includes('Étude') && await page.inputValue('#pdf-chiffres') === 'grande', 'tout est retenu à la réouverture');
        await page.click('#pdf-reinit'); await page.waitForTimeout(150); const origine = await feuille(); check(origine.textes.join('|') === f0.textes.join('|') && origine.l === 210 && origine.n === f0.n, '« Valeurs d\'origine » redonne exactement la première feuille');
        await page.evaluate(() => { window.app.fermerFenetres(); window.app.editeur.nouveau('piano'); window.app.ouvrirApercuPdf(); });
        check(await page.evaluate(() => ['ligne-pdf-contenu', 'ligne-pdf-chiffres', 'ligne-pdf-diagrammes'].every((id) => document.getElementById(id).hidden) && document.getElementById('pdf-partie-page').disabled), 'au piano, pas de choix de tablature ; sans parties nommées, « une page par partie » attend');
        check(A.erreurs.length === 0, 'aucune erreur JavaScript' + (A.erreurs.length ? ' — ' + A.erreurs.join(' | ') : ''));
    } finally { await A.fermer(); }
    bilan();
})().catch((e) => { console.error(e); process.exit(1); });
