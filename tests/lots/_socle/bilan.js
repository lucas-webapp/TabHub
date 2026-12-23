// Résume un passage (fichier JSON de Playwright) en quelques lignes lisibles sur téléphone. Un résultat absent est dit, jamais pris pour un succès.
const fs = require('fs');
let r; try { r = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')); } catch (e) { console.log('- AUCUN RÉSULTAT : le lot n\'a pas pu tourner (voir le .log voisin)'); process.exit(0); }
const echecs = new Map(); let verts = 0, sautes = 0, rouges = 0;
const lire = (s, titres) => {
    for (const x of s.suites || []) lire(x, x.file === x.title ? titres : [...titres, x.title]);
    for (const spec of s.specs || []) for (const t of spec.tests) {
        const fin = t.results[t.results.length - 1];
        if (t.status === 'expected') verts++; else if (t.status === 'skipped') sautes++; else {
            rouges++; const nom = [...titres, spec.title].join(' › ').replace(/ @\w+/g, '');
            if (!echecs.has(nom)) echecs.set(nom, { ecrans: [], message: (fin?.error?.message || fin?.status || '?').replace(/\x1b\[[0-9;]*m/g, '').split('\n').filter((l) => l.trim()).slice(0, 6).join(' / ').slice(0, 420) });
            echecs.get(nom).ecrans.push(t.projectName);
        }
    }
};
lire({ suites: r.suites }, []);
for (const e of r.errors || []) console.log(`- ERREUR DU LOT : ${(e.message || '').replace(/\x1b\[[0-9;]*m/g, '').slice(0, 300)}`);
console.log(`- **${verts} verts, ${rouges} rouges**${sautes ? `, ${sautes} sautés` : ''} en ${Math.round((r.stats?.duration || 0) / 1000)} s`);
for (const [nom, e] of echecs) console.log(`- ROUGE ${nom} (${[...new Set(e.ecrans)].join(', ')}) : ${e.message}`);
