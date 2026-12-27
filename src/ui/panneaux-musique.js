// LES QUATRE PANNEAUX DE LA MUSIQUE : tempo, métronome, signature, n-olet. Ils ne décident de rien eux-mêmes : chaque geste passe par l'éditeur
// ou par la commande qui existait déjà (Réglages > Son, bouton du décompte), pour qu'il n'y ait jamais deux états à accorder.
import { el, ouvrirPanneau, ligne, interrupteur, choixMultiples } from './panneau.js';
import { FAMILLES_SIGNATURES } from './toolbar.js';
import { signatureEffective, numeroDeMesure, armureEffective, modeEffectif } from '../model/score.js';
import { TONALITES, tonaliteDe, ORDRE_DIESES, ORDRE_BEMOLS } from '../model/theory.js';
import { UNITES_TEMPO, uniteTempo, tempoAffiche, lireSignature, nomDeSignature, groupesIrreguliers } from '../model/duration.js';

/** Au-delà de deux secondes sans taper, on recommence à compter : c'est un nouvel essai, pas une très longue noire. */
const PAUSE_TAPE = 2000;

/** Le tempo donné par des instants tapés (en ms), ou `null` tant qu'il n'y en a pas deux. La moyenne des huit derniers écarts. */
export function tempoTape(instants) {
    const l = instants.slice(-9);
    return l.length < 2 ? null : 60000 * (l.length - 1) / (l[l.length - 1] - l[0]);
}

/** TEMPO : le nombre, taper en rythme, la figure, et la vitesse de travail — tout ce qui répond à « à quelle allure ? ». */
export function panneauTempo(app, ancre) {
    const ed = app.editeur;
    const noires = () => uniteTempo(ed.partition.meta).noires, borner = (v) => Math.max(20, Math.min(400, v * noires()));
    return ouvrirPanneau(ancre, {
        id: 'panneau-tempo', titre: 'Tempo', retour: () => app.el.zone.focus(),
        construire(corps) {
            const champ = el('input', 'champ panneau-champ panneau-champ-nombre'); champ.type = 'text'; champ.inputMode = 'numeric'; champ.setAttribute('aria-label', 'Tempo');
            const poser = (v) => { ed.definirTempo(borner(v)); champ.value = tempoAffiche(ed.partition.meta); montrer(); };
            const note = el('p', 'panneau-aide');
            const montrer = () => {
                if (document.activeElement !== champ) champ.value = tempoAffiche(ed.partition.meta);
                const v = app.lecteur.vitesse;
                note.textContent = v === 1 ? 'Le morceau joue au tempo écrit.' : `On entend ${Math.round(tempoAffiche(ed.partition.meta) * v)}. Le morceau reste écrit à ${tempoAffiche(ed.partition.meta)}.`;
            };
            const lire = () => { const v = parseInt(champ.value, 10); if (Number.isFinite(v)) ed.definirTempo(borner(v)); champ.value = tempoAffiche(ed.partition.meta); montrer(); };
            champ.addEventListener('change', lire); champ.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); lire(); champ.select(); } });
            const pas = (d) => { const b = el('button', 'btn-neutre panneau-pas', (d < 0 ? '−' : '+') + (Math.abs(d) > 1 ? Math.abs(d) : '')); b.setAttribute('aria-label', `Tempo ${d < 0 ? 'moins' : 'plus'} ${Math.abs(d)}`);
                b.addEventListener('click', () => poser(tempoAffiche(ed.partition.meta) + d)); return b; };
            const rang = el('div', 'panneau-rang'); rang.append(pas(-5), pas(-1), champ, pas(1), pas(5));

            // LE TEMPO SE TAPE À L'APPUI, pas au relâchement : c'est l'attaque du doigt qui bat la mesure.
            const taper = el('button', 'btn-neutre panneau-taper', 'Taper le tempo'); let instants = []; taper.dataset.focus = '';
            const battre = () => {
                const t = performance.now(); if (instants.length && t - instants[instants.length - 1] > PAUSE_TAPE) instants = [];
                instants.push(t); const v = tempoTape(instants);
                taper.textContent = v ? `Continue… ${Math.round(v)}` : 'Encore, en rythme…'; if (v) poser(Math.round(v));
            };
            taper.addEventListener('pointerdown', battre); taper.addEventListener('click', (e) => { if (e.detail === 0) battre(); });

            const figures = choixMultiples('Figure du tempo', Object.entries(UNITES_TEMPO).map(([id, u]) => [id, u.nom]),
                () => Object.keys(UNITES_TEMPO).find((id) => UNITES_TEMPO[id] === uniteTempo(ed.partition.meta)), (id) => { ed.definirUniteTempo(id); app.dessiner(); instants = []; montrer(); }, 'panneau-choix-2');
            const vitesses = choixMultiples('Vitesse de lecture', [100, 75, 50, 25].map((v) => [v, `${v} %`, v === 100 ? 'Jouer au tempo écrit' : `Jouer à ${v} % du tempo écrit, sans changer le morceau`]),
                () => Math.round(app.lecteur.vitesse * 100), (v) => { app.lecteur.definirVitesse(v / 100); app.rafraichirBoutonVitesse(); montrer(); }, 'panneau-vitesses');
            corps.append(rang, taper, ligne('La figure qui bat', figures), ligne('Vitesse de lecture', vitesses, note));
            montrer();
        },
    });
}

/** MÉTRONOME : tout ce qui clique. Les commandes de Réglages > Son restent la source ; on les actionne d'ici. */
export function panneauMetronome(app, ancre) {
    const q = (id) => document.getElementById(id), L = app.lecteur;
    return ouvrirPanneau(ancre, {
        id: 'panneau-metronome', titre: 'Métronome', retour: () => app.el.zone.focus(),
        construire(corps) {
            const volume = el('input'), valeur = el('span', 'valeur', String(L.volumeMetronome));
            volume.type = 'range'; volume.min = 0; volume.max = 100; volume.value = L.volumeMetronome; volume.setAttribute('aria-label', 'Volume du métronome');
            volume.addEventListener('input', () => { valeur.textContent = volume.value; app.reglerVolumeMetronome(Number(volume.value)); });
            const tete = el('div', 'panneau-bascule'); tete.append(el('span', '', 'Volume'), valeur);
            const decompte = choixMultiples('Décompte avant la lecture', [[0, 'Aucun'], [1, '1 mesure'], [2, '2 mesures']], () => (L.decompteActif ? L.mesuresDecompte : 0), (n) => {
                if (n) { const s = q('champ-mesures-decompte'); s.value = String(n); s.dispatchEvent(new Event('change')); }
                if (!!n !== L.decompteActif) q('btn-decompte').click();
            });
            corps.append(interrupteur('Pendant la lecture', () => L.metronomeActif, () => q('btn-metronome').click()),
                interrupteur('Clic aussi sur les croches', () => L.metronomeSubdivision, () => q('champ-metronome-subdivision').click()),
                ligne('', tete, volume), ligne('Décompte avant la lecture', decompte));
        },
    });
}

/** Toutes les façons de couper `n` croches en paquets de deux et de trois. */
export function decoupages(n) {
    if (n === 0) return [[]];
    return [3, 2].filter((g) => g <= n).flatMap((g) => decoupages(n - g).map((r) => [g, ...r]));
}

/** SIGNATURE : une grille par famille ; une mesure irrégulière propose aussitôt ses découpages, qu'il fallait écrire (« 3+2+2/8 »). */
export function panneauSignature(app, ancre) {
    const ed = app.editeur, mesure = ed.curseur.mesure, ici = () => signatureEffective(ed.partition, mesure);
    return ouvrirPanneau(ancre, {
        id: 'panneau-signature', titre: 'Signature rythmique', retour: () => app.el.zone.focus(),
        construire(corps, ctl) {
            const poser = (s) => {
                if (nomDeSignature(s) !== nomDeSignature(ici())) { ed.definirSignature(s.battements, s.unite, s.groupes ?? null); if (ed.derniereErreur) { app.message(ed.derniereErreur); ed.derniereErreur = null; } app.dessiner(); }
                montrer();
                paquets.scrollIntoView?.({ block: 'nearest' });     // sur un petit écran, le découpage naissait sous le bord de la feuille
            };
            const sansGroupes = () => `${ici().battements}/${ici().unite}`, grilles = [];
            const listes = [...FAMILLES_SIGNATURES.slice(0, 2), ['Irrégulières', ['5/8', '7/8', '8/8', '10/8', '11/8']]];
            const n = numeroDeMesure(ed.partition, mesure);
            corps.append(el('p', 'panneau-aide', n > 1 ? `À partir de la mesure ${n}, jusqu'au prochain changement.` : 'Pour tout le morceau, jusqu\'au prochain changement.'));
            for (const [nom, l] of listes) { const g = choixMultiples(nom, l.map((t) => [t, t]), sansGroupes, (t) => poser(lireSignature(t)), 'panneau-signatures'); grilles.push(g); corps.append(ligne(nom, g)); }
            const paquets = el('div'), erreur = el('p', 'panneau-erreur'), champ = el('input', 'champ panneau-champ'), ok = el('button', 'btn-neutre', 'Appliquer');
            champ.type = 'text'; champ.placeholder = '11/8 ou 3+2+2/8'; champ.setAttribute('aria-label', 'Autre signature'); champ.autocomplete = 'off'; erreur.setAttribute('role', 'alert');
            const autre = () => { const s = lireSignature(champ.value); erreur.textContent = s ? '' : 'Signature non comprise : écris-la comme 7/8 ou 3+2+2/8.'; if (s) { champ.value = ''; poser(s); } };
            ok.addEventListener('click', autre); champ.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); autre(); } });
            const rang = el('div', 'panneau-rang'); rang.append(champ, ok);
            corps.append(paquets, ligne('Autre', rang, erreur));
            function montrer() {
                grilles.forEach((g) => g.montrer());
                const s = ici(), base = { battements: s.battements, unite: s.unite }, usage = groupesIrreguliers(base) || [3, 3, 3];
                const possibles = s.unite === 8 && s.battements >= 5 && s.battements <= 11 && s.battements !== 6 ? decoupages(s.battements) : [];
                paquets.replaceChildren(...(possibles.length ? [ligne('Découpage des croches', choixMultiples('Découpage des croches', possibles.map((g) => [g.join('+'), g.join('+')]),
                    () => (s.groupes || usage).join('+'), (t) => poser(t === usage.join('+') ? base : { ...base, groupes: t.split('+').map(Number) }), 'panneau-decoupages'))] : []));
                ctl.placer();
            }
            montrer();
        },
    });
}

const EN_FRANCAIS = { C: 'do', D: 'ré', E: 'mi', F: 'fa', G: 'sol', A: 'la', B: 'si' };
/** « do♯ mineur » : le nom dit à voix haute, à côté de la lettre écrite sur la partition. */
const nomFrancais = (t) => EN_FRANCAIS[t.tonique[0]] + t.tonique.slice(1) + ' ' + t.mode;
/** Ce que l'armure montre à la clé : « 4 dièses : F C G D ». */
function armureEnMots(armure) {
    if (!armure) return 'rien à la clé';
    const n = Math.abs(armure), l = (armure > 0 ? ORDRE_DIESES : ORDRE_BEMOLS).slice(0, n);
    return `${n} ${armure > 0 ? 'dièse' : 'bémol'}${n > 1 ? 's' : ''} à la clé : ${[...l].join(' ')}`;
}

/**
 * TONALITÉ : les notes en colonnes, de C à B, dièse au-dessus et bémol au-dessous. Majeures et mineures sont à l'écran ensemble : un seul geste suffit,
 * sans choisir d'abord un mode. Chaque case dit combien d'altérations elle met à la clé, ce qu'on lit sur la partition qu'on recopie.
 */
export function panneauTonalite(app, ancre) {
    const ed = app.editeur, mesure = ed.curseur.mesure, ici = () => tonaliteDe(armureEffective(ed.partition, mesure), modeEffectif(ed.partition, mesure));
    return ouvrirPanneau(ancre, {
        id: 'panneau-tonalite', titre: 'Tonalité', retour: () => app.el.zone.focus(),
        construire(corps, ctl) {
            const cases = [], n = numeroDeMesure(ed.partition, mesure), resume = el('p', 'panneau-tonalite-ici'), suite = el('div', 'panneau-rang');
            resume.setAttribute('aria-live', 'polite');
            const poser = (t) => { const o = ici(); if (t.armure !== o.armure || t.mode !== o.mode) { ed.definirTonalite(t.armure, t.mode); app.dessiner(); } montrer(); };
            const grille = (mode) => {
                const g = el('div', 'panneau-tonalites'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', mode === 'majeur' ? 'Majeures' : 'Mineures');
                for (const signe of ['♯', '', '♭']) for (const lettre of 'CDEFGAB') {
                    const t = TONALITES.find((x) => x.mode === mode && x.tonique === lettre + signe);
                    if (!t) { g.append(el('span')); continue; }
                    const b = el('button', 'panneau-segment', t.tonique + (mode === 'mineur' ? 'm' : '')), a = Math.abs(t.armure);
                    b.append(el('small', '', a ? a + (t.armure > 0 ? '♯' : '♭') : '–')); b.dataset.valeur = `${t.armure}|${t.mode}`;
                    b.title = `${nomFrancais(t)}, ${armureEnMots(t.armure)}`; b.setAttribute('aria-label', `${t.nomLong}, ${b.title}`);
                    b.addEventListener('click', () => poser(t)); cases.push(b); g.append(b);
                }
                return g;
            };
            corps.append(el('p', 'panneau-aide', n > 1 ? `À partir de la mesure ${n}, jusqu'au prochain changement. Les notes ne bougent pas.` : 'Pour tout le morceau, jusqu\'au prochain changement. Les notes ne bougent pas.'),
                resume, ligne('Majeures', grille('majeur')), ligne('Mineures', grille('mineur')), suite);
            function montrer() {
                const t = ici(), r = TONALITES.find((x) => x.armure === t.armure && x.mode !== t.mode), v = `${t.armure}|${t.mode}`;
                resume.replaceChildren(el('strong', '', t.nomLong), ` (${nomFrancais(t)}) · ${armureEnMots(t.armure)}`);
                for (const b of cases) { const a = b.dataset.valeur === v; b.classList.toggle('actif', a); b.setAttribute('aria-pressed', String(a)); }
                // LA RELATIVE A LA MÊME ARMURE : c'est l'erreur de choix la plus courante, elle se corrige d'ici sans la chercher.
                const relative = el('button', 'btn-neutre', `Relative : ${r.nomLong}`); relative.title = 'Mêmes altérations à la clé, autre note de repos'; relative.addEventListener('click', () => poser(r));
                suite.replaceChildren(relative);
                if (mesure > 0 && ed.partition.mesures[mesure].armure !== null) {
                    const b = el('button', 'btn-neutre', 'Retirer ce changement'); b.title = 'La mesure reprend la tonalité d\'avant';
                    b.addEventListener('click', () => { ed.retirerTonalite(mesure); app.dessiner(); montrer(); }); suite.append(b);
                }
                ctl.placer();
            }
            montrer();
        },
    });
}

/** N-OLET : la figure sous le curseur, partagée en autant de notes. Celui qui est déjà posé est allumé, et « Aucun » le défait. */
export function panneauNolet(app, ancre) {
    const ed = app.editeur, duree = ed.evenementCourant()?.duree, n = duree?.nolet;
    const choix = [[2, 3, 'Duolet', '2 pour 3'], [3, 2, 'Triolet', '3 pour 2'], [5, 4, 'Quintolet', '5 pour 4'], [6, 4, 'Sextolet', '6 pour 4'], [7, 4, 'Septolet', '7 pour 4']]
        .filter(([dans]) => dans !== 2 || duree?.points || n?.dans === 2);
    return ouvrirPanneau(ancre, {
        id: 'panneau-nolet', titre: 'N-olet', question: true, retour: () => app.el.zone.focus(),
        construire(corps, ctl) {
            corps.append(el('p', 'panneau-aide', 'La figure sous le curseur se partage en autant de notes égales, dans la même durée.'));
            const appliquer = (dans, valent) => {
                ctl.fermer();
                if (n) ed.poserNolet(n.dans, n.valent);                          // poser sur un n-olet le défait : on repart de la figure entière
                if (dans && (!n || n.dans !== dans)) ed.poserNolet(dans, valent);
                if (ed.derniereErreur) { app.message(ed.derniereErreur); ed.derniereErreur = null; }
                app.dessiner();
            };
            const g = el('div', 'panneau-choix panneau-choix-2');
            for (const [dans, valent, nom, rapport] of choix) { const b = el('button', 'panneau-segment', `${nom} (${rapport})`); b.classList.toggle('actif', n?.dans === dans); b.addEventListener('click', () => appliquer(dans, valent)); g.append(b); }
            if (n) { const b = el('button', 'panneau-segment', 'Aucun'); b.addEventListener('click', () => appliquer(0)); g.append(b); }
            corps.append(g);
        },
    });
}
