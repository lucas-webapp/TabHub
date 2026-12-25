// LIRE MUSICXML — ce qu'écrivent MuseScore, Guitar Pro, Finale, Sibelius… et TabHub (voir musicxml.js, qui en est le pendant).
//
// LE FICHIER EST UN RUBAN : une mesure écrit une voix, RECULE (`<backup>`), en écrit une autre. La position se tient donc en parcourant.
// Deux précautions en découlent :
//  · les durées y sont ARRONDIES en unités entières (un septolet n'y tombe pas juste) : on se fie à la figure écrite, et le nombre ne sert
//    qu'à se situer ;
//  · une guitare y figure souvent DEUX FOIS, notation et tablature. Ce sont les mêmes notes : on garde celles de la tablature, qui savent leur
//    corde, et on leur rend ce que seule la notation dit (l'accent, la nuance, le palm mute…).
//
// Rend un « morceau lu » (voir importation.js).

import { dureeEnNoires, UNITES_TEMPO } from '../model/duration.js';
import { figuresPour, EFFETS_DE_NOTE } from '../model/score.js';
import { compter, enFigures, harmoniqueArtificielle } from './importation.js';
import { suffixeDe } from './musicxml.js';
import { enfants, enfant, descendre, texte } from './xml.js';

const EPS = 1e-6;
const DO = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const FIGURES = { long: 0.25, breve: 0.5, whole: 1, half: 2, quarter: 4, eighth: 8, '16th': 16, '32nd': 32, '64th': 64, '128th': 128, '256th': 256 };
const ALTERATION = { '-1': 'b', 1: '#' };
const nombre = (s, defaut = 0) => { const n = parseFloat(s); return Number.isFinite(n) ? n : defaut; };
const hauteur = (n, prefixe = '') => 12 * (nombre(texte(n, `${prefixe}octave`)) + 1) + (DO[texte(n, `${prefixe}step`)] ?? 0) + nombre(texte(n, `${prefixe}alter`));
const attribut = (n, nom) => n?.getAttribute(nom) || '';

export function lireMusicXML(doc) {
    const racine = doc.documentElement, parMesure = racine.localName === 'score-timewise';
    const deTabHub = /^TabHub/.test(texte(racine, 'identification', 'encoding', 'software'));
    const auteurs = enfants(enfant(racine, 'identification'), 'creator');
    const titreMouvement = texte(racine, 'movement-title'), titreOeuvre = texte(racine, 'work', 'work-title');
    const lu = {
        titre: titreOeuvre || titreMouvement, sousTitre: titreOeuvre && titreMouvement !== titreOeuvre ? titreMouvement : '',
        artiste: (auteurs.find((a) => a.getAttribute('type') === 'composer') || auteurs[0])?.textContent.trim() || '',
        tempo: 0, ternaire: false, pertes: {}, mesures: [], pistes: [], nuanceOrdinaire: null,
    };
    // Deux façons de ranger la même chose : des parties découpées en mesures, ou des mesures découpées en parties.
    const parties = parMesure ? enfants(enfant(racine, 'measure'), 'part').map((p) => attribut(p, 'id')) : enfants(racine, 'part').map((p) => attribut(p, 'id'));
    parties.forEach((id, i) => {
        const mesures = parMesure
            ? enfants(racine, 'measure').map((m) => ({ tete: m, corps: enfants(enfants(m, 'part').find((p) => attribut(p, 'id') === id)) }))
            : enfants(enfants(racine, 'part')[i], 'measure').map((m) => ({ tete: m, corps: enfants(m) }));
        const fiche = enfants(enfant(racine, 'part-list'), 'score-part').find((p) => attribut(p, 'id') === id);
        lu.pistes.push(lirePartie(mesures, fiche, lu, i === 0, deTabHub));
    });
    lu.tempo ||= 120;
    return lu;
}

/** `chef` : la première partie, seule à dire ce qui vaut pour tout le morceau (mesures, reprises, tempo). */
function lirePartie(mesures, fiche, lu, chef, deTabHub) {
    const nom = texte(fiche, 'part-name') || 'Partie', canal = enfants(fiche, 'midi-instrument').some((m) => texte(m, 'midi-channel') === '10');
    const piste = { nom, percussion: canal, clavier: /piano|keyboard|clavier|orgue|organ/i.test(nom), cordes: null, capo: 0, pertes: {}, mesures: [] };
    const etat = { divisions: 1, transpose: 0, portees: 1, tab: new Set(), accordages: new Map(), ondule: new Set(), signature: { battements: 4, unite: 4 }, armure: 0, mode: 'majeur', maison: null, etendues: [] };
    const lues = mesures.map(({ tete, corps }, i) => lireMesure(tete, corps, i, etat, piste, lu, chef, deTabHub));

    // LE RANG D'UNE VOIX vaut pour tout le morceau : numérotée mesure par mesure, une seconde voix passerait première là où elle est seule.
    const fiches = new Map();
    for (const m of lues) for (const v of m.values()) for (const e of v) for (const n of e.notes.length ? e.notes : [e]) {
        const f = fiches.get(e.voix) || { portees: {}, notes: 0 };
        f.portees[n.portee] = (f.portees[n.portee] || 0) + (e.notes.length ? 100 : 1); f.notes += e.notes.length; fiches.set(e.voix, f);
    }
    for (const f of fiches.values()) f.portee = +Object.entries(f.portees).sort((a, b) => b[1] - a[1])[0][0];
    const voixDe = (portee) => [...fiches].filter(([, f]) => f.portee === portee && f.notes).map(([v]) => v).sort((a, b) => nombre(a) - nombre(b));
    const portees = [...new Set([...fiches.values()].filter((f) => f.notes).map((f) => f.portee))].sort((a, b) => a - b);
    const tab = portees.find((p) => etat.tab.has(p)), notation = portees.find((p) => p !== tab);

    if (tab !== undefined) {
        const rangs = voixDe(tab), autres = notation === undefined ? [] : voixDe(notation);
        for (const m of lues) piste.mesures.push(rangs.map((v, k) => completer(m.get(v) || [], m, autres, k)));
    } else if (portees.length > 1 || etat.portees > 1) {
        piste.clavier = true;
        const mains = [voixDe(1), portees.filter((p) => p > 1).flatMap(voixDe)];
        for (const m of lues) piste.mesures.push([...mains.map((v) => m.get(v[0]) || []), ...mains.flatMap((v, main) => v.slice(1).map((x) => Object.assign(m.get(x) || [], { main })))]);
    } else {
        const rangs = voixDe(portees[0]);
        for (const m of lues) piste.mesures.push(rangs.map((v) => m.get(v) || []));
    }
    poserAccordage(piste, etat.accordages.get(tab ?? portees[0]) || [...etat.accordages.values()][0], deTabHub);
    return piste;
}

/** Une voix de la tablature reçoit ce que la notation dit des mêmes notes. */
function completer(voix, mesure, autres, rang) {
    for (const e of voix) {
        const memes = autres.map((v, k) => ({ k, e: mesure.get(v)?.find((x) => Math.abs(x.debut - e.debut) < EPS) })).filter((x) => x.e);
        // La voix de même rang d'abord : deux voix jouent parfois la même note au même instant.
        const partage = (x) => e.notes.some((n) => x.e.notes.some((o) => o.ecrit === n.ecrit)), jumeau = (memes.find((x) => x.k === rang && (partage(x) || !e.notes.length)) || memes.find(partage))?.e;
        if (!jumeau) continue;
        for (const c of ['accent', 'staccato', 'palmMute', 'laisserSonner', 'nuance', 'accord', 'arpege']) e[c] ||= jumeau[c];
        // Deux cordes peuvent jouer la même hauteur dans un accord : chaque note de la notation ne sert qu'une fois, et d'abord à sa place.
        const libres = new Set(jumeau.notes);
        for (const [i, n] of e.notes.entries()) {
            const o = [jumeau.notes[i], ...libres].find((x) => x?.ecrit === n.ecrit && libres.has(x)); if (!o) continue;
            libres.delete(o);
            for (const c of ['tenue', 'lien', 'bend', 'ghost', ...EFFETS_DE_NOTE]) n[c] ||= o[c];
        }
    }
    return voix;
}

/** Des cases sans accordage : chaque note le dit pour sa corde (sa hauteur moins sa case) ; les cordes muettes restent ordinaires. */
function poserAccordage(piste, lu, deTabHub) {
    const notes = piste.mesures.flat(2).flatMap((e) => e.notes);
    if (!notes.some((n) => n.corde !== undefined)) return;
    let cordes = lu?.cordes;
    if (!cordes?.length) {
        const plus = Math.max(...notes.map((n) => n.corde ?? 0)) + 1, grave = notes.some((n) => n.midi < 38);
        cordes = plus <= 4 && grave ? [43, 38, 33, 28] : plus === 5 && grave ? [43, 38, 33, 28, 23] : [64, 59, 55, 50, 45, 40, 35, 30].slice(0, Math.max(6, plus));
        for (const n of notes) if (n.corde !== undefined) cordes[n.corde] = n.midi - n.frette;
    }
    // TabHub fond son capodastre dans l'accordage écrit et le redit en toutes lettres ; ailleurs, `<capo>` s'y AJOUTE.
    piste.capo = piste.capoEcrit || lu?.capo || 0;
    piste.cordes = deTabHub && piste.capoEcrit ? cordes.map((c) => c - piste.capoEcrit) : [...cordes];
    // Une note sans corde au milieu des autres (rare) : la première qui la joue.
    for (const e of piste.mesures.flat(2)) for (const n of e.notes) if (n.corde === undefined) {
        const c = piste.cordes.findIndex((x, i) => n.midi - x - piste.capo >= 0 && !e.notes.some((o) => o.corde === i));
        n.corde = c; n.frette = c < 0 ? -1 : n.midi - piste.cordes[c] - piste.capo;
    }
}

function lireMesure(tete, corps, iMesure, etat, piste, lu, chef, deTabHub) {
    const mesure = chef ? {} : null, voix = new Map(), fins = new Map();
    // CE QUI PRÉCÈDE LA NOTE dans le ruban (accord, nuance, « P.M. ») lui appartient si elle commence là ; sinon on le pose à sa place à la fin.
    let attente = [], ticks = 0, debutNote = 0, dernier = null;
    const enNoires = (t) => { const p = t / etat.divisions, grille = [8, 12, 5, 7].find((g) => Math.abs(p * g - Math.round(p * g)) < 0.02); return grille ? Math.round(p * grille) / grille : p; };

    for (const n of corps) {
        const quoi = n.localName;
        if (quoi === 'attributes') lireAttributs(n, etat);
        else if (quoi === 'backup') ticks -= nombre(texte(n, 'duration'));
        else if (quoi === 'forward') ticks += nombre(texte(n, 'duration'));
        else if (quoi === 'harmony') { const accord = nomAccord(n, deTabHub); if (accord) attente.push({ accord, ticks: ticks + nombre(texte(n, 'offset')) }); }
        else if (quoi === 'direction') attente.push(...lireDirection(n, iMesure, mesure, etat, piste, lu, chef, ticks, enNoires).map((x) => ({ ...x, ticks })));
        else if (quoi === 'sound') lireSon(n, mesure, lu, chef);
        else if (quoi === 'barline' && mesure) lireBarre(n, mesure, etat);
        else if (quoi === 'print' && mesure && deTabHub && attribut(n, 'new-system') === 'yes') mesure.sautAvant = true;
        else if (quoi === 'note') {
            const duree = nombre(texte(n, 'duration')), accord = !!enfant(n, 'chord'), portee = nombre(texte(n, 'staff'), 1);
            if (enfant(n, 'grace')) { if (!etat.tab.has(portee) || etat.portees === 1) compter(piste.pertes, 'petite note'); continue; }
            if (enfant(n, 'cue')) { if (!accord) ticks += duree; continue; }
            if (!accord) { debutNote = ticks; ticks += duree; }
            const nom = texte(n, 'voice') || `${portee}`, silence = !!enfant(n, 'rest');
            if (accord && dernier) { dernier.notes.push(lireNote(n, dernier, etat, piste, portee, deTabHub)); continue; }
            const avant = fins.get(nom);
            const e = { voix: nom, portee, notes: [], debut: avant && Math.abs(avant.ticks - debutNote) < 1.5 ? avant.noires : enNoires(debutNote), duree: figure(n, duree / etat.divisions) };
            const reelle = duree / etat.divisions, ecrite = e.duree ? dureeEnNoires(e.duree) : 0;
            // À une demi-unité près : c'est l'arrondi du fichier (certains comptent 17 unités à la noire, et 8 à la croche).
            const pareil = Math.abs(ecrite - reelle) < 0.02 + 0.6 / etat.divisions;
            fins.set(nom, { ticks: ticks, noires: pareil ? e.debut + ecrite : enNoires(ticks) });
            // UN SILENCE DE TOUTE LA MESURE n'est pas une figure : la mesure se remplira d'elle-même.
            dernier = null;
            if (silence && (attribut(enfant(n, 'rest'), 'measure') === 'yes' || !texte(n, 'type'))) continue;
            if (!silence) e.notes.push(lireNote(n, e, etat, piste, portee, deTabHub));
            for (const { ticks: t, ...quoi2 } of attente.filter((x) => Math.abs(x.ticks - debutNote) < 0.5)) Object.assign(e, quoi2);
            attente = attente.filter((x) => Math.abs(x.ticks - debutNote) >= 0.5);
            // Sans figure écrite, ou quand elle contredit la durée : la durée, en autant de figures liées qu'il faut.
            if (!e.duree && !(reelle > 0)) continue;
            const parts = pareil || !(reelle > 0) ? [e] : enFigures(e, e.debut, enNoires(ticks) - e.debut);
            if (!parts.length) continue;
            dernier = parts.length === 1 ? parts[0] : null;
            if (!voix.has(nom)) voix.set(nom, []);
            voix.get(nom).push(...parts);
        }
    }
    for (const x of attente) if (x.accord) poserAccordEnRoute(voix, enNoires(x.ticks), x.accord);
    for (const s of etat.etendues) for (const v of voix.values()) for (const e of v) if (e.notes.length && (iMesure > s.de.mesure || e.debut > s.de.debut - EPS) && (!s.a || iMesure < s.a.mesure || (iMesure === s.a.mesure && e.debut < s.a.debut - EPS))) e[s.quoi] = true;
    etat.etendues = etat.etendues.filter((s) => !s.a);
    if (mesure) lu.mesures.push(Object.assign(mesure, { signature: etat.signature, armure: etat.armure, mode: etat.mode, courte: attribut(tete, 'implicit') === 'yes' }));
    return voix;
}

/** Un accord chiffré qui tombe PENDANT une note tenue : la note se partage en deux figures liées, la seconde le porte. */
function poserAccordEnRoute(voix, debut, accord) {
    for (const v of voix.values()) {
        const i = v.findIndex((e) => e.debut <= debut + EPS && e.debut + dureeEnNoires(e.duree) > debut + EPS), e = v[i];
        if (!e) continue;
        if (Math.abs(e.debut - debut) < EPS) { e.accord ||= accord; return; }
        const a = enFigures(e, e.debut, debut - e.debut), b = enFigures(e, debut, e.debut + dureeEnNoires(e.duree) - debut);
        const juste = (l) => Math.abs(l.reduce((t, x) => t + dureeEnNoires(x.duree), 0));
        if (!b.length || Math.abs(juste(a) + juste(b) - dureeEnNoires(e.duree)) > EPS) continue;
        for (const n of a.at(-1).notes) n.lien = null;
        for (const n of b[0].notes) n.tenue = true;
        b[0].accord = accord; b[0].nuance = null; b[0].arpege = null; b[0].accent = false;
        v.splice(i, 1, ...a, ...b);
        return;
    }
    // Dans le vide (une mesure de silence) : un silence pour le porter.
    const v = [...voix.values()][0] || voix.set('1', []).get('1');
    const suite = Math.min(...v.map((e) => e.debut).filter((d) => d > debut), Math.floor(debut + 1 + EPS));
    const [f] = figuresPour(suite - debut);
    if (f) { v.push({ voix: '1', portee: 1, debut, duree: { ...f, nolet: null }, notes: [], accord }); v.sort((a, b) => a.debut - b.debut); }
}

function figure(n, reelle) {
    const valeur = FIGURES[texte(n, 'type')];
    if (!valeur) { const [f, reste] = figuresPour(reelle); return f && !reste ? { ...f, nolet: null } : null; }
    const t = enfant(n, 'time-modification'), dans = nombre(texte(t, 'actual-notes')), valent = nombre(texte(t, 'normal-notes'));
    return { valeur, points: enfants(n, 'dot').length, nolet: dans && valent && dans !== valent ? { dans, valent } : null };
}

function lireAttributs(n, etat) {
    if (enfant(n, 'divisions')) etat.divisions = nombre(texte(n, 'divisions'), 1) || 1;
    if (enfant(n, 'staves')) etat.portees = nombre(texte(n, 'staves'), 1);
    for (const c of enfants(n, 'clef')) { const p = nombre(attribut(c, 'number'), 1); if (texte(c, 'sign') === 'TAB') etat.tab.add(p); }
    const tr = enfant(n, 'transpose'); if (tr) etat.transpose = nombre(texte(tr, 'chromatic')) + 12 * nombre(texte(tr, 'octave-change'));
    const cle = enfant(n, 'key');
    if (cle) {
        const quintes = nombre(texte(cle, 'fifths')), demi = ((etat.transpose % 12) + 12) % 12;
        // Une clarinette écrit un ton au-dessus de ce qu'on entend : l'armure du morceau est celle qu'on ENTEND.
        etat.armure = demi ? ((quintes + 7 * demi + 5) % 12 + 12) % 12 - 5 : quintes;
        etat.mode = /minor/.test(texte(cle, 'mode')) ? 'mineur' : 'majeur';
    }
    const time = enfant(n, 'time');
    if (time && enfant(time, 'beats')) {
        const groupes = texte(time, 'beats').split('+').map(Number), battements = groupes.reduce((a, b) => a + b, 0);
        if (battements > 0) etat.signature = { battements, unite: nombre(texte(time, 'beat-type'), 4), ...(groupes.length > 1 ? { groupes } : {}) };
    }
    for (const d of enfants(n, 'staff-details')) {
        const p = nombre(attribut(d, 'number'), 1), cordes = enfants(d, 'staff-tuning').map((t) => ({ ligne: nombre(attribut(t, 'line')), midi: hauteur(t, 'tuning-') })).sort((a, b) => b.ligne - a.ligne).map((t) => t.midi);
        if (cordes.length || enfant(d, 'capo')) etat.accordages.set(p, { cordes, capo: nombre(texte(d, 'capo')) });
    }
}

const REPERES_SON = { dacapo: 'daCapo', dalsegno: 'dalSegno', tocoda: 'alCoda', fine: 'fine', segno: 'segno', coda: 'coda' };
const REPERES_DITS = [[/^\W*d\.?\s*c\b\.?|^da capo/i, 'daCapo'], [/^\W*d\.?\s*s\b\.?|^dal? segno/i, 'dalSegno'], [/^(to|al) coda/i, 'alCoda'], [/^fine$/i, 'fine']];

function poserRepere(mesure, repere, lu) {
    if (!mesure || !repere || mesure.repere === repere) return;
    if (mesure.repere) compter(lu.pertes, 'renvoi'); else mesure.repere = repere;
}

function lireSon(n, mesure, lu, chef, unite = null) {
    if (!n || !chef) return;
    const bpm = nombre(attribut(n, 'tempo'));
    if (bpm) poserTempo(lu, bpm, unite);
    if (enfant(n, 'swing') && !descendre(n, 'swing', 'straight')) lu.ternaire = true;
    for (const [a, repere] of Object.entries(REPERES_SON)) if (n.hasAttribute(a)) poserRepere(mesure, repere, lu);
}

function poserTempo(lu, bpm, unite) {
    if (!lu.tempo) { lu.tempo = bpm; if (unite && unite !== 'noire') lu.uniteTempo = unite; } else if (Math.abs((lu.dernierTempo || lu.tempo) - bpm) > 0.01) compter(lu.pertes, 'changement de tempo');
    lu.dernierTempo = bpm;
}

/** Rend ce qui s'attache à la note qui suit. */
function lireDirection(n, iMesure, mesure, etat, piste, lu, chef, ticks, enNoires) {
    const suite = [], types = enfants(n, 'direction-type'), son = enfant(n, 'sound'), ici = { mesure: iMesure, debut: enNoires(ticks) };
    const metronome = types.map((t) => enfant(t, 'metronome')).find(Boolean);
    const unite = metronome && Object.keys(UNITES_TEMPO).find((k) => UNITES_TEMPO[k].xml === texte(metronome, 'beat-unit') && UNITES_TEMPO[k].points === enfants(metronome, 'beat-unit-dot').length);
    if (chef && metronome && !attribut(son, 'tempo')) { const bpm = nombre(texte(metronome, 'per-minute').replace(/[^\d.]/g, '')); if (bpm) poserTempo(lu, bpm * (unite ? UNITES_TEMPO[unite].noires : 1), unite); }
    const avaitRepere = mesure?.repere;
    lireSon(son, mesure, lu, chef, unite);
    for (const t of types) for (const x of enfants(t)) {
        if (x.localName === 'segno' || x.localName === 'coda') poserRepere(mesure, x.localName, lu);
        else if (x.localName === 'rehearsal' && mesure) mesure.annotation = [x.textContent.trim(), mesure.annotation].filter(Boolean).join(' — ');
        else if (x.localName === 'dynamics') { const d = x.firstElementChild?.localName; if (/^(p{1,3}|mp|mf|f{1,3})$/.test(d)) suite.push({ nuance: d }); }
        // Les tirets qui prolongent un « P.M. » sont parfois une indication à part, posée juste après lui.
        else if (x.localName === 'dashes' && attribut(x, 'type') === 'start' && !types.some((y) => enfant(y, 'words'))) { if (etat.effet?.mesure === iMesure && etat.effet.debut === ici.debut) etat.etendues.push({ quoi: etat.effet.quoi, de: ici }); }
        else if (x.localName === 'dashes' && attribut(x, 'type') === 'stop') { const s = etat.etendues.findLast((y) => !y.a); if (s) s.a = ici; }
    }
    const mots = types.flatMap((t) => enfants(t, 'words')).map((w) => w.textContent.trim()).filter(Boolean).join(' ').trim();
    if (!mots) return suite;
    const etendue = types.some((t) => attribut(enfant(t, 'dashes'), 'type') === 'start'), capo = /^capo\D*(\d+)/i.exec(mots);
    const effet = /^p\.?\s?m\b\.?|palm mute/i.test(mots) ? 'palmMute' : /^let ring|laisser sonner/i.test(mots) ? 'laisserSonner' : null;
    const repere = REPERES_DITS.find(([r]) => r.test(mots))?.[1];
    if (effet) { if (etendue) etat.etendues.push({ quoi: effet, de: ici }); else { suite.push({ [effet]: true }); etat.effet = { quoi: effet, ...ici }; } }
    else if (capo) piste.capoEcrit = +capo[1];
    else if (/swing|shuffle|♫\s*=/i.test(mots)) { if (chef && iMesure === 0) lu.ternaire = true; }
    else if (repere) { if (!avaitRepere && !mesure?.repere) poserRepere(mesure, repere, lu); }
    else if (!mesure || son && Object.keys(REPERES_SON).some((a) => son.hasAttribute(a))) { /* déjà dit par le son */ }
    else if (!mesure.annotation) mesure.annotation = mots;
    else compter(lu.pertes, 'indication de texte');
    return suite;
}

function lireBarre(n, mesure, etat) {
    const reprise = enfant(n, 'repeat'), maison = enfant(n, 'ending'), style = texte(n, 'bar-style');
    if (attribut(reprise, 'direction') === 'forward') mesure.repriseDebut = true;
    if (attribut(reprise, 'direction') === 'backward') { mesure.repriseFin = true; mesure.nbFois = Math.max(2, nombre(attribut(reprise, 'times'), 2)); }
    if (maison) {
        const genre = attribut(maison, 'type'), n2 = (attribut(maison, 'number').match(/\d+/g) || []).map(Number);
        if (genre === 'start') etat.maison = mesure.volta = n2; else { mesure.volta ||= etat.maison; etat.maison = null; }
    }
    if (!reprise && attribut(n, 'location') !== 'left') { if (style === 'light-light') mesure.barre = 'double'; else if (style === 'light-heavy') mesure.barre = 'finale'; }
}

function nomAccord(n, deTabHub) {
    const racine = enfant(n, 'root'), genre = enfant(n, 'kind'), kind = genre?.textContent.trim(), dit = attribut(genre, 'text');
    if (kind === 'none') return 'N.C.';
    if (!racine) return null;
    const note = (x, p) => (x ? texte(x, `${p}-step`) + (ALTERATION[nombre(texte(x, `${p}-alter`))] || '') : '');
    const connu = suffixeDe(kind);
    // Le texte d'un autre logiciel suit SES habitudes (« Δ », « -7 ») : on préfère la nature de l'accord, que nous savons écrire.
    let suffixe = (deTabHub && dit) || connu === null ? dit : connu;
    if (!deTabHub) for (const d of enfants(n, 'degree')) {
        const valeur = texte(d, 'degree-value'), alter = ALTERATION[nombre(texte(d, 'degree-alter'))] || '';
        if (texte(d, 'degree-type') !== 'subtract' && !suffixe.includes(alter + valeur)) suffixe += alter ? alter + valeur : `add${valeur}`;
    }
    const basse = note(enfant(n, 'bass'), 'bass');
    return note(racine, 'root') + suffixe + (basse ? `/${basse}` : '');
}

/** Lit une note, et pose sur l'évènement `e` ce qui vaut pour l'accord entier. */
function lireNote(n, e, etat, piste, portee, deTabHub) {
    const h = enfant(n, 'pitch'), note = { portee };
    if (h) { note.ecrit = hauteur(h); note.midi = note.ecrit + etat.transpose; } else piste.percussion = true;
    const tete = enfant(n, 'notehead');
    if (/^x$|^cross/.test(tete?.textContent.trim()) || (deTabHub && attribut(tete, 'parentheses') === 'yes')) note.ghost = true;
    const joue = texte(n, 'play', 'mute'); if (joue === 'palm') e.palmMute = true;
    for (const t of enfants(n, 'tie')) if (attribut(t, 'type') === 'stop') note.tenue = true; else if (attribut(t, 'type') === 'start') note.lien = 'tie';

    // Une onde qui court sur plusieurs notes n'est écrite qu'à ses deux bouts.
    let ondes = etat.ondule.has(portee);
    for (const x of enfants(n, 'notations').flatMap((y) => enfants(y))) {
        const quoi = x.localName, genre = attribut(x, 'type');
        if (quoi === 'tied' && genre === 'let-ring') e.laisserSonner = true;
        else if (quoi === 'tied' && genre === 'stop') note.tenue = true;
        else if ((quoi === 'slide' || quoi === 'glissando') && genre === 'start') note.lien = 'slide';
        else if (quoi === 'arpeggiate') e.arpege = attribut(x, 'direction') === 'down' ? 'bas' : 'haut';
        else if (quoi === 'articulations') { if (enfant(x, 'accent') || enfant(x, 'strong-accent')) e.accent = true; if (enfant(x, 'staccato') || enfant(x, 'staccatissimo')) e.staccato = true; }
        else if (quoi === 'ornaments' && !enfant(x, 'trill-mark')) for (const w of enfants(x, 'wavy-line')) { if (attribut(w, 'type') === 'start') { ondes = true; etat.ondule.add(portee); } else if (attribut(w, 'type') === 'stop') etat.ondule.delete(portee); }
        else if (quoi === 'technical') lireJeu(x, note, piste);
    }
    if (ondes) note.vibrato = true;
    return note;
}

function lireJeu(x, note, piste) {
    const corde = nombre(texte(x, 'string'), null), frette = nombre(texte(x, 'fret'), null);
    if (corde !== null && frette !== null) { note.corde = corde - 1; note.frette = frette; }
    for (const c of enfants(x)) {
        const quoi = c.localName;
        if ((quoi === 'hammer-on' || quoi === 'pull-off') && attribut(c, 'type') === 'start') note.lien = 'legato';
        else if (quoi === 'tap') note.tapping = true;
        else if (quoi === 'bend') note.bend = Math.max(note.bend || 0, nombre(texte(c, 'bend-alter')));
        else if (quoi === 'harmonic') { if (enfant(c, 'artificial')) harmoniqueArtificielle(note, piste); else note.harmonique = true; }
    }
}
