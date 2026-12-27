// CE QUE LES LOTS QUI REGARDENT LA PARTITION PARTAGENT : le contrôle de la gravure, et la PLANCHE DES EFFETS (chacun seul, puis mélangés, puis en accord).

/** Les défauts de la page dessinée, en mots (vide = rien ne se recouvre, rien ne manque, rien ne sort). */
const graver = (page, { avecPortee = true } = {}) => page.evaluate(({ avecPortee }) => {
    const app = window.app;
    // L'appli ne dessine que les lignes proches de l'écran : on lui fait tout dessiner, sinon les autres passeraient pour manquantes.
    app.systemesVisibles = () => app.page.ancrages.systemes; app.dessiner(); delete app.systemesVisibles;
    const P = app.page, p = app.editeur.partition, svg = document.querySelector('#feuille svg'), d = [], dire = (s) => { if (d.length < 10) d.push(s); };
    const k = P.largeur / svg.getBoundingClientRect().width, o = svg.getBoundingClientRect(), S = P.geo.S;
    // Le rectangle d'ENCRE d'un texte : sa largeur, et les 70 % de sa hauteur de caractère (la boîte du navigateur compte le vide au-dessus).
    const textes = [...svg.querySelectorAll('text')].filter((t) => t.textContent.trim() && getComputedStyle(t).opacity !== '0').map((t) => { const b = t.getBoundingClientRect(), h = parseFloat(t.getAttribute('font-size')) * 0.7; const x = (b.left - o.left) * k, w = b.width * k, my = (b.top + b.height / 2 - o.top) * k; return { s: t.textContent, x, y: my - h / 2, w, h }; });
    for (let i = 0; i < textes.length; i++) for (let j = i + 1; j < textes.length; j++) { const a = textes[i], b = textes[j], ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); if (ox > 0.8 && oy > 0.8) dire(`« ${a.s} » et « ${b.s} » se recouvrent (${Math.round(a.x)},${Math.round(a.y)})`); }
    for (const t of textes) if (t.x < -0.5 || t.x + t.w > P.largeur + 0.5 || t.y < -0.5 || t.y + t.h > P.hauteur + 0.5) dire(`« ${t.s} » sort de la feuille`);
    for (const e of svg.querySelectorAll('path, line, rect, polygon')) { const b = e.getBoundingClientRect(); if ((!b.width && !b.height) || e.classList.contains('bande-boucle') || e.closest('#calque-lecture')) continue; /* tracé vide, piste de boucle (transparente) */ if ((b.left - o.left) * k < -1 || (b.right - o.left) * k > P.largeur + 1 || (b.top - o.top) * k < -1 || (b.bottom - o.top) * k > P.hauteur + 1) { dire(`un tracé <${e.tagName}> sort de la feuille (${[b.left - o.left, b.top - o.top, b.right - o.left, b.bottom - o.top].map((x) => Math.round(x * k))} pour ${Math.round(P.largeur)}×${Math.round(P.hauteur)})`); } }
    for (const a of P.ancrages.evenements) { const m = P.ancrages.mesures.find((x) => x.index === a.mesure); if (a.x < m.x || a.x > m.xFin) dire(`mesure ${a.mesure + 1} : une note est hors de sa mesure`); }
    const y = P.ancrages.systemes; for (let i = 1; i < y.length; i++) if (y[i].y < y[i - 1].y + y[i - 1].hauteur) dire(`les lignes ${i} et ${i + 1} se chevauchent`);
    const piano = p.piste.instrument === 'piano'; let notes = 0;
    for (const a of P.ancrages.evenements) for (const n of p.mesures[a.mesure].voix[a.voix].evenements[a.evenement].notes) { notes++; if (piano) continue; const yy = a.yTab + n.corde * P.geo.ST, v = n.ghost ? /^[x×✕]$/i : new RegExp(`^\\(?${n.frette}\\)?$`);
        if (!textes.some((t) => v.test(t.s.trim()) && Math.abs(t.x + t.w / 2 - a.x) < 1.6 * S && Math.abs(t.y + t.h / 2 - yy) < 0.7 * P.geo.ST) && !(n.ghost)) dire(`mesure ${a.mesure + 1}, n° ${a.evenement + 1} : la case ${n.frette} de la corde ${n.corde + 1} n'est pas dessinée à sa place`); }
    if (avecPortee) { const tetes = P.primitives.slice(P.ancrages.systemes[0].debutPrimitives).filter((q) => q.t === 'glyphe' && /TETE|notehead/i.test(q.nom || '')).length; const losanges = p.mesures.flatMap((m) => m.voix.flatMap((v) => v.evenements.flatMap((e) => e.notes))).filter((n) => n.harmonique && !n.ghost).length; if (tetes !== notes - losanges) dire(`${tetes} têtes de note sur la portée pour ${notes} notes écrites`); }
    return d;
}, { avecPortee });

/** Une mesure par famille d'effets. `v` : corde visée sur le manche (0 = la plus aiguë), `g` : la plus grave de la planche. Rend le nombre de mesures. */
const planche = (page, instrument) => page.evaluate(async (instrument) => {
    const M = await import('/src/model/score.js'), e = window.app.editeur; e.nouveau(instrument);
    const n = (c, f, x) => M.creerNote(c, f, x), ev = (v, notes, x) => M.creerEvenement({ valeur: v }, notes, x), c = 1, g = e.partition.piste.accordage.cordes.length - 1, b = (d) => ({ bend: { demiTons: d } });
    const L = [
        [ev(8, [n(c, 5, { lien: 'hammer' })]), ev(8, [n(c, 7, { lien: 'pull' })]), ev(8, [n(c, 5)]), ev(8, [n(g, 3, { lien: 'hammer' })]), ev(8, [n(g, 5)]), ev(8, [n(0, 12, { lien: 'pull' })]), ev(8, [n(0, 10, { lien: 'pull' })]), ev(8, [n(0, 8)])],
        [ev(8, [n(c, 5, { lien: 'slide' })]), ev(8, [n(c, 9)]), ev(8, [n(g, 7, { lien: 'slide' })]), ev(8, [n(g, 2)]), ev(4, [n(c, 5, { lien: 'tie' })]), ev(4, [n(c, 5)])],
        [ev(4, [n(0, 8, b(1))]), ev(4, [n(c, 7, b(2))]), ev(4, [n(2, 7, b(3))]), ev(4, [n(g, 7, b(2))])],
        [ev(4, [n(c, 7, { vibrato: true })]), ev(4, [n(c, 12, { harmonique: true })]), ev(4, [n(c, 14, { tapping: true })]), ev(4, [n(g, 5, { vibrato: true })])],
        [ev(8, [n(g, 3)], { palmMute: true }), ev(8, [n(g, 3)], { palmMute: true }), ev(8, [n(c, 3)], { accent: true }), ev(8, [n(c, 3)], { staccato: true }), ev(8, [n(c, 3, { ghost: true })]), ev(8, [n(g, 3, { ghost: true })]), ev(4, [n(0, 15)], { accent: true, staccato: true })],
        [ev(4, [n(g, 3)], { laisserSonner: true }), ev(4, [n(c, 3)], { laisserSonner: true }), ev(4, [n(0, 3), n(1, 3), n(2, 0), n(3, 0)], { arpege: 'haut' }), ev(4, [n(0, 3), n(1, 3), n(2, 0), n(3, 0)], { arpege: 'bas' })],
        [ev(4, [n(0, 8, { ...b(2), vibrato: true })], { accent: true }), ev(4, [n(0, 12, { harmonique: true, vibrato: true })], { laisserSonner: true }), ev(8, [n(c, 14, { tapping: true, lien: 'pull' })], { palmMute: true }), ev(8, [n(c, 12, { lien: 'pull' })], { palmMute: true }), ev(4, [n(c, 5, b(2))], { staccato: true })],
        [ev(4, [n(0, 8, b(2)), n(1, 8, b(2))]), ev(4, [n(0, 5, { lien: 'slide' }), n(1, 5, { lien: 'slide' }), n(2, 5, { lien: 'slide' })]), ev(4, [n(0, 7), n(1, 7), n(2, 7)]), ev(4, [n(0, 5, { vibrato: true }), n(1, 5, { vibrato: true })], { accent: true })],
        // Le geste passe la barre, puis finit la ligne.
        [ev(2, [n(g, 3)]), ev(2, [n(0, 5, { lien: 'slide' }), n(1, 5, { lien: 'slide' })])], [ev(2, [n(0, 7), n(1, 7)]), ev(2, [n(c, 5, { lien: 'hammer' })])], [ev(1, [n(c, 7)], { palmMute: true })],
    ];
    const modele = e.partition.mesures[0], p = structuredClone(e.partition);
    p.mesures = L.map((l, i) => ({ ...structuredClone(modele), id: 'p' + i, ...(i ? { signature: null, armure: null, mode: null } : {}), voix: [{ ...structuredClone(modele.voix[0]), evenements: l }] }));
    e.remplacer(p); await new Promise((r) => setTimeout(r, 150)); return L.length;
}, instrument);

module.exports = { graver, planche };
