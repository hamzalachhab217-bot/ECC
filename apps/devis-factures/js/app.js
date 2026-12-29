/*
 * Cadre de l'application : adresses, en-tête, onglets, démarrage.
 */
(function (racine) {
  'use strict';

  const { html, render, useState, useEffect, useLayoutEffect, useReducer, useRef, useErrorBoundary } = racine.htmPreact;
  const { documents: D, ui, actions: A, ecrans: E } = racine.DF;
  const { Icone, Fenetre, Dessus, Vide, confirmer, tenter, annoncer } = ui;
  const M = A.magasin;

  const ONGLETS = [['accueil', 'accueil', 'Accueil'], ['devis', 'devis', 'Devis'], ['factures', 'facture', 'Factures'], ['clients', 'clients', 'Clients'], ['plus', 'plus', 'Plus']];
  const SOUS_PLUS = { entreprise: 'Ton entreprise', entreprises: 'Entreprises', 'nouvelle-entreprise': 'Nouvelle entreprise', catalogue: 'Catalogue de prix', modeles: 'Modèles de devis', compta: 'Comptabilité', sauvegarde: 'Sauvegarde', aide: 'Aide' };
  const COURTS = { devis: 'Devis', facture: 'Facture', acompte: 'Acompte', situation: 'Situation', solde: 'Solde', avoir: 'Avoir' };

  function lireRoute() {
    let cle = '';
    try { cle = decodeURIComponent(racine.location.hash.slice(1)); } catch { /* adresse abîmée : accueil */ }
    const m = /^(devis|facture|client)-([A-Za-z0-9_-]+)$/.exec(cle);
    if (m) return { cle, nom: m[1], id: m[2], onglet: m[1] === 'devis' ? 'devis' : m[1] + 's' };
    if (SOUS_PLUS[cle]) return { cle, nom: cle, id: '', onglet: 'plus' };
    if (ONGLETS.some(o => o[0] === cle)) return { cle, nom: cle, id: '', onglet: cle };
    return { cle: 'accueil', nom: 'accueil', id: '', onglet: 'accueil' };
  }

  const positions = new Map();
  let pas = 0;

  /** Flèche de retour : l'écran d'avant s'il est dans l'application, sinon la liste. */
  function revenir(route) {
    const parent = route.id ? (route.nom === 'devis' ? 'devis' : route.nom + 's') : 'plus';
    if (pas > 0) {
      const ici = racine.location.hash;
      pas -= 2;
      racine.history.back();
      setTimeout(() => { if (racine.location.hash === ici) A.aller(parent); }, 250);
    } else A.aller(parent);
  }

  /* ---------- un écran, protégé : une erreur ici ne vide pas l'application ---------- */

  function Ecran({ route, doc, entreprise, entreprises, donnees, nouveau }) {
    const [erreur, reprendre] = useErrorBoundary(e => racine.console.error(e));
    if (erreur) {
      return html`<div class="page-in etroit"><${Vide} action=${html`<div class="boutons"><button type="button" class="b principal" onClick=${reprendre}>Réessayer</button><a class="b" href="#accueil">Accueil</a></div>`}><strong>Cet écran a un problème.</strong><br />Tes données sont enregistrées. Détail à donner à Claude : ${String((erreur && erreur.message) || erreur)}<//></div>`;
    }
    const commun = { entreprise, donnees };
    if (route.id && route.nom !== 'client') {
      if (!doc) return html`<div class="page-in etroit"><${Vide} action=${html`<a class="b" href=${'#' + route.onglet}>Voir la liste</a>`}>Ce document n\u2019existe plus.<//></div>`;
      if (doc.etat === 'brouillon') return html`<${E.Editeur} key=${doc.id} doc=${doc} ...${commun} />`;
      return doc.type === 'devis' ? html`<${E.FicheDevis} key=${doc.id} doc=${doc} ...${commun} />` : html`<${E.FicheFacture} key=${doc.id} doc=${doc} ...${commun} />`;
    }
    switch (route.nom) {
      case 'client': return html`<${E.FicheClient} key=${route.id} id=${route.id} ...${commun} />`;
      case 'devis': case 'factures': return html`<${E.ListeDocuments} key=${route.nom} genre=${route.nom} donnees=${donnees} nouveau=${nouveau} />`;
      case 'clients': return html`<${E.ListeClients} ...${commun} />`;
      case 'plus': return html`<${E.Plus} ...${commun} nombre=${entreprises.length} />`;
      case 'entreprise': return html`<${E.FicheEntreprise} key=${entreprise.id} entreprise=${entreprise} plusieurs=${entreprises.length > 1} />`;
      case 'entreprises': return html`<${E.ListeEntreprises} entreprise=${entreprise} liste=${entreprises} />`;
      case 'nouvelle-entreprise': return html`<${E.Bienvenue} autre />`;
      case 'catalogue': return html`<${E.Catalogue} ...${commun} />`;
      case 'modeles': return html`<${E.Modeles} ...${commun} />`;
      case 'compta': return html`<${E.Compta} ...${commun} />`;
      case 'sauvegarde': return html`<${E.Sauvegarde} />`;
      case 'aide': return html`<${E.Aide} />`;
      default: return html`<${E.Accueil} ...${commun} nouveau=${nouveau} />`;
    }
  }

  function ChangerEntreprise({ entreprise, liste, fermer }) {
    const choisir = e => { fermer(); A.choisirEntreprise(e.id); };
    return html`<${Fenetre} titre="Quelle entreprise ?" leger fermer=${fermer}><div class="choix">
      ${liste.map(e => html`<button type="button" key=${e.id} aria-current=${e.id === entreprise.id ? 'true' : undefined} onClick=${() => choisir(e)}><${Icone} nom=${e.id === entreprise.id ? 'ok' : 'entreprise'} /><strong>${e.nomCommercial || e.nom || 'Sans nom'}</strong>${e.exemple && html`<small>Exemple inventé</small>`}</button>`)}
      <a href="#nouvelle-entreprise" onClick=${fermer}><${Icone} nom="ajouter" /><strong>Ajouter une entreprise</strong></a>
    </div><//>`;
  }

  /* ---------- écrans d'attente ---------- */

  function Attente() {
    if (M.erreur) return html`<div class="attente" role="alert"><strong>Tes données ne s\u2019ouvrent pas</strong><p>${M.erreur}</p><p class="petit">Rien n\u2019est perdu. Ferme l\u2019application et rouvre-la dans une minute.</p></div>`;
    if (M.sansBase) {
      return html`<div class="attente" role="alert"><strong>Je ne trouve pas tes données ici</strong><p>Ouvre l\u2019application depuis Claude, connecté à ton compte. Tes devis et factures y sont en sécurité.</p>
        <button type="button" class="b" onClick=${() => M.continuerSansBase()}>Essayer quand même, sans mes données</button></div>`;
    }
    return html`<div class="attente" role="status"><div class="roue"></div><p>${M.lent ? 'C\u2019est plus long que d\u2019habitude. Vérifie ta connexion.' : 'J\u2019ouvre tes devis et tes factures…'}</p>
      ${M.lent && M.copieGardee && html`<button type="button" class="b" id="ouvrir-copie" onClick=${() => M.ouvrirSansAttendre()}>Ouvrir ce qui est gardé sur cet appareil</button>`}</div>`;
  }

  /* ---------- cadre ---------- */

  function titreDe(route, doc, donnees) {
    if (SOUS_PLUS[route.nom]) return SOUS_PLUS[route.nom];
    if (route.nom === 'client') { const c = donnees.clients.find(x => x.id === route.id); return c ? c.nom : 'Client'; }
    if (route.id) {
      if (!doc) return 'Document';
      return doc.numero ? COURTS[doc.type] + ' ' + doc.numero : doc.type === 'devis' ? (doc.avenantDe ? 'Nouvel avenant' : 'Nouveau devis') : D.TYPES[doc.type];
    }
    const o = ONGLETS.find(x => x[0] === route.nom);
    return o ? o[2] : '';
  }

  function App() {
    const [, maj] = useReducer(x => x + 1, 0);
    const [route, setRoute] = useState(lireRoute);
    const [nouveau, setNouveau] = useState('');
    const [choix, setChoix] = useState(false);
    const corps = useRef(null);
    const ici = useRef(route.cle);

    // abonné avant tout affichage : la base peut répondre dans la foulée
    useLayoutEffect(() => M.abonner(maj), []);
    useEffect(() => {
      const suivre = () => {
        const r = lireRoute();
        if (corps.current) positions.set(ici.current, corps.current.scrollTop);
        if (r.cle !== ici.current) pas += 1;
        ici.current = r.cle;
        M.vider();
        setNouveau('');
        setRoute(r);
      };
      racine.addEventListener('hashchange', suivre);
      return () => racine.removeEventListener('hashchange', suivre);
    }, []);

    const doc = !route.id || route.nom === 'client' ? null : M.trouver(route.nom === 'devis' ? 'devis' : 'factures', route.id);
    const client = route.nom === 'client' ? M.trouver('clients', route.id) : null;
    const liste = A.entreprises();
    // un document ouvert par son adresse amène avec lui son entreprise
    const voulue = (doc || client || {}).entrepriseId;
    const active = A.entrepriseActive();
    const entreprise = (voulue && liste.find(e => e.id === voulue)) || active;
    useEffect(() => { if (entreprise && active && entreprise.id !== active.id) A.choisirEntreprise(entreprise.id); });

    const saisie = !!doc && doc.etat === 'brouillon';
    useLayoutEffect(() => { if (corps.current) corps.current.scrollTop = route.id || route.onglet === 'plus' ? 0 : positions.get(route.cle) || 0; }, [route.cle, saisie, entreprise && entreprise.id]);
    const premier = useRef(true);
    useEffect(() => { if (premier.current) premier.current = false; else if (corps.current) corps.current.focus({ preventScroll: true }); }, [route.cle]);

    const pret = M.pret && !M.erreur && !M.sansBase;
    if (!pret || !entreprise) {
      return html`<div class="cadre nu">
        <claude-header><div class="entete"><h1>Devis et factures</h1></div></claude-header>
        <main ref=${corps} tabindex="-1">${!pret ? html`<${Attente} />` : M.invite ? html`<div class="attente"><strong>Accès en lecture</strong><p>Les devis et factures ne s\u2019affichent qu\u2019aux personnes qui ont le droit de modifier l\u2019application. Demande ce droit à celle qui te l\u2019a partagée.</p></div>` : html`<${E.Bienvenue} />`}</main>
      </div><${Dessus} />`;
    }

    const donnees = A.donneesDe(entreprise);
    const accueil = route.nom === 'accueil';
    const effacer = async () => {
      if (!await confirmer({ titre: 'Effacer l\u2019exemple ?', texte: 'L\u2019entreprise inventée et ses documents disparaissent. Tes vraies données ne bougent pas.', oui: 'Effacer' })) return;
      A.aller('accueil');
      await tenter(() => A.supprimerEntreprise(entreprise.id));
      annoncer('Exemple effacé.');
    };

    return html`<div class=${'cadre' + (saisie ? ' saisit' : '')}>
      <claude-header><div class="entete">
        ${accueil
          ? html`<h1 class="masque">Accueil</h1><button type="button" class="societe" id="changer-entreprise" aria-haspopup="dialog" aria-label=${'Entreprise : ' + (entreprise.nomCommercial || entreprise.nom) + '. Changer'} onClick=${() => setChoix(true)}><span>${entreprise.nomCommercial || entreprise.nom || 'Ton entreprise'}</span><${Icone} nom="bas" /></button>`
          : html`${(route.id || SOUS_PLUS[route.nom]) && html`<button type="button" class="retour" id="retour" aria-label="Retour" onClick=${() => revenir(route)}><${Icone} nom="retour" /></button>`}<h1>${titreDe(route, doc, donnees)}</h1>`}
        ${saisie && html`<span class="fin" role="status">${M.occupe ? 'J\u2019enregistre…' : M.echecs.size ? '' : 'Enregistré'}</span>`}
      </div></claude-header>
      <main ref=${corps} tabindex="-1">
        ${M.echecs.size > 0 && html`<div class="exemple souci" role="alert"><span>Des changements ne sont pas enregistrés.</span><button type="button" class="lien" onClick=${() => M.recommencer()}>Réessayer</button></div>`}
        ${M.sansAttendre && M.copieGardee && html`<div class="exemple" role="status"><span>Connexion lente : des documents récents peuvent manquer.</span></div>`}
        ${entreprise.exemple && html`<div class="exemple"><span>Exemple : tout ici est inventé</span><button type="button" class="lien" id="exemple-effacer" onClick=${effacer}>Effacer l\u2019exemple</button></div>`}
        ${accueil && !entreprise.exemple && M.support && M.support.nom === 'navigateur' && html`<div class="exemple"><span>Données gardées dans ce navigateur</span><a class="lien" href="#sauvegarde">Sauvegarder</a></div>`}
        <${Ecran} key=${entreprise.id + '/' + route.cle} route=${route} doc=${doc} entreprise=${entreprise} entreprises=${liste} donnees=${donnees} nouveau=${setNouveau} />
      </main>
      <nav class="bas" aria-label="Menu">${ONGLETS.map(([cle, icone, nom]) => html`<a key=${cle} href=${'#' + cle} aria-current=${route.onglet === cle ? 'page' : undefined} onClick=${() => { if (route.cle === cle && corps.current) corps.current.scrollTo({ top: 0 }); }}><${Icone} nom=${icone} />${nom}</a>`)}</nav>
    </div>
    ${nouveau === 'devis' && html`<${E.NouveauDevis} entreprise=${entreprise} donnees=${donnees} fermer=${() => setNouveau('')} />`}
    ${nouveau === 'facture' && html`<${E.NouvelleFacture} entreprise=${entreprise} donnees=${donnees} fermer=${() => setNouveau('')} />`}
    ${choix && html`<${ChangerEntreprise} entreprise=${entreprise} liste=${liste} fermer=${() => setChoix(false)} />`}
    <${Dessus} />`;
  }

  /* ---------- démarrage ---------- */

  function demarrer(etat) {
    const place = document.getElementById('app');
    if (etat && etat.route && !racine.location.hash) racine.location.replace('#' + etat.route);
    place.textContent = '';
    render(html`<${App} />`, place);
    M.demarrer();
    document.addEventListener('visibilitychange', () => { if (document.hidden) M.vider(); else M.prevenir(); });
    racine.addEventListener('pagehide', () => M.vider());
  }

  racine.DF.app = { demarrer, lireRoute };

  // une nouvelle version recharge la page : on rouvre au même endroit
  const chaud = racine.claude && racine.claude.hot;
  if (chaud && chaud.snapshot) chaud.snapshot(() => { M.vider(); return { route: lireRoute().cle }; });
  if (chaud && chaud.ready) chaud.ready(demarrer);
  else demarrer(chaud && chaud.data);
})(typeof globalThis !== 'undefined' ? globalThis : this);
