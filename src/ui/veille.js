// L'ÉCRAN QUI RESTE ALLUMÉ PENDANT LA LECTURE : le téléphone posé sur le pupitre s'éteignait au milieu du morceau, les deux mains prises.
// Le navigateur relâche de lui-même ce verrou quand on quitte la page : il faut le reprendre au retour. Un refus (batterie faible) n'est pas
// une erreur à montrer : l'écran s'éteindra comme d'habitude.

export const saitGarderAllume = () => 'wakeLock' in navigator;

export function creerVeille() {
    let voulu = false, verrou = null, enCours = false;
    const accorder = async () => {
        if (enCours || !saitGarderAllume()) return;
        enCours = true;
        try {
            if (voulu && !verrou && !document.hidden) {
                const v = await navigator.wakeLock.request('screen');
                verrou = v;
                v.addEventListener('release', () => { if (verrou === v) verrou = null; });
            } else if (!voulu && verrou) { const v = verrou; verrou = null; await v.release(); }
        } catch (e) { /* refusé : rien à faire de plus */ return; } finally { enCours = false; }
        if (voulu ? !verrou && !document.hidden : verrou) accorder();        // l'avis a changé pendant l'attente
    };
    document.addEventListener('visibilitychange', accorder);
    return { garder(oui) { if (voulu !== !!oui) { voulu = !!oui; accorder(); } } };
}
