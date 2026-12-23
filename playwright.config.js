// LOTS DE TESTS @playwright (tests/lots/), lancés à la suite par `bash tests/lots.sh`. Plan et état : tests/PLAN.md.
// Les « bancs » (tests/*_test.js) ne passent PAS par ici : `bash tests/lancer.sh`.
//
// Aucune dépendance à installer : le lanceur vient du Playwright déjà présent sur la machine (`playwright/test`), TabHub reste sans package.json.
const { defineConfig, devices } = require('playwright/test');

const PORT = Number(process.env.PORT_LOTS || 8955);
// Tout tourne sur le moteur de CHROMIUM, seul installé ici : « iphone » est la TAILLE d'un iPhone et son tactile, pas Safari.
const chromium = (nom) => ({ ...devices[nom], defaultBrowserType: 'chromium' });

module.exports = defineConfig({
    testDir: 'tests/lots',
    testMatch: '**/*.spec.js',
    outputDir: 'test-results/sorties',
    fullyParallel: true,
    workers: Number(process.env.OUVRIERS || 3),
    retries: 0,                 // un test qui passe au second essai est un défaut intermittent : on veut le VOIR
    timeout: 60_000,
    expect: { timeout: 5_000 },
    reporter: [['line'], ['json', { outputFile: process.env.RESULTATS || 'test-results/resultats.json' }]],
    use: {
        baseURL: `http://localhost:${PORT}`,
        locale: 'fr-FR',
        timezoneId: 'Europe/Paris',
        trace: 'off',
        actionTimeout: 10_000,      // un bouton recouvert échoue tout de suite, au lieu d'épuiser le temps du test
        screenshot: 'only-on-failure',
        serviceWorkers: 'block',
        launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] },
    },
    webServer: {
        command: `python3 -m http.server ${PORT} --bind 127.0.0.1`,
        url: `http://localhost:${PORT}/index.html`,
        reuseExistingServer: false,     // jamais le serveur d'un AUTRE dossier déjà sur ce port
        stdout: 'ignore', stderr: 'ignore',
    },
    // Un test marqué @bureau ne vaut que pour la souris et le clavier, @doigt que pour le tactile, @unique une seule fois (rien à voir avec l'écran).
    projects: [
        { name: 'ordinateur', use: { ...chromium('Desktop Chrome'), viewport: { width: 1440, height: 900 } }, grepInvert: /@doigt/ },
        { name: 'petite-fenetre', use: { ...chromium('Desktop Chrome'), viewport: { width: 1024, height: 700 } }, grepInvert: /@doigt|@unique/ },
        { name: 'tablette', use: { ...chromium('iPad Pro 11 landscape') }, grepInvert: /@bureau|@unique/ },
        { name: 'android', use: { ...chromium('Pixel 7') }, grepInvert: /@bureau|@unique/ },
        { name: 'iphone', use: { ...chromium('iPhone 15') }, grepInvert: /@bureau|@unique/ },
    ],
});
