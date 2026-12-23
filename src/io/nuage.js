// SYNCHRO AVEC FIREBASE — le même fichier dans HarmoHub et TabHub (et dans l'esprit de TrainHub).
//
// CE QUE ÇA FAIT, en une phrase : chaque morceau est recopié dans le nuage de l'utilisateur dès qu'il
// change, et revient tout seul sur ses autres appareils. On n'y pense plus.
//
// CE QUI EST REPRIS DE TRAINHUB, parce que ça marche : connexion Google par fenêtre surgissante,
// Firestore en SDK « compat » 10.13.2, chemin `users/{uid}/apps/{slug}`, envoi différé de 1,5 s,
// pastille d'état, avertissement à la fermeture pendant un envoi, sauvegardes de secours locales avant
// tout remplacement, repli silencieux en mode local si Firebase est injoignable.
//
// CE QUI EST DIFFÉRENT, et pourquoi :
//
//   • UN DOCUMENT FIRESTORE PAR MORCEAU, plus un petit index. TrainHub range tout l'état dans UN
//     document, et son propre code note que Firestore refuse au-delà de 1 Mo. Une bibliothèque de
//     partitions ou de grilles d'accords y arrive vite ; un morceau seul, jamais. Bénéfice
//     secondaire : deux appareils qui modifient deux morceaux différents ne se marchent plus dessus.
//     Tous les documents restent des FRÈRES dans la collection `apps` (`tabhub`, `tabhub__<id>`…) :
//     aucune sous-collection, donc la règle de sécurité qui couvre déjà `apps/{appId}` les couvre.
//
//   • LE CONTENU EST UNE CHAÎNE JSON. Firestore refuse les tableaux imbriqués, les `undefined` et
//     certains noms de champs ; une partition en contient. Une chaîne traverse tout sans rien
//     demander au modèle de données.
//
//   • AUCUNE PERTE SILENCIEUSE. TrainHub remplace l'état entier par le plus récent. Ici, on compare
//     morceau par morceau à ce qui a été synchronisé la dernière fois (une empreinte, pas une
//     horloge) : si les deux côtés ont changé, le plus récent gagne ET l'autre est conservé comme
//     une copie « (conflit) » — rien n'est jamais écrasé sans laisser de trace. Supprimer un morceau
//     laisse son contenu dans le nuage (seul l'index le marque supprimé), et une suppression de
//     masse, presque toujours un accident, est refusée.
//
//   • LE COMPTE, LE BOUTON ET LE GARDE-FOU. Le moteur sait aussi qui est connecté (`etat()`), ce que doit montrer
//     le bouton de la barre du haut (`Nuage.presentation`) et quand demander à quelqu'un qui travaille sans être
//     connecté de se connecter (`travail()`) : les mêmes règles dans les deux applications, et vérifiables sans
//     navigateur. L'application ne fait qu'AFFICHER le bouton et la question.
//
// L'APPLICATION FOURNIT UN ADAPTATEUR (voir `creer`) : comment lister ses morceaux, en lire un, en
// écrire un. Ce fichier ne sait rien de ce qu'est une partition ou une grille d'accords.

(function (global) {
    'use strict';

    var DELAI_ENVOI_MS = 1500;
    var TAILLE_MAX_DOC = 900 * 1024;      // Firestore refuse 1 Mio ; on garde de la marge pour l'enveloppe
    var SECOURS_MAX = 12;
    var SECOURS_OCTETS_MAX = 1500 * 1024;  // localStorage plafonne vers 5 Mo pour TOUTE l'application
    var REESSAIS_MS = [5000, 15000, 60000, 300000];

    /** Empreinte rapide (FNV-1a 32 bits) : sert à savoir « ce morceau a-t-il changé depuis la
     *  dernière synchro », jamais à se protéger de quoi que ce soit. */
    function empreinteTexte(texte) {
        var h = 0x811c9dc5;
        for (var i = 0; i < texte.length; i++) {
            h ^= texte.charCodeAt(i);
            h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
        }
        return h.toString(36) + ':' + texte.length;
    }

    /** Identifiant sûr comme nom de document Firestore (pas de « / », pas de nom réservé). */
    function idSur(id) {
        return String(id).replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 120) || 'sans-id';
    }

    // ---------- ce que l'interface montre du compte -----------------------------------------------------
    // Ici, dans le moteur, et pas dans chaque application : les deux boutons de la barre du haut doivent
    // dire la même chose au même moment, et c'est ainsi vérifiable sans navigateur.

    function nomAffiche(utilisateur) {
        return (utilisateur && (utilisateur.displayName || utilisateur.email)) || 'Connecté';
    }

    /** « Lucas Martin » → « Lucas » ; une adresse → ce qui précède l'@. Le bouton vit dans une barre étroite. */
    function prenom(nom) {
        var n = String(nom || '').trim();
        if (!n) return '';
        if (n.indexOf('@') > 0) return n.slice(0, n.indexOf('@'));
        return n.split(/\s+/)[0];
    }

    var TEXTE_MODE = {
        synced: 'tout est enregistré',
        syncing: 'enregistrement en cours…',
        'hors-ligne': 'hors ligne — les modifications partiront au retour du réseau'
    };

    /**
     * LE BOUTON DU NUAGE, dans la barre du haut : ce qu'il doit montrer et ce que son clic doit faire, d'après
     * `etat()`. Cinq états, et tous ont un sens pour l'utilisateur :
     *
     *   deconnecte    — « Se connecter » : le nuage existe, personne n'est connecté. Un clic ouvre Google.
     *   connecte      — le prénom, une pastille d'état. Un clic ouvre la fenêtre du compte.
     *   connexion     — la fenêtre Google est ouverte.
     *   inconnu       — Firebase n'a pas encore dit qui est connecté (quelques centaines de ms au chargement) ;
     *                   on montre le dernier compte connu plutôt qu'un « Se connecter » qui clignoterait.
     *   indisponible  — pas de nuage ici (hors ligne au chargement, bloqué) : il n'y a rien à proposer.
     *
     * `action` : 'connecter' (lancer Google tout de suite, dans le geste du clic — un navigateur refuse
     * d'ouvrir la fenêtre sinon) ou 'fenetre' (ouvrir la fenêtre du compte).
     * `avatar` : 'g' | 'initiale' | 'nuage' — ce que le rond du bouton dessine.
     */
    function presentation(e) {
        var p = presentationBrute(e);
        // Ce que l'avatar du bouton dessine : le G de Google quand il y a quelque chose à faire avec Google,
        // sinon l'initiale du compte (connu ou retenu), sinon un nuage.
        p.avatar = (p.cle === 'deconnecte' || p.cle === 'connexion') ? 'g' : (p.initiale ? 'initiale' : 'nuage');
        return p;
    }

    function presentationBrute(e) {
        e = e || {};
        var u = e.utilisateur || null;
        var nom = u ? nomAffiche(u) : ((e.compteConnu && e.compteConnu.nom) || '');
        var court = prenom(nom);
        var initiale = court ? court.charAt(0).toUpperCase() : '';
        if (!e.disponible) {
            return {
                cle: 'indisponible', libelle: court || 'Hors ligne', initiale: initiale, point: 'hors-ligne', action: 'fenetre',
                titre: 'Le nuage est indisponible (hors ligne, ou bloqué par le navigateur). Tout continue de fonctionner sur cet appareil'
                    + (court ? ' ; tes modifications partiront au prochain chargement connecté.' : '.')
            };
        }
        if (e.connexionEnCours) {
            return { cle: 'connexion', libelle: 'Connexion…', initiale: '', point: '', action: 'connecter',
                titre: 'Connexion à Google en cours… (un clic rouvre la fenêtre si elle s\'est perdue)' };
        }
        if (!e.authConnue) {
            return { cle: 'inconnu', libelle: court, initiale: initiale, point: '', action: 'fenetre', titre: 'Vérification de la connexion…' };
        }
        if (u) {
            var mode = (e.mode === 'error' || TEXTE_MODE[e.mode]) ? e.mode : 'syncing';
            var detail = mode === 'error' ? (e.message || 'erreur de synchronisation') : TEXTE_MODE[mode];
            return {
                cle: 'connecte', libelle: court, initiale: initiale, point: mode, action: 'fenetre',
                titre: nom + (u.email && u.email !== nom ? ' (' + u.email + ')' : '') + ' — nuage : ' + detail
            };
        }
        return {
            cle: 'deconnecte', libelle: 'Se connecter', initiale: '', point: '', action: 'connecter',
            titre: 'Se connecter avec Google : tes morceaux s\'enregistrent alors tout seuls dans ton compte, et se retrouvent sur tes autres appareils.'
        };
    }

    /** Une phrase pour l'utilisateur quand la connexion échoue — et RIEN quand il a simplement refermé la fenêtre Google. */
    function expliquerConnexion(e) {
        var code = e && e.code ? String(e.code) : '';
        if (code.indexOf('popup-closed-by-user') >= 0 || code.indexOf('cancelled-popup-request') >= 0) return '';
        if (code.indexOf('popup-blocked') >= 0) return 'Le navigateur a bloqué la fenêtre de connexion Google : autorise les fenêtres surgissantes pour ce site, puis réessaie.';
        if (code.indexOf('unauthorized-domain') >= 0) return 'Ce domaine n\'est pas autorisé dans Firebase (console > Authentication > Settings > Authorized domains).';
        if (code.indexOf('network-request-failed') >= 0) return 'Connexion impossible : pas de réseau.';
        if (code.indexOf('operation-not-supported') >= 0) return 'Ce navigateur ne permet pas la connexion par fenêtre surgissante.';
        if (e && e.message === 'Firebase indisponible') return 'Le nuage est indisponible pour l\'instant (hors ligne, ou bloqué par le navigateur).';
        return 'Connexion impossible : ' + ((e && e.message) || 'erreur inconnue');
    }

    function creer(options) {
        var slug = options.slug;
        var adaptateur = options.adaptateur;
        var stockage = options.stockage || global.localStorage;
        var fb = options.firebase || global.firebase;
        var maintenant = options.maintenant || function () { return Date.now(); };
        // Réglables pour les bancs : attendre 1,5 s à chaque vérification les rendrait interminables.
        var delaiEnvoi = options.delaiEnvoi != null ? options.delaiEnvoi : DELAI_ENVOI_MS;
        var reessais = options.reessais || REESSAIS_MS;
        var CLE_ETAT = 'nuage.' + slug + '.etat';
        var CLE_SECOURS = 'nuage.' + slug + '.secours';
        var CLE_COMPTE = 'nuage.' + slug + '.compte';

        var app = null, auth = null, db = null;
        var utilisateur = null;
        var refIndex = null;
        var desabonner = null;
        var index = { docs: {}, meta: null };     // dernier index connu du nuage
        var etatLocal = lireEtatLocal();          // { uid, docs: {id: {base, h, sale}}, supprimes: {id: ts} }
        var minuterie = null;
        var minuterieReessai = null;
        var nbEchecs = 0;
        var file = Promise.resolve();
        var etatAffiche = null;
        var dernierMessage = '';
        var arrete = false;
        // L'INDEX FAIT-IL AUTORITÉ ? Faux tant que le premier instantané VENU DU SERVEUR n'est pas là.
        // Sans ce verrou, un rapprochement lancé avant lui croit le nuage vide et envoie tout par-dessus
        // des versions plus récentes qu'il n'a jamais vues — et le même piège guette hors ligne, où
        // Firestore répond par un instantané « du cache » qui n'a jamais rien contenu.
        var indexPret = false;
        var alerte = '';
        var copieCreee = false;
        var retrouveFait = false;         // la recherche automatique des morceaux a eu lieu (une fois par séance)
        var toucheLocal = false;          // ce cycle a modifié des morceaux de CET appareil
        // QUI EST CONNECTÉ, et ce que l'interface en sait. Tant que Firebase n'a pas répondu (le tout début
        // du chargement), « personne n'est connecté » et « on ne sait pas encore » se ressemblent — et les
        // confondre ferait demander à quelqu'un de se connecter alors qu'il l'est déjà.
        var authConnue = false;           // Firebase a dit, au moins une fois, qui est connecté (ou personne)
        var connexionEnCours = false;     // la fenêtre Google est ouverte
        var compteConnu = lireCompteConnu();   // le dernier compte connecté ICI : un indice d'affichage, jamais une preuve
        // LE GARDE-FOU « tu travailles sans être connecté » (voir travail). Trois drapeaux, tous par séance.
        var gardeRepondu = false;         // « continuer sans me connecter » : on ne redemande pas avant la prochaine séance
        var gardeOuvert = false;          // la question est à l'écran
        var gardeEnAttente = false;       // on a travaillé avant de savoir si l'utilisateur était connecté

        // ---------- état local (ce qui a été synchronisé la dernière fois) --------------------------

        function lireEtatLocal() {
            try {
                var brut = JSON.parse(stockage.getItem(CLE_ETAT));
                if (brut && typeof brut === 'object') {
                    brut.docs = brut.docs || {};
                    brut.supprimes = brut.supprimes || {};
                    return brut;
                }
            } catch (e) { /* illisible : on repart de zéro, ce qui re-synchronise tout */ }
            return { uid: null, docs: {}, supprimes: {} };
        }

        function lireCompteConnu() {
            try {
                var c = JSON.parse(stockage.getItem(CLE_COMPTE));
                if (c && typeof c.nom === 'string' && c.nom) return { nom: c.nom };
            } catch (e) { /* illisible : pas d'indice */ }
            return null;
        }

        function memoriserCompte(user) {
            compteConnu = { nom: nomAffiche(user) };
            try { stockage.setItem(CLE_COMPTE, JSON.stringify(compteConnu)); } catch (e) { /* sans gravité */ }
        }

        function oublierCompte() {
            compteConnu = null;
            try { stockage.removeItem(CLE_COMPTE); } catch (e) { /* sans gravité */ }
        }

        function ecrireEtatLocal() {
            try { stockage.setItem(CLE_ETAT, JSON.stringify(etatLocal)); } catch (e) { /* quota : sans gravité */ }
        }

        // ---------- sauvegardes de secours -----------------------------------------------------------

        function lireSecours() {
            try { return JSON.parse(stockage.getItem(CLE_SECOURS)) || []; } catch (e) { return []; }
        }

        /** Garde ce qui va être remplacé ou retiré. Le nuage n'y est pour rien : c'est le filet de
         *  l'appareil, celui qui permet de tout récupérer même si la synchro se trompe. */
        function secours(raison, id, titre, texteJson) {
            try {
                var liste = lireSecours();
                liste.push({ a: maintenant(), raison: raison, id: id, titre: titre || '', json: texteJson });
                while (liste.length > SECOURS_MAX) liste.shift();
                var total = function () { return liste.reduce(function (s, e) { return s + (e.json ? e.json.length : 0); }, 0); };
                while (liste.length > 1 && total() > SECOURS_OCTETS_MAX) liste.shift();
                stockage.setItem(CLE_SECOURS, JSON.stringify(liste));
            } catch (e) { console.error('Sauvegarde de secours impossible', e); }
        }

        // ---------- état affiché ---------------------------------------------------------------------

        function afficher(mode, message) {
            etatAffiche = mode;
            dernierMessage = message || '';
            if (options.surEtat) options.surEtat(mode, dernierMessage);
            rafraichirAffichage();
        }

        /** Tout ce qui change ce que montre le bouton du nuage (compte, état, connexion en cours) passe par ici. */
        function rafraichirAffichage() {
            if (options.surAffichage) options.surAffichage();
        }

        function expliquer(e) {
            var code = e && e.code ? String(e.code) : '';
            if (code.indexOf('permission-denied') >= 0) {
                return 'Firestore refuse l\'accès : les règles de sécurité ne couvrent pas ce document (voir le README).';
            }
            if (code.indexOf('unavailable') >= 0 || code.indexOf('network') >= 0) return 'Hors ligne — la synchro reprendra d\'elle-même.';
            if (code.indexOf('resource-exhausted') >= 0) return 'Quota Firestore atteint pour aujourd\'hui.';
            return (e && e.message) ? e.message : 'erreur inconnue';
        }

        // ---------- lecture / écriture du nuage ------------------------------------------------------

        function refDoc(id) { return db.collection('users').doc(utilisateur.uid).collection('apps').doc(slug + '__' + idSur(id)); }

        function lireDoc(id) {
            return refDoc(id).get().then(function (snap) {
                if (!snap.exists) return null;
                var d = snap.data();
                return d && typeof d.json === 'string' ? d : null;
            });
        }

        function entreeIndex(id) { return index.docs ? index.docs[idSur(id)] : undefined; }

        function empreinteDe(donnees) {
            var texte = adaptateur.empreinte ? adaptateur.empreinte(donnees) : JSON.stringify(donnees);
            return empreinteTexte(texte);
        }

        /** Envoie un morceau ET son entrée d'index dans UN lot : l'index ne désigne jamais un document
         *  absent, même si la connexion tombe au milieu. */
        function envoyer(id, titre, donnees, sansEtat) {
            var json = JSON.stringify(donnees);
            if (json.length > TAILLE_MAX_DOC) {
                return Promise.reject({ code: 'nuage/trop-gros', message: '« ' + titre + ' » pèse ' + Math.round(json.length / 1024) + ' Ko : trop gros pour le nuage (900 Ko maximum).' });
            }
            var ancien = entreeIndex(id);
            var u = maintenant();
            if (ancien && ancien.u >= u) u = ancien.u + 1;   // strictement croissant, même si l'horloge recule
            var h = empreinteDe(donnees);
            // `d: false` EXPLICITE : un `set` avec fusion est profond et ne retire pas un champ absent.
            // Sans lui, un morceau supprimé puis modifié à nouveau garderait son drapeau de suppression
            // dans l'index et resterait invisible partout.
            var entree = {}; entree[idSur(id)] = { t: titre || '', u: u, i: String(id), d: false };
            var lot = db.batch();
            lot.set(refDoc(id), { id: String(id), t: titre || '', u: u, json: json });
            lot.set(refIndex, { docs: entree, maj: u }, { merge: true });
            return lot.commit().then(function () {
                // `sansEtat` : un DÉPÔT (sauvegarde importée) concerne un morceau que cet appareil n'a pas.
                // L'inscrire comme « déjà synchronisé ici » le ferait passer, à l'application qui supprime
                // par disparition, pour un morceau disparu.
                if (!sansEtat) {
                    etatLocal.docs[id] = { base: u, h: h, sale: null };
                    delete etatLocal.supprimes[id];
                    ecrireEtatLocal();
                }
                if (!index.docs) index.docs = {};
                index.docs[idSur(id)] = { t: titre || '', u: u, i: String(id), d: false };
                prevenirCatalogue();
            });
        }

        /** Marque un morceau supprimé dans l'index. Le contenu RESTE dans son document : une erreur de
         *  suppression se rattrape depuis la console Firebase. */
        function marquerSupprime(id, titre) {
            var ancien = entreeIndex(id);
            var u = maintenant();
            if (ancien && ancien.u >= u) u = ancien.u + 1;
            var entree = {}; entree[idSur(id)] = { t: titre || (ancien && ancien.t) || '', u: u, d: true, i: String(id) };
            return refIndex.set({ docs: entree, maj: u }, { merge: true }).then(function () {
                delete etatLocal.docs[id];
                delete etatLocal.supprimes[id];
                ecrireEtatLocal();
                if (!index.docs) index.docs = {};
                index.docs[idSur(id)] = entree[idSur(id)];
                prevenirCatalogue();
            });
        }

        function prevenirCatalogue() { if (options.surCatalogue) options.surCatalogue(catalogue()); }

        // ---------- RETROUVER ce que l'index ne dit plus -----------------------------------------------------
        //
        // POURQUOI. Retour utilisateur : « permets-moi de retrouver mes morceaux quoi qu'il arrive, vu qu'ils seront tous
        // enregistrés dans le Firestore. Pour l'instant je suis obligé de réimporter des JSON ». Chaque morceau a son
        // PROPRE document (`<slug>__<id>`, avec son titre et sa date) ; l'INDEX (le document `<slug>`) n'est que la liste
        // qui les désigne. Si l'index se perd — écrasé par une autre version de l'application qui écrit dans le même
        // document, vidé à la main, jamais créé —, les morceaux sont toujours là, mais la fenêtre du nuage ne montre
        // plus rien : c'est ce qui oblige à réimporter des fichiers. Ici, le DOCUMENT DU MORCEAU fait foi : on relit la
        // collection et on remet dans l'index tout morceau qu'il ne nomme pas.
        //
        // CE QUE ÇA NE FAIT JAMAIS : retirer, remplacer ou rajeunir une entrée existante — y compris une entrée marquée
        // SUPPRIMÉE, qui est une décision de l'utilisateur. Seules les entrées ABSENTES sont ajoutées.
        //
        // LE COÛT : lire la collection, c'est lire TOUS les morceaux (leur contenu y est). D'où deux usages seulement :
        // automatique quand l'index arrive VIDE (une fois par séance : un compte neuf n'en a rien à lire, un index perdu
        // en a besoin), et à la demande du bouton « Retrouver mes morceaux ».
        /** L'ANCIEN BROUILLON UNIQUE. La version de TabHub qui vivait sur `main` n'avait qu'un morceau au nuage, rangé dans le document
         *  de l'INDEX lui-même (`json`, `updatedAt`). La fusion d'index le laisse en place, mais plus rien ne le montrait : on lui donne
         *  son document et son entrée, comme à tout morceau. Rend null s'il n'y en a pas, ou si l'index le nomme déjà (même supprimé). */
        function ancienBrouillon() {
            if (!index.json || !adaptateur.identifier) return null;
            var donnees; try { donnees = JSON.parse(index.json); } catch (e) { return null; }
            if (!donnees || !donnees.meta) return null;
            var qui = adaptateur.identifier(donnees);
            if (!qui || !qui.id || entreeIndex(qui.id)) return null;
            return { id: String(qui.id), t: qui.titre || '', u: Number(index.updatedAt) || maintenant(), json: index.json };
        }

        function retrouverVraiment() {
            return retrouverDocuments().then(function (r) {
                var b = ancienBrouillon();      // APRÈS les documents : s'il en a déjà un, plus récent, c'est lui qui vaut
                if (!b) return r;
                var entree = {}; entree[idSur(b.id)] = { t: b.t, u: b.u, i: b.id, d: false };
                var lot = db.batch();
                lot.set(refDoc(b.id), b);
                lot.set(refIndex, { docs: entree, maj: b.u }, { merge: true });
                return lot.commit().then(function () {
                    index.docs[idSur(b.id)] = entree[idSur(b.id)];
                    prevenirCatalogue();
                    return { retrouves: r.retrouves + 1, titres: r.titres.concat(b.t || 'Sans titre') };
                });
            });
        }

        function retrouverDocuments() {
            var prefixe = slug + '__';
            return db.collection('users').doc(utilisateur.uid).collection('apps').get().then(function (snap) {
                var manquants = {}, titres = [], maj = 0, n = 0;
                snap.forEach(function (d) {
                    if (String(d.id).indexOf(prefixe) !== 0) return;
                    var data = d.data();
                    if (!data || typeof data.json !== 'string') return;
                    var id = data.id != null ? String(data.id) : String(d.id).slice(prefixe.length);
                    var cle = idSur(id);
                    if (index.docs && index.docs[cle]) return;                 // déjà nommé (vivant ou supprimé volontairement)
                    var u = Number(data.u) || maintenant();
                    manquants[cle] = { t: data.t || '', u: u, i: id, d: false };
                    if (u > maj) maj = u;
                    titres.push(data.t || 'Sans titre');
                    n++;
                });
                if (!n) return { retrouves: 0, titres: [] };
                return refIndex.set({ docs: manquants, maj: maj }, { merge: true }).then(function () {
                    if (!index.docs) index.docs = {};
                    Object.keys(manquants).forEach(function (k) { index.docs[k] = manquants[k]; });
                    prevenirCatalogue();
                    return { retrouves: n, titres: titres };
                });
            });
        }

        function catalogue() {
            var liste = [];
            var docs = index.docs || {};
            Object.keys(docs).forEach(function (k) {
                var e = docs[k];
                liste.push({ id: e.i || k, titre: e.t || '', maj: e.u || 0, supprime: !!e.d });
            });
            liste.sort(function (a, b) { return b.maj - a.maj; });
            return liste;
        }

        // ---------- le rapprochement (le cœur) ------------------------------------------------------

        // UNE SEULE TÂCHE À LA FOIS. C'est aussi ce qui rend inutile tout suivi des envois « en vol » : un
        // instantané déclenché par notre propre écriture fait enfiler un rapprochement qui ne démarre
        // qu'une fois l'envoi ACQUITTÉ et l'état local à jour — il ne peut donc pas prendre notre
        // propre envoi pour une modification venue d'ailleurs.
        function enfiler(tache) {
            var suite = file.then(tache, tache);
            file = suite.catch(function () { /* l'erreur est déjà traitée par la tâche */ });
            return suite;
        }

        /** Compare l'état local et l'index du nuage, morceau par morceau, et fait ce qu'il faut. */
        function rapprocher() {
            if (!utilisateur || !refIndex || arrete || !indexPret) return Promise.resolve();
            return enfiler(function () { return rapprocherVraiment(); });
        }

        function rapprocherVraiment() {
            var locaux = adaptateur.lister();
            var parId = {};
            locaux.forEach(function (l) { parId[l.id] = l; });
            var taches = [];
            var aEnvoyer = 0;

            locaux.forEach(function (l) {
                var id = l.id;
                var rec = etatLocal.docs[id];
                var h = empreinteDe(l.donnees);
                var sale = !rec || rec.h !== h;
                var r = entreeIndex(id);
                if (adaptateur.occupe && adaptateur.occupe(id)) return; // en cours de modification : on y reviendra

                if (sale) {
                    if (rec && !rec.sale) { rec.sale = maintenant(); ecrireEtatLocal(); }
                }

                if (r && r.d) {                                      // supprimé dans le nuage
                    if (sale) taches.push(function () { aEnvoyer++; return envoyer(id, l.titre, l.donnees); });  // modifié ici depuis : on le garde
                    else taches.push(function () { return retirerLocal(id, l, 'Supprimé depuis un autre appareil'); });
                    return;
                }
                if (!r) { taches.push(function () { aEnvoyer++; return envoyer(id, l.titre, l.donnees); }); return; }

                var distantChange = !rec || rec.base !== r.u;
                if (!distantChange) {
                    if (sale) taches.push(function () { aEnvoyer++; return envoyer(id, l.titre, l.donnees); });
                    return;
                }
                // Le nuage a une version que cet appareil n'a pas vue.
                taches.push(function () { return reconcilierDistant(id, l, rec, sale, r); });
            });

            // Morceaux que le nuage a et que cet appareil n'a pas.
            Object.keys(index.docs || {}).forEach(function (k) {
                var r = index.docs[k];
                var id = r.i || k;
                if (parId[id] || r.d) return;
                if (etatLocal.supprimes[id]) return;
                if (!adaptateur.miroirComplet) return;    // TabHub : on les LISTE, on ne les ouvre pas d'office
                taches.push(function () { return tirerDistant(id, r); });
            });

            if (adaptateur.metaAppliquer && index.meta) {
                try { adaptateur.metaAppliquer(index.meta); } catch (e) { console.error('Méta illisible', e); }
            }

            // Suppressions locales notées hors ligne.
            Object.keys(etatLocal.supprimes).forEach(function (id) {
                taches.push(function () { return marquerSupprime(id, ''); });
            });

            if (!taches.length) { finirSynchro(); return Promise.resolve(); }
            afficher('syncing');
            // En séquence : un morceau à la fois, pour ne pas saturer et pour garder un ordre lisible.
            // UN MORCEAU QUI NE PEUT PAS PARTIR (trop gros) NE DOIT PAS BLOQUER LES AUTRES : son échec est
            // définitif, il se dit dans l'alerte, et la file continue. Toute autre erreur est réseau ou
            // droits — elle interrompt, et un nouvel essai est programmé.
            return taches.reduce(function (p, t) {
                return p.then(t).catch(function (e) {
                    if (e && e.code === 'nuage/trop-gros') { alerte = e.message; return; }
                    throw e;
                });
            }, Promise.resolve()).then(function () {
                nbEchecs = 0;
                finirSynchro();
            }, function (e) {
                console.error('Synchro interrompue', e);
                afficher('error', expliquer(e));
                programmerReessai();
            });
        }

        function finirSynchro() {
            // L'application rafraîchit son interface UNE fois par lot, pas à chaque morceau reçu (HarmoHub
            // en reçoit parfois des dizaines à la première connexion).
            if (toucheLocal) {
                toucheLocal = false;
                if (adaptateur.apres) { try { adaptateur.apres(); } catch (e) { console.error(e); } }
            }
            envoyerMeta();
            if (alerte) afficher('error', alerte);
            else afficher('synced');
            if (copieCreee) { copieCreee = false; changement(); }   // une copie de conflit est à envoyer
        }

        function retirerLocal(id, l, raison) {
            secours(raison, id, l.titre, JSON.stringify(l.donnees));
            adaptateur.retirer(id);
            toucheLocal = true;
            delete etatLocal.docs[id];
            ecrireEtatLocal();
            return Promise.resolve();
        }

        function tirerDistant(id, r) {
            return lireDoc(id).then(function (d) {
                if (!d) return;
                appliquer(id, JSON.parse(d.json), r.u, r.t);
            });
        }

        function appliquer(id, donnees, u, titre) {
            adaptateur.ecrire(id, donnees, titre);
            toucheLocal = true;
            var relu = adaptateur.lire(id);
            etatLocal.docs[id] = { base: u, h: empreinteDe(relu === undefined || relu === null ? donnees : relu), sale: null };
            ecrireEtatLocal();
        }

        function reconcilierDistant(id, l, rec, sale, r) {
            return lireDoc(id).then(function (d) {
                if (!d) return envoyer(id, l.titre, l.donnees);       // l'index mentait : le document manque
                var distant = JSON.parse(d.json);
                var hDistant = empreinteDe(distant);
                if (rec && !sale) {                                    // rien de neuf ici : on prend le nuage
                    secours('Avant remplacement par la version d\'un autre appareil', id, l.titre, JSON.stringify(l.donnees));
                    appliquer(id, distant, r.u, r.t);
                    return;
                }
                if (hDistant === empreinteDe(l.donnees)) {             // les deux côtés sont déjà identiques
                    etatLocal.docs[id] = { base: r.u, h: hDistant, sale: null };
                    ecrireEtatLocal();
                    return;
                }
                // CONFLIT : les deux ont changé. Le plus récent gagne, l'autre est gardé en copie.
                // Jamais synchronisé ici (`rec` absent) : on ne sait pas QUI est le plus récent, et une
                // horloge ne le dira pas. Le nuage fait foi, la version locale est gardée en copie.
                // L'heure de la dernière modification locale : celle que l'application a notée elle-même
                // si elle le sait (`maj`), sinon celle à laquelle la synchro a REMARQUÉ le changement —
                // moins juste si l'appli était fermée entre-temps, d'où la préférence.
                var quandLocal = (adaptateur.maj && adaptateur.maj(l.donnees)) || (rec && rec.sale) || maintenant();
                var localGagne = !!rec && quandLocal >= r.u;
                var perdant = localGagne ? distant : l.donnees;
                var copie = adaptateur.nouvelleCopie ? adaptateur.nouvelleCopie(perdant, ' (conflit ' + formaterHeure(localGagne ? r.u : quandLocal) + ')') : null;
                secours('Conflit : version ' + (localGagne ? 'du nuage' : 'de cet appareil') + ' mise de côté', id, l.titre, JSON.stringify(perdant));
                if (copie) {
                    adaptateur.ecrire(copie.id, copie.donnees, copie.titre);
                    toucheLocal = true;
                    copieCreee = true;
                }
                if (localGagne) return envoyer(id, l.titre, l.donnees);
                appliquer(id, distant, r.u, r.t);
                return null;
            });
        }

        function formaterHeure(ts) {
            var d = new Date(ts);
            function z(n) { return (n < 10 ? '0' : '') + n; }
            return z(d.getDate()) + '/' + z(d.getMonth() + 1) + ' ' + z(d.getHours()) + ':' + z(d.getMinutes());
        }

        function envoyerMeta() {
            if (!adaptateur.metaLire || !refIndex) return;
            try {
                var meta = adaptateur.metaLire();
                if (!meta) return;                       // rien à dire : ne pas écrire un rangement vide par-dessus un vrai
                var h = empreinteTexte(JSON.stringify(meta));
                if (etatLocal.metaH === h) return;
                refIndex.set({ meta: meta }, { merge: true }).then(function () {
                    etatLocal.metaH = h; ecrireEtatLocal();
                }, function () { /* sans gravité : réessayé à la prochaine synchro */ });
            } catch (e) { /* méta illisible : ignorée */ }
        }

        // ---------- déclencheurs --------------------------------------------------------------------

        /** L'application dit « quelque chose a changé ». On regarde (un peu plus tard) quoi. */
        function changement() {
            if (!utilisateur || arrete) return;
            alerte = '';
            afficher('syncing');
            if (minuterie) clearTimeout(minuterie);
            minuterie = setTimeout(function () { minuterie = null; detecterSuppressions(); rapprocher(); }, delaiEnvoi);
        }

        /** Un morceau connu de la synchro qui n'existe plus ici a été supprimé ici — SI l'application
         *  supprime par disparition de la liste (HarmoHub). Une disparition massive est refusée : c'est
         *  presque toujours un stockage vidé ou un bogue, presque jamais une intention. */
        function detecterSuppressions() {
            if (!adaptateur.suppressionParDisparition) return;
            var presents = {};
            adaptateur.lister().forEach(function (l) { presents[l.id] = true; });
            var connus = Object.keys(etatLocal.docs);
            var disparus = connus.filter(function (id) { return !presents[id]; });
            if (!disparus.length) return;
            if (disparus.length >= 3 && disparus.length * 2 >= connus.length) {
                console.error('Synchro : ' + disparus.length + ' morceaux sur ' + connus.length + ' ont disparu d\'un coup — suppression refusée.');
                alerte = 'Suppression massive refusée (' + disparus.length + ' morceaux ont disparu d\'un coup). Rien n\'a été supprimé dans le nuage.';
                // On les oublie localement : ils reviendront depuis le nuage au prochain rapprochement.
                disparus.forEach(function (id) { delete etatLocal.docs[id]; });
                ecrireEtatLocal();
                return;
            }
            disparus.forEach(function (id) { etatLocal.supprimes[id] = maintenant(); });
            ecrireEtatLocal();
        }

        function programmerReessai() {
            if (minuterieReessai) clearTimeout(minuterieReessai);
            var delai = reessais[Math.min(nbEchecs, reessais.length - 1)];
            nbEchecs++;
            minuterieReessai = setTimeout(function () { minuterieReessai = null; rapprocher(); }, delai);
        }

        function surAuth(user) {
            utilisateur = user;
            authConnue = true;
            if (user) { memoriserCompte(user); gardeRepondu = false; gardeEnAttente = false; } else { oublierCompte(); }
            if (desabonner) { desabonner(); desabonner = null; }
            if (minuterie) { clearTimeout(minuterie); minuterie = null; }
            if (options.surCompte) options.surCompte(user);
            indexPret = false;
            retrouveFait = false;
            if (!user) {
                refIndex = null;
                afficher(null);
                // Il a travaillé avant que Firebase ne réponde : maintenant on sait qu'il n'est pas connecté.
                if (gardeEnAttente) { gardeEnAttente = false; poserLaQuestion(); }
                return;
            }
            if (etatLocal.uid && etatLocal.uid !== user.uid) {
                // Un AUTRE compte sur cet appareil : ce qui a été synchronisé n'a rien à voir avec lui.
                etatLocal = { uid: user.uid, docs: {}, supprimes: {} };
            }
            etatLocal.uid = user.uid;
            ecrireEtatLocal();
            refIndex = db.collection('users').doc(user.uid).collection('apps').doc(slug);
            afficher('syncing');
            desabonner = refIndex.onSnapshot(function (snap) {
                if (snap.metadata && snap.metadata.hasPendingWrites) return;
                if (snap.metadata && snap.metadata.fromCache) {
                    // Pas le nuage : la mémoire de cet appareil (ou son absence). On ne décide de rien.
                    afficher('hors-ligne', 'Hors ligne — tes modifications partiront au retour du réseau.');
                    return;
                }
                indexPret = true;
                var d = snap.exists ? snap.data() : null;
                index = { docs: (d && d.docs) || {}, meta: (d && d.meta) || null, json: (d && d.json) || null, updatedAt: d && d.updatedAt };
                prevenirCatalogue();
                // UN INDEX VIDE n'est pas forcément un compte neuf : c'est aussi ce que donne un index perdu. On regarde,
                // une fois par séance, ce que les documents des morceaux savent — AVANT de rapprocher, pour que les
                // morceaux retrouvés soient comptés dans le rapprochement qui suit.
                if (!retrouveFait && (!Object.keys(index.docs).length || ancienBrouillon())) {
                    retrouveFait = true;
                    enfiler(function () {
                        return retrouverVraiment().then(function (r) {
                            if (r.retrouves && options.surRetrouves) options.surRetrouves(r);
                        }, function (e) { console.error('Recherche des morceaux du nuage impossible', e); });
                    });
                }
                rapprocher();
            }, function (e) {
                console.error('Écoute du nuage interrompue', e);
                afficher('error', expliquer(e));
            });
        }

        // ---------- le garde-fou « tu travailles sans être connecté » ---------------------------------------
        //
        // POURQUOI. Retour utilisateur : « l'enregistrement me semble trop aléatoire », puis « je veux un garde-fou
        // pour me demander une confirmation si je commence à travailler alors que je ne suis pas connecté ». Le
        // piège est silencieux : sans connexion tout continue de marcher, en local, et on ne s'aperçoit qu'on
        // n'était pas enregistré dans le nuage que le jour où l'on cherche son travail sur un autre appareil.
        //
        // QUAND. À la PREMIÈRE modification faite par l'utilisateur — pas à l'ouverture, qui interromprait
        // quelqu'un qui vient seulement lire ou écouter. L'application appelle travail() à chaque geste qui
        // modifie un document ; ce n'est pas changement(), qui dit seulement « les données locales ont peut-être
        // bougé » et que le moteur lui-même peut déclencher.
        //
        // COMBIEN DE FOIS. Une fois par séance : « continuer sans me connecter » éteint la question jusqu'au
        // prochain chargement (ou jusqu'à ce qu'on se connecte puis se déconnecte). Redemander à chaque touche
        // ferait vite fermer la fenêtre sans la lire, et un garde-fou qu'on ferme sans lire ne garde plus rien.
        //
        // QUAND ON NE DEMANDE PAS, et pourquoi chaque cas compte :
        //   • connecté : il n'y a rien à demander ;
        //   • le nuage n'existe pas ici (Firebase bloqué, hors ligne au chargement) : proposer « Me connecter »
        //     serait proposer ce qui ne peut pas marcher ;
        //   • Firebase n'a pas encore répondu : on attend, au lieu de demander à quelqu'un qui est peut-être
        //     connecté de se connecter (la question viendra, au besoin, quand la réponse sera là) ;
        //   • la fenêtre Google est déjà ouverte ou la question est déjà à l'écran.
        //
        // LA CONNEXION SE LANCE DANS LE GESTE. La question reçoit `connecter` et l'appelle DANS le clic du
        // bouton, pas après avoir attendu une promesse : un navigateur refuse d'ouvrir la fenêtre Google
        // sinon (Safari surtout, et sur iPhone en premier).

        /** L'utilisateur vient de MODIFIER quelque chose. Si le nuage existe mais qu'il n'est pas connecté, on
         *  le lui demande — une fois par séance. */
        function travail() {
            if (arrete || !auth || !options.confirmerSansConnexion) return;
            if (utilisateur) return;
            if (!authConnue) { gardeEnAttente = true; return; }
            poserLaQuestion();
        }

        function poserLaQuestion() {
            if (gardeRepondu || gardeOuvert || connexionEnCours || arrete) return;
            gardeOuvert = true;
            // Dans une microtâche : la commande qui a déclenché le garde (une saisie, qui émet plusieurs
            // notifications d'affilée) doit d'abord aller au bout, sans qu'une fenêtre s'ouvre en son milieu.
            Promise.resolve().then(function () {
                if (utilisateur || arrete) return 'deja';
                return options.confirmerSansConnexion({ connecter: function () { return api.connecter(); } });
            }).then(function (choix) {
                gardeOuvert = false;
                // Seul « me connecter » laisse la question ouverte pour la prochaine modification : si la
                // fenêtre Google est refermée sans connexion, on est toujours déconnecté et on le redira.
                // Tout le reste (continuer, Échap, clic à côté) est une réponse : on n'insiste pas.
                //   Et pas de réponse retenue si l'on s'est connecté pendant que la question était à l'écran (dans
                //   un autre onglet) : se connecter a remis le garde-fou à zéro, et le laisser « répondu » ferait
                //   taire la question à la déconnexion suivante.
                if (choix !== 'connecter' && choix !== 'deja' && !utilisateur) gardeRepondu = true;
            }, function (e) {
                gardeOuvert = false;
                gardeRepondu = true;   // une question qui plante ne doit pas replanter à chaque touche
                console.error('Garde-fou du nuage', e);
            });
        }

        // ---------- API -----------------------------------------------------------------------------

        var api = {
            demarrer: function () {
                if (!fb || !options.config) { console.info('Firebase indisponible : mode local uniquement.'); return false; }
                try {
                    app = fb.apps && fb.apps.length ? fb.app() : fb.initializeApp(options.config);
                    auth = fb.auth();
                    db = fb.firestore();
                    auth.onAuthStateChanged(surAuth);
                    return true;
                } catch (e) {
                    console.error('Initialisation Firebase impossible', e);
                    return false;
                }
            },
            /** Ouvre la fenêtre Google. À appeler DIRECTEMENT depuis un clic : rien d'asynchrone avant. */
            connecter: function () {
                if (!auth) return Promise.reject(new Error('Firebase indisponible'));
                var p;
                try { p = auth.signInWithPopup(new fb.auth.GoogleAuthProvider()); } catch (e) { return Promise.reject(e); }
                connexionEnCours = true;
                rafraichirAffichage();
                var fin = function () { connexionEnCours = false; rafraichirAffichage(); };
                p.then(fin, fin);
                return p;
            },
            deconnecter: function () { return auth ? auth.signOut() : Promise.resolve(); },
            changement: changement,
            travail: travail,
            rapprocher: rapprocher,
            /** Suppression VOULUE d'un morceau (bouton « Supprimer du nuage »). */
            supprimer: function (id, titre) {
                if (!utilisateur) { etatLocal.supprimes[id] = maintenant(); ecrireEtatLocal(); return Promise.resolve(); }
                return marquerSupprime(id, titre).catch(function (e) { afficher('error', expliquer(e)); throw e; });
            },
            catalogue: catalogue,
            /** Remet dans l'index les morceaux dont le nuage a le document mais que l'index ne nomme plus. */
            retrouver: function () {
                if (!utilisateur) return Promise.reject(new Error('Non connecté'));
                if (!indexPret) return Promise.reject(new Error('Le nuage n\'a pas encore répondu : réessaie dans un instant.'));
                return enfiler(function () { return retrouverVraiment(); }).catch(function (e) { afficher('error', expliquer(e)); throw e; });
            },
            /** Annule une suppression : l'entrée de l'index redevient vivante (le contenu n'a jamais quitté son document). */
            restaurer: function (id) {
                if (!utilisateur || !refIndex) return Promise.reject(new Error('Non connecté'));
                var ancien = entreeIndex(id);
                if (!ancien) return Promise.reject(new Error('Ce morceau n\'est pas dans l\'index du nuage.'));
                var u = maintenant();
                if (ancien.u >= u) u = ancien.u + 1;
                var entree = {}; entree[idSur(id)] = { t: ancien.t || '', u: u, i: String(id), d: false };
                return refIndex.set({ docs: entree, maj: u }, { merge: true }).then(function () {
                    delete etatLocal.supprimes[id];
                    ecrireEtatLocal();
                    index.docs[idSur(id)] = entree[idSur(id)];
                    prevenirCatalogue();
                });
            },
            /** Récupère un morceau du nuage et le donne à l'adaptateur (TabHub : l'ouvre dans un onglet). */
            ouvrirDistant: function (id) {
                if (!utilisateur) return Promise.reject(new Error('Non connecté'));
                return lireDoc(id).then(function (d) {
                    if (!d) throw new Error('Ce morceau n\'existe plus dans le nuage.');
                    var r = entreeIndex(id) || {};
                    appliquer(id, JSON.parse(d.json), r.u || d.u, r.t || d.t);
                });
            },
            /** Tout ce que le nuage contient, pour la sauvegarde de secours sur disque. */
            toutLeNuage: function () {
                if (!utilisateur) return Promise.reject(new Error('Non connecté'));
                var vivants = catalogue().filter(function (e) { return !e.supprime; });
                return Promise.all(vivants.map(function (e) {
                    return lireDoc(e.id).then(function (d) { return d ? { id: e.id, titre: e.titre, donnees: JSON.parse(d.json) } : null; });
                })).then(function (liste) { return liste.filter(Boolean); });
            },
            /** Pose un morceau dans le nuage SANS qu'il existe ici (import d'une sauvegarde de secours). */
            deposer: function (id, titre, donnees) {
                if (!utilisateur) return Promise.reject(new Error('Non connecté'));
                return enfiler(function () { return envoyer(id, titre, donnees, true); });
            },
            /** Le contenu d'un morceau du nuage, ou null. */
            lireDistant: function (id) {
                if (!utilisateur) return Promise.reject(new Error('Non connecté'));
                return lireDoc(id).then(function (d) { return d ? JSON.parse(d.json) : null; });
            },
            /** Ce morceau-ci est-il, à l'instant, identique à ce que le nuage contient ? C'est ce qui permet
             *  de ne plus avertir « travail non exporté » quand il est déjà en sécurité ailleurs. */
            estSynchro: function (id) {
                if (!utilisateur || !indexPret) return false;
                var l = adaptateur.lire(id);
                var rec = etatLocal.docs[id];
                return l !== undefined && l !== null && !!rec && rec.h === empreinteDe(l);
            },
            /** Ce que cet appareil sait avoir en commun avec le nuage pour ce morceau : `h` son empreinte, `base` sa date là-bas. Ou null. */
            connu: function (id) { var rec = etatLocal.docs[id]; return rec ? { h: rec.h, base: rec.base } : null; },
            /** Restauré ici avant que sa suppression n'ait pu partir : elle ne doit plus partir du tout. */
            oublierSuppression: function (id) { delete etatLocal.supprimes[id]; ecrireEtatLocal(); },
            toutEstSynchro: function () {
                if (!utilisateur || !indexPret) return false;
                return adaptateur.lister().every(function (l) {
                    var rec = etatLocal.docs[l.id];
                    return !!rec && rec.h === empreinteDe(l.donnees);
                });
            },
            enAttente: function () { return etatAffiche === 'syncing' || etatAffiche === 'error'; },
            etat: function () {
                return {
                    mode: etatAffiche, message: dernierMessage, connecte: !!utilisateur, utilisateur: utilisateur,
                    disponible: !!auth, authConnue: authConnue, connexionEnCours: connexionEnCours, compteConnu: compteConnu
                };
            },
            secours: lireSecours,
            /** Pour les bancs : l'état de rapprochement tel que le moteur le voit. */
            _diagnostic: function () {
                return { etatLocal: etatLocal, index: index, garde: { repondu: gardeRepondu, ouvert: gardeOuvert, enAttente: gardeEnAttente } };
            },
            arreter: function () { arrete = true; if (desabonner) desabonner(); if (minuterie) clearTimeout(minuterie); if (minuterieReessai) clearTimeout(minuterieReessai); },
        };
        return api;
    }

    global.Nuage = { creer: creer, empreinteTexte: empreinteTexte, idSur: idSur, presentation: presentation, expliquerConnexion: expliquerConnexion };
})(typeof window !== 'undefined' ? window : globalThis);
