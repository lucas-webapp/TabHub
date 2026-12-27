// TabHub s'ouvre SANS CONNEXION, et ne sert jamais une vieille version quand le réseau est là (voir sw.js).
// Le banc a SON serveur, sur une copie du dossier : il faut pouvoir le couper, et y changer un fichier comme le ferait une livraison.
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const creerHarnais = require('./_harness.js');
const { chargerPlaywright } = require('./_page.js');
const { check, exiger, plan, bilan } = creerHarnais('hors connexion');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };

(async () => {
    plan(16);
    const racine = path.join(__dirname, '..'), dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'tabhub-hc-'));
    for (const f of ['index.html', 'sw.js', 'style.css', 'verre.css', 'verre-surfaces.css', 'telephone.css', 'verre.js', 'firebase-config.js', 'manifest.json', 'icons', 'vendor', 'src']) fs.cpSync(path.join(racine, f), path.join(dossier, f), { recursive: true });
    let mode = 'normal'; const demandes = [];
    const serveur = http.createServer((q, r) => {
        const nom = decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'), f = path.join(dossier, nom);
        demandes.push(nom);
        if (mode === 'coupe') return q.socket.destroy();
        if (mode === 'muet') return;                                     // un réseau qui accepte la connexion et ne répond jamais
        if (mode === 'panne') { r.writeHead(503); return r.end('panne'); }
        if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
        r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(f).pipe(r);
    });
    await new Promise((ok) => serveur.listen(0, '127.0.0.1', ok));
    const adresse = `http://localhost:${serveur.address().port}/`;
    const navigateur = await chargerPlaywright().chromium.launch();
    try {
        const contexte = await navigateur.newContext();
        await contexte.route(/gstatic|googleapis|tonejs/, (r) => r.abort());
        const page = await contexte.newPage(), erreurs = []; page.on('pageerror', (e) => erreurs.push(e.message));
        const ouvrir = async (suite = 'index.html') => { await page.goto(adresse + suite, { waitUntil: 'domcontentloaded' }); await page.waitForFunction(() => window.app?.page, null, { timeout: 15000 }); };
        const etat = () => page.locator('#etat-hors-connexion').textContent();

        await ouvrir();
        check(await page.evaluate(async () => !(await navigator.serviceWorker.getRegistrations()).length && document.getElementById('ligne-hors-connexion').hidden), 'sur localhost, rien ne s\'installe sans le demander : on voit toujours le fichier du disque');
        await page.evaluate(() => localStorage.setItem('tabhub.horsConnexion', '1'));

        await ouvrir(); await page.waitForFunction(() => /prêt|incomplet|indisponible/.test(document.getElementById('etat-hors-connexion').textContent));
        exiger((await etat()) === 'prêt', `dès la PREMIÈRE ouverture, tout est gardé (« ${await etat()} »)`);
        const gardes = await page.evaluate(async () => (await (await caches.open('tabhub-appli-v1')).keys()).map((k) => new URL(k.url).pathname));
        const modules = []; const lire = (d) => { for (const f of fs.readdirSync(path.join(racine, d), { withFileTypes: true })) f.isDirectory() ? lire(`${d}/${f.name}`) : modules.push(`/${d}/${f.name}`); }; lire('src');
        const oublies = modules.filter((m) => m.endsWith('.js') && !gardes.includes(m));
        check(!oublies.length, `chaque module de src/ est gardé${oublies.length ? ' — manquent : ' + oublies.join(', ') : ''}`);
        check(gardes.every((g) => !g.includes('?')) && gardes.includes('/index.html') && gardes.includes('/vendor/tone.min.js') && gardes.includes('/style.css'), 'la page, les styles et les bibliothèques aussi, sans le « ?v= »');

        // --- Plus de réseau -------------------------------------------------------------------------------------------
        await page.evaluate(() => { window.app.editeur.definirMeta('titre', 'Écrit avant la coupure'); window.app.ecrireAvantDePartir(); });
        mode = 'coupe'; await ouvrir();
        check((await page.evaluate(() => window.app.editeur.partition.meta.titre)) === 'Écrit avant la coupure', 'sans réseau, l\'application s\'ouvre avec le travail en cours');
        await page.evaluate(() => { document.getElementById('feuille').focus(); window.app.editeur.saisirChiffre(7); });
        check((await page.evaluate(() => window.app.editeur.partition.mesures[0].voix[0].evenements[0].notes[0]?.frette)) === 7, 'on y écrit');
        const pdf = await page.evaluate(() => typeof window.jspdf?.jsPDF === 'function' && typeof window.Tone === 'object');
        check(pdf, 'le son et le PDF sont là aussi');
        await ouvrir(''); check(true, 'l\'adresse courte (sans index.html) s\'ouvre aussi');

        // --- Un serveur en panne, puis un réseau qui ne répond pas ---------------------------------------------------------
        mode = 'panne'; await ouvrir(); check(await page.title() === 'TabHub — éditeur de tablatures', 'serveur en panne (503) : la copie, pas la page d\'erreur');
        mode = 'muet'; const t = Date.now(); await ouvrir(); const attente = Date.now() - t;
        check(attente > 4000 && attente < 12000, `réseau muet : la copie s'ouvre après une attente bornée (${attente} ms)`);

        // --- Une nouvelle version : visible TOUT DE SUITE, sans rien vider ---------------------------------------------------
        mode = 'normal'; const main = path.join(dossier, 'src/main.js'); fs.appendFileSync(main, '\nwindow.versionNeuve = 1;\n');
        const html = path.join(dossier, 'index.html'); fs.writeFileSync(html, fs.readFileSync(html, 'utf8').replace('<title>', '<title>Neuf '));
        await ouvrir(); await page.waitForFunction(() => window.versionNeuve, null, { timeout: 5000 }).catch(() => {});
        check(await page.evaluate(() => window.versionNeuve === 1 && document.title.startsWith('Neuf')), 'connecté, la nouvelle version est là au premier chargement');
        await page.waitForTimeout(400); mode = 'coupe'; await ouvrir();
        check(await page.evaluate(() => window.versionNeuve === 1 && document.title.startsWith('Neuf')), 'et c\'est elle qui s\'ouvre ensuite sans réseau');

        // --- Page et modules de la MÊME version ----------------------------------------------------------------------------
        mode = 'coupe'; await page.goto(adresse + 'index.html', { waitUntil: 'commit' }); mode = 'normal'; demandes.length = 0; fs.appendFileSync(main, '\nwindow.versionNeuve = 2;\n');
        await page.waitForFunction(() => window.app?.page && window.versionNeuve); check(await page.evaluate(() => window.versionNeuve) === 1, 'ouverte sur la copie, la page y prend tous ses fichiers même si le réseau revient en route');
        await ouvrir(); await page.waitForTimeout(100); check(await page.evaluate(() => window.versionNeuve) === 2, 'et la suivante reprend le réseau');

        // --- Les copies des autres applications ne sont pas à nous ----------------------------------------------------------
        await page.evaluate(async () => { await caches.open('trainhub-v1'); await caches.open('tabhub-appli-v0'); });
        fs.appendFileSync(path.join(dossier, 'sw.js'), '\n// suivante\n'); await ouvrir(); await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update(); for (let i = 0; i < 50 && (await caches.keys()).includes('tabhub-appli-v0'); i++) await new Promise((ok) => setTimeout(ok, 100)); });
        const boites = await page.evaluate(() => caches.keys()); check(boites.includes('trainhub-v1') && !boites.includes('tabhub-appli-v0'), `seules nos anciennes copies sont jetées (${boites.join(', ')})`);
        check(!erreurs.length, 'aucune erreur JavaScript' + (erreurs.length ? ' — ' + erreurs.join(' | ') : ''));
    } finally { await navigateur.close(); serveur.closeAllConnections?.(); serveur.close(); fs.rmSync(dossier, { recursive: true, force: true }); }
    bilan();
})().catch((e) => { console.error(e); process.exit(1); });
