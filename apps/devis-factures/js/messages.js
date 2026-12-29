/*
 * Messages prêts à envoyer au client : devis, facture, relances, retenue de garantie.
 * Rien ne part tout seul : la personne relit, copie ou ouvre WhatsApp ou son courriel.
 */
(function (racine) {
  'use strict';

  const noeud = typeof module !== 'undefined' && module.exports;
  const O = noeud ? require('./outils.js') : racine.DF.outils;
  const C = noeud ? require('./calcul.js') : racine.DF.calcul;
  const D = noeud ? require('./documents.js') : racine.DF.documents;
  const L = noeud ? require('./mentions.js') : racine.DF.mentions;

  function signature(e) {
    return ['Cordialement,', e.nomCommercial || e.nom, O.formatTelephone(e.telephone)].filter(Boolean).join('\n');
  }

  function bonjour(client) {
    const nom = (client && client.nom) || '';
    const m = /^(M\.|Mr|Monsieur|Mme|Madame|Mlle)\s+(.+)$/i.exec(nom);
    if (m && (!client || client.type === 'particulier')) return 'Bonjour ' + (/^m(\.|r|onsieur)/i.test(m[1]) ? 'Monsieur ' : 'Madame ') + m[2].trim().split(/\s+/).slice(-1)[0] + ',';
    return 'Bonjour,';
  }

  const objetDe = doc => (doc.objet ? ' pour : ' + doc.objet : '');
  const virement = e => (e.iban ? '\n\nPour le virement :\n' + (e.titulaire || e.nom) + '\nIBAN ' + O.formatIban(e.iban) + (e.bic ? '\nBIC ' + e.bic : '') : '');

  /** Les messages possibles pour ce document, du plus utile au moins utile. */
  function pour(doc, e, options) {
    const { factures = [], aujourdhui = O.aujourdhui(), suivi = null } = options || {};
    const debut = bonjour(doc.client) + '\n\n';
    const fin = '\n\n' + signature(e);
    const m = [];
    const ajouter = (code, nom, objet, corps) => m.push({ code, nom, objet, texte: debut + corps + fin });

    if (doc.type === 'devis') {
      const c = C.calculer(doc);
      const total = O.euros(c.ttc) + (doc.modeTva === 'normale' ? ' TTC' : '');
      const statut = D.statutDevis(doc, suivi, aujourdhui).code;
      const relance = () => ajouter('relanceDevis', 'Demander une réponse', 'Devis ' + doc.numero + ' : avez-vous des questions ?',
        'Je reviens vers vous au sujet du devis ' + doc.numero + ' du ' + O.dateFr(doc.date) + objetDe(doc) + ', d\u2019un montant de ' + total + '.\n\nAvez-vous des questions, ou un point à modifier ? Il est valable jusqu\u2019au ' + O.dateFr(doc.validite) + '. Pour l\u2019accepter, il suffit de me le renvoyer signé avec la mention « Bon pour accord ».');
      const envoi = () => ajouter('envoiDevis', 'Envoyer le devis', 'Devis ' + doc.numero + objetDe(doc),
        'Voici le devis ' + doc.numero + objetDe(doc) + '.\n\nMontant : ' + total + '. Il est valable jusqu\u2019au ' + O.dateFr(doc.validite) + '.\n\nPour l\u2019accepter, renvoyez-le-moi signé avec la date et la mention « Bon pour accord ». Je reste à votre disposition pour toute question.');
      if (statut === 'envoye' && doc.envoyeLe && O.ecartJours(doc.envoyeLe, aujourdhui) >= 3) { relance(); envoi(); } else { envoi(); if (statut === 'envoye') relance(); }
      if (doc.etat === 'signe') {
        m.length = 0;
        ajouter('merci', 'Confirmer la signature', 'Devis ' + doc.numero + ' signé', 'Merci pour votre confiance. Le devis ' + doc.numero + ' est bien signé' + (doc.signeLe ? ', le ' + O.dateFr(doc.signeLe) : '') + '. Vous trouverez votre exemplaire en pièce jointe.' + (doc.conditions && doc.conditions.debut ? '\n\nDébut prévu : ' + doc.conditions.debut + '.' : ''));
      }
      return m;
    }

    if (doc.type === 'avoir') {
      ajouter('envoiAvoir', 'Envoyer l\u2019avoir', 'Avoir ' + doc.numero, 'Voici l\u2019avoir ' + doc.numero + ' d\u2019un montant de ' + O.euros(C.resume(doc).ttc) + (doc.origine ? ', sur la facture ' + doc.origine.numero + ' du ' + O.dateFr(doc.origine.date) : '') + '.');
      return m;
    }

    const s = D.solde(doc, factures, aujourdhui);
    const statut = D.statutFacture(doc, factures, aujourdhui).code;
    const retard = doc.echeance ? O.ecartJours(doc.echeance, aujourdhui) : 0;
    const ref = 'facture ' + doc.numero + ' du ' + O.dateFr(doc.date);
    const reste = O.euros(s.reste);
    const partiel = s.paye > 0 ? ' (reste dû après vos règlements)' : '';

    const envoi = () => ajouter('envoiFacture', 'Envoyer la facture', 'Facture ' + doc.numero + objetDe(doc),
      'Voici la ' + ref + objetDe(doc) + '.\n\nMontant à régler : ' + O.euros(s.net) + (doc.echeance && doc.echeance !== doc.date ? ', avant le ' + O.dateFr(doc.echeance) : ', dès réception') + '.' + virement(e) + '\n\nMerci d\u2019indiquer la référence ' + doc.numero + '.');
    const relance1 = () => ajouter('relance1', 'Rappel simple', 'Rappel : facture ' + doc.numero,
      'Sauf erreur de ma part, la ' + ref + ' n\u2019est pas encore réglée. Elle était à payer avant le ' + O.dateFr(doc.echeance) + '.\n\nMontant : ' + reste + partiel + '.' + virement(e) + '\n\nSi le paiement est déjà parti, ne tenez pas compte de ce message.');
    const relance2 = () => ajouter('relance2', 'Relance ferme', 'Deuxième relance : facture ' + doc.numero,
      'La ' + ref + ' reste impayée, avec ' + O.pluriel(retard, 'jour') + ' de retard, malgré mon premier rappel.\n\nMontant dû : ' + reste + partiel + '.' + virement(e) + '\n\nMerci de la régler sous 8 jours, ou de me dire ce qui bloque.');
    const miseEnDemeure = () => ajouter('miseEnDemeure', 'Mise en demeure', 'Mise en demeure de payer : facture ' + doc.numero,
      'Malgré mes relances, la ' + ref + ', échue le ' + O.dateFr(doc.echeance) + ', reste impayée.\n\nPar la présente, je vous mets en demeure de payer la somme de ' + reste + partiel + ' sous 8 jours à compter de la réception de ce courrier.'
      + (L.estPro(doc.client) ? ' S\u2019y ajoutent les pénalités de retard prévues sur la facture et l\u2019indemnité forfaitaire de 40 € pour frais de recouvrement (articles L441-10 et D441-5 du code de commerce).' : '')
      + virement(e) + '\n\nSans paiement dans ce délai, je saisirai le tribunal compétent.');

    if (statut === 'retenue') {
      ajouter('retenue', 'Réclamer la retenue', 'Retenue de garantie : facture ' + doc.numero,
        'La retenue de garantie sur la ' + ref + ' devait être libérée le ' + O.dateFr(doc.retenue.libereeLe || doc.retenue.liberation) + ', un an après la réception des travaux (loi n° 71-584 du 16 juillet 1971).\n\nJe vous remercie de me régler la somme de ' + reste + '.' + virement(e));
    }
    if (statut === 'retard') {
      const n = (doc.relances || []).length;
      const ordre = n === 0 ? [relance1, relance2, miseEnDemeure] : n === 1 ? [relance2, relance1, miseEnDemeure] : [miseEnDemeure, relance2, relance1];
      ordre.forEach(f => f());
    }
    if (statut === 'payee') ajouter('recu', 'Confirmer le paiement', 'Paiement reçu : facture ' + doc.numero, 'J\u2019ai bien reçu votre paiement de ' + O.euros(s.paye) + ' pour la ' + ref + '. Merci.');
    envoi();
    return m;
  }

  function lienWhatsApp(telephone, texte) {
    const n = O.telephoneInternational(telephone);
    return 'https://wa.me/' + n + '?text=' + encodeURIComponent(texte);
  }

  const lienCourriel = (email, objet, texte) => 'mailto:' + encodeURIComponent(email || '').replace(/%40/g, '@') + '?subject=' + encodeURIComponent(objet) + '&body=' + encodeURIComponent(texte.replace(/\n/g, '\r\n'));

  const messages = { pour, bonjour, lienWhatsApp, lienCourriel };

  if (noeud) module.exports = messages;
  else (racine.DF = racine.DF || {}).messages = messages;
})(typeof globalThis !== 'undefined' ? globalThis : this);
