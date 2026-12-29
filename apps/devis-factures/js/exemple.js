/*
 * Une entreprise inventée, avec ses clients, ses devis et ses factures, pour essayer
 * l'application sans rien saisir. Tout porte la marque « exemple » et s'efface en une fois.
 */
(function (racine) {
  'use strict';

  const noeud = typeof module !== 'undefined' && module.exports;
  const O = noeud ? require('./outils.js') : racine.DF.outils;
  const C = noeud ? require('./calcul.js') : racine.DF.calcul;
  const D = noeud ? require('./documents.js') : racine.DF.documents;
  const N = noeud ? require('./numerotation.js') : racine.DF.numerotation;

  const CLIENTS = {
    fontaine: { type: 'particulier', nom: 'Mme Claire Fontaine', adresse: '12 rue des Lilas', codePostal: '69003', ville: 'Lyon', email: 'claire@exemple.fr', telephone: '06 00 00 00 01' },
    tilleuls: { type: 'pro', nom: 'SCI Les Tilleuls', contact: 'M. Bernard', adresse: '8 avenue du Parc', codePostal: '69006', ville: 'Lyon', siret: '000 000 018 00002', tvaIntra: 'FR66000000018', email: 'gestion@exemple.fr', telephone: '04 00 00 00 02' },
    mairie: { type: 'public', nom: 'Mairie de Saint-Exemple', contact: 'Service technique', adresse: 'Place de la Mairie', codePostal: '69999', ville: 'Saint-Exemple', email: 'mairie@exemple.fr' },
    moreau: { type: 'particulier', nom: 'M. Paul Moreau', adresse: '3 impasse des Vignes', codePostal: '69100', ville: 'Villeurbanne', telephone: '06 00 00 00 04' }
  };

  // [désignation, quantité, unité, prix, TVA, description] ; un texte seul ouvre une partie
  const TRAVAUX = {
    salleDeBain: ['Dépose', ['Dépose des sanitaires et du carrelage', 1, 'forfait', 780, 10], ['Évacuation des gravats', 1, 'forfait', 260, 10],
      'Plomberie', ['Receveur 120 × 90 et paroi de douche', 1, 'u', 1390, 10, 'Receveur extra-plat, verre 8 mm traité anticalcaire'], ['Meuble double vasque et robinetterie', 1, 'u', 1180, 10], ['Adaptation des arrivées et évacuations', 1, 'forfait', 640, 10],
      'Carrelage', ['Étanchéité sous carrelage', 14, 'm²', 28, 10], ['Faïence murale 30 × 60', 22, 'm²', 68, 10], ['Carrelage au sol antidérapant', 6.5, 'm²', 74, 10]],
    peinture: [['Lessivage, rebouchage et ponçage', 86, 'm²', 9.5, 10], ['Plafonds, deux couches mates', 34, 'm²', 16, 10], ['Murs, sous-couche et deux couches', 86, 'm²', 18.5, 10], ['Portes et huisseries', 5, 'u', 85, 10]],
    bureaux: [['Cloison isolée, parements doubles', 38, 'm²', 62, 20], ['Bloc-porte acoustique', 2, 'u', 420, 20], ['Peinture des cloisons', 76, 'm²', 14, 20]],
    chauffeEau: [['Chauffe-eau 200 L, fourniture et pose', 1, 'u', 890, 10], ['Évacuation de l\u2019ancien appareil', 1, 'forfait', 80, 10]],
    preau: [['Reprise de l\u2019enduit du préau', 54, 'm²', 42, 20], ['Peinture de façade', 54, 'm²', 24, 20], ['Échafaudage roulant', 1, 'forfait', 380, 20]],
    fuite: [['Déplacement', 1, 'forfait', 45, 10], ['Recherche et réparation de fuite', 2.5, 'h', 58, 10], ['Pièces et fournitures', 1, 'ens.', 62, 10]],
    vestiaires: [['Déplacement', 1, 'forfait', 45, 20], ['Remplacement de mitigeurs de douche', 3, 'u', 118, 20], ['Remise en eau et essais', 1, 'forfait', 60, 20]],
    terrasse: [['Dalle en béton armé', 24, 'm²', 96, 10], ['Carrelage extérieur sur plots', 24, 'm²', 88, 10], ['Évacuation des terres', 6, 'm³', 45, 10]]
  };

  function creer(aujourdhui) {
    const jour = aujourdhui || O.aujourdhui();
    const il = n => O.ajouterJours(jour, -n);
    const marque = { exemple: true };
    const e = D.nouvelleEntreprise({
      ...marque, nom: 'Camille Martin', nomCommercial: 'Rénovation Exemple', forme: 'ei', adresse: '1 rue de l\u2019Exemple', codePostal: '69000', ville: 'Lyon',
      siret: '000 000 000 00000', tvaIntra: 'FR12000000000', telephone: '06 00 00 00 00', email: 'contact@exemple.fr', regimeTva: 'reel', tauxDefaut: 10,
      iban: 'FR1420041010050500013M02606', bic: 'PSSTFRPPXXX', titulaire: 'Camille Martin', couleur: '#0b6e99',
      assurance: { assureur: 'Assurance Exemple', contrat: 'EX-000', zone: 'France métropolitaine' }, mediateur: { nom: 'Médiateur Exemple', adresse: '', site: 'mediateur.exemple.fr' },
      dechets: { point: 'Déchèterie professionnelle', adresse: 'Lyon 7e', type: 'gravats, bois, métaux', tri: 'tri sur place, enlèvement par nos soins' }
    });
    const clients = {};
    for (const [k, c] of Object.entries(CLIENTS)) clients[k] = D.nouveauClient(e.id, { ...marque, ...c });
    const lignes = nom => TRAVAUX[nom].map(l => (typeof l === 'string' ? D.nouveauTitre(l) : D.nouvelleLigne({ designation: l[0], quantite: l[1], unite: l[2], prix: l[3], tva: l[4], description: l[5] || '' })));

    const devis = [];
    const factures = [];
    const numeroter = (liste, doc) => {
      const genre = N.genreDe(doc);
      doc.numero = N.prochain(e, genre, doc.date.slice(0, 4), liste.map(d => d.numero)).numero;
      liste.push(doc);
      return doc;
    };
    const faireDevis = (client, travaux, objet, age, champs) => {
      const d = D.nouveauDevis(e, { ...marque, client: clients[client], date: il(age), objet, lignes: lignes(travaux) });
      d.conditions.debut = 'trois semaines après la commande';
      d.dechets = { ...d.dechets, quantite: '1 m³ environ', cout: '80 € compris dans le devis' };
      return numeroter(devis, D.figer({ ...d, ...champs }, e));
    };
    const emettre = (f, champs) => numeroter(factures, D.figer({ ...f, ...marque, etat: 'emise', envoyeLe: f.date, ...champs }, e));
    const faireFacture = (client, travaux, objet, age, apres, echeance) => {
      const f = D.nouvelleFacture(e, { client: clients[client], date: il(age), objet, lignes: lignes(travaux) });
      if (echeance) f.echeance = O.ajouterJours(f.date, echeance);
      if (apres !== undefined) f.paiements = [{ id: O.id(), date: il(age - apres), montant: C.resume(f).ttc, mode: 'Virement', note: '' }];
      return emettre(f);
    };

    faireFacture('moreau', 'chauffeEau', 'Remplacement du chauffe-eau', 318, 6);
    faireFacture('tilleuls', 'bureaux', 'Cloisons du premier étage', 264, 31);
    faireFacture('fontaine', 'fuite', 'Dépannage', 211, 0);
    faireFacture('mairie', 'preau', 'Préau de l\u2019école', 168, 28);
    faireFacture('moreau', 'terrasse', 'Terrasse', 122, 12);
    faireFacture('tilleuls', 'peinture', 'Peinture du hall', 74, 30);

    const sdb = faireDevis('fontaine', 'salleDeBain', 'Rénovation de la salle de bain', 46, { etat: 'signe', envoyeLe: il(46), signeLe: il(41) });
    faireFacture('mairie', 'vestiaires', 'Douches du gymnase', 43, undefined, 30);
    const acompte = D.factureAcompte(sdb, e, { type: 'pct', valeur: 30 }, { date: il(40) });
    acompte.paiements = [{ id: O.id(), date: il(38), montant: C.resume(acompte).ttc, mode: 'Virement', note: '' }];
    emettre(acompte);
    faireFacture('moreau', 'fuite', 'Recherche de fuite', 5, undefined, 15);

    faireDevis('tilleuls', 'bureaux', 'Cloisons du deuxième étage', 9, { etat: 'envoye', envoyeLe: il(9) });
    faireDevis('moreau', 'peinture', 'Peinture du salon et de l\u2019entrée', 3, { etat: 'signe', envoyeLe: il(3), signeLe: il(1) });
    devis.push({ ...D.nouveauDevis(e, { ...marque, client: clients.fontaine, date: jour, objet: 'Terrasse' }), lignes: lignes('terrasse') });

    const articles = [['Main-d\u2019œuvre', 'h', 48, 10], ['Déplacement', 'forfait', 45, 10], ['Peinture murs, deux couches', 'm²', 18.5, 10], ['Faïence murale 30 × 60', 'm²', 68, 10], ['Évacuation des gravats', 'forfait', 260, 10]]
      .map(a => ({ id: O.id(), entrepriseId: e.id, ...marque, designation: a[0], description: '', unite: a[1], prix: a[2], tva: a[3], creeLe: D.maintenant(), majLe: D.maintenant() }));

    return { entreprises: [e], clients: Object.values(clients), articles, modeles: [], devis, factures, compteurs: [] };
  }

  const exemple = { creer };

  if (noeud) module.exports = exemple;
  else (racine.DF = racine.DF || {}).exemple = exemple;
})(typeof globalThis !== 'undefined' ? globalThis : this);
