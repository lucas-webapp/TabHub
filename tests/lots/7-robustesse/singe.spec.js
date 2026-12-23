// LE SINGE : des centaines de clics et de touches au hasard, dans toute l'application. Il ne sait pas ce qui devrait se passer ; il sait
// qu'il ne doit y avoir NI erreur JavaScript, NI partition incohérente, NI page qui déborde. C'est lui qui a trouvé le curseur dessiné à
// l'envers et le bend perdu sur deux cordes (23/12).
//
// LE HASARD EST REJOUABLE : la graine est fixe, et le journal des derniers gestes est donné en cas d'échec. Pour chercher du nouveau :
//   SINGE=42 bash tests/lots.sh 7     (n'importe quel nombre)
const { test, expect, controler } = require('../_socle/appli');
const DUREE = 30_000, GRAINE = +(process.env.SINGE || 1);
const TOUCHES = ['1', '2', '5', '0', 'ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'Delete', 'Backspace', 'Enter', 'Escape', 'Control+z', 'Control+y', 'Tab', '+', '-', '.', 'h', 'p', 'b', 'v', 's', 'l', 'm', 't', 'r', 'Control+c', 'Control+v', 'Control+o', 'Shift+ArrowRight', ' ', 'Home', 'End', 'F2'];
// Ce qui sort de l'application (fenêtre Google, sélecteur de dossier du système) ou dure trop longtemps.
const EXCLUS = 'connexion|disque|btn-precision|dossier-choisir';

for (const g of [GRAINE, GRAINE + 1, GRAINE + 2]) test(`R5 — le singe, graine ${g} @unique`, async ({ appli: page, erreurs }) => {
    test.setTimeout(DUREE + 60_000);
    let s = g * 7919; const hasard = (n) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor(s / 2147483648 * n); };
    page.on('dialog', (d) => d.accept().catch(() => {})); page.on('filechooser', () => {}); page.on('download', (d) => d.cancel().catch(() => {}));
    const suite = [], fin = Date.now() + DUREE;
    while (Date.now() < fin) {
        if (hasard(10) < 4) { const t = TOUCHES[hasard(TOUCHES.length)]; suite.push('touche ' + t); await page.keyboard.press(t); }
        else {
            const c = await page.evaluate(([x, exclus]) => {
                const zone = [...document.querySelectorAll('.menu-contextuel:not([hidden]), .voile:not([hidden])')].pop() || document;
                const l = [...zone.querySelectorAll('button, summary, select, #feuille svg')].filter((e) => {
                    const b = e.getBoundingClientRect(), X = b.x + b.width / 2, Y = b.y + b.height / 2;
                    if (!b.width || e.disabled || X < 0 || Y < 0 || X > innerWidth || Y > innerHeight || new RegExp(exclus).test(e.id)) return false;
                    return e.contains(document.elementFromPoint(X, Y));
                });
                if (!l.length) return null;
                const e = l[x % l.length], b = e.getBoundingClientRect(), svg = e.tagName === 'svg';
                return { nom: e.id || e.dataset.action || e.textContent.trim().slice(0, 25) || String(e.className), liste: e.tagName === 'SELECT',
                    x: svg ? b.x + (x % 97) / 97 * Math.min(b.width, innerWidth) : b.x + b.width / 2, y: svg ? b.y + (x % 89) / 89 * 300 : b.y + b.height / 2 };
            }, [hasard(1e6), EXCLUS]);
            if (!c) { suite.push('Échap'); await page.keyboard.press('Escape'); continue; }
            suite.push('clic ' + c.nom); await page.mouse.click(c.x, c.y, { button: hasard(12) ? 'left' : 'right' });
            if (c.liste) { await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); }
        }
        if (erreurs.length) throw new Error(`après ${suite.length} gestes : ${erreurs.splice(0).join(' | ').slice(0, 300)} — ${suite.slice(-8).join(' › ')}`);
        if (suite.length % 60 === 0) {
            // PATIENT : ouvrir ou fermer un morceau prend un instant, et le contrôle lit la partition puis l'écran. Un vrai défaut, lui, reste.
            await expect.poll(() => controler(page, { mesuresJustes: false }), { message: suite.slice(-8).join(' › '), timeout: 4000 }).toEqual([]);
            expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'la page ne déborde pas — ' + suite.slice(-8).join(' › ')).toBeLessThanOrEqual(1);
        }
    }
    expect(suite.length, 'assez de gestes pour que cela veuille dire quelque chose').toBeGreaterThan(200);
});
