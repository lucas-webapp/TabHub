// Banc de l'EXPORT/IMPORT MIDI — le format d'échange qu'aucun séquenceur, DAW ou logiciel de
// notation ne pouvait jusqu'ici recevoir ni fournir à TabHub.
//
// CE QU'IL PROTÈGE. Le modèle raisonne déjà en hauteurs MIDI (voir model/theory.js) : la partie
// difficile — faire correspondre corde/case à une hauteur réelle — est déjà résolue ailleurs dans
// l'application (audio, transposition). Ce banc éprouve donc surtout ce qui est VRAIMENT nouveau :
//   • l'ALLER-RETOUR musical (pas structurel — le doigté corde/case peut légitimement changer, la
//     MUSIQUE non) : hauteurs, accords, liaisons de prolongation, y compris À CHEVAL sur une barre
//     de mesure (jamais tronquée, même sur plusieurs mesures pleines) ;
//   • le REPLI sur une position de manche — la même règle que transposerMorceau — et l'ABANDON
//     explicite, compté, d'une hauteur qu'aucune corde n'atteint (jamais une case inventée) ;
//   • la lecture d'un VRAI fichier MIDI extérieur (RUNNING STATUS compris, la convention qu'utilisent
//     la plupart des séquenceurs et que genererMidi, lui, n'a pas besoin d'écrire) ;
//   • le geste complet à l'écran : un clic télécharge un .mid, en réimporter un reconstruit une
//     partition jouable, un fichier corrompu prévient au lieu de planter ;
//   • L'EXPORT PAR SECTION (comme HarmoHub, retour utilisateur) : un morceau à plusieurs parties
//     (voir model/score.js#sectionsDe, d'après les annotations) propose un fichier unique — avec un
//     REPÈRE par section, même alors — ou un fichier PAR section, chacune sur SA PROPRE timeline à 0 ;
//   • L'IMPORT À LA SUITE (même retour utilisateur) : un .mid peut REMPLACER le morceau en cours,
//     comme avant, ou s'y AJOUTER comme une nouvelle partie annotée, sans toucher à ce qui existe.

const fs = require('fs');
const os = require('os');
const path = require('path');
const creerHarnais = require('./_harness.js');
const { ouvrirApp } = require('./_page.js');
const { check, exiger, plan, bilan } = creerHarnais('MIDI');

(async () => {
    plan(84);
    const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'tabhub-midi-'));
    const { page, erreurs, fermer } = await ouvrirApp();
    try {
        // --- Le moteur, hors interface : tout ce qui ne demande ni téléchargement ni DOM -------------
        const r = await page.evaluate(async () => {
            const m = await import('/src/model/score.js');
            const midi = await import('/src/io/midi.js');
            const notesDe = (p) => m.aplatir(p).filter(e => !e.ref.silence).reduce((t, e) => t + e.ref.notes.length, 0);

            // 1. Aller-retour : hauteurs, accord, liaison à travers la barre de mesure ----------------
            const ed = window.app.editeur;
            ed.nouveau('guitare');
            const m0 = m.creerMesure({ signature: { battements: 4, unite: 4 }, armure: 0, mode: 'majeur' });
            m0.voix[0].evenements = [
                m.creerEvenement({ valeur: 4 }, [m.creerNote(0, 0)]),
                m.creerEvenement({ valeur: 4 }, [m.creerNote(0, 2)]),
                m.creerEvenement({ valeur: 4 }, [m.creerNote(0, 3), m.creerNote(1, 0)]),   // accord
                m.creerEvenement({ valeur: 4 }, [m.creerNote(0, 0, { lien: 'tie' })]),      // liée à la mesure suivante
            ];
            const m1 = m.creerMesure({});
            m1.voix[0].evenements = [m.creerEvenement({ valeur: 4 }, [m.creerNote(0, 0)])];
            ed.partition.mesures = [m0, m1];
            ed.partition.meta.tempo = 100;
            ed.partition.meta.titre = 'Banc MIDI';
            ed.prevenir('document');

            const hauteursDe = (p) => m.aplatir(p).filter(e => !e.ref.silence)
                .map(e => e.ref.notes.map(n => m.hauteurDeNote(p, n)).sort((a, b) => a - b).join('+'));
            const avantHauteurs = hauteursDe(ed.partition);
            const octets = midi.genererMidi(ed.partition);
            const analyse = midi.analyserMidi(octets);
            const { partition: reimportee } = midi.construirePartitionDepuisMidi(analyse, 'guitare', ed.partition.piste.accordage, 0);

            // 2. Note tenue sur TROIS mesures pleines (12 noires, 4/4) : jamais tronquée -------------
            const rLongue = midi.construirePartitionDepuisMidi({
                division: 480, tempo: 120, titre: null,
                signatures: [{ noires: 0, battements: 4, unite: 4 }],
                notes: [{ pitch: 64, debutNoires: 0, finNoires: 12 }],
            }, 'guitare');
            const dureeLongue = m.aplatir(rLongue.partition).filter(e => !e.ref.silence).reduce((t, e) => t + e.duree, 0);

            // 3. Hauteur hors du manche (basse4 standard, Mi1..Sol2) : abandonnée, comptée -----------
            const rHaute = midi.construirePartitionDepuisMidi({
                division: 480, tempo: 120, titre: null,
                signatures: [{ noires: 0, battements: 4, unite: 4 }],
                notes: [{ pitch: 108, debutNoires: 0, finNoires: 1 }],
            }, 'basse4');   // accordage par défaut (standard) : peu importe ici, seule la portée du manche compte

            // 4. Même hauteur, deux instruments -> deux doigtés (l'accordage est bien respecté) ------
            const analysePetite = {
                division: 480, tempo: 120, titre: null,
                signatures: [{ noires: 0, battements: 4, unite: 4 }],
                notes: [{ pitch: 43, debutNoires: 0, finNoires: 1 }],
            };
            const noteDe = (p) => p.mesures[0].voix[0].evenements.find(e => e.notes.length)?.notes[0];
            const fretGuitare = noteDe(midi.construirePartitionDepuisMidi(analysePetite, 'guitare').partition);
            const fretBasse = noteDe(midi.construirePartitionDepuisMidi(analysePetite, 'basse4').partition);

            // 5. Octets illisibles -> message clair, pas une exception qui remonte n'importe comment --
            let erreurClaire = null;
            try { midi.analyserMidi(new Uint8Array([1, 2, 3, 4])); } catch (e) { erreurClaire = e.message; }

            // 6. RUNNING STATUS, à la main (la convention de la plupart des vrais fichiers MIDI,
            // que genererMidi lui-même n'utilise pas) : deux notes, la seconde SANS octet de statut --
            const MThd = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0x01, 0xe0];
            const evts = [
                0x00, 0x90, 60, 100,
                0x00, 64, 100,            // running status : pas de 0x90 ici
                0x87, 0x40, 60, 0,        // delta 960 (VLQ) : note-off do
                0x00, 64, 0,              // running status : note-off mi
                0x00, 0xff, 0x2f, 0x00,
            ];
            const MTrk = [0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, evts.length, ...evts];
            const analyseRS = midi.analyserMidi(new Uint8Array([...MThd, ...MTrk]));

            return {
                enteteOK: [...octets.slice(0, 4)].map(o => String.fromCharCode(o)).join('') === 'MThd',
                hauteursEgales: JSON.stringify(avantHauteurs) === JSON.stringify(hauteursDe(reimportee)),
                titreOK: reimportee.meta.titre === 'Banc MIDI', tempoOK: reimportee.meta.tempo === 100,
                dureeLongue, nbMesuresLongue: rLongue.partition.mesures.length,
                abandonneesHaute: rHaute.abandonnees, notesHaute: notesDe(rHaute.partition),
                fretGuitare, fretBasse,
                erreurClaire,
                nbNotesRS: analyseRS.notes.length,
                pitchesRS: analyseRS.notes.map(n => n.pitch).sort(),
                dureesRS: analyseRS.notes.map(n => n.finNoires - n.debutNoires),
            };
        });

        check(r.enteteOK, 'genererMidi écrit bien un en-tête « MThd » valide');
        exiger(r.hauteursEgales, 'ALLER-RETOUR MUSICAL : hauteurs, accord et liaison (même à travers la barre de mesure) reviennent identiques');
        check(r.titreOK, 'le titre survit (méta-évènement de nom de piste)');
        check(r.tempoOK, 'le tempo survit (méta-évènement de tempo)');
        check(r.dureeLongue === 12, 'une note tenue sur 12 noires (3 mesures pleines) n\'est JAMAIS tronquée');
        check(r.nbMesuresLongue === 3, 'et occupe bien exactement 3 mesures, pas plus, pas moins');
        check(r.abandonneesHaute === 1 && r.notesHaute === 0, 'une hauteur hors du manche est abandonnée et COMPTÉE, jamais placée n\'importe où');
        check(r.fretGuitare.corde !== r.fretBasse.corde || r.fretGuitare.frette !== r.fretBasse.frette,
            'la même hauteur MIDI se doigte différemment selon l\'instrument visé (l\'accordage est bien pris en compte)');
        check(/illisible|MIDI/i.test(r.erreurClaire || ''), 'des octets qui ne sont pas un fichier MIDI affichent un message clair, pas une exception muette');
        check(r.nbNotesRS === 2 && JSON.stringify(r.pitchesRS) === '[60,64]', 'le RUNNING STATUS (deux notes, la seconde sans octet de statut répété) se lit correctement');
        check(r.dureesRS.every(d => Math.abs(d - 2) < 1e-9), 'et les durées (delta-tics codés en VLQ) sont exactes');

        // --- Cohérence de doigté par ZONE DE MANCHE (guitare/basse), hors interface ------------------
        const rz = await page.evaluate(async () => {
            const instr = await import('/src/model/instruments.js');
            const midi = await import('/src/io/midi.js');
            const accord = instr.ACCORDAGES.guitare.find(a => a.id === 'standard');   // [64,59,55,50,45,40]
            const analyseDe = (pitches) => ({
                notes: pitches.map(p => ({ pitch: p, debutNoires: 0, finNoires: 1 })),
                signatures: [{ noires: 0, battements: 4, unite: 4 }], tempo: 120, titre: null,
            });

            // pitch 64 : jouable sur les SIX cordes (fret0 corde0 ... fret24 corde5) -> une zone
            // candidate sur toute la largeur du manche. pitch 40 : atteignable SEULEMENT à vide sur
            // la corde grave -> isolée en zone [0,5]. 20/95 : hors de portée (absMin=40, absMax=88).
            const zTropGraveAigu = midi.analyserZonesManche(analyseDe([20, 95, 40, 64]), 'guitare', accord, 0);
            const zToutHorsPortee = midi.analyserZonesManche(analyseDe([10, 20, 100]), 'guitare', accord, 0);
            const zUneSeule = midi.analyserZonesManche(analyseDe([40]), 'guitare', accord, 0);

            const noteDe = (res) => res.partition.mesures[0].voix[0].evenements[0].notes[0];
            const sansZone = noteDe(midi.construirePartitionDepuisMidi(analyseDe([64]), 'guitare', accord, 0, null));
            const avecZone = noteDe(midi.construirePartitionDepuisMidi(analyseDe([64]), 'guitare', accord, 0, { debut: 15, fin: 20 }));
            const contrainte = midi.construirePartitionDepuisMidi(analyseDe([40]), 'guitare', accord, 0, { debut: 15, fin: 20 });

            return {
                totalNotes: zTropGraveAigu.totalNotes, tropGraves: zTropGraveAigu.tropGraves, tropAigues: zTropGraveAigu.tropAigues,
                zonesReachable: zTropGraveAigu.zones.map(z => z.reachable),
                nZonesHorsPortee: zToutHorsPortee.zones.length,
                nZonesUneSeule: zUneSeule.zones.length, zoneUnique: zUneSeule.zones[0],
                sansZone: { corde: sansZone.corde, frette: sansZone.frette },
                avecZone: { corde: avecZone.corde, frette: avecZone.frette },
                abandonneeParZone: contrainte.abandonnees,
                notesPlaceesParZone: contrainte.partition.mesures[0].voix[0].evenements[0].notes.length,
            };
        });

        check(rz.totalNotes === 4 && rz.tropGraves === 1 && rz.tropAigues === 1,
            'analyserZonesManche compte juste les notes hors de portée de l\'instrument (une trop grave, une trop aiguë)');
        check(rz.zonesReachable.length === 5 && rz.zonesReachable[0] === 2,
            'les 5 tranches du manche sont candidates dès qu\'une hauteur s\'y joue sur une corde ou une autre, celle du sillet cumulant les deux notes qui s\'y jouent');
        check(rz.nZonesHorsPortee === 0, 'quand AUCUNE note du fichier n\'entre dans la portée de l\'instrument, aucune zone n\'est proposée (rien à choisir)');
        check(rz.nZonesUneSeule === 1 && rz.zoneUnique.debut === 0 && rz.zoneUnique.fin === 5,
            'une note isolée à une seule position (corde grave à vide) ne rend qu\'UNE seule zone pertinente');
        exiger(rz.sansZone.corde === 0 && rz.sansZone.frette === 0, 'sans zone, la case la plus BASSE gagne, quelle que soit la corde (comportement historique)');
        exiger(rz.avecZone.corde === 4 && rz.avecZone.frette === 19,
            'LE CŒUR DU CÂBLAGE : avec la zone case15-case20, seule la corde qui y tombe (ici la 5e, case 19) est choisie — jamais la case la plus basse hors zone');
        check(rz.abandonneeParZone === 1 && rz.notesPlaceesParZone === 0,
            'une note hors de la zone CHOISIE (mais atteignable ailleurs sur le manche) est abandonnée, comme une note vraiment hors de portée');

        // --- Sections : découpage, extrait décalé à 0, liaison coupée à la borne, repères -----------
        const rs = await page.evaluate(async () => {
            const m = await import('/src/model/score.js');
            const midi = await import('/src/io/midi.js');
            const sortie = {};

            const sansAnnotation = m.creerPartition('guitare');
            sansAnnotation.mesures = Array.from({ length: 4 }, () => m.creerMesure());
            sortie.uneSeuleSection = m.sectionsDe(sansAnnotation).length;

            const p = m.creerPartition('guitare');
            p.mesures = Array.from({ length: 8 }, () => m.creerMesure());
            p.mesures[3].annotation = 'Refrain';   // intro (0-2) SANS titre, puis Refrain (3-7)
            const sections = m.sectionsDe(p);
            sortie.decoupage = sections.map(s => ({ titre: s.titre, debut: s.debut, fin: s.fin }));

            // Une note dans la 2e section, décodée seule : doit démarrer à noires=0 (pas 12, sa
            // position dans le morceau ENTIER) — c'est toute la promesse d'« une timeline à 0 ».
            const pNote = m.creerPartition('guitare');
            const mA = m.creerMesure({ voix: [{ evenements: [m.creerEvenement({ valeur: 1 }, [m.creerNote(0, 1)])] }] });
            const mB = m.creerMesure({ annotation: 'Refrain', voix: [{ evenements: [m.creerEvenement({ valeur: 1 }, [m.creerNote(0, 5)])] }] });
            pNote.mesures = [mA, mB];
            const secNote = m.sectionsDe(pNote);
            const octetsExtrait = midi.genererMidi(pNote, { debut: secNote[1].debut, fin: secNote[1].fin });
            sortie.extraitDebutA0 = midi.analyserMidi(octetsExtrait).notes[0]?.debutNoires;

            // Liaison qui franchirait la borne de section : coupée nette (1 noire), jamais fusionnée
            // avec la note de la section suivante qui n'existe pas dans ce fichier-là.
            const pTie = m.creerPartition('guitare');
            const nLiee = m.creerNote(0, 3); nLiee.lien = 'tie';
            const mC = m.creerMesure({ voix: [{ evenements: [m.creerEvenement({ valeur: 4 }, [nLiee])] }] });
            const mD = m.creerMesure({ annotation: 'Pont', voix: [{ evenements: [m.creerEvenement({ valeur: 4 }, [m.creerNote(0, 3)])] }] });
            pTie.mesures = [mC, mD];
            const secTie = m.sectionsDe(pTie);
            const octetsCoupes = midi.genererMidi(pTie, { debut: secTie[0].debut, fin: secTie[0].fin });
            const noteCoupee = midi.analyserMidi(octetsCoupes).notes[0];
            sortie.dureeCoupeeALaBorne = noteCoupee ? (noteCoupee.finNoires - noteCoupee.debutNoires) : null;

            // Un fichier PAR section : indépendantes, chacune décodée dès noires=0.
            const fichiers = midi.genererMidiSections(p);
            sortie.nFichiers = fichiers.length;
            sortie.titresFichiers = fichiers.map(f => f.titre);
            sortie.nomsDistincts = new Set(fichiers.map(f => f.nom)).size === fichiers.length;

            // Fichier UNIQUE : des repères MIDI (0x06) marquent chaque section, même sans fichier
            // séparé — le texte brut suffit à les retrouver dans les octets pour cette sonde.
            const marqueurs = sections.map((s, i) => ({ mesure: s.debut, titre: s.titre || `Partie ${i + 1}` }));
            const octetsUnique = midi.genererMidi(p, { marqueurs });
            const texteUnique = String.fromCharCode(...octetsUnique);
            sortie.repereePartie1 = texteUnique.includes('Partie 1');
            sortie.repereRefrain = texteUnique.includes('Refrain');

            return sortie;
        });

        check(rs.uneSeuleSection === 1, 'un morceau sans annotation ne forme qu\'UNE section (aucun découpage possible)');
        check(JSON.stringify(rs.decoupage) === JSON.stringify([{ titre: '', debut: 0, fin: 2 }, { titre: 'Refrain', debut: 3, fin: 7 }]),
            'une intro SANS titre (avant la première annotation) forme sa propre section, jamais absorbée dans la suivante');
        check(rs.extraitDebutA0 === 0, 'une section exportée seule démarre bien sa PROPRE timeline à 0, comme HarmoHub — pas à sa position dans le morceau entier');
        check(rs.dureeCoupeeALaBorne === 1, 'une liaison qui franchirait la borne de la section est coupée NETTE (1 noire), jamais fusionnée avec une note d\'une autre section absente du fichier');
        check(rs.nFichiers === 2 && JSON.stringify(rs.titresFichiers) === '["Partie 1","Refrain"]',
            'genererMidiSections donne un fichier par section, celle sans titre repliée sur « Partie 1 » (comme HarmoHub)');
        check(rs.nomsDistincts, 'et chaque fichier porte un nom de téléchargement distinct');
        check(rs.repereePartie1 && rs.repereRefrain, 'le fichier UNIQUE porte lui aussi un repère par section (même sans avoir demandé un fichier par section)');

        // --- L'interface : un clic télécharge, un fichier réimporté rejoue --------------------------

        // Aux points d'import déjà existants ci-dessous (pas eux-mêmes le sujet du test), la fenêtre
        // de ZONE DE MANCHE (nouvelle, guitare/basse — voir plus bas pour ses tests DÉDIÉS) peut
        // désormais s'intercaler avant celle du mode d'import : on la traverse ici via « Manche
        // entier » (le comportement d'avant cette fonctionnalité), pour ne pas changer ce que ces
        // vérifications-là éprouvent réellement.
        const passerZoneSiPresente = async () => {
            await page.waitForTimeout(150);
            if (await page.locator('#fenetre-zone-manche').isVisible()) {
                await page.click('#fenetre-zone-manche [data-choix="tout"]');
                await page.waitForTimeout(150);
            }
        };

        await page.evaluate(async () => {
            const m = await import('/src/model/score.js');
            const ed = window.app.editeur;
            ed.nouveau('guitare');
            ed.partition.meta.titre = 'Export MIDI test';
            ed.partition.meta.artiste = 'Anonyme';
            ed.partition.mesures[0].voix[0].evenements = [1, 2, 3, 4].map(f => m.creerEvenement({ valeur: 4 }, [m.creerNote(0, f)]));
            ed.prevenir('document');
        });

        exiger(await page.evaluate(() =>
            !!document.querySelector('#fenetre-exporter [data-action="midi-exporter"]') && !document.querySelector('#entree-fichier').accept),
            // Aucun filtre : un iPhone grise les extensions qu'il ne connaît pas (.gp5, .musicxml).
            'le MIDI s\'exporte par la fenêtre Exporter et s\'importe par le sélecteur unique');

        const attenteMidi = page.waitForEvent('download');
        // « Exporter en MIDI » vit désormais dans le popover Fichiers (retour utilisateur : icônes
        // MIDI peu claires, prises isolément — voir main.js#basculerPopoverFichiers), plus un bouton
        // à part dans l'en-tête : deux clics au lieu d'un.
        await page.click('#btn-fichiers');
        await page.click('#popover-fichiers [data-action="exporter"]'); await page.click('#fenetre-exporter [data-action="midi-exporter"]');
        const telMidi = await attenteMidi;
        const cheminMidi = path.join(dossier, 'temoin.mid');
        await telMidi.saveAs(cheminMidi);
        exiger(fs.existsSync(cheminMidi), 'le clic sur « Exporter en MIDI » télécharge bien un fichier');
        check(/\.mid$/.test(telMidi.suggestedFilename()), 'le fichier porte l\'extension .mid');
        // La forme commune aux cinq routes (voir io/fichiers.js et nommage_fichiers_test.js) :
        // « TabHub - Morceau - Type - Date Heure.ext ».
        check(/^TabHub - Export MIDI test - Anonyme - MIDI - \d{4}-\d{2}-\d{2} \d{4}\.mid$/.test(telMidi.suggestedFilename()),
            `et il porte la forme commune (reçu : ${telMidi.suggestedFilename()})`);
        check(fs.readFileSync(cheminMidi).slice(0, 4).toString() === 'MThd', 'le fichier écrit sur disque commence bien par « MThd »');

        // Même INSTRUMENT qu'à l'export (guitare) : au delà de ce banc, changer d'instrument avant de
        // réimporter changerait aussi l'accordage, et rien ne garantit alors qu'une note haute sur une
        // corde de guitare reste atteignable sur une basse — ce n'est pas ce que ce cas éprouve (voir
        // plus haut le cas dédié « la même hauteur MIDI se doigte différemment selon l'instrument »).
        await page.evaluate(() => window.app.editeur.nouveau('guitare'));
        await page.waitForTimeout(150);
        await page.setInputFiles('#entree-fichier', cheminMidi);
        await page.waitForTimeout(300);
        await passerZoneSiPresente();
        exiger(await page.locator('#fenetre-choix-import-midi').isVisible(), 'importer un .mid demande TOUJOURS s\'il remplace le morceau ou s\'y ajoute — jamais deviné en silence');

        // « Nouveau morceau » : remplace, comme le faisait l'ancien import direct.
        await page.click('#fenetre-choix-import-midi [data-choix="nouveau"]');
        await page.waitForTimeout(200);
        const apresImport = await page.evaluate(() => window.app.editeur.partition.mesures[0].voix[0].evenements.filter(e => e.notes.length).length);
        check(apresImport === 4, '« Nouveau morceau » reconstruit bien les 4 notes jouées, à la place de l\'existant');

        // « Annuler » (croix) : rien ne change, comme si le fichier n'avait jamais été choisi.
        const avantAnnulerImport = await page.evaluate(() => JSON.stringify(window.app.editeur.partition.mesures));
        await page.setInputFiles('#entree-fichier', cheminMidi);
        await page.waitForTimeout(200);
        await passerZoneSiPresente();
        await page.click('#fenetre-choix-import-midi [data-fermer]');
        await page.waitForTimeout(200);
        check(!(await page.locator('#fenetre-choix-import-midi').isVisible()), 'Annuler referme la fenêtre de choix');
        check((await page.evaluate(() => JSON.stringify(window.app.editeur.partition.mesures))) === avantAnnulerImport, 'et laisse le morceau en cours parfaitement intact');

        // « À la suite » : le morceau EXISTANT (deux mesures témoins) garde ses notes, le fichier
        // importé s'ajoute APRÈS, sa première mesure portant une annotation dérivée du nom du fichier.
        await page.evaluate(async () => {
            const m = await import('/src/model/score.js');
            const ed = window.app.editeur;
            ed.nouveau('guitare');
            ed.partition.mesures = [
                m.creerMesure({ voix: [{ evenements: [m.creerEvenement({ valeur: 1 }, [m.creerNote(0, 9)])] }] }),
                m.creerMesure({ voix: [{ evenements: [m.creerEvenement({ valeur: 1 }, [m.creerNote(0, 9)])] }] }),
            ];
            ed.prevenir('document');
        });
        const avantSuite = await page.evaluate(() => JSON.stringify(window.app.editeur.partition.mesures.map(mm => mm.voix[0].evenements[0].notes[0]?.frette)));
        await page.setInputFiles('#entree-fichier', cheminMidi);
        await page.waitForTimeout(200);
        await passerZoneSiPresente();
        await page.click('#fenetre-choix-import-midi [data-choix="suite"]');
        await page.waitForTimeout(300);
        const apresSuite = await page.evaluate(() => ({
            nMesures: window.app.editeur.partition.mesures.length,
            debutIntact: JSON.stringify(window.app.editeur.partition.mesures.slice(0, 2).map(mm => mm.voix[0].evenements[0].notes[0]?.frette)),
            annotationNouvellePartie: (window.app.editeur.partition.mesures[2]?.annotation || '').length > 0,
            notesAjoutees: window.app.editeur.partition.mesures.slice(2).some(mm => mm.voix.some(v => v.evenements.some(e => e.notes.length))),
        }));
        check(apresSuite.debutIntact === avantSuite, '« À la suite » laisse les DEUX mesures déjà là parfaitement intactes');
        check(apresSuite.nMesures > 2, 'et de nouvelles mesures arrivent bien après');
        check(apresSuite.annotationNouvellePartie, 'la première mesure ajoutée porte une annotation (le nom du fichier), pour repérer où commence la nouvelle partie');
        check(apresSuite.notesAjoutees, 'et le contenu du fichier importé s\'y retrouve bien joué');

        // --- Cohérence de doigté par ZONE DE MANCHE : le geste complet à l'écran ----------------------
        // Un fichier à deux notes délibérément écartées : le pitch d'une corde à vide jouable PARTOUT
        // sur le manche (une corde différente par zone), et un pitch isolé, atteignable SEULEMENT en
        // zone [0,5] — de quoi forcer plusieurs zones candidates ET un contraste net une fois une zone
        // choisie (voir le bloc « hors interface » plus haut pour les mêmes cas en pur, déjà vérifiés).
        await page.evaluate(async () => {
            const m = await import('/src/model/score.js');
            const ed = window.app.editeur;
            ed.nouveau('guitare');
            ed.partition.mesures = [
                m.creerMesure({ voix: [{ evenements: [m.creerEvenement({ valeur: 1 }, [m.creerNote(0, 0)])] }] }),   // pitch 64
                m.creerMesure({ voix: [{ evenements: [m.creerEvenement({ valeur: 1 }, [m.creerNote(5, 0)])] }] }),   // pitch 40
            ];
            ed.prevenir('document');
        });
        const attenteZone = page.waitForEvent('download');
        await page.click('#btn-fichiers');
        await page.click('#popover-fichiers [data-action="exporter"]'); await page.click('#fenetre-exporter [data-action="midi-exporter"]');
        const telZone = await attenteZone;
        const cheminZone = path.join(dossier, 'zone.mid');
        await telZone.saveAs(cheminZone);

        await page.evaluate(() => window.app.editeur.nouveau('guitare'));
        await page.setInputFiles('#entree-fichier', cheminZone);
        await page.waitForTimeout(300);
        exiger(await page.locator('#fenetre-zone-manche').isVisible(), 'plusieurs zones pertinentes : la fenêtre de zone de manche apparaît AVANT celle du mode d\'import');
        check((await page.locator('#liste-zones-manche [data-choix]').count()) === 5, 'une zone candidate par tranche de 5 cases sur un manche de 24 cases (sillet-5, 5-10, 10-15, 15-20, 20-24)');
        check(!(await page.locator('#avertissement-zone-manche').isVisible()), 'aucun avertissement quand toutes les notes du fichier sont dans la portée de l\'instrument');

        await page.click('#fenetre-zone-manche [data-choix="15-20"]');
        await page.waitForTimeout(150);
        exiger(await page.locator('#fenetre-choix-import-midi').isVisible(), 'la zone choisie, la fenêtre du mode d\'import (nouveau/à la suite) prend le relais');
        await page.click('#fenetre-choix-import-midi [data-choix="nouveau"]');
        await page.waitForTimeout(200);
        const apresZoneChoisie = await page.evaluate(() => {
            const ms = window.app.editeur.partition.mesures;
            return {
                notePlacee: ms[0]?.voix[0].evenements[0].notes[0],
                secondeAbandonnee: !ms[1] || ms[1].voix[0].evenements.every(e => !e.notes.length),
            };
        });
        check(apresZoneChoisie.notePlacee?.corde === 4 && apresZoneChoisie.notePlacee?.frette === 19,
            'la note jouable partout est bien contrainte à LA zone choisie (case 15-20), pas à la case la plus basse du manche entier');
        check(apresZoneChoisie.secondeAbandonnee, 'et la note isolée hors de cette zone est abandonnée — cause : la zone choisie, pas l\'instrument');

        // « Manche entier » : reproduit le comportement d'avant cette fonctionnalité, sans contrainte.
        await page.evaluate(() => window.app.editeur.nouveau('guitare'));
        await page.setInputFiles('#entree-fichier', cheminZone);
        await page.waitForTimeout(300);
        await page.click('#fenetre-zone-manche [data-choix="tout"]');
        await page.waitForTimeout(150);
        await page.click('#fenetre-choix-import-midi [data-choix="nouveau"]');
        await page.waitForTimeout(200);
        const apresMancheEntier = await page.evaluate(() => window.app.editeur.partition.mesures.map(mm => mm.voix[0].evenements[0].notes[0]));
        check(apresMancheEntier[0]?.corde === 0 && apresMancheEntier[0]?.frette === 0 && apresMancheEntier[1]?.corde === 5 && apresMancheEntier[1]?.frette === 0,
            '« Manche entier » replace bien les DEUX notes à leur case la plus basse, comme avant cette fonctionnalité');

        // Annuler (croix) sur la fenêtre de ZONE : import abandonné dans son ENSEMBLE, morceau intact.
        await page.evaluate(async () => {
            const m = await import('/src/model/score.js');
            const ed = window.app.editeur;
            ed.nouveau('guitare');
            ed.partition.mesures = [m.creerMesure({ voix: [{ evenements: [m.creerEvenement({ valeur: 1 }, [m.creerNote(2, 5)])] }] })];
            ed.prevenir('document');
        });
        const avantAnnulerZone = await page.evaluate(() => JSON.stringify(window.app.editeur.partition.mesures));
        await page.setInputFiles('#entree-fichier', cheminZone);
        await page.waitForTimeout(300);
        await page.click('#fenetre-zone-manche [data-fermer]');
        await page.waitForTimeout(200);
        check(!(await page.locator('#fenetre-zone-manche').isVisible()) && !(await page.locator('#fenetre-choix-import-midi').isVisible()),
            'annuler à l\'étape de la zone referme tout, sans passer par le choix du mode d\'import');
        check((await page.evaluate(() => JSON.stringify(window.app.editeur.partition.mesures))) === avantAnnulerZone, 'et laisse le morceau en cours parfaitement intact');

        // Une seule zone pertinente (une seule note, isolée) : la fenêtre de zone est SAUTÉE.
        await page.evaluate(async () => {
            const m = await import('/src/model/score.js');
            const ed = window.app.editeur;
            ed.nouveau('guitare');
            ed.partition.mesures = [m.creerMesure({ voix: [{ evenements: [m.creerEvenement({ valeur: 1 }, [m.creerNote(5, 0)])] }] })];   // pitch 40, isolée
            ed.prevenir('document');
        });
        const attenteSeule = page.waitForEvent('download');
        await page.click('#btn-fichiers');
        await page.click('#popover-fichiers [data-action="exporter"]'); await page.click('#fenetre-exporter [data-action="midi-exporter"]');
        const telSeule = await attenteSeule;
        const cheminSeule = path.join(dossier, 'zone-unique.mid');
        await telSeule.saveAs(cheminSeule);

        await page.evaluate(() => window.app.editeur.nouveau('guitare'));
        await page.setInputFiles('#entree-fichier', cheminSeule);
        await page.waitForTimeout(300);
        check(!(await page.locator('#fenetre-zone-manche').isVisible()), 'une seule zone pertinente : rien à choisir, la fenêtre de zone est SAUTÉE');
        exiger(await page.locator('#fenetre-choix-import-midi').isVisible(), 'et l\'import passe directement au choix du mode d\'import');
        await page.click('#fenetre-choix-import-midi [data-choix="nouveau"]');
        await page.waitForTimeout(150);

        // Piano : pas de manche, donc jamais de fenêtre de zone, quel que soit le fichier.
        await page.evaluate(() => window.app.editeur.nouveau('piano'));
        await page.setInputFiles('#entree-fichier', cheminZone);
        await page.waitForTimeout(300);
        check(!(await page.locator('#fenetre-zone-manche').isVisible()), 'au piano (pas de manche), la fenêtre de zone n\'apparaît JAMAIS, même pour un fichier qui la déclencherait ailleurs');
        exiger(await page.locator('#fenetre-choix-import-midi').isVisible(), 'et l\'import passe directement au choix du mode d\'import');
        await page.click('#fenetre-choix-import-midi [data-fermer]');
        await page.waitForTimeout(150);

        // --- Export MIDI : proposé seulement à partir de deux sections, jamais sur un morceau simple --
        exiger(!(await page.locator('#fenetre-choix-export-midi').isVisible()), 'préalable : la fenêtre de choix export n\'est pas déjà ouverte');
        await page.evaluate(async () => {
            const m = await import('/src/model/score.js');
            const ed = window.app.editeur;
            ed.nouveau('guitare');
            ed.partition.mesures = Array.from({ length: 4 }, () => m.creerMesure({ voix: [{ evenements: [m.creerEvenement({ valeur: 1 }, [m.creerNote(0, 1)])] }] }));
            ed.prevenir('document');
        });
        const attenteDirecte = page.waitForEvent('download');
        await page.click('#btn-fichiers');
        await page.click('#popover-fichiers [data-action="exporter"]'); await page.click('#fenetre-exporter [data-action="midi-exporter"]');
        await attenteDirecte;
        check(!(await page.locator('#fenetre-choix-export-midi').isVisible()), 'un morceau à UNE seule section (aucune annotation) exporte directement, sans rien demander');

        // Deux sections : la fenêtre apparaît, et « Un fichier par partie » télécharge bien DEUX fichiers.
        await page.evaluate(async () => {
            const ed = window.app.editeur;
            ed.partition.mesures[2].annotation = 'Refrain';
            ed.prevenir('document');
        });
        await page.click('#btn-fichiers');
        await page.click('#popover-fichiers [data-action="exporter"]'); await page.click('#fenetre-exporter [data-action="midi-exporter"]');
        await page.waitForTimeout(200);
        exiger(await page.locator('#fenetre-choix-export-midi').isVisible(), 'deux sections proposent bien le choix « un seul fichier / un fichier par partie »');
        const telechargementsPartie = [];
        const surTelechargement = (d) => telechargementsPartie.push(d.suggestedFilename());
        page.on('download', surTelechargement);
        await page.click('#fenetre-choix-export-midi [data-choix="partie"]');
        await page.waitForTimeout(900);
        page.off('download', surTelechargement);
        check(telechargementsPartie.length === 2 && telechargementsPartie.every(n => /\.mid$/.test(n)),
            '« Un fichier par partie » télécharge bien un .mid PAR section (deux ici), pas un seul');
        // TROIS TERMES pour un fichier par section : « Titre - Artiste - Partie.mid ». Long, mais
        // chacun répond à une question différente (quel morceau, de qui, quelle partie) et ces
        // fichiers arrivent en lot dans un même dossier — c'est précisément là que le nom doit
        // suffire à les départager.
        // Le préfixe est LU sur la partition du moment, pas écrit en dur : ce bloc-ci travaille sur
        // un morceau reconstruit plus haut, dont le titre n'est pas celui du début de banc (première
        // rédaction : je l'avais supposé, le banc a rendu « Sans titre - Partie 1.mid » et avait
        // raison).
        const prefixe = await page.evaluate(async () => {
            const { prefixeMorceau, morceauDe } = await import('/src/io/fichiers.js');
            return prefixeMorceau(morceauDe(window.app.editeur.partition));
        });
        // LA SECTION EST DANS LE SEGMENT DU MORCEAU, pas dans celui du type : « TabHub - Titre -
        // Artiste - Refrain - MIDI - date.mid ». C'est ce qui rattache le fichier au bon morceau
        // quand on relit le dossier (voir io/fichiers.js#morceauDepuisNomFichier, dont l'analyse
        // prend TOUT ce qui précède le dernier segment comme nom).
        check(telechargementsPartie.every(n => n.startsWith(prefixe) && / - MIDI - /.test(n))
              && new Set(telechargementsPartie).size === 2,
            `chacun part de « ${prefixe}… » avec sa section, et deux noms distincts (${telechargementsPartie.join(', ')})`);
        check(!(await page.locator('#fenetre-choix-export-midi').isVisible()), 'et la fenêtre se referme d\'elle-même une fois le choix fait');

        // --- NOTES DE MÊME HAUTEUR QUI SE CHEVAUCHENT -------------------------------------------------
        // LE DÉFAUT QUE CE CAS A DÉBUSQUÉ : le lecteur retenait UN SEUL tic de départ par hauteur
        // (une Map hauteur -> tic). Un second « note on » sur la même hauteur avant le « note off » du
        // premier écrasait son départ, et la première note disparaissait sans un mot. Mesuré avant
        // correction : deux notes écrites, UNE relue ; trois superposées, UNE relue — et pas au bon
        // endroit. Le cas n'est pas exotique, c'est ce que produit tout séquenceur qui laisse deux
        // notes legato se chevaucher d'un cheveu, donc la plupart des exports de DAW.
        //
        // LES FICHIERS SONT ÉCRITS ICI, octet par octet, et non exportés par TabHub : l'export trie
        // justement les « off » avant les « on » au même tic (voir genererMidi) et ne peut donc PAS
        // produire le cas. Il faut le fabriquer pour l'éprouver — c'est tout l'intérêt d'un banc qui
        // ne se contente pas d'un aller-retour avec soi-même.
        const relire = (evts) => page.evaluate(async (evts) => {
            const M = await import('/src/io/midi.js');
            const vlq = (n) => { const o = [n & 0x7f]; n >>= 7; while (n > 0) { o.unshift((n & 0x7f) | 0x80); n >>= 7; } return o; };
            const piste = [];
            let dernier = 0;
            for (const [tic, ...octets] of evts) { piste.push(...vlq(tic - dernier), ...octets); dernier = tic; }
            piste.push(0x00, 0xff, 0x2f, 0x00);
            const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
            const u16 = (n) => [(n >>> 8) & 255, n & 255];
            const octets = new Uint8Array([
                0x4d, 0x54, 0x68, 0x64, ...u32(6), ...u16(0), ...u16(1), ...u16(480),
                0x4d, 0x54, 0x72, 0x6b, ...u32(piste.length), ...piste,
            ]);
            const a = M.analyserMidi(octets);
            // `construirePartitionDepuisMidi` rend { partition, abandonnees } : les notes hors manche
            // sont comptées à part plutôt que perdues en silence (voir io/midi.js).
            const { partition: part, abandonnees } = M.construirePartitionDepuisMidi(a, 'guitare');
            return {
                lues: a.notes.map(n => `${n.pitch}@${n.debutNoires}-${n.finNoires}`),
                abandonnees,
                dansLaPartition: part.mesures.reduce((t, m) =>
                    t + m.voix.reduce((u, v) => u + v.evenements.reduce((w, e) => w + e.notes.length, 0), 0), 0),
            };
        }, evts);

        const chevauchees = await relire([
            [0, 0x90, 60, 100], [240, 0x90, 60, 100], [480, 0x80, 60, 0], [720, 0x80, 60, 0],
        ]);
        check(chevauchees.lues.length === 2,
            `deux notes de MÊME hauteur qui se chevauchent ressortent bien à DEUX (reçu ${chevauchees.lues.length} : ${chevauchees.lues.join(' ')})`);
        // APPARIEMENT DANS L'ORDRE D'ARRIVÉE : le plus ancien « on » ouvert se ferme au premier
        // « off ». Sur deux notes chevauchées ça rend deux notes de même longueur décalées — la
        // lecture naturelle — là où l'ordre inverse imbriquerait une courte dans une longue.
        check(JSON.stringify(chevauchees.lues) === JSON.stringify(['60@0-1', '60@0.5-1.5']),
            `et chacune garde SA place et SA longueur, appariée dans l'ordre d'arrivée (${chevauchees.lues.join(' ')})`);
        check(chevauchees.dansLaPartition === 2,
            'les deux arrivent jusqu\'à la partition reconstruite, pas seulement jusqu\'au lecteur d\'octets');

        const troisFois = await relire([
            [0, 0x90, 60, 100], [120, 0x90, 60, 100], [240, 0x90, 60, 100],
            [480, 0x80, 60, 0], [600, 0x80, 60, 0], [720, 0x80, 60, 0],
        ]);
        check(troisFois.lues.length === 3 && troisFois.dansLaPartition === 3,
            `trois notes superposées sur la même hauteur ressortent à trois (reçu ${troisFois.lues.length}) — un « off » ne ferme QU'UNE note`);

        // Un « off » manquant : le fichier est mal formé, mais la note y est parfaitement audible
        // dans le logiciel qui l'a produit. On la referme au dernier évènement de la piste plutôt que
        // de la jeter — perdre une note en silence est le pire des deux comportements.
        const offManquant = await relire([
            [0, 0x90, 60, 100], [240, 0x90, 60, 100], [480, 0x80, 60, 0],
        ]);
        check(offManquant.lues.length === 2,
            `un seul « off » pour deux « on » : les deux notes sont récupérées, la seconde refermée en fin de piste (${offManquant.lues.join(' ')})`);

        // Et le cas PROPRE, celui que TabHub produit lui-même, ne bouge pas d'un iota.
        const propre = await relire([
            [0, 0x90, 60, 100], [240, 0x80, 60, 0], [240, 0x90, 60, 100], [480, 0x80, 60, 0],
        ]);
        check(JSON.stringify(propre.lues) === JSON.stringify(['60@0-0.5', '60@0.5-1']),
            'un enchaînement PROPRE (off puis on au même tic) se lit exactement comme avant — deux notes bout à bout');

        // --- Un fichier .mid corrompu prévient, ne casse rien -----------------------------------------
        const avantCorrompu = await page.evaluate(() => window.app.editeur.partition.meta.titre);
        const cheminAbime = path.join(dossier, 'abime.mid');
        fs.writeFileSync(cheminAbime, 'ceci n\'est pas un fichier MIDI');
        await page.setInputFiles('#entree-fichier', cheminAbime);
        await page.waitForTimeout(300);
        const messageAbime = await page.textContent('#message');
        check(/illisible|MIDI/i.test(messageAbime || ''), 'un .mid corrompu affiche un message clair au lieu de planter');
        check((await page.evaluate(() => window.app.editeur.partition.meta.titre)) === avantCorrompu, 'et laisse la partition en cours intacte');

        // --- AU PIANO : aucune corde où poser les notes, et l'import les perdait TOUTES (défaut F1-1) ---
        const rPiano = await page.evaluate(async () => {
            const m = await import('/src/model/score.js');
            const midi = await import('/src/io/midi.js');
            const note = (pitch, d, f) => ({ pitch, debutNoires: d, finNoires: f });
            const lire = (notes) => midi.construirePartitionDepuisMidi({
                division: 480, tempo: 120, titre: null, signatures: [{ noires: 0, battements: 4, unite: 4 }], notes,
            }, 'piano');
            const sonnees = (p) => m.aplatir(p).filter(e => !e.ref.silence)
                .map(e => `${e.debut}+${e.duree}:${e.ref.notes.map(n => m.hauteurDeNote(p, n)).sort((a, b) => a - b).join('.')}`).sort();
            // Basse tenue quatre temps sous un accord puis trois notes, et la même hauteur donnée deux fois.
            const deux = lire([note(48, 0, 4), note(60, 0, 1), note(64, 0, 1), note(64, 0, 1), note(67, 1, 2), note(72, 2, 4)]);
            const droite = lire([note(60, 0, 1)]);
            const longue = lire([note(40, 0, 8), note(76, 0, 4)]);   // la main droite se tait une mesure avant la gauche
            const cap = (p) => p.mesures.map(x => x.voix.map((v, i) => m.dureeEcrite(x, i)));
            return { deux: sonnees(deux.partition), abandonnees: deux.abandonnees, voixDroite: droite.partition.mesures[0].voix.length,
                     capLongue: JSON.stringify(cap(longue.partition)), longue: sonnees(longue.partition) };
        });
        exiger(JSON.stringify(rPiano.deux) === JSON.stringify(['0+1:60.64', '0+4:48', '1+1:67', '2+2:72']) && rPiano.abandonnees === 0,
            'AU PIANO, chaque note arrive, basse TENUE comprise, sans doublon ni note abandonnée — ' + rPiano.deux.join(' '));
        check(rPiano.voixDroite === 1, 'une main droite seule n\'écrit pas de seconde voix vide');
        check(rPiano.capLongue === '[[4,4],[4,4]]', 'une main plus courte que l\'autre est complétée de silences — ' + rPiano.capLongue);
        check(rPiano.longue.length === 3, 'et la note grave tenue franchit la barre — ' + rPiano.longue.join(' '));

        // --- LES REPRISES (défaut F2-1) : le fichier joue ce qu'on entend, maisons comprises ---------------------
        const rRep = await page.evaluate(async () => {
            const m = await import('/src/model/score.js'), midi = await import('/src/io/midi.js');
            const ronde = (f, plus = {}, lien = null) => { const n = m.creerNote(5, f); n.lien = lien; return m.creerMesure({ voix: [{ evenements: [m.creerEvenement({ valeur: 1 }, [n])] }], ...plus }); };
            const faire = (mesures) => { const p = m.creerPartition('guitare'); p.mesures = mesures; return p; };
            const lire = (p, o) => midi.analyserMidi(midi.genererMidi(p, o)), dire = (a) => a.notes.sort((x, y) => x.debutNoires - y.debutNoires).map(n => `${n.debutNoires}:${n.pitch - 40}:${n.finNoires - n.debutNoires}`).join(' ');
            const maisons = faire([ronde(1, { repriseDebut: true, annotation: 'Couplet' }), ronde(2, { volta: [1], repriseFin: true }), ronde(3, { volta: [2] }), ronde(4, { annotation: 'Refrain' })]);
            const s = { maisons: dire(lire(maisons)), extrait: dire(lire(maisons, { debut: 0, fin: 2 })), dansMaison: dire(lire(maisons, { debut: 2, fin: 3 })) };
            // Un 3/4 puis un 4/4, repris : au retour, le 3/4 doit être reposé. Une note liée vers la suite, au bord de la reprise, s'arrête au retour.
            const chiffres = faire([m.creerMesure({ repriseDebut: true, signature: { battements: 3, unite: 4 }, voix: [{ evenements: [m.creerEvenement({ valeur: 2, points: 1 }, [m.creerNote(5, 1)])] }] }),
                ronde(1, { signature: { battements: 4, unite: 4 }, repriseFin: true }, 'tie'), ronde(1)]);
            const a = lire(chiffres); s.chiffres = a.signatures.map(x => `${x.noires}:${x.battements}/${x.unite}`).join(' '); s.liee = dire(a);
            const octets = String.fromCharCode(...midi.genererMidi(maisons, { marqueurs: [{ mesure: 0, titre: 'ZOU' }] })); s.reperes = octets.split('ZOU').length - 1;
            // --- Les noms de fichiers (F2-2) ---
            const long = faire([ronde(1, { annotation: 'Couplet' }), ronde(2, { annotation: 'Refrain' }), ronde(3, { annotation: 'Couplet' }), ronde(4, { annotation: 'Une annotation vraiment très longue, première' }), ronde(4, { annotation: 'Une annotation vraiment très longue, seconde' })]);
            long.meta.titre = 'Un titre interminable '.repeat(6);
            const F = await import('/src/io/fichiers.js'); s.noms = midi.genererMidiSections(long).map(x => x.nom); s.prefixe = F.prefixeMorceau(F.morceauDe(long)); s.entier = F.nomPour(long, 'midi', 'mid');
            return s;
        });
        exiger(rRep.maisons === '0:1:4 4:2:4 8:1:4 12:3:4 16:4:4', 'REPRISES : le fichier joue 1 2 1 3 4, la 1re puis la 2e fois — ' + rRep.maisons);
        check(rRep.extrait === '0:1:4 4:2:4 8:1:4 12:3:4', 'une partie exportée seule joue ses propres reprises — ' + rRep.extrait);
        check(rRep.dansMaison === '0:3:4 4:4:4', 'et une partie qui commence dans la 2e fois n\'est pas vide — ' + rRep.dansMaison);
        check(rRep.chiffres === '0:3/4 3:4/4 7:3/4 10:4/4', 'la mesure à trois temps est reposée au retour de la reprise — ' + rRep.chiffres);
        check(/^0:1:3 3:1:4 7:1:3 10:1:8$/.test(rRep.liee), 'une note liée vers la suite s\'arrête au retour, et va au bout la dernière fois — ' + rRep.liee);
        check(rRep.reperes === 2, 'le repère d\'une partie est posé à chaque passage');
        exiger(new Set(rRep.noms).size === 5, 'NOMS : cinq parties, cinq noms, malgré un titre très long, deux « Couplet » et deux débuts identiques — ' + rRep.noms.join(' | '));
        check(rRep.noms[0].includes(' - Couplet - MIDI - ') && rRep.noms[2].includes(' - Couplet 2 - MIDI - '), 'le nom de la partie se lit en entier');
        check([...rRep.noms, rRep.entier].every(n => n.startsWith(rRep.prefixe) && n.length <= 180), 'et tous restent rangés avec les autres fichiers du morceau');

        // --- FICHIERS INUTILISABLES (défaut F4-2) : un message, aucune question, le morceau intact -------------------
        const abimes = await page.evaluate(async () => {
            const m = await import('/src/model/score.js'), midi = await import('/src/io/midi.js'), sortie = {};
            const p = m.creerPartition('guitare'); p.mesures[0].voix[0].evenements = [1, 2, 3, 4].map(f => m.creerEvenement({ valeur: 4 }, [m.creerNote(0, f)]));
            const bon = midi.genererMidi(p), longueurFausse = bon.slice(); longueurFausse[21] = (longueurFausse[21] + 9) & 0xff;
            const deux = bon.slice(); deux[11] = 2;      // annonce une seconde piste qui n'est pas là
            const essai = async (octets) => {
                document.getElementById('message').textContent = ''; const avant = JSON.stringify(window.app.editeur.partition);
                window.app.chargerFichierMidi(new File([octets], 'x.mid')); await new Promise(f => setTimeout(f, 250));
                const v = { message: document.getElementById('message').textContent, question: document.querySelectorAll('.voile:not([hidden])').length, intact: avant === JSON.stringify(window.app.editeur.partition) };
                return v;
            };
            for (const [nom, o] of [['coupé', bon.slice(0, bon.length * 0.6)], ['sans sa fin', bon.slice(0, bon.length - 4)], ['une piste manque', deux], ['aucune note', midi.genererMidi(m.creerPartition('guitare'))]]) sortie[nom] = await essai(o);
            sortie.longueurFausse = midi.analyserMidi(longueurFausse).notes.length;
            return sortie;
        });
        for (const nom of ['coupé', 'sans sa fin', 'une piste manque']) check(/incomplet/.test(abimes[nom].message) && !abimes[nom].question && abimes[nom].intact, `un MIDI abîmé (${nom}) est refusé avec un message, sans question, morceau intact — « ${abimes[nom].message} »`);
        check(/aucune note/.test(abimes['aucune note'].message) && !abimes['aucune note'].question && abimes['aucune note'].intact, 'un MIDI sans aucune note aussi');
        check(abimes.longueurFausse === 4, 'mais une longueur de piste mal écrite, fréquente, n\'empêche pas de lire un fichier entier');

        check(erreurs.length === 0, 'aucune erreur JavaScript' + (erreurs.length ? ' — ' + erreurs.join(' | ') : ''));
    } finally {
        await fermer();
        fs.rmSync(dossier, { recursive: true, force: true });
    }
    bilan();
})().catch(err => { console.error(err); process.exit(1); });
