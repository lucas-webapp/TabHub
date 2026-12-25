// LIRE GUITAR PRO 3, 4 ET 5 (.gp3, .gp4, .gp5) — le format binaire, celui de la plupart des tablatures qu'on trouve en ligne.
//
// C'est une suite d'octets SANS repères : chaque champ se lit à la place où le précédent finit. Il faut donc tout lire dans l'ordre, y
// compris ce dont TabHub ne se sert pas (réglages de son, mise en page), et un seul octet de trop décalerait tout le reste. D'où les
// `passer(n)` : ils sautent des champs connus, dont le nom est à côté.
//
// Rend un « morceau lu » (voir io/importation.js). Les versions diffèrent par petites touches : `v` vaut 3, 4 ou 5, et `v51` dit « après 5.00 ».

import { compter, harmoniqueArtificielle } from './importation.js';

function lecteur(octets) {
    const vue = new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
    let p = 0;
    // Une lecture au-delà de la fin lève d'elle-même (DataView) : un fichier coupé est annoncé abîmé, jamais ouvert à moitié.
    const l = {
        passer(n) { p += n; if (p > octets.length || n < 0) throw new Error('fichier coupé'); },
        u8: () => vue.getUint8(p++), i8: () => vue.getInt8(p++),
        i16() { p += 2; return vue.getInt16(p - 2, true); },
        i32() { p += 4; return vue.getInt32(p - 4, true); },
        texte(n) { const d = octets.subarray(p, p + n); l.passer(n); return new TextDecoder('windows-1252').decode(d).replace(/\0.*$/s, ''); },
        /** Longueur sur un octet, puis un champ de taille fixe. */
        texteFixe(taille) { const n = l.u8(), t = l.texte(taille); return t.slice(0, n); },
        /** Longueur totale sur quatre octets, puis longueur sur un. */
        phrase() { const total = l.i32(); return total > 0 ? l.texteFixe(total - 1) : ''; },
        fini: () => p >= octets.length,
    };
    return l;
}

const NUANCES = ['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff'];
const VALENT = { 3: 2, 5: 4, 6: 4, 7: 4, 9: 8, 10: 8, 11: 8, 12: 8, 13: 8 };

export function lireGuitarPro(octets) {
    const l = lecteur(octets), version = l.texteFixe(30), m = /(\d)\.(\d+)/.exec(version);
    const v = +m?.[1], v51 = v === 5 && +m[2] > 0;
    if (v < 3 || v > 5) throw new Error(`Guitar Pro ${version}`);
    const lu = { pertes: {}, mesures: [], pistes: [], nuanceOrdinaire: 'f' };

    lu.titre = l.phrase(); lu.sousTitre = l.phrase(); lu.artiste = l.phrase();
    for (let i = 0; i < (v === 5 ? 6 : 5); i++) l.phrase();                    // album, paroles, musique, droits, auteur de la tablature, instructions
    for (let n = l.i32(); n > 0; n--) l.phrase();                              // remarques
    let ternaire = v < 5 && !!l.u8();
    if (v > 3) { l.i32(); for (let i = 0; i < 5; i++) { l.i32(); l.passer(l.i32()); } }   // paroles
    if (v === 5) {
        if (v51) l.passer(4 + 4 + 11);                                         // volume et égaliseur généraux
        l.passer(7 * 4 + 2); for (let i = 0; i < 10; i++) l.phrase();          // mise en page
        l.phrase();                                                            // nom du tempo
    }
    lu.tempo = l.i32();
    if (v51) l.u8();                                                           // tempo caché
    let armure = v === 5 ? l.i8() : l.i32();
    if (v === 4) l.i8(); if (v === 5) l.i32();                                 // octave
    l.passer(64 * 12);                                                         // canaux MIDI
    const reperes = [];
    if (v === 5) { for (let i = 0; i < 19; i++) reperes.push(l.i16()); l.i32(); }   // renvois, réverbération
    const nMesures = l.i32(), nPistes = l.i32();
    if (!(nMesures > 0 && nMesures < 5000 && nPistes > 0 && nPistes < 200)) throw new Error('nombre de mesures ou de pistes impossible');

    // --- Les mesures -------------------------------------------------------------------------------------------------------------------
    let signature = { battements: 4, unite: 4 }, mode = 'majeur', dejaDites = 0;
    for (let i = 0; i < nMesures; i++) {
        if (v === 5 && i) l.passer(1);
        const d = l.u8(), mesure = { repriseDebut: !!(d & 4) };
        if (d & 1) signature = { ...signature, battements: l.i8() };
        if (d & 2) signature = { ...signature, unite: l.i8() };
        if (d & 8) { mesure.repriseFin = true; mesure.nbFois = Math.max(2, l.i8() + (v === 5 ? 0 : 1)); }
        const maison = () => {
            const n = l.u8();
            if (mesure.repriseDebut) dejaDites = 0;
            // Avant la version 5, le fichier dit « jusqu'à la nᵉ fois » : on retire celles que les maisons précédentes ont prises.
            const passages = v === 5 ? n : ((1 << n) - 1) & ~dejaDites;
            dejaDites |= passages;
            mesure.volta = [1, 2, 3, 4, 5, 6, 7, 8].filter((k) => passages & (1 << (k - 1)));
        };
        if (v < 5 && d & 0x10) maison();
        if (d & 0x20) { mesure.annotation = l.phrase(); l.passer(4); }          // couleur
        if (d & 0x40) { armure = l.i8(); mode = l.i8() === 1 ? 'mineur' : 'majeur'; }
        if (v === 5) {
            if (d & 0x10) maison();
            if (d & 3) l.passer(4);                                            // ligatures
            if (!(d & 0x10)) l.passer(1);
            if (l.u8() === 1 && i === 0) ternaire = true;                      // croches ternaires
        }
        if (d & 0x80) mesure.barre = 'double';
        lu.mesures.push(Object.assign(mesure, { signature, armure, mode }));
    }
    prolongerMaisons(lu.mesures);
    lu.ternaire = ternaire;
    const NOMS = ['coda', 'coda', 'segno', 'segno', 'fine', 'daCapo', 'daCapo', 'daCapo', 'daCapo', 'dalSegno', 'dalSegno', 'dalSegno', 'dalSegno', 'dalSegno', 'dalSegno', 'dalSegno', 'dalSegno', 'alCoda', 'alCoda'];
    reperes.forEach((n, i) => { const cible = lu.mesures[n - 1]; if (cible) { if (cible.repere) compter(lu.pertes, 'renvoi'); else cible.repere = NOMS[i]; } });

    // --- Les pistes --------------------------------------------------------------------------------------------------------------------
    for (let i = 0; i < nPistes; i++) {
        if (v === 5 && (i === 0 || !v51)) l.passer(1);
        const d = l.u8(), piste = { nom: l.texteFixe(40).trim(), percussion: !!(d & 1), cordes: [], pertes: {}, mesures: [] };
        const n = l.i32(), accord = Array.from({ length: 7 }, () => l.i32());
        piste.cordes = accord.slice(0, Math.max(0, n));
        l.i32();                                                               // port
        if (l.i32() === 10) piste.percussion = true;                           // canal de la batterie
        l.i32(); l.i32();                                                      // canal d'effet, nombre de cases
        piste.capo = l.i32(); l.passer(4);                                     // couleur
        if (v === 5) {
            l.passer(2 + 3 + 4 * 3 + 12);                                      // affichage, accentuation, banque, clés, inconnus
            l.passer(v51 ? 16 : 15);                                           // instrument RSE
            if (v51) { l.passer(4); l.phrase(); l.phrase(); }                  // égaliseur, effet
        }
        lu.pistes.push(piste);
    }
    if (v === 5) l.passer(v51 ? 1 : 2);

    // --- La musique : mesure par mesure, et dans chacune, piste par piste -----------------------------------------------------------------
    for (let i = 0; i < nMesures; i++) for (const piste of lu.pistes) {
        const voix = [];
        for (let k = 0; k < (v === 5 ? 2 : 1); k++) {
            const evenements = [];
            let debut = 0;
            for (let n = l.i32(); n > 0; n--) {
                const e = lireTemps(l, v, v51, piste, lu, i + evenements.length > 0);
                if (!e) continue;
                e.debut = debut;
                const { valeur, points, nolet } = e.duree;
                debut += (4 / valeur) * (points ? 1.5 : 1) * (nolet ? nolet.valent / nolet.dans : 1);
                evenements.push(e);
            }
            voix.push(evenements);
        }
        if (v === 5 && !l.fini()) l.passer(1);                                 // saut de ligne
        piste.mesures.push(voix);
    }
    return lu;
}

/**
 * UNE MAISON DE PLUSIEURS MESURES n'est marquée que sur la première : elle court jusqu'à la reprise qui la ferme. La dernière maison, que
 * rien ne ferme, garde sa seule mesure.
 */
export function prolongerMaisons(mesures) {
    mesures.forEach((m, i) => {
        if (!m.volta || m.repriseFin) return;
        for (let j = i + 1; j < mesures.length && !mesures[j].volta && !mesures[j].repriseDebut; j++) {
            if (!mesures[j].repriseFin) continue;
            for (let k = i + 1; k <= j; k++) mesures[k].volta = [...m.volta];
            return;
        }
    });
}

/** Un temps (une note, un accord ou un silence) ; `null` pour une case vide, qui n'a pas de durée. */
function lireTemps(l, v, v51, piste, lu, enCours) {
    const d = l.u8(), etat = d & 0x40 ? l.u8() : 1;
    const figure = l.i8();
    // De la ronde à la garrapatea. Ailleurs, on ne lit plus ce qu'on croit : mieux vaut s'arrêter que d'écrire une note de mille mesures.
    if (figure < -2 || figure > 6) throw new Error(`figure ${figure}`);
    const e = { duree: { valeur: 2 ** (figure + 2), points: d & 1 ? 1 : 0, nolet: null }, notes: [] };
    if (d & 0x20) { const n = l.i32(); if (VALENT[n]) e.duree.nolet = { dans: n, valent: VALENT[n] }; }
    if (d & 2) e.accord = lireNomAccord(l, v).trim() || null;
    if (d & 4) l.phrase();                                                     // texte libre
    const surTout = {};
    if (d & 8) lireEffetsDuTemps(l, v, e, surTout);
    if (d & 0x10 && lireMelangeur(l, v, v51) && enCours) compter(lu.pertes, 'changement de tempo');
    const cordes = l.u8();
    for (let c = 0; c < 7; c++) {
        if (!(cordes & (1 << (6 - c)))) continue;
        const n = lireNote(l, v, e, piste);
        // Une corde que la piste n'a pas : la note a dû être lue pour avancer, mais n'est nulle part sur le manche.
        if (c < piste.cordes.length) e.notes.push({ corde: c, ...n, ...surTout, midi: piste.cordes[c] + (n.frette || 0) + (piste.capo || 0) });
    }
    if (v === 5) { const suite = l.i16(); if (suite & 0x800) l.passer(1); }     // ligatures, octave
    return etat === 0 ? null : e;
}

function lireNomAccord(l, v) {
    if (!l.u8()) { const nom = l.phrase(); if (l.i32()) l.passer(6 * 4); return nom; }
    l.passer(v === 3 ? 4 + 5 * 4 + 1 : 4 + 3 + 2 * 4 + 1);                      // fondamentale, nature, basse…
    const nom = l.texteFixe(22);
    l.passer(v === 3 ? 3 * 4 + 4 + 6 * 4 + 4 + 6 * 4 + 7 + 1 : 3 + 4 + 7 * 4 + 1 + 15 + 7 + 1 + 7 + 1);   // altérations, cases, barrés, doigts
    return nom;
}

function lireEffetsDuTemps(l, v, e, surTout) {
    const d = l.u8(), d2 = v > 3 ? l.u8() : 0;
    if (d & 2) surTout.vibrato = true;
    if (v === 3) {
        if (d & 1) surTout.vibrato = true;
        if (d & 4) surTout.harmonique = true;
        if (d & 0x20) { if (l.u8() === 1) surTout.tapping = true; l.i32(); }
    } else {
        if (d & 0x20 && l.i8() === 1) surTout.tapping = true;
        if (d2 & 4) lireBend(l);                                               // levier de vibrato
    }
    // Le coup de main : deux vitesses, vers le bas (du grave à l'aigu) et vers le haut. Leur ordre s'est inversé à la version 5.
    if (d & 0x40) { const [a, b] = [l.i8(), l.i8()], [bas, haut] = v === 5 ? [b, a] : [a, b]; e.arpege = haut > 0 ? 'bas' : bas > 0 ? 'haut' : null; }
    if (d2 & 2) l.i8();                                                        // sens du médiator
}

/** Rend vrai si le tempo change. */
function lireMelangeur(l, v, v51) {
    l.i8();                                                                    // instrument
    if (v === 5) l.passer(16);                                                 // instrument RSE (15 + 1 en 5.00)
    const valeurs = Array.from({ length: 6 }, () => l.i8());                   // volume, balance, chœur, réverbération, phaser, trémolo
    if (v === 5) l.phrase();                                                   // nom du tempo
    const tempo = l.i32();
    for (const x of valeurs) if (x >= 0) l.passer(1);                          // durée de chaque transition
    if (tempo >= 0) l.passer(v51 ? 2 : 1);
    if (v > 3) l.passer(1);
    if (v === 5) { l.passer(1); if (v51) { l.phrase(); l.phrase(); } }         // wah-wah, effet
    return tempo >= 0;
}

function lireNote(l, v, e, piste) {
    const d = l.u8(), n = { frette: null };
    const genre = d & 0x20 ? l.u8() : 1;
    if (v < 5 && d & 1) l.passer(2);                                           // durée propre
    if (d & 0x10) { const x = NUANCES[l.i8() - 1]; if (x) e.nuance = x; }
    if (d & 0x20) n.frette = l.i8();
    if (d & 0x80) l.passer(2);                                                 // doigtés
    if (v === 5) { if (d & 1) l.passer(8); l.passer(1); }
    if (d & 8) lireEffetsDeNote(l, v, n, e, piste);
    // 2 : prolonge la précédente ; 3 : étouffée, le × de la tablature.
    if (genre === 2) n.tenue = true;
    if (genre === 3) { n.ghost = true; n.frette = Math.max(0, n.frette); }
    if (d & 0x42) e.accent = true;
    return n;
}

/** La hauteur la plus haute atteinte, en demi-tons (le fichier compte 50 par demi-ton). */
function lireBend(l) {
    l.i8(); l.i32();
    let haut = 0;
    for (let n = l.i32(); n > 0; n--) { l.i32(); haut = Math.max(haut, l.i32()); l.u8(); }
    return Math.round(haut / 25) / 2;
}

function lireEffetsDeNote(l, v, n, e, piste) {
    const d = l.u8(), d2 = v > 3 ? l.u8() : 0;
    if (d & 1) { const b = lireBend(l); if (b) n.bend = b; }
    if (d & 0x10) { l.passer(v === 5 ? 5 : 4); compter(piste.pertes, 'petite note'); }
    if (d & 2) n.lien = 'legato';
    if (d & 8) e.laisserSonner = true;
    if (v === 3) { if (d & 4) n.lien = 'slide'; return; }
    if (d2 & 1) e.staccato = true;
    if (d2 & 2) e.palmMute = true;
    if (d2 & 0x40) n.vibrato = true;
    if (d2 & 4) l.passer(1);                                                   // trémolo au médiator
    // Un glissé VERS la note suivante. Ceux qui partent dans le vide ou en viennent n'ont pas d'arrivée à écrire.
    if (d2 & 8) { const g = l.i8(); if (v === 5 ? g & 3 : g === 1 || g === 2) n.lien = 'slide'; }
    if (d2 & 0x10) {
        const h = l.i8();
        if (v === 5) l.passer(h === 2 ? 3 : h === 3 ? 1 : 0);
        if (h === 1) n.harmonique = true; else harmoniqueArtificielle(n, piste);
    }
    if (d2 & 0x20) l.passer(2);                                                // trille
}
