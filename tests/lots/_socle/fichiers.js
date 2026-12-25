// CE QUE LES LOTS 4, 5 ET 6 PARTAGENT : exporter et importer par les vrais menus, relire les fichiers avec un lecteur À PART (jamais celui de l'appli).
const fs = require('fs'), os = require('os'), path = require('path');
const { MORCEAUX, CORDES, mesuresDe } = require('./corpus');

/** Une action du menu Fichiers ; les formats sont un cran plus loin, dans la fenêtre « Exporter ». */
const FORMATS = ['pdf', 'musicxml-exporter', 'midi-exporter', 'exporter-json', 'tout-exporter'];
const menu = async (page, action) => {
    const format = FORMATS.includes(action); await page.locator('#btn-fichiers').click(); await page.locator(`#popover-fichiers [data-action="${format ? 'exporter' : action}"]`).click();
    if (format) await page.locator(`#fenetre-exporter [data-action="${action}"]`).click();
};

/** Exporte par le menu Fichiers, rend { nom, octets }. `choix` : le bouton de la fenêtre MIDI quand le morceau a des sections. */
async function exporter(page, action, choix = 'seul') {
    const attente = page.waitForEvent('download', { timeout: 20_000 });
    attente.catch(() => {});
    await menu(page, action);
    if (action === 'pdf') await page.locator('#pdf-enregistrer').click();
    if (action === 'midi-exporter') { await page.waitForTimeout(300); const b = page.locator(`#fenetre-choix-export-midi [data-choix="${choix}"]`); if (await b.isVisible()) await b.click(); }
    const t = await attente; return { nom: t.suggestedFilename(), octets: fs.readFileSync(await t.path()) };
}

/** Répond aux questions qui se posent (dialogue maison), dans l'ordre où elles viennent, en cliquant le bouton dont le texte correspond. */
async function repondre(page, ...motifs) {
    for (const m of motifs) { const b = page.locator('#fenetre-dialogue .dialogue-actions button', { hasText: m }).first(); await b.waitFor({ timeout: 4000 }); await b.click(); await page.waitForTimeout(150); }
}
/** Donne un fichier au champ d'ouverture, comme le ferait le choix dans la fenêtre du système. */
async function donner(page, octets, nom, sorte = 'json') {
    await page.locator('#entree-fichier').setInputFiles({ name: nom, mimeType: sorte === 'midi' ? 'audio/midi' : 'application/json', buffer: Buffer.from(octets) });
    await page.waitForTimeout(350);
}

/** Lecteur MIDI indépendant : { ppq, tempo, titre, notes: [{ t (noires), midi, force, duree }], signatures }. Lève une erreur si le fichier est mal formé. */
function lireMidi(b) {
    let i = 0; const u32 = () => { i += 4; return b.readUInt32BE(i - 4); }, u16 = () => { i += 2; return b.readUInt16BE(i - 2); };
    if (b.toString('latin1', 0, 4) !== 'MThd') throw new Error('pas de MThd'); i = 4; const l = u32(); u16(); const pistes = u16(), ppq = u16(); i = 8 + l;
    const r = { ppq, tempo: null, titre: null, notes: [], signatures: [], reperes: [] };
    for (let p = 0; p < pistes; p++) {
        if (b.toString('latin1', i, i + 4) !== 'MTrk') throw new Error('pas de MTrk'); i += 4; const n = u32(), fin = i + n; if (fin > b.length) throw new Error('piste tronquée'); let t = 0, statut = 0, clos = false; const ouvertes = [];
        const vlq = () => { let v = 0, o; do { o = b[i++]; v = (v << 7) | (o & 127); } while (o & 128); return v; };
        while (i < fin) { t += vlq(); if (b[i] & 128) statut = b[i++];
            if (statut === 0xff) { const type = b[i++], k = vlq(), d = b.subarray(i, i + k); i += k; if (type === 0x51) r.tempo = 6e7 / d.readUIntBE(0, 3); if (type === 3) r.titre = d.toString('latin1'); if (type === 6) r.reperes.push([t / ppq, d.toString('latin1')]); if (type === 0x58) r.signatures.push([t / ppq, d[0], 2 ** d[1]]); if (type === 0x2f) clos = true; continue; }
            if (statut === 0xf0 || statut === 0xf7) { i += vlq(); continue; }
            const h = statut & 0xf0, a = b[i++], v = h === 0xc0 || h === 0xd0 ? 0 : b[i++];
            if (h === 0x90 && v) { const x = { t: t / ppq, midi: a, force: v, duree: null }; r.notes.push(x); ouvertes.push(x); } else if (h === 0x80 || h === 0x90) { const x = ouvertes.find((y) => y.midi === a && y.duree === null); if (!x) throw new Error(`fin de note ${a} sans début`); x.duree = t / ppq - x.t; }
        }
        if (!clos) throw new Error('fin de piste absente'); if (r.notes.some((x) => x.duree === null)) throw new Error('note jamais éteinte'); i = fin;
    }
    return r;
}

/** Ce qui est ÉCRIT dans un morceau du corpus : [{ t, midi, duree, mesure }], reprises dépliées si `deplier`, liées réunies si `lier`, swing appliqué si `sonne`. */
function ecrites(nom, { deplier = true, lier = true, sonne = false } = {}) {
    const m = MORCEAUX[nom], ms = mesuresDe(m), notes = []; let debut = 0; const tenues = new Map(), levee = m.champs?.[0]?.levee;
    const swing = (x) => (sonne && m.ternaire && Math.abs((x % 1) - 0.5) < 1e-9 ? Math.floor(x) + 2 / 3 : x);
    for (const iM of deplier && m.parcours ? m.parcours : ms.map((_, i) => i)) {
        let longueur = 0;
        ms[iM].forEach((voix, iV) => { let t = 0; for (const e of voix) { for (const n of e.notes) {
            const midi = (m.instrument === 'piano' ? 0 : CORDES[m.instrument][n.corde]) + n.frette, cle = `${iV}:${m.instrument === 'piano' ? midi : n.corde}`, avant = tenues.get(cle), a = debut + swing(t), z = debut + swing(t + e.noires);
            tenues.delete(cle); let x = avant; if (lier && avant) avant.duree += z - a; else notes.push(x = { t: a, midi, duree: z - a, mesure: iM, ghost: !!n.ghost, staccato: !!e.staccato }); if (n.lien === 'tie') tenues.set(cle, x);
        } t += e.noires; } longueur = Math.max(longueur, t); });
        debut += longueur; void levee;
    }
    return trier(notes);
}
const trier = (l) => [...l].sort((a, b) => a.t - b.t || a.midi - b.midi);
/** « temps:hauteur » de chaque note, pour comparer deux musiques d'un coup d'œil. */
const resume = (l) => trier(l.map((x) => ({ ...x, t: Math.round(x.t * 1000) / 1000 }))).map((x) => `${x.t.toFixed(2)}:${x.midi}`);

/** La même liste, lue dans le morceau ouvert (dans l'ordre écrit, liées réunies). */
const musiqueOuverte = (page) => page.evaluate(async () => {
    const D = await import('/src/model/duration.js'), p = window.app.editeur.partition, notes = [], tenues = new Map(); let debut = 0; const piano = p.piste.instrument === 'piano';
    for (const m of p.mesures) { let longueur = 0; m.voix.forEach((v, iV) => { let t = 0; for (const e of v.evenements) { const d = D.dureeEnNoires(e.duree); for (const n of e.notes) { const midi = piano ? n.frette : p.piste.accordage.cordes[n.corde] + n.frette + (p.piste.capo || 0), cle = `${iV}:${piano ? midi : n.corde}`, avant = tenues.get(cle); tenues.delete(cle); let x = avant; if (avant) avant.duree += d; else notes.push(x = { t: debut + t, midi, duree: d }); if (n.lien === 'tie') tenues.set(cle, x); } t += d; } longueur = Math.max(longueur, t); }); debut += longueur; }
    return notes;
});

const temporaire = (nom, octets) => { const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lot-')), nom); fs.writeFileSync(f, octets); return f; };
module.exports = { menu, exporter, repondre, donner, lireMidi, ecrites, resume, musiqueOuverte, temporaire };
