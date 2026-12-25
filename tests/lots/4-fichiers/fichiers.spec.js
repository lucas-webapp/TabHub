// LOT 4 — FICHIERS : un export ou un import perd-il ou change-t-il la musique ? Les fichiers sont relus par un lecteur à part (_socle/fichiers.js).
const { execFileSync } = require('child_process');
const { test, expect, contenu, controler, taper } = require('../_socle/appli');
const { NOMS, MORCEAUX, mesuresDe, ouvrirMorceau } = require('../_socle/corpus');
const F = require('../_socle/fichiers');
const instrument = (page, nom) => page.evaluate((i) => window.app.editeur.nouveau(i), MORCEAUX[nom].instrument);

test.describe('F1 — .json : l\'aller-retour', () => {
    for (const nom of NOMS) test(`« ${nom} » : le fichier contient les bonnes notes @unique`, async ({ appli: page }) => {
        await ouvrirMorceau(page, nom); const f = await F.exporter(page, 'exporter-json'), j = JSON.parse(f.octets); expect(f.nom).toMatch(/\.json$/);
        expect(j.mesures.map((m) => m.voix.map((v) => v.evenements.map((e) => e.notes.map((n) => `${n.corde}/${n.frette}`).join('+'))))).toEqual(mesuresDe(MORCEAUX[nom]).map((m) => m.map((v) => v.map((e) => e.notes.map((n) => `${n.corde}/${n.frette}`).join('+')))));
    });
    for (const nom of NOMS) test(`« ${nom} » : rouvert, c'est exactement le même morceau @unique`, async ({ appli: page }) => {
        await ouvrirMorceau(page, nom); const avant = await contenu(page), f = await F.exporter(page, 'exporter-json');
        await page.evaluate(() => { window.app.editeur.nouveau('guitare'); window.app.editeur.partition.meta.creeLe = '2020-01-01T00:00:00.000Z'; });
        await F.donner(page, f.octets, f.nom); const q = page.locator('#fenetre-dialogue .dialogue-actions button'); if (await q.first().isVisible()) await F.repondre(page, /Continuer sans|Garder/);
        expect(await contenu(page)).toEqual(avant); expect(await controler(page)).toEqual([]);
    });
    test('accordage, capodastre, tempo et textes survivent @unique', async ({ appli: page }) => {
        await ouvrirMorceau(page, 'melodie'); await page.evaluate(() => { const e = window.app.editeur; e.partition.piste.capo = 3; e.partition.piste.accordage.cordes = [62, 57, 53, 48, 43, 38]; for (const [k, v] of [['titre', 'Été « çà » 🎸'], ['sousTitre', 'Sous <b>'], ['artiste', 'Ünï & Cie']]) e.definirMeta(k, v); e.definirTempo(87); e.partition.mesures[1].annotation = 'Pont & fin'; e.prevenir('document'); });
        const avant = await contenu(page), f = await F.exporter(page, 'exporter-json'); await page.evaluate(() => { window.app.editeur.nouveau('basse'); window.app.editeur.partition.meta.creeLe = '2020-01-01T00:00:00.000Z'; });
        await F.donner(page, f.octets, f.nom); if (await page.locator('#fenetre-dialogue').isVisible()) await F.repondre(page, /Continuer sans|Garder/); expect(await contenu(page)).toEqual(avant);
    });
});

test.describe('F2 — MIDI et MusicXML', () => {
    // « manche » a son propre test : en MIDI ses accords s'égrènent, ses harmoniques sonnent ailleurs que leur case, ses notes se prolongent.
    for (const nom of NOMS.filter((n) => n !== 'manche')) test(`MIDI de « ${nom} » : hauteurs, instants et durées @unique`, async ({ appli: page }) => {
        await ouvrirMorceau(page, nom); const m = F.lireMidi((await F.exporter(page, 'midi-exporter')).octets), voulu = F.ecrites(nom, { sonne: true });
        expect(Math.abs(m.tempo - MORCEAUX[nom].tempo)).toBeLessThan(0.1); expect(F.resume(m.notes)).toEqual(F.resume(voulu));
        for (const n of m.notes) expect(n.duree, `durée à ${n.t}`).toBeGreaterThan(0);
        if (nom !== 'effets') { const d = (l) => l.map((x) => `${x.t.toFixed(2)}:${x.midi}:${x.duree.toFixed(2)}`).sort(); for (const n of voulu) if (n.staccato) n.duree /= 2; /* il sonne la moitié de ce qui est écrit */ expect(d(m.notes)).toEqual(d(voulu)); }
    });
    for (const nom of NOMS.filter((n) => n !== 'piano' && n !== 'piano_extremes' && n !== 'manche')) test(`MIDI de « ${nom} » réimporté : la même musique @unique`, async ({ appli: page }) => {
        await ouvrirMorceau(page, nom); const f = await F.exporter(page, 'midi-exporter'); await instrument(page, nom); await F.donner(page, f.octets, 'essai.mid', 'midi');
        const z = page.locator('[data-choix="tout"]'); if (await z.isVisible()) await z.click(); await page.locator('#fenetre-choix-import-midi [data-choix="nouveau"]').click(); await page.waitForTimeout(400); if (await page.locator('#fenetre-dialogue').isVisible()) await F.repondre(page, /Continuer sans|Garder/);
        expect(F.resume(await F.musiqueOuverte(page))).toEqual(F.resume(F.ecrites(nom))); expect(await controler(page)).toEqual([]);
        const p = await page.evaluate(() => window.app.editeur.partition.meta); expect(Math.round(p.tempo)).toBe(MORCEAUX[nom].tempo); expect(!!p.ternaire).toBe(!!MORCEAUX[nom].ternaire);
    });
    test('MIDI des effets de manche : harmoniques, accord égrené, laisser sonner @unique', async ({ appli: page }) => {
        await ouvrirMorceau(page, 'manche'); const { octets } = await F.exporter(page, 'midi-exporter'), { notes } = F.lireMidi(octets), dans = (a, b) => notes.filter((n) => n.t >= a - 1e-6 && n.t < b - 1e-6);
        expect(dans(4, 6).map((n) => n.midi).sort((a, b) => a - b), 'case 12 puis cases 7 : la corde à vide, son octave et sa douzième').toEqual([69, 74, 76]);
        const monte = dans(8, 10), descend = dans(10, 12); expect(monte.map((n) => n.midi)).toEqual([45, 52, 57, 60, 64]); expect(descend.map((n) => n.midi)).toEqual([67, 59, 55, 50, 47, 43]);
        for (const l of [monte, descend]) for (let i = 1; i < l.length; i++) expect((l[i].t - l[i - 1].t) * 60 / 72, '45 ms entre deux cordes').toBeCloseTo(0.045, 2);
        const fins = Object.fromEntries(dans(12, 13.4).map((n) => [n.midi, n.t + n.duree])); expect(fins[45], 'la basse tient jusqu\'à ce que sa corde soit rejouée').toBeCloseTo(16, 1); expect(fins[52], 'le mi jusqu\'à la dernière note marquée').toBeCloseTo(18, 1);
        expect(dans(13.5, 13.6)[0].duree, 'le do s\'arrête quand sa corde est rejouée').toBeCloseTo(1, 1);
        await page.evaluate(() => window.app.editeur.nouveau('guitare')); await F.donner(page, octets, 'essai.mid', 'midi');
        const z = page.locator('[data-choix="tout"]'); if (await z.isVisible()) await z.click(); await page.locator('#fenetre-choix-import-midi [data-choix="nouveau"]').click(); await page.waitForTimeout(400); if (await page.locator('#fenetre-dialogue').isVisible()) await F.repondre(page, /Continuer sans|Garder/);
        expect(await controler(page), 'relu, il reste un morceau sain').toEqual([]);
    });
    test('MIDI réimporté au piano : la même musique @unique', async ({ appli: page }) => {
        await ouvrirMorceau(page, 'piano'); const f = await F.exporter(page, 'midi-exporter'); await instrument(page, 'piano'); await F.donner(page, f.octets, 'essai.mid', 'midi'); await page.locator('#fenetre-choix-import-midi [data-choix="nouveau"]').click(); await page.waitForTimeout(400);
        expect(F.resume(await F.musiqueOuverte(page))).toEqual(F.resume(F.ecrites('piano')));
    });
    test('MIDI « à la suite » : l\'ancien morceau ne bouge pas, le nouveau s\'ajoute @unique', async ({ appli: page }) => {
        await ouvrirMorceau(page, 'melodie'); const f = await F.exporter(page, 'midi-exporter'), avant = await contenu(page); await F.donner(page, f.octets, 'essai.mid', 'midi'); const z = page.locator('[data-choix="tout"]'); if (await z.isVisible()) await z.click(); await page.locator('#fenetre-choix-import-midi [data-choix="suite"]').click(); await page.waitForTimeout(400);
        const l = F.ecrites('melodie'), c = await contenu(page); expect(c.mesures.slice(0, 4)).toEqual(avant.mesures); expect(F.resume(await F.musiqueOuverte(page))).toEqual(F.resume([...l, ...l.map((x) => ({ ...x, t: x.t + 16 }))]));
        expect(await controler(page)).toEqual([]);
    });
    for (const titre of ['Court', null]) test(`MIDI par partie, titre ${titre ? 'court' : 'long'} : un fichier par section, rien de perdu @unique`, async ({ appli: page }) => {
        await ouvrirMorceau(page, 'long'); if (titre) await page.evaluate((t) => window.app.editeur.definirMeta('titre', t), titre); const recus = []; page.on('download', (d) => recus.push(d)); await F.exporter(page, 'midi-exporter', 'partie'); await expect.poll(() => recus.length, { timeout: 8000 }).toBe(3);
        let notes = []; for (const [i, d] of recus.entries()) { const m = F.lireMidi(require('fs').readFileSync(await d.path())); notes = notes.concat(m.notes.map((n) => ({ ...n, t: n.t + [0, 32, 96][i] }))); } expect(new Set(recus.map((d) => d.suggestedFilename())).size, 'trois noms différents').toBe(3); expect(F.resume(notes)).toEqual(F.resume(F.ecrites('long')));
    });
    for (const nom of NOMS) test(`MusicXML de « ${nom} » : bien formé, mesures justes, mêmes notes @unique`, async ({ appli: page }) => {
        await ouvrirMorceau(page, nom); const xml = (await F.exporter(page, 'musicxml-exporter')).octets.toString('utf8');
        const r = await page.evaluate((xml) => {
            const d = new DOMParser().parseFromString(xml, 'text/xml'), faute = d.querySelector('parsererror'); if (faute) return { faute: faute.textContent.slice(0, 200) };
            const nb = (e, s) => { const x = e.querySelector(s); return x ? Number(x.textContent) : null; }, notes = [], mauvaises = []; let div = 1, debut = 0, capa = 4, octave = 0;
            [...d.querySelectorAll('part > measure')].forEach((m, iM) => { let t = 0, max = 0, dernier = 0; const parVoix = {};
                for (const e of m.children) {
                    if (e.tagName === 'attributes') { div = nb(e, 'divisions') || div; if (e.querySelector('time')) capa = nb(e, 'beats') * 4 / nb(e, 'beat-type'); if (e.querySelector('transpose')) octave = (nb(e, 'transpose > chromatic') || 0) + 12 * (nb(e, 'transpose > octave-change') || 0); }
                    else if (e.tagName === 'backup') t -= nb(e, 'duration') / div; else if (e.tagName === 'forward') t += nb(e, 'duration') / div;
                    else if (e.tagName === 'note') { const du = nb(e, 'duration') / div, accord = !!e.querySelector('chord'), a = accord ? dernier : t, v = e.querySelector('voice')?.textContent || '1'; const p = e.querySelector('pitch'); /* guitare : la même musique est écrite deux fois, portée puis tablature */ if (p && (!d.querySelector('staff-details') || nb(e, 'staff') === 1)) notes.push({ t: debut + a, midi: { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[p.querySelector('step').textContent] + (nb(p, 'alter') || 0) + 12 * (nb(p, 'octave') + 1) + octave, lie: [...e.querySelectorAll('tie')].some((x) => x.getAttribute('type') === 'stop') }); if (!accord) { dernier = t; t += du; parVoix[v] = (parVoix[v] || 0) + du; } }
                    max = Math.max(max, t);
                }
                for (const [v, x] of Object.entries(parVoix)) if (Math.abs(x - max) > 1e-6) mauvaises.push(`mesure ${iM + 1}, voix ${v} : ${x} temps pour ${max}`); if (m.getAttribute('implicit') !== 'yes' && Math.abs(max - capa) > 1e-6) mauvaises.push(`mesure ${iM + 1} : ${max} temps pour ${capa}`); debut += max; });
            return { mauvaises, notes: notes.filter((n) => !n.lie), reprises: d.querySelectorAll('repeat').length, titre: d.querySelector('work-title')?.textContent, tab: d.querySelectorAll('technical fret').length };
        }, xml);
        expect(r.faute).toBeUndefined(); expect(r.mauvaises).toEqual([]); expect(F.resume(r.notes)).toEqual(F.resume(F.ecrites(nom, { deplier: false }))); expect(r.titre).toBe(MORCEAUX[nom].titre || nom); if (nom === 'reprises') expect(r.reprises).toBe(2);
    });
});

test.describe('F3 — PDF', () => {
    const lire = (octets) => { const f = F.temporaire('x.pdf', octets), n = Number(/Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', [f]).toString())[1]), texte = execFileSync('pdftotext', ['-layout', f, '-']).toString(); execFileSync('pdftoppm', ['-r', '40', '-gray', f, f]);
        // Une page où l'encre touche le bord du papier est une page coupée.
        const dir = require('path').dirname(f), bords = require('fs').readdirSync(dir).filter((x) => x.endsWith('.pgm')).sort().map((x) => { const b = require('fs').readFileSync(dir + '/' + x), e = /^P5\s+(\d+)\s+(\d+)\s+(\d+)\s/.exec(b.toString('latin1', 0, 40)), [L, H] = [+e[1], +e[2]], o = e[0].length; let encre = 0, bord = 0; for (let y = 0; y < H; y++) for (let x = 0; x < L; x++) if (b[o + y * L + x] < 200) { encre++; if (x < 3 || y < 3 || x >= L - 3 || y >= H - 3) bord++; } return { encre, bord }; });
        return { n, texte, bords }; };
    for (const nom of NOMS) test(`« ${nom} » : pages, titre, rien de coupé @unique`, async ({ appli: page }) => {
        await ouvrirMorceau(page, nom); const p = lire((await F.exporter(page, 'pdf')).octets); expect(p.texte.replace(/\s+/g, ' ')).toContain((MORCEAUX[nom].titre || nom).slice(0, 25)); expect(p.n).toBe(nom === 'long' ? p.n : 1); for (const [i, b] of p.bords.entries()) { expect(b.bord, `page ${i + 1} : encre au bord du papier`).toBe(0); expect(b.encre, `page ${i + 1} vide`).toBeGreaterThan(50); }
    });
    test('tous les formats et marges, et les réglages extrêmes, sur le morceau long @unique', async ({ appli: page }) => {
        test.setTimeout(240_000); await ouvrirMorceau(page, 'long'); const d = [];
        const vals = (id) => page.locator(id + ' option').evaluateAll((o) => o.map((x) => x.value)); await F.menu(page, 'pdf'); const formats = await vals('#pdf-format'), marges = await vals('#pdf-marges'); await page.locator('#fenetre-pdf .fenetre-tete button').first().click();
        const essai = async (nom, regler) => { await F.menu(page, 'pdf'); await regler(); await page.waitForTimeout(100); const compte = Number(/\/ (\d+)/.exec(await page.locator('#pdf-compteur').textContent())[1]); const t = page.waitForEvent('download'); await page.locator('#pdf-enregistrer').click(); const p = lire(require('fs').readFileSync(await (await t).path())); if (p.n !== compte) d.push(`${nom} : ${p.n} pages pour ${compte} annoncées`); p.bords.forEach((b, i) => { if (b.bord) d.push(`${nom}, page ${i + 1} : encre au bord du papier`); if (b.encre < 50) d.push(`${nom}, page ${i + 1} vide`); }); if (p.n > 1 && !new RegExp(`${p.n} ?/ ?${p.n}`).test(p.texte)) d.push(`${nom} : dernière page non numérotée`); };
        for (const f of formats) for (const m of marges) await essai(`${f}, marges ${m}`, async () => { await page.locator('#pdf-format').selectOption(f); await page.locator('#pdf-marges').selectOption(m); });
        for (const b of ['min', 'max']) await essai(`curseurs au ${b}`, async () => { for (const id of ['#pdf-interligne', '#pdf-ecart', '#pdf-titres']) await page.locator(id).evaluate((e, b) => { e.value = e[b]; e.dispatchEvent(new Event('input')); }, b); });
        await essai('8 mesures par ligne', async () => { await page.locator('#pdf-reinit').click(); await page.locator('#pdf-mesures-ligne').selectOption('8'); });
        expect(d).toEqual([]);
    });
    test('titre et artiste très longs : entiers sur la page @unique', async ({ appli: page }) => {
        await ouvrirMorceau(page, 'melodie'); await page.evaluate(() => { const l = 'Une très longue chanson dont le titre ne finit jamais, même sur une grande feuille de papier, et qui continue encore un peu'; window.app.editeur.definirMeta('titre', l); window.app.editeur.definirMeta('artiste', l); }); const p = lire((await F.exporter(page, 'pdf')).octets); expect(p.bords[0].bord, 'encre au bord du papier').toBe(0); expect(p.texte.replace(/\s+/g, ' ')).toContain('continue encore un peu');
    });
    test('accents et signes du titre lisibles dans le PDF @unique', async ({ appli: page }) => {
        await ouvrirMorceau(page, 'melodie'); await page.evaluate(() => window.app.editeur.definirMeta('titre', 'Été à l’œuvre — ça')); expect(lire((await F.exporter(page, 'pdf')).octets).texte).toContain('Été à l’œuvre — ça');
    });
});

test.describe('F4 — fichiers abîmés : un message clair, et le morceau en cours intact', () => {
    const bon = async (page, genre) => (await F.exporter(page, genre)).octets;
    const CAS = { 'json vide': ['json', () => ''], 'json coupé': ['json', async (p) => { const b = await bon(p, 'exporter-json'); return b.subarray(0, b.length / 2); }], 'json d\'une autre appli': ['json', () => '{"nom":"autre chose","liste":[1,2]}'], 'json tableau': ['json', () => '[]'], 'json null': ['json', () => 'null'], 'json nombre': ['json', () => '42'], 'json sans mesures': ['json', () => '{"format":"tabhub-partition","version":2,"meta":{},"piste":{},"mesures":[]}'], 'image renommée': ['json', () => Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 255])],
        'midi vide': ['midi', () => ''], 'midi tronqué': ['midi', async (p) => { const b = await bon(p, 'midi-exporter'); return b.subarray(0, Math.round(b.length * 0.6)); }], 'midi en-tête seul': ['midi', async (p) => (await bon(p, 'midi-exporter')).subarray(0, 14)], 'texte renommé .mid': ['midi', () => 'bonjour'], 'midi sans aucune note': ['midi', () => Buffer.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 1, 0xe0, 0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, 4, 0, 0xff, 0x2f, 0])] };
    for (const [nom, [sorte, faire]] of Object.entries(CAS)) test(`${nom} @unique`, async ({ appli: page }) => {
        await ouvrirMorceau(page, 'melodie'); const octets = await faire(page), avant = await contenu(page); await page.evaluate(() => { document.getElementById('message').textContent = ''; }); await F.donner(page, octets, sorte === 'midi' ? 'abime.mid' : 'abime.json', sorte); await page.waitForTimeout(300);
        expect(await contenu(page)).toEqual(avant); const vu = await page.locator('#message').textContent(), question = await page.locator('.voile:not([hidden])').count(); expect(question, 'aucune question posée sur un fichier inutilisable').toBe(0);
        expect(vu.length, 'un message').toBeGreaterThan(8); expect(vu, 'en français, sans jargon').not.toMatch(/undefined|TypeError|Cannot|null|NaN|is not|Unexpected|Offset|RangeError/i);
    });
    test('un .json aux valeurs folles s\'ouvre assaini @unique', async ({ appli: page }) => {
        await ouvrirMorceau(page, 'melodie'); const j = JSON.parse(await bon(page, 'exporter-json')); j.meta.creeLe = '2020-01-01T00:00:00.000Z'; j.meta.tempo = 'vite'; j.mesures[0].voix[0].evenements[0].notes[0].corde = 12; j.mesures[0].voix[0].evenements[1].notes[0].frette = -4; j.mesures[1].voix[0].evenements[0].duree = { valeur: 7, points: 9 }; j.mesures[2].voix = null; j.mesures.push(null, {}, { voix: [] });
        await F.donner(page, JSON.stringify(j), 'fou.json'); if (await page.locator('#fenetre-dialogue').isVisible()) await F.repondre(page, /Continuer sans|Garder/); expect(await controler(page, { mesuresJustes: false })).toEqual([]); expect(await page.evaluate(() => window.app.editeur.partition.meta.tempo)).toBeGreaterThan(20);
    });
});

test('F5 — noms de fichiers sûrs sur tous les systèmes @unique', async ({ appli: page }) => {
    test.setTimeout(120_000); await ouvrirMorceau(page, 'melodie'); const d = [];
    for (const t of ['Été à Þórshöfn', 'a/b\\c:d*e?f"g<h>i|j', '', '   ', '...', 'CON', '🎸🎸', 'x'.repeat(300), 'Titre.', 'ligne\ncoupée']) { await page.evaluate((t) => { window.app.editeur.definirMeta('titre', t); window.app.editeur.definirMeta('artiste', ''); }, t);
        for (const a of ['exporter-json', 'midi-exporter', 'musicxml-exporter']) { const n = (await F.exporter(page, a)).nom; if (/[\\/:*?"<>|\n\r]/.test(n) || n.length > 180 || !/^[^. ].*[^. ]\.(json|mid|musicxml)$/.test(n) || /^(CON|PRN|AUX|NUL)\./i.test(n)) d.push(`« ${t.slice(0, 20)} » → ${n}`); } }
    expect(d).toEqual([]); void taper;
});
