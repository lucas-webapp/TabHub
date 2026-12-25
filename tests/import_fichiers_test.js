// Banc de l'IMPORT DE FICHIERS ÉTRANGERS — Guitar Pro (3 à 8) et MusicXML.
//
// LES FICHIERS D'ESSAI (tests/fichiers/) sont les nôtres : le même petit morceau écrit une fois et enregistré dans chaque format — .gp3/.gp4/.gp5
// par PyGuitarPro, .gp par alphaTab, .gpx par une fabrique BCFZ à nous, et une partition MusicXML à la façon des autres éditeurs (notation et
// tablature en double, petite note, trois voix au piano). Aucun n'est la tablature de quelqu'un.
//
// CE QUE CE BANC NE REFAIT PAS : la comparaison à grande échelle avec d'autres lecteurs (alphaTab sur 17 000 notes de Guitar Pro et 410 partitions
// MusicXML du corpus music21), faite une fois à l'écriture — voir README.md, « Ouvrir les tablatures des autres ». Ici, on protège ce résultat par l'exemple et par l'aller-retour.
const fs = require('fs'), path = require('path');
const creerHarnais = require('./_harness.js');
const { ouvrirApp } = require('./_page.js');
const FICHIERS = path.join(__dirname, 'fichiers');
const b64 = (nom) => fs.readFileSync(path.join(FICHIERS, nom)).toString('base64');

/** Dans la page : une partition en une ligne par mesure, assez précise pour qu'une note, une corde ou un effet de travers se voie. */
const OUTILS = `window.essai = async (o, nom, i = 0) => {
    const I = await import('/src/io/importation.js');
    const lu = await I.lireMorceauEtranger(new File([Uint8Array.from(atob(o), (c) => c.charCodeAt(0))], nom));
    const { partition: p, pertes } = I.partitionDepuis(lu, i);
    return { pistes: lu.pistes.map((x) => x.nom), instrument: p.piste.instrument, cordes: p.piste.accordage.cordes, accordage: p.piste.accordage.id, capo: p.piste.capo, meta: p.meta, pertes, mesures: p.mesures.map((m) => window.enClair(m)) };
};
window.enClair = (m) => {
    const note = (x) => x.corde + '/' + x.frette + (x.lien ? '~' + x.lien : '') + (x.bend ? 'b' + x.bend.demiTons : '') + (x.ghost ? 'x' : '') + (x.vibrato ? 'v' : '') + (x.harmonique ? 'o' : '') + (x.tapping ? 't' : '');
    const evt = (e) => e.duree.valeur + '.'.repeat(e.duree.points) + (e.duree.nolet ? 'n' + e.duree.nolet.dans : '') + (e.silence ? 'r' : '[' + e.notes.map(note).join() + ']') + (e.accord ? '«' + e.accord + '»' : '') + (e.palmMute ? 'PM' : '') + (e.accent ? '>' : '') + (e.laisserSonner ? 'LR' : '') + (e.arpege || '');
    const tete = [m.signature && m.signature.battements + '/' + m.signature.unite, m.annotation, m.repriseDebut && '|:', m.volta && 'fois ' + m.volta, m.repriseFin && ':|', m.repere, m.barre, m.levee && 'levée ' + m.levee].filter(Boolean).join(' ');
    return (tete + ' ' + m.voix.map((v) => v.evenements.map(evt).join(' ')).join(' // ')).trim();
};`;

const GUITARE = [
    '4/4 Couplet 8[5/0]PM 8[5/3]PM 8[4/2~hammer] 8[4/4] 8[3/5~slide] 8[3/7] 4[2/7b2]',
    '|: 2[2/0,3/2,4/3]«Am7»LRhaut 4[0/12o] 4r',
    'fois 1 :| 8n3[1/5] 8n3[1/7] 8n3[1/8] 4.[1/8v] 8[3/0x] 4[0/3]>',
    'fois 2 1[0/3,5/0~tie]',
    '3/4 4[5/0] 2[0/3]',
];

(async () => {
    const { page, erreurs, fermer } = await ouvrirApp();
    const h = creerHarnais();
    const check = (quoi, ok, detail = '') => h.check(ok, ok ? quoi : `${quoi} — ${detail}`);
    h.plan(53);
    await page.evaluate(OUTILS);
    const lire = (nom, i, sous = nom) => page.evaluate(([o, n, k]) => window.essai(o, n, k).catch((e) => ({ erreur: e.message })), [b64(nom), sous, i]);

    // ══ 1. Guitar Pro : le même morceau, cinq formats ══
    for (const [nom, manque] of [['essai.gp3', ['PM', '>', /(?<=\d)[vo]/g]], ['essai.gp4', []], ['essai.gp5', []], ['essai.gpx', []], ['essai.gp', []]]) {
        const r = await lire(nom, 0);
        // Ce que le format 3 ne savait pas dire n'y est pas ; ce que seuls les suivants disent (une seconde voix, un renvoi) y est en plus.
        const attendu = GUITARE.map((l) => manque.reduce((s, x) => s.replaceAll(x, ''), l));
        if (/gp5|gpx|gp$/.test(nom)) { attendu[1] += ' // 1[5/3]'; attendu[4] = attendu[4].replace('3/4', '3/4 daCapo'); }
        check(`${nom} : les deux pistes jouables, sans la batterie`, String(r.pistes) === 'Guitare,Basse', r.erreur || String(r.pistes));
        check(`${nom} : titre, artiste et tempo`, r.meta?.titre === "Morceau d'essai" && r.meta.artiste === 'Élise' && r.meta.tempo === 96, JSON.stringify(r.meta));
        check(`${nom} : l'accordage reconnu et le capodastre`, r.accordage === 'dropD' && r.capo === 2, `${r.accordage} ${r.capo}`);
        check(`${nom} : note à note, effets compris`, JSON.stringify(r.mesures) === JSON.stringify(attendu), JSON.stringify(r.mesures));
        const b = await lire(nom, 1);
        check(`${nom} : l'autre piste est une basse`, b.instrument === 'basse4' && b.mesures.length === 5 && b.mesures.every((m) => /3\/3/.test(m)), JSON.stringify(b));
    }
    const perdu = await lire('essai.gp5', 0);
    check('Ce qui n\'est pas repris est compté', String(perdu.pertes) === '1 changement de tempo,1 petite note', String(perdu.pertes));
    check('Le contenu décide, pas le nom', JSON.stringify((await lire('essai.gp', 0, 'renomme.gp5')).mesures) === JSON.stringify((await lire('essai.gp', 0)).mesures));

    // ══ 2. MusicXML ══
    const xml = await lire('essai.musicxml', 0), mxl = await lire('essai.mxl', 0);
    check('MusicXML : notation et tablature ne font qu\'une guitare', JSON.stringify(xml.mesures) === JSON.stringify([
        '4/4 A 8[5/0]«Em7»PM 8[5/3]PM 8[4/2~hammer] 8[4/4] 8n3[2/0] 8n3[2/2] 8n3[2/4] 4[0/0~tie,1/0~tie]',
        '|: 2[0/0,1/0] 2[1/3]«Bb7/D»', 'fois 1 :| 1[2/0]', 'fois 2 finale 1[2/0]']), xml.erreur || JSON.stringify(xml.mesures));
    check('« Noire pointée = 60 » : le tempo et son unité', xml.meta.tempo === 90 && xml.meta.uniteTempo === 'noirePointee' && xml.meta.titre === 'Essai & notation', JSON.stringify(xml.meta));
    check('.mxl : le même, compressé', JSON.stringify(mxl.mesures) === JSON.stringify(xml.mesures), mxl.erreur || '');
    const piano = await lire('essai.musicxml', 1);
    check('Trois voix au piano : la troisième se fond dans SA main, liée par-dessus l\'autre', piano.instrument === 'piano' && piano.mesures[0] === '4/4 A 2[0/79,0/71~tie] 2[0/78,0/71] // 1[0/43]', JSON.stringify(piano.mesures[0]));

    // ══ 3. Ce que TabHub ne sait pas écrire tel quel ══
    const fabrique = (notes, { attributs = '', temps = '4/4', suite = '' } = {}) => {
        const [b, u] = temps.split('/');
        return `<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Violon</part-name></score-part></part-list><part id="P1"><measure number="1"><attributes><divisions>16</divisions><time><beats>${b}</beats><beat-type>${u}</beat-type></time>${attributs}</attributes>${notes}</measure>${suite}</part></score-partwise>`;
    };
    const n = (p, d, type, { v = 1, dans = '', apres = '' } = {}) => `<note>${dans}${p === 'r' ? '<rest/>' : `<pitch><step>${p[0]}</step><octave>${p[1]}</octave></pitch>`}<duration>${d}</duration><voice>${v}</voice><type>${type}</type>${apres}</note>`;
    const lireTexte = (t, nom = 'x.musicxml') => page.evaluate(([o, k]) => window.essai(btoa(o), k).catch((e) => ({ erreur: e.message })), [t, nom]);

    let r = await lireTexte(fabrique(n('E4', 1, '64th') + n('F4', 1, '64th') + n('G4', 2, '32nd') + n('A4', 12, 'eighth', { apres: '<dot/>' }) + n('C5', 48, 'half', { apres: '<dot/>' })));
    check('Des quadruples croches : la mesure reste juste, la note sans place est comptée', /32\[/.test(r.mesures[0]) && String(r.pertes) === '1 note trop brève', JSON.stringify(r));
    r = await lireTexte(fabrique('<forward><duration>48</duration></forward>' + n('G4', 3, '32nd', { apres: '<dot/>' }) + n('G4', 2, '32nd').repeat(6)));
    check('Un reste d\'une quadruple croche est absorbé : la mesure est pleine', /32\.\[0\/3\]$/.test(r.mesures[0]), JSON.stringify(r));
    r = await lireTexte(fabrique(n('G4', 64, 'whole') + n('r', 4, '16th')));
    check('Un silence après la fin de la mesure ne la fait pas déborder', r.mesures[0] === '4/4 1[0/3]', JSON.stringify(r));
    r = await lireTexte(fabrique(n('G4', 128, 'breve'), { temps: '4/2' }));
    check('Une carrée devient deux rondes liées', r.mesures[0] === '4/2 1[0/3~tie] 1[0/3]', JSON.stringify(r));
    r = await lireTexte(fabrique('<forward><duration>16</duration></forward>' + n('G4', 16, 'quarter')));
    check('Les trous deviennent des silences', /^4\/4 4r 4\[0\/3\] 2r$/.test(r.mesures[0]), JSON.stringify(r));
    r = await lireTexte(fabrique(n('G4', 64, 'whole') + '<harmony><offset>-32</offset><root><root-step>C</root-step></root><kind>major</kind></harmony>'));
    check('Un accord au milieu d\'une ronde : deux blanches liées, la seconde le porte', r.mesures[0] === '4/4 2[0/3~tie] 2[0/3]«C»', JSON.stringify(r));
    r = await lireTexte(fabrique(n('G4', 16, 'quarter'), { suite: `<measure number="2">${n('A4', 64, 'whole')}</measure>` }));
    check('Une première mesure incomplète est une levée', r.mesures[0] === '4/4 levée 1 4[0/3]' && r.mesures[1] === '1[0/5]', JSON.stringify(r));
    r = await lireTexte(fabrique(n('G4', 64, 'whole') + '<backup><duration>64</duration></backup>' + n('E4', 64, 'whole', { v: 2 }) + '<backup><duration>64</duration></backup>' + n('C4', 32, 'half', { v: 3 }) + n('D4', 32, 'half', { v: 3 })));
    check('Une troisième voix se fond dans la seconde', /\/\/ 2\[.*~tie.*\] 2\[/.test(r.mesures[0]) && !r.pertes.length, JSON.stringify(r));
    r = await lireTexte(fabrique(n('E2', 16, 'quarter') + n('G2', 16, 'quarter') + n('B2', 16, 'quarter') + n('E3', 16, 'quarter')));
    check('Des hauteurs sans tablature : la main se place seule, sans sauter', r.instrument === 'guitare' && /5\/0.*5\/3.*4\/2.*3\/2/.test(r.mesures[0]), JSON.stringify(r));
    r = await lireTexte(fabrique(n('A0', 64, 'whole')));
    check('Trop grave pour nos manches : au piano', r.instrument === 'piano' && r.mesures[0] === '4/4 1[0/21]', JSON.stringify(r));
    r = await lireTexte(fabrique(n('B4', 64, 'whole'), { attributs: '<transpose><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose>' }));
    check('Un instrument transpositeur : la note qu\'on ENTEND', r.mesures[0] === '4/4 1[0/5]', JSON.stringify(r));
    const temps = fabrique(n('G4', 64, 'whole')).replace(/<part id="P1"><measure number="1">/, '<measure number="1"><part id="P1">').replace('</measure></part>', '</part></measure>').replaceAll('score-partwise', 'score-timewise');
    check('L\'autre façon de ranger MusicXML (par mesures)', (await lireTexte(temps)).mesures?.[0] === '4/4 1[0/3]', JSON.stringify(await lireTexte(temps)));

    // ══ 4. NOS EXPORTS SE RELISENT À L'IDENTIQUE ══
    // 150 morceaux tirés au hasard : instruments, capodastre, deux voix, triolets, tous les effets, reprises, maisons, levée, repères.
    const ar = await page.evaluate(async () => {
        const S = await import('/src/model/score.js'), X = await import('/src/io/musicxml.js'), I = await import('/src/io/importation.js'), D = await import('/src/model/duration.js');
        let g = 1;
        const al = () => { g = (g * 1103515245 + 12345) & 0x7fffffff; return g / 0x7fffffff; }, un = (l) => l[Math.floor(al() * l.length)], f = (p) => al() < p;
        const ecarts = []; let notes = 0;
        for (let k = 0; k < 150; k++) {
            g = k * 7919 + 17;
            const p = S.creerPartition(un(['guitare', 'guitare', 'basse4', 'basse5', 'piano'])), piano = p.piste.instrument === 'piano', nc = p.piste.accordage.cordes.length;
            Object.assign(p.meta, { titre: `Essai ${k}`, tempo: un([60, 94.5, 141]), ternaire: f(0.3) }); if (f(0.2)) p.meta.uniteTempo = 'noirePointee';
            if (!piano && f(0.3)) p.piste.capo = un([1, 2, 5]);
            let sig; p.mesures = [];
            for (let i = 0; i < 6; i++) {
                const m = S.creerMesure({ voix: [] });
                if (!i || f(0.2)) m.signature = { ...(sig = un([{ battements: 4, unite: 4 }, { battements: 3, unite: 4 }, { battements: 6, unite: 8 }, { battements: 7, unite: 8 }, { battements: 2, unite: 2 }])) };
                if (!i || f(0.1)) { m.armure = un([-3, 0, 2, 5]); m.mode = un(['majeur', 'mineur']); }
                if (f(0.15)) m.annotation = un(['Couplet 1', 'Pont & fin']); if (f(0.15)) m.repere = un(['segno', 'coda', 'daCapo', 'dalSegno', 'alCoda', 'fine']); if (f(0.1) && i !== 2) m.barre = un(['double', 'finale']); if (i && f(0.1)) m.sautAvant = true;
                if (i === 1) m.repriseDebut = true; if (i === 2 && f(0.5)) { m.volta = [1]; m.repriseFin = true; m.nbFois = un([2, 3]); } if ((i === 3 || i === 4) && p.mesures[2].volta) m.volta = [2, 3];
                if (!i && f(0.3)) m.levee = 1;
                for (let v = 0, nv = f(0.3) ? 2 : 1; v < nv; v++) {
                    const evenements = [];
                    for (let reste = m.levee || D.noiresParMesure(sig); reste > 1e-9;) {
                        const d = un([1, 2, 4, 8, 16, 32].flatMap((valeur) => (valeur < 16 ? [0, 1] : [0]).map((points) => ({ valeur, points, nolet: null }))).filter((x) => D.dureeEnNoires(x) <= reste + 1e-9));
                        const triolet = !d.points && [4, 8].includes(d.valeur) && 2 * D.dureeEnNoires(d) <= reste + 1e-9 && f(0.15);
                        for (let z = 0; z < (triolet ? 3 : 1); z++) {
                            const silence = f(0.12), e = S.creerEvenement({ ...d, nolet: triolet ? { dans: 3, valent: 2 } : null }, [], { silence }), prises = new Set();
                            for (let q = silence ? 0 : un([1, 1, 1, 2, 3]); q > 0; q--) {
                                const corde = piano ? 0 : Math.floor(al() * nc), frette = piano ? 40 + Math.floor(al() * 40) : Math.floor(al() * 13), cle = piano ? frette : corde;
                                if (prises.has(cle)) continue; prises.add(cle); notes++;
                                const x = S.creerNote(corde, frette, {});
                                if (!piano) { if (f(0.1)) x.vibrato = true; if (f(0.08)) x.tapping = true; if (f(0.06)) x.bend = { demiTons: un([1, 2, 3]) }; if (f(0.05)) x.ghost = true; else if (f(0.05)) x.harmonique = true; }
                                if (f(0.3)) x.lien = un(piano ? ['tie'] : ['tie', 'hammer', 'pull', 'slide']);
                                e.notes.push(x);
                            }
                            if (!silence) { for (const a of ['palmMute', 'accent', 'staccato']) if (f(0.08)) e[a] = true; if (f(0.06)) e.laisserSonner = true; if (e.notes.length > 1 && f(0.15)) e.arpege = un(['haut', 'bas']); if (f(0.1)) e.nuance = un(['pp', 'p', 'mf', 'f']); }
                            if (f(0.12)) e.accord = un(['Am', 'C', 'F#m7', 'Gmaj7', 'Dadd9', 'Esus4', 'Bb7', 'C/G', 'Am7b5']);
                            evenements.push(e);
                        }
                        reste -= D.dureeEnNoires(d) * (triolet ? 2 : 1);
                    }
                    m.voix.push({ evenements });
                }
                p.mesures.push(m);
            }
            // Les liaisons qui n'arrivent nulle part sont retirées, comme le fait l'éditeur.
            for (let v = 0; v < 2; v++) {
                const suite = p.mesures.flatMap((m, i) => (m.voix[v]?.evenements || []).map((e) => ({ e, i })));
                const prises = new Set();
                suite.forEach(({ e, i }, j) => { const s = suite[j + 1], apres = s && s.i - i <= 1 ? s.e.notes : []; for (const x of e.notes) {
                    if (x.lien === 'tie' && f(0.9)) { const y = apres.find((o) => piano || o.corde === x.corde); if (y && !prises.has(y) && !(piano && apres.length > 1)) { y.frette = x.frette; prises.add(y); } }
                    const a = x.lien && S.noteLiee(x, apres, piano);
                    if (!a || (x.lien === 'tie') !== (a.frette === x.frette)) x.lien = null; else if (x.lien !== 'tie' && x.lien !== 'slide') x.lien = a.frette > x.frette ? 'hammer' : 'pull';
                } if (e.laisserSonner && e.notes.every((x) => x.lien === 'tie')) delete e.laisserSonner; });
            }
            const a = S.normaliser(JSON.parse(JSON.stringify(p)));
            // Ce que le format ne porte pas, ou qui se dit deux fois : identifiants, dates, signature et nuance répétées, barre sous une reprise.
            const net = (q) => {
                const o = JSON.parse(JSON.stringify(q)); delete o.meta.creeLe; delete o.meta.modifieLe; let s = null, t = null, nuance = null;
                for (const m of o.mesures) {
                    delete m.id; const z = JSON.stringify(m.signature), y = `${m.armure}/${m.mode}`;
                    if (m.signature) { if (z === s) m.signature = null; s = z; } if (m.armure != null) { if (y === t) m.armure = m.mode = null; t = y; }
                    if (m.repriseFin) m.barre = null; if (m.voix[1] && !m.voix[1].evenements.some((e) => e.notes.length)) m.voix.length = 1;
                    for (const v of m.voix) for (const e of v.evenements) { delete e.id; e.notes.forEach((x) => delete x.id); e.notes.sort((x, y2) => x.corde - y2.corde || y2.frette - x.frette); if (e.nuance === nuance) e.nuance = null; nuance = e.nuance || nuance; }
                }
                return JSON.stringify(o);
            };
            const { partition: b, pertes } = I.partitionDepuis(await I.lireMorceauEtranger(new File([X.genererMusicXML(a)], 'x.xml')));
            if (net(a) !== net(b) || pertes.length) { const [x, y] = [net(a), net(b)]; let i = 0; while (x[i] === y[i]) i++; ecarts.push(`${k} : …${x.slice(i - 40, i + 40)} → …${y.slice(i - 10, i + 40)} ${pertes}`); }
        }
        return { ecarts, notes };
    });
    check(`Nos exports MusicXML se relisent à l'identique (150 morceaux, ${ar.notes} notes)`, ar.notes > 3000 && !ar.ecarts.length, `${ar.ecarts.length} écart(s) : ${ar.ecarts.slice(0, 3).join(' | ')}`);

    // ══ 5. Fichiers abîmés : un message, jamais un plantage ni un écran figé ══
    const casse = await page.evaluate(async (fichiers) => {
        const I = await import('/src/io/importation.js'), autres = []; let essais = 0, pire = 0, g = 5;
        const al = (n) => { g = (g * 1103515245 + 12345) & 0x7fffffff; return (g >> 8) % n; };
        for (const [nom, o] of fichiers) {
            const source = Uint8Array.from(atob(o), (c) => c.charCodeAt(0));
            for (let k = 0; k < 60; k++) {
                let a = source.slice();
                if (k % 3 === 0) a = a.slice(0, al(a.length)); else for (let q = 0; q <= al(4); q++) a[al(a.length)] = al(256);
                const t = performance.now(); essais++;
                try { const lu = await I.lireMorceauEtranger(new File([a], nom)); lu.pistes.forEach((_, i) => I.partitionDepuis(lu, i)); } catch (e) { if (!(e instanceof I.ErreurImport)) autres.push(`${nom} ${k} ${e.message}`); }
                pire = Math.max(pire, performance.now() - t);
            }
        }
        return { essais, autres, pire };
    }, fs.readdirSync(FICHIERS).map((f) => [f, b64(f)]));
    check(`${casse.essais} fichiers mutilés : toujours un message clair`, casse.essais === 420 && !casse.autres.length, casse.autres.slice(0, 3).join(' | '));
    check('… et vite', casse.pire < 1500, `${Math.round(casse.pire)} ms`);
    const depart = Date.now();
    r = await lireTexte(fabrique(n('G4', 99999999, 'quarter')));
    const attente = Date.now() - depart;
    check('Une durée absurde est refusée aussitôt', /abîmé/.test(r.erreur || '') && attente < 150, `${attente} ms ${JSON.stringify(r).slice(0, 200)}`);
    r = await lireTexte(fabrique(`<note><unpitched/><duration>64</duration><voice>1</voice><type>whole</type></note>`));
    check('Une batterie seule : c\'est dit', /batterie/.test(r.erreur || ''), JSON.stringify(r).slice(0, 200));
    r = await lireTexte('bonjour', 'x.gp5');
    check('Un fichier quelconque : les formats acceptés sont nommés', /Guitar Pro.*MusicXML.*MIDI/.test(r.erreur || ''), JSON.stringify(r));

    // ══ 6. À l'écran ══
    const titre = () => page.evaluate(() => window.app?.editeur?.partition.meta.titre ?? document.querySelector('.onglet.actif, [role="tab"][aria-selected="true"]')?.textContent.trim());
    const choisir = (...noms) => page.setInputFiles('#entree-fichier', noms.map((f) => path.join(FICHIERS, f)));
    const avant = await titre();
    await choisir('essai.gp5');
    await page.waitForSelector('#fenetre-piste:not([hidden])');
    const pistes = await page.$$eval('#liste-pistes button', (l) => l.map((b) => b.innerText.replace(/\s*\n\s*/g, ' | ')));
    check('Plusieurs instruments : on choisit, avec de quoi les reconnaître', pistes.length === 2 && pistes[0] === 'Guitare | 6 cordes · 22 notes' && /^Basse \| 4 cordes/.test(pistes[1]), JSON.stringify(pistes));
    await page.click('#fenetre-piste [data-fermer]');
    check('Refermer n\'ouvre rien', await titre() === avant && await page.isHidden('#fenetre-piste'), await titre());
    await choisir('essai.gp5');
    await page.click('#liste-pistes button >> nth=1');
    await page.waitForFunction(() => /Importé/.test(document.getElementById('message').textContent));
    const message = await page.textContent('#message');
    check('Le morceau s\'ouvre, et ce qui manque est dit', await titre() !== avant && /non repris : 1 changement de tempo/.test(message), `${await titre()} — ${message}`);

    check('Aucune erreur dans la page', erreurs.length === 0, erreurs.join(' | '));
    await fermer();
    h.bilan();
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
