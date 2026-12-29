/*
 * Actions : tout ce qui change les données passe par ici, jamais par les écrans.
 */
(function (racine) {
  'use strict';

  const { outils: O, calcul: C, documents: D, mentions: L, numerotation: N, exemple, stockage, ui } = racine.DF;
  const { Magasin, Souci, preferences } = stockage;
  const { annoncer, tenter } = ui;

  const magasin = new Magasin();
  const collectionDe = doc => (doc.type === 'devis' ? 'devis' : 'factures');
  const routeDe = doc => (doc.type === 'devis' ? 'devis-' : 'facture-') + doc.id;
  const aller = route => { racine.location.hash = route; };

  /** Écrit sans attendre ; si ça rate, l'écran le dit et garde la saisie. */
  const garder = (collection, doc) => tenter(() => magasin.ecrire(collection, doc));

  /* ---------- entreprise en cours ---------- */

  let choisie = preferences.lire('entreprise') || '';

  function entreprises() {
    return [...magasin.donnees.entreprises].sort((a, b) => ((a.creeLe || '') < (b.creeLe || '') ? -1 : 1));
  }

  function entrepriseActive() {
    const liste = entreprises();
    return liste.find(e => e.id === choisie) || liste.find(e => !e.exemple) || liste[0] || null;
  }

  function choisirEntreprise(id) {
    if (id === choisie) return;
    choisie = id;
    preferences.ecrire('entreprise', id);
    magasin.prevenir();
  }

  let vue = { source: null, id: '', donnees: null };

  /** Les données de l'entreprise en cours, refaites seulement quand quelque chose a changé. */
  function donneesDe(entreprise) {
    if (vue.source === magasin.donnees && vue.id === entreprise.id) return vue.donnees;
    const donnees = {};
    for (const c of ['clients', 'articles', 'modeles', 'devis', 'factures']) donnees[c] = magasin.donnees[c].filter(d => d.entrepriseId === entreprise.id);
    donnees.clients.sort((a, b) => (O.cle(a.nom) < O.cle(b.nom) ? -1 : 1));
    donnees.articles.sort((a, b) => (O.cle(a.designation) < O.cle(b.designation) ? -1 : 1));
    vue = { source: magasin.donnees, id: entreprise.id, donnees };
    return donnees;
  }

  async function enregistrerEntreprise(entreprise) {
    const avant = magasin.trouver('entreprises', entreprise.id);
    const fait = await garder('entreprises', entreprise);
    if (avant && avant.regimeTva !== entreprise.regimeTva) suivreRegime(entreprise);
    return fait;
  }

  /** Changement de régime de TVA : les brouillons suivent, les documents validés ne bougent pas. */
  function suivreRegime(entreprise) {
    const mode = D.modeTvaPour(entreprise);
    for (const c of ['devis', 'factures']) {
      for (const d of magasin.donnees[c]) {
        if (d.entrepriseId !== entreprise.id || d.etat !== 'brouillon' || d.type === 'avoir' || d.modeTva === 'autoliquidation' || d.modeTva === mode) continue;
        // un acompte déjà déduit sans TVA ne se convertit pas : le contrôle avant émission le signalera
        if ((d.deductions || []).length) continue;
        garder(c, { ...d, modeTva: mode, lignes: D.lignesPour(d.lignes, entreprise, d.modeTva) });
      }
    }
  }

  /** Efface une entreprise et tout ce qui lui appartient. */
  async function supprimerEntreprise(id) {
    for (const c of ['devis', 'factures', 'clients', 'articles', 'modeles']) {
      for (const d of magasin.donnees[c].filter(x => x.entrepriseId === id)) await magasin.supprimer(c, d.id);
    }
    await magasin.supprimer('entreprises', id);
    await magasin.supprimer('compteurs', id);
  }

  async function installerExemple() {
    const donnees = exemple.creer(O.aujourdhui());
    const e = donnees.entreprises[0];
    // l'entreprise en dernier : l'écran ne s'ouvre qu'une fois tout en place
    for (const c of ['clients', 'articles', 'devis', 'factures']) await Promise.all(donnees[c].map(d => magasin.ecrire(c, d)));
    choisie = e.id;
    preferences.ecrire('entreprise', e.id);
    await magasin.ecrire('entreprises', e);
    aller('accueil');
  }

  /* ---------- clients ---------- */

  async function enregistrerClient(client) {
    const fait = garder('clients', client);
    const vueClient = D.instantaneClient(client);
    for (const c of ['devis', 'factures']) {
      for (const d of magasin.donnees[c]) if (d.clientId === client.id && d.etat === 'brouillon' && d.type !== 'avoir') magasin.differer(c, { ...d, client: vueClient });
    }
    return fait;
  }

  /** Coordonnées du client telles qu'elles sont aujourd'hui, pour un document tiré d'un ancien. */
  function clientActuel(doc) {
    const c = magasin.trouver('clients', doc.clientId);
    return c ? { client: D.instantaneClient(c) } : {};
  }

  /* ---------- documents ---------- */

  /** Enregistre un nouveau document et l'ouvre. */
  function ouvrirNouveau(doc) {
    garder(collectionDe(doc), doc);
    aller(routeDe(doc));
  }

  /** Change un brouillon pendant la saisie. champs : objet, ou fonction qui reçoit le document à jour. */
  function modifier(doc, champs) {
    const c = collectionDe(doc);
    const actuel = magasin.trouver(c, doc.id);
    if (!actuel || actuel.etat !== 'brouillon') return;
    magasin.differer(c, { ...actuel, ...(typeof champs === 'function' ? champs(actuel) : champs) });
  }

  const entrepriseDe = doc => magasin.trouver('entreprises', doc.entrepriseId);

  function refuserSiBloque(controles) {
    const b = controles.find(c => c.bloque);
    if (b) throw new Souci(b.texte);
  }

  /** Donne son numéro au devis : il est prêt à partir. */
  async function validerDevis(id) {
    const devis = magasin.trouver('devis', id);
    const e = entrepriseDe(devis);
    refuserSiBloque(L.controler(devis, e));
    const fini = D.figer({ ...devis, etat: 'valide' }, e);
    if (devis.numero) { await magasin.ecrire('devis', fini); return fini; }
    return magasin.numeroter('devis', fini, e);
  }

  /** Émet la facture ou l'avoir : numéro définitif, plus aucune modification possible. */
  async function emettre(id) {
    const facture = magasin.trouver('factures', id);
    const e = entrepriseDe(facture);
    const devis = facture.devis && magasin.trouver('devis', facture.devis.id);
    const refuserSiDepassee = factures => {
      const source = facture.origine && factures.find(f => f.id === facture.origine.id);
      if (source && C.resume(facture).ttc > D.resteAvoirable(source, factures)) throw new Souci('Cet avoir dépasse ce qui reste de la facture ' + source.numero + '.');
      const depassee = D.depassee(facture, devis, factures);
      if (depassee) throw new Souci(depassee);
    };
    refuserSiDepassee(magasin.donnees.factures);
    return magasin.numeroter('factures', D.figer({ ...facture, etat: 'emise' }, e), e, {
      // une deuxième fois avec les factures relues à l'instant : un autre appareil a pu en émettre une
      verifier: (dateMin, factures) => { refuserSiBloque(L.controler(facture, e, { dateMin })); refuserSiDepassee(factures); }
    });
  }

  /** Date de la dernière facture émise dans la même suite : la suivante ne peut pas être plus ancienne. */
  function dateMinimale(doc) {
    const e = entrepriseDe(doc);
    return N.dateMinimale(e, N.genreDe(doc), (doc.date || '').slice(0, 4), magasin.donnees[collectionDe(doc)].filter(d => d.entrepriseId === e.id));
  }

  /** Rouvre un devis pas encore accepté. Il garde son numéro. */
  function reprendreDevis(devis) {
    return garder('devis', { ...devis, etat: 'brouillon', emetteur: null, totaux: null, signature: null, envoyeLe: null, relanceLe: null, signeLe: null, refuseLe: null });
  }

  function marquerEnvoye(doc, message) {
    const jour = O.aujourdhui();
    if (doc.type === 'devis') {
      const c = message && message.code === 'relanceDevis' ? { relanceLe: jour } : doc.etat === 'signe' ? {} : { etat: 'envoye', envoyeLe: jour };
      return garder('devis', { ...doc, ...c });
    }
    const relance = message && ['relance1', 'relance2', 'miseEnDemeure'].includes(message.code);
    return garder('factures', { ...doc, envoyeLe: doc.envoyeLe || jour, relances: relance ? [...(doc.relances || []), { date: jour, nom: message.nom }] : doc.relances });
  }

  const signerDevis = (devis, signature) => garder('devis', { ...devis, etat: 'signe', signeLe: (signature && signature.date) || O.aujourdhui(), signature: signature || null, envoyeLe: devis.envoyeLe || O.aujourdhui() });
  const refuserDevis = devis => garder('devis', { ...devis, etat: 'refuse', refuseLe: O.aujourdhui() });
  const annulerReponse = devis => garder('devis', { ...devis, etat: 'envoye', signeLe: null, refuseLe: null, signature: null });
  const prolongerDevis = (devis, jours) => garder('devis', { ...devis, validite: O.ajouterJours(O.aujourdhui(), jours) });

  /** Efface un document, avec la possibilité de revenir en arrière. */
  function supprimerDocument(doc) {
    const c = collectionDe(doc);
    aller(c);
    tenter(() => magasin.supprimer(c, doc.id));
    annoncer(doc.type === 'devis' ? 'Devis supprimé.' : 'Brouillon supprimé.', { action: () => garder(c, doc) });
  }

  /** Quitte un brouillon jamais commencé : il disparaît sans bruit. */
  function oublierSiVide(doc) {
    const c = collectionDe(doc);
    const actuel = magasin.trouver(c, doc.id);
    if (actuel && D.estSansRien(actuel)) magasin.supprimer(c, actuel.id).catch(() => {});
  }

  function ajouterPaiement(facture, paiement) {
    return garder('factures', { ...facture, paiements: [...(facture.paiements || []), { id: O.id(), ...paiement }] });
  }

  function retirerPaiement(facture, id) {
    const avant = facture.paiements;
    garder('factures', { ...facture, paiements: avant.filter(p => p.id !== id) });
    annoncer('Paiement retiré.', { action: () => { const f = magasin.trouver('factures', facture.id); if (f) garder('factures', { ...f, paiements: avant }); } });
  }

  /* ---------- catalogue et modèles ---------- */

  function garderArticle(entreprise, ligne) {
    const deja = donneesDe(entreprise).articles.find(a => O.cle(a.designation) === O.cle(ligne.designation));
    const article = { id: deja ? deja.id : O.id(), entrepriseId: entreprise.id, designation: ligne.designation.trim(), description: ligne.description || '', unite: ligne.unite, prix: ligne.prix, tva: entreprise.regimeTva === 'franchise' ? (deja && deja.tva) || null : ligne.tva, creeLe: deja ? deja.creeLe : D.maintenant() };
    garder('articles', article);
    annoncer(deja ? 'Prix mis à jour dans ton catalogue.' : 'Ajouté à ton catalogue.');
  }

  /** Un article enregistré en franchise n'a pas de taux : il prend celui de l'entreprise le jour où elle facture la TVA. */
  const ligneDepuisArticle = (article, entreprise) => D.lignesPour([D.nouvelleLigne({ designation: article.designation, description: article.description || '', unite: article.unite, prix: article.prix, tva: article.tva })], entreprise)[0];

  function garderModele(entreprise, devis, nom) {
    garder('modeles', {
      id: O.id(), entrepriseId: entreprise.id, nom, objet: devis.objet, lignes: D.copierLignes(devis.lignes).map(l => (C.estLigne(l) && devis.modeTva === 'franchise' && !l.tva ? { ...l, tva: null } : l)), remise: devis.remise, acompte: devis.acompte, retenueTaux: devis.retenueTaux,
      travaux: devis.travaux, conditions: devis.conditions, dechets: devis.dechets, creeLe: D.maintenant()
    });
    annoncer('Modèle enregistré.');
  }

  function devisDepuisModele(entreprise, modele, client) {
    const d = D.nouveauDevis(entreprise, { client });
    return {
      ...d, objet: modele.objet || '', remise: modele.remise || null, acompte: modele.acompte || d.acompte, retenueTaux: modele.retenueTaux || 0, travaux: modele.travaux !== false,
      conditions: { ...d.conditions, ...modele.conditions }, dechets: { ...d.dechets, ...modele.dechets },
      lignes: D.copierLignes(D.lignesPour(modele.lignes, entreprise))
    };
  }

  racine.DF.actions = {
    magasin, preferences, aller, routeDe, collectionDe, garder, entreprises, entrepriseActive, choisirEntreprise, donneesDe, enregistrerEntreprise, supprimerEntreprise, installerExemple,
    enregistrerClient, clientActuel, ouvrirNouveau, modifier, validerDevis, emettre, dateMinimale, reprendreDevis, marquerEnvoye, signerDevis, refuserDevis, annulerReponse, prolongerDevis,
    supprimerDocument, oublierSiVide, ajouterPaiement, retirerPaiement, garderArticle, ligneDepuisArticle, garderModele, devisDepuisModele
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
