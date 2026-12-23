// ÉCOUTER POUR DE VRAI. On ne demande pas à l'application ce qu'elle a programmé : on ENREGISTRE ce qui part vers les haut-parleurs, puis on
// cherche dans le signal les attaques (quand), les hauteurs (quoi), les bouffées parasites et la saturation. C'est ce que l'oreille reçoit.
const { expect } = require('playwright/test');

/** À poser avant d'ouvrir l'application : une dérivation sur tout ce qui se branche à la sortie audio. */
async function preparerEcoute(page) {
    await page.addInitScript(() => {
        const brancher = AudioNode.prototype.connect;
        const micros = new Map();
        window.__son = { blocs: [], actif: false, micros };
        const code = `registerProcessor('oreille', class extends AudioWorkletProcessor {
            constructor() { super(); this.t = new Float32Array(4096); this.n = 0; this.depart = 0; }
            process(e) { const c = e[0]; if (!this.n) this.depart = currentFrame;
                for (let i = 0; i < 128; i++) { let s = 0; for (const v of c) s += v[i] || 0; this.t[this.n + i] = c.length ? s / c.length : 0; }
                this.n += 128; if (this.n >= 4096) { this.port.postMessage({ depart: this.depart, t: this.t.slice() }); this.n = 0; } return true; } });`;
        AudioNode.prototype.connect = function (cible, ...reste) {
            if (cible instanceof AudioDestinationNode && this.context instanceof AudioContext && !this.__oreille) {
                let bus = micros.get(this.context);
                if (!bus) {
                    const ctx = this.context;
                    bus = ctx.createGain(); bus.__oreille = true; micros.set(ctx, bus);
                    ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))).then(() => {
                        const o = new AudioWorkletNode(ctx, 'oreille'), muet = ctx.createGain();
                        o.__oreille = muet.__oreille = true; muet.gain.value = 0;
                        o.port.onmessage = (m) => { if (window.__son.actif) window.__son.blocs.push({ ...m.data, sr: ctx.sampleRate }); };
                        brancher.call(bus, o); brancher.call(o, muet); brancher.call(muet, ctx.destination);
                        window.__son.pret = true;
                    });
                }
                brancher.call(this, bus);
            }
            return brancher.call(this, cible, ...reste);
        };
    });
}

/** Un PIANO FACTICE à la place des échantillons du réseau (coupé ici) : une corde pincée, à la hauteur que dit le nom du fichier. */
async function servirPiano(page) {
    const PC = { C: 0, Ds: 3, Fs: 6, A: 9 };
    await page.context().route('https://tonejs.github.io/audio/salamander/*', (route) => {
        const [, nom, octave] = /([A-G]s?)(\d)\.mp3/.exec(route.request().url());
        const f = 440 * 2 ** ((PC[nom] + 12 * (+octave + 1) - 69) / 12), sr = 22050, n = sr * 3, b = Buffer.alloc(44 + n * 2);
        b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
        b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
        for (let i = 0; i < n; i++) {
            const t = i / sr; let s = 0;
            for (let h = 1; h <= 6 && f * h < sr / 2; h++) s += Math.sin(2 * Math.PI * f * h * t) * 0.5 ** (h - 1) * Math.exp(-t * (1 + h * 0.6));
            b.writeInt16LE(Math.round(Math.min(1, t / 0.004) * s * 0.45 * 32767), 44 + i * 2);
        }
        return route.fulfill({ status: 200, contentType: 'audio/wav', headers: { 'access-control-allow-origin': '*' }, body: b });
    });
}

/** Prépare le moteur comme le premier geste de l'utilisateur, et attend que l'écoute soit branchée. */
async function reveiller(page, { piano = false } = {}) {
    await page.evaluate(() => window.app.lecteur.demarrer());
    await page.waitForFunction(() => window.__son.pret, null, { timeout: 10_000 });
    if (piano) await page.waitForFunction(() => window.app.lecteur.synthe?.charge, null, { timeout: 15_000 });
    await page.waitForTimeout(150);
}

async function debuterEcoute(page) { await page.evaluate(() => { window.__son.blocs = []; window.__son.actif = true; }); }

/** Arrête l'écoute et rend le signal : { sr, x: Float32Array, trous } (`trous` : la liste des morceaux manquants, donc mesure à ne pas croire). */
async function finirEcoute(page) {
    await page.waitForTimeout(150);
    const r = await page.evaluate(() => {
        const s = window.__son; s.actif = false;
        const trous = [];       // ±128 : l'horloge lue un tour trop tôt, aucun son ne manque
         s.blocs.forEach((b, i) => { const e = i ? b.depart - s.blocs[i - 1].depart - 4096 : 0; if (Math.abs(e) > 128) trous.push(`à ${(b.depart / b.sr - s.blocs[0].depart / b.sr).toFixed(2)} s : ${e} échantillons`); });
        const x = new Float32Array(s.blocs.length * 4096); s.blocs.forEach((b, i) => x.set(b.t, i * 4096));
        const o = new Uint8Array(x.buffer); let t = ''; for (let i = 0; i < o.length; i += 32768) t += String.fromCharCode(...o.subarray(i, i + 32768));
        return { sr: s.blocs[0]?.sr || 44100, b64: btoa(t), trous, debut: s.blocs.length ? s.blocs[0].depart / s.blocs[0].sr : 0 };
    });
    const b = Buffer.from(r.b64, 'base64');
    return { sr: r.sr, trous: r.trous, debut: r.debut, x: new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) };
}

/** Joue le morceau en entier par le vrai bouton Lecture, et enregistre jusqu'à `secondes`. */
async function ecouterLecture(page, secondes, { avant } = {}) {
    await debuterEcoute(page);
    if (avant) await avant();
    await page.locator('#btn-jouer').click();
    await page.waitForTimeout(secondes * 1000);
    return finirEcoute(page);
}

// ---------- analyse ----------
function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let l = 2; l <= n; l <<= 1) {
        const a = -2 * Math.PI / l, wr = Math.cos(a), wi = Math.sin(a);
        for (let i = 0; i < n; i += l) { let cr = 1, ci = 0;
            for (let k = 0; k < l / 2; k++) { const p = i + k, q = p + l / 2, tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr;
                re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti; [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr]; } }
    }
}
/** Spectre d'amplitude d'une fenêtre de Hann, complétée de zéros jusqu'à `taille`. */
function spectre(x, debut, longueur, taille) {
    const re = new Float64Array(taille), im = new Float64Array(taille);
    for (let i = 0; i < longueur; i++) re[i] = (x[debut + i] || 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / longueur));
    fft(re, im);
    const m = new Float64Array(taille / 2); for (let i = 0; i < m.length; i++) m[i] = Math.hypot(re[i], im[i]) * 4 / longueur;
    return m;
}

const energie = (x, a, b) => { let s = 0, n = 0; for (let i = Math.max(0, a | 0); i < Math.min(x.length, b | 0); i++) { s += x[i] * x[i]; n++; } return n ? Math.sqrt(s / n) : 0; };
const pic = (x) => { let p = 0; for (const v of x) p = Math.max(p, Math.abs(v)); return p; };

/** Les ATTAQUES entendues, en secondes : là où le spectre gagne brusquement de l'énergie (ce qui s'éteint ne compte pas). */
function attaques({ x, sr }, { seuil = 0.12, ecartMin = 0.06, N = 1024 } = {}) {
    const pas = 128, flux = [];
    let passes = [];
    for (let i = 0; i + N < x.length; i += pas) {
        const s = spectre(x, i, N, N).map((v) => Math.log1p(300 * v));
        const ref = passes.length >= 4 ? passes[passes.length - 4] : null;
        let f = 0; if (ref) for (let k = 1; k < s.length / 3; k++) f += Math.max(0, s[k] - ref[k]);
        flux.push(f); passes.push(s); if (passes.length > 5) passes.shift();
    }
    const haut = Math.max(...flux, 1e-9), sortie = [];
    if (haut < 1) return [];                                    // silence
    const largeur = Math.round(ecartMin * sr / pas); sortie.forces = [];
    for (let i = 1; i < flux.length - 1; i++) {
        if (flux[i] < seuil * haut) continue;
        let sommet = true; for (let k = Math.max(0, i - largeur); k <= Math.min(flux.length - 1, i + largeur); k++) if (flux[k] > flux[i] || (flux[k] === flux[i] && k < i)) { sommet = false; break; }
        if (sommet) { sortie.push((i * pas + N / 2) / sr); sortie.forces.push(flux[i]); }
    }
    return sortie;
}

/** Une note est-elle présente entre `a` et `b` secondes ? Son niveau (dB sous la composante la plus forte) et sa justesse (centièmes de demi-ton). */
function presence({ x, sr }, a, b, midi) {
    const taille = 32768, n = Math.min(taille, Math.round((b - a) * sr)), s = spectre(x, Math.round(a * sr), n, taille), max = Math.max(...s), f0 = 440 * 2 ** ((midi - 69) / 12);
    let mieux = { niveau: -200, ecart: 999 };
    for (const h of [1, 2]) {                                   // une note grave sort parfois mieux par son octave
        const c = f0 * h * taille / sr, k0 = Math.floor(c * 2 ** (-0.7 / 12)), k1 = Math.ceil(c * 2 ** (0.7 / 12));
        let k = k0; for (let i = k0; i <= k1; i++) if (s[i] > s[k]) k = i;
        const [p, q, r] = [s[k - 1], s[k], s[k + 1]], fin = k + (p - r) / (2 * (p - 2 * q + r) || 1);
        const niveau = 20 * Math.log10(q / max + 1e-12), ecart = 1200 * Math.log2(fin / c);
        if (niveau > -26 && Math.abs(ecart) < Math.abs(mieux.ecart)) mieux = { niveau, ecart }; else if (mieux.niveau < niveau && mieux.ecart === 999) mieux.niveau = niveau;
    }
    return mieux;
}

/** L'amplitude d'une hauteur entre deux instants : pour comparer la force de deux notes sans la traîne de la précédente. */
function amplitude({ x, sr }, a, b, midi) { const n = Math.round((b - a) * sr), f = 440 * 2 ** ((midi - 69) / 12); let c = 0, d = 0; for (let i = 0; i < n; i++) { const v = (x[Math.round(a * sr) + i] || 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n)), w = 2 * Math.PI * f * i / sr; c += v * Math.cos(w); d += v * Math.sin(w); } return 4 * Math.hypot(c, d) / n; }

/** Confronte le signal à la partition : `{ manquees, enTrop, decalages, fausses }`, tout en mots, prêt à lire dans un rapport d'échec. */
function confronter(signal, attendu, { depuis = 0, tolerance = 0.03, hauteurs = true, N = 1024, spn = attendu.spn } = {}) {
    const toutes = attaques(signal, { N }), entendues = toutes.filter((t) => t >= depuis), forces = (toutes.forces || []).slice(toutes.length - entendues.length), coups = attendu.coups, r = { manquees: [], enTrop: [], decalages: [], fausses: [], entendues };
    if (!entendues.length) { r.manquees.push('AUCUN SON'); return r; }
    const t0 = entendues[0] - coups[0].t * spn, prises = new Set();
    coups.forEach((c, i) => {
        const cible = t0 + c.t * spn; let j = -1;
        entendues.forEach((t, k) => { if (!prises.has(k) && Math.abs(t - cible) < 0.09 && (j < 0 || Math.abs(t - cible) < Math.abs(entendues[j] - cible))) j = k; });
        const ou = `note ${i + 1} (temps ${+c.t.toFixed(3)}, ${c.midis.join('+') || 'étouffée'})`;
        if (j < 0) { r.manquees.push(ou); return; }
        prises.add(j);
        const ecart = entendues[j] - cible; if (Math.abs(ecart) > tolerance) r.decalages.push(`${ou} : ${Math.round(ecart * 1000)} ms`);
        if (!hauteurs || c.bend || c.glisse) return;
        const suivante = coups[i + 1] ? (coups[i + 1].t - c.t) * spn : c.duree * spn, fin = Math.min(suivante - 0.02, c.duree * spn - 0.02, 0.35);
        for (const m of c.midis) { const p = presence(signal, entendues[j] + 0.025, entendues[j] + Math.max(0.09, fin), m);
            if (Math.abs(p.ecart) > 25 + (m < 45 ? 25 : 0)) r.fausses.push(`${ou} : ${m} absente ou fausse (${p.niveau.toFixed(0)} dB, ${p.ecart.toFixed(0)} centièmes)`); }
    });
    const fin = t0 + attendu.duree * spn + 0.05;
    // Un accord ou un grave TENU bat (ses harmoniques se croisent) : cela remonte un peu le spectre sans être une attaque. Une vraie note en trop est du
    // même ordre que les notes écrites : au moins le tiers de leur attaque médiane.
    const tri = [...prises].map((k) => forces[k]).sort((x, y) => x - y), plancher = (tri[tri.length >> 1] || 0) / 3;
    entendues.forEach((t, k) => { if (!prises.has(k) && t < fin && forces[k] >= plancher) r.enTrop.push(`à ${(t - t0).toFixed(3)} s`); });
    return r;
}

/** L'attente complète : tout est là, à l'heure, juste, sans rien de plus, sans trou d'enregistrement ni saturation. */
function toutEntendu(signal, attendu, options = {}) {
    expect(signal.trous, 'enregistrement continu (sinon la machine était trop chargée : rejouer)').toEqual([]);
    const { entendues, ...defauts } = confronter(signal, attendu, options);
    expect(defauts, `${attendu.coups.length} attaques attendues, ${entendues.length} entendues`).toEqual({ manquees: [], enTrop: [], decalages: [], fausses: [] });
    // Le piano factice n'a pas le niveau du vrai : sa crête ne prouve rien.
    if (!options.piano) expect(pic(signal.x), 'le son ne sature pas').toBeLessThanOrEqual(1);
}

module.exports = { preparerEcoute, servirPiano, reveiller, debuterEcoute, finirEcoute, ecouterLecture, attaques, presence, amplitude, confronter, toutEntendu, energie, pic };
