/*
 * Mentions légales à imprimer et contrôles avant validation.
 *
 * Règles relevées fin 2026 (voir LISEZMOI.md pour les sources) :
 *   - franchise de TVA : nouvelle référence au CIBS à partir du 1er janvier 2027 ;
 *   - professionnels : pénalités, indemnité de 40 € et escompte sur chaque facture ;
 *   - devis de travaux : gestion des déchets ; devis signé hors établissement avec un
 *     particulier : rétractation de 14 jours et aucun paiement avant 7 jours.
 */
(function (racine) {
  'use strict';

  const noeud = typeof module !== 'undefined' && module.exports;
  const O = noeud ? require('./outils.js') : racine.DF.outils;
  const C = noeud ? require('./calcul.js') : racine.DF.calcul;

  const FORMES = {
    micro: { nom: 'Micro-entreprise', ei: true },
    ei: { nom: 'Entreprise individuelle', ei: true },
    eurl: { nom: 'EURL', capital: true },
    sarl: { nom: 'SARL', capital: true },
    sasu: { nom: 'SASU', capital: true },
    sas: { nom: 'SAS', capital: true },
    sa: { nom: 'SA', capital: true },
    association: { nom: 'Association' },
    autre: { nom: '' }
  };

  const NATURES = { services: 'Prestation de services', biens: 'Livraison de biens', mixte: 'Livraison de biens et prestation de services' };

  function franchise(date) {
    return (date || '') >= '2027-01-01' ? 'TVA non applicable, art. L. 233-3 du CIBS' : 'TVA non applicable, art. 293 B du CGI';
  }

  function autoliquidation(date) {
    return (date || '') >= '2027-01-01'
      ? 'Autoliquidation : la TVA est due par le client (sous-traitance de travaux immobiliers)'
      : 'Autoliquidation : la TVA est due par le client, art. 283-2 nonies du CGI (sous-traitance de travaux immobiliers)';
  }

  function mentionTva(doc) {
    if (doc.modeTva === 'franchise') return franchise(doc.date);
    if (doc.modeTva === 'autoliquidation') return autoliquidation(doc.date);
    return '';
  }

  /** Nom à imprimer : un entrepreneur individuel porte « EI » à côté de son nom. */
  function nomLegal(e) {
    if (!e || !e.nom) return '';
    const forme = FORMES[e.forme] || FORMES.autre;
    return forme.ei && !/(^|\s)(EI|entrepreneur individuel)(\s|$)/i.test(e.nom) ? e.nom + ' EI' : e.nom;
  }

  /** Ligne d'identité en bas de page. */
  function identite(e) {
    const forme = FORMES[e.forme] || FORMES.autre;
    const morceaux = [];
    if (e.nomCommercial && e.nomCommercial !== e.nom) morceaux.push(e.nomCommercial);
    morceaux.push(nomLegal(e) + (forme.nom ? ', ' + forme.nom.toLowerCase().replace(/^(eurl|sarl|sasu|sas|sa)$/, m => m.toUpperCase()) : '') + (forme.capital && e.capital ? ' au capital de ' + e.capital + (/€|eur/i.test(e.capital) ? '' : ' €') : ''));
    morceaux.push(O.adresseLignes(e).join(', '));
    morceaux.push(e.siret ? (O.chiffres(e.siret).length === 9 ? 'SIREN ' : 'SIRET ') + O.formatSiret(e.siret) : 'SIRET en cours d\u2019attribution');
    if (e.rcs) morceaux.push(e.rcs);
    if (e.codeApe) morceaux.push('APE ' + e.codeApe);
    if (e.tvaIntra) morceaux.push('TVA ' + O.formatTva(e.tvaIntra));
    return morceaux.filter(Boolean);
  }

  const PENALITES = {
    bce10: 'au taux d\u2019intérêt de la Banque centrale européenne majoré de 10 points',
    legal3: 'à trois fois le taux d\u2019intérêt légal'
  };

  function texteTauxPenalites(p) {
    if (PENALITES[p]) return PENALITES[p];
    const n = O.lireNombre(p);
    return n ? 'au taux annuel de ' + O.nombre(n) + ' %' : PENALITES.bce10;
  }

  const estPro = client => !!client && client.type !== 'particulier';

  function assurance(e) {
    const a = e.assurance || {};
    if (!a.assureur) return '';
    return 'Assurance professionnelle : ' + a.assureur + (a.contrat ? ', contrat n° ' + a.contrat : '') + (a.zone ? ', couverture : ' + a.zone : '') + '.';
  }

  function mediateur(e) {
    const m = e.mediateur || {};
    if (!m.nom) return '';
    return 'Médiateur de la consommation : ' + [m.nom, m.adresse, m.site].filter(Boolean).join(', ') + '.';
  }

  /** Attestation de TVA réduite, à certifier par le client. Texte de travail, modifiable. */
  function attestationReduite(taux) {
    const energie = taux.includes(5.5);
    return 'TVA à taux réduit : le client certifie que les travaux portent sur un logement achevé depuis plus de deux ans, '
      + 'qu\u2019ils ne créent pas un immeuble neuf et n\u2019augmentent pas la surface de plancher de plus de 10 %'
      + (energie ? ', et que ceux facturés à 5,5 % sont des travaux d\u2019amélioration énergétique ou leurs travaux indissociables' : '')
      + '. Il garde ce document jusqu\u2019au 31 décembre de la cinquième année après les travaux. Si cette déclaration est inexacte par son fait, il doit payer le complément de TVA.';
  }

  /** Taux réduits qui comptent dans le total (les options non prises sont ignorées). */
  function tauxReduits(doc) {
    if (doc.modeTva && doc.modeTva !== 'normale') return [];
    const t = new Set();
    for (const l of doc.lignes || []) if (C.estLigne(l) && !l.option && (Number(l.tva) === 10 || Number(l.tva) === 5.5)) t.add(Number(l.tva));
    return [...t].sort((a, b) => a - b);
  }

  function paiementDevis(doc, e) {
    if (doc.conditions && doc.conditions.paiement) return doc.conditions.paiement;
    const c = e.conditions || {};
    const total = C.calculer(doc);
    const parts = [];
    if (total.acompte > 0 && doc.acompte) {
      parts.push((doc.acompte.type === 'pct' ? 'Acompte de ' + O.nombre(doc.acompte.valeur) + ' %, soit ' : 'Acompte de ') + O.euros(total.acompte) + ' à la commande');
    }
    if (doc.travaux !== false) parts.push(parts.length ? 'factures selon l\u2019avancement, solde à la réception des travaux' : 'Factures selon l\u2019avancement, solde à la réception des travaux');
    else parts.push(parts.length ? 'solde à la fin de la prestation' : 'Paiement à la fin de la prestation');
    let t = parts.join(', ') + '.';
    if (estPro(doc.client) && c.delaiPaiement) t += ' Factures payables à ' + O.nombre(c.delaiPaiement) + ' jours' + (c.finDeMois ? ' fin de mois' : '') + '.';
    if (c.modes && c.modes.length) t += ' Moyens de paiement : ' + c.modes.join(', ').toLowerCase() + '.';
    return t;
  }

  function dechets(doc) {
    const d = doc.dechets || {};
    const m = [];
    if (d.quantite) m.push('quantité estimée : ' + d.quantite);
    if (d.tri) m.push('tri et enlèvement : ' + d.tri);
    const point = [d.point, d.adresse, d.type].filter(Boolean).join(', ');
    if (point) m.push('point de collecte : ' + point);
    if (d.cout) m.push('coût estimé : ' + d.cout);
    if (!m.length) return '';
    const t = m.join(' ; ') + '.';
    return t[0].toUpperCase() + t.slice(1);
  }

  /** Conditions imprimées au bas d'un devis : liste de { titre, texte }. */
  function pourDevis(doc, e) {
    const c = doc.conditions || {};
    const r = [];
    const ajouter = (titre, texte) => { if (texte && String(texte).trim()) r.push({ titre, texte: String(texte).trim() }); };
    ajouter('Paiement', paiementDevis(doc, e));
    if (doc.retenueTaux) ajouter('Retenue de garantie', O.nombre(doc.retenueTaux) + ' % du montant de chaque facture de travaux, libérée un an après la réception (loi n° 71-584 du 16 juillet 1971).');
    ajouter('Délais', [c.debut && 'Début : ' + c.debut, c.duree && 'Durée : ' + c.duree].filter(Boolean).join('. ') + (c.debut || c.duree ? '.' : ''));
    ajouter('Non compris et hypothèses', c.exclusions);
    ajouter('Déchets du chantier', doc.travaux !== false ? dechets(doc) : '');
    const reduits = tauxReduits(doc);
    if (reduits.length) ajouter('Attestation du client', doc.attestation || attestationReduite(reduits));
    ajouter('Assurance', assurance(e).replace(/^Assurance professionnelle : /, ''));
    if (!estPro(doc.client)) {
      if (doc.horsEtablissement) {
        ajouter('Droit de rétractation', 'Contrat signé hors établissement : le client peut se rétracter sans motif pendant 14 jours à compter de la signature, avec le formulaire joint ou tout autre écrit clair. Aucun paiement ne peut être demandé avant 7 jours.');
      }
      ajouter('Médiation', mediateur(e).replace(/^Médiateur de la consommation : /, ''));
    }
    ajouter('À noter', c.notes);
    return r;
  }

  /** Conditions imprimées au bas d'une facture ou d'un avoir. */
  function pourFacture(doc, e) {
    const r = [];
    const ajouter = (titre, texte) => { if (texte && String(texte).trim()) r.push({ titre, texte: String(texte).trim() }); };
    const avoir = doc.type === 'avoir';
    if (!avoir && estPro(doc.client)) {
      ajouter('Retard de paiement', 'Pénalités ' + texteTauxPenalites(e.penalites) + ', dues dès le lendemain de l\u2019échéance, et indemnité forfaitaire de 40 € pour frais de recouvrement (art. L441-10 et D441-5 du code de commerce).');
      ajouter('Escompte', 'Néant pour paiement anticipé.');
    }
    if (doc.retenue && !avoir) {
      const c = C.calculer(doc);
      ajouter('Retenue de garantie', O.euros(c.retenue) + ' retenus par le client, à payer un an après la réception des travaux' + (doc.retenue.liberation ? ', le ' + O.dateFr(doc.retenue.liberation) : '') + ' (loi n° 71-584 du 16 juillet 1971).');
    }
    if (e.regimeTva === 'reel' && e.tvaDebits && doc.modeTva === 'normale') ajouter('TVA', 'Option pour le paiement de la taxe d\u2019après les débits.');
    const reduits = tauxReduits(doc);
    if (reduits.length && !avoir && doc.type !== 'acompte' && doc.attestation) ajouter('Attestation du client', doc.attestation);
    ajouter('Assurance', assurance(e).replace(/^Assurance professionnelle : /, ''));
    if (!estPro(doc.client) && !avoir) ajouter('Médiation', mediateur(e).replace(/^Médiateur de la consommation : /, ''));
    ajouter('À noter', (doc.conditions && doc.conditions.notes) || '');
    ajouter('Informations', e.mentionsFacture);
    return r;
  }

  /* ---------- contrôles avant validation ---------- */

  /**
   * Rend la liste de ce qui manque. bloque : le document ne peut pas être validé ;
   * sinon c'est un conseil, avec la raison en clair.
   */
  function controler(doc, e, options) {
    const { aujourdhui = O.aujourdhui(), dateMin = '' } = options || {};
    const r = [];
    const bloque = (champ, texte) => r.push({ bloque: true, champ, texte });
    const conseil = (champ, texte) => r.push({ bloque: false, champ, texte });
    const facture = doc.type !== 'devis';
    const client = doc.client;
    const c = C.calculer(doc);

    if (!e.nom || !e.adresse || !e.ville) bloque('entreprise', 'Complète le nom et l\u2019adresse de ton entreprise.');
    if (!client || !client.nom) bloque('client', 'Choisis le client.');
    else if (!client.adresse || !client.ville) (facture ? bloque : conseil)('client', 'L\u2019adresse du client manque' + (facture ? ' : elle est obligatoire sur une facture.' : '.'));
    if (!c.comptees.length && !(doc.deductions || []).length) bloque('lignes', 'Ajoute au moins une ligne.');
    if (c.sansPrix) bloque('lignes', O.pluriel(c.sansPrix, 'ligne') + ' sans prix. Mets 0 si c\u2019est offert.');
    const sansNom = (doc.lignes || []).filter(l => C.estLigne(l) && !String(l.designation || '').trim()).length;
    if (sansNom) bloque('lignes', O.pluriel(sansNom, 'ligne') + ' sans désignation.');
    if (!O.dateValide(doc.date)) bloque('date', 'La date n\u2019est pas valable.');
    if (doc.type === 'situation' && c.comptees.length && c.comptees.every(l => !l.net)) bloque('lignes', 'Rien de nouveau à facturer : augmente l\u2019avancement d\u2019au moins une ligne.');
    else if (c.comptees.length && !c.sansPrix && !c.ttc && !(doc.deductions || []).length) conseil('lignes', 'Le total est de 0 €. Vérifie les prix.');
    if (doc.type !== 'avoir') {
      if (e.regimeTva === 'franchise' && doc.modeTva === 'normale') conseil('', 'Ce document porte de la TVA, alors que ton entreprise est en franchise. Vérifie avant de continuer.');
      else if (e.regimeTva === 'reel' && doc.modeTva === 'franchise') conseil('tva', 'Ce document est sans TVA, alors que ton entreprise la facture maintenant.');
      else if (doc.modeTva === 'normale' && c.comptees.some(l => !l.taux && l.net)) conseil('lignes', 'Une ligne au moins est à 0 % de TVA. Vérifie que c\u2019est voulu.');
    }

    if (facture) {
      if (c.ttc < 0) bloque('lignes', 'Le total est négatif : fais plutôt un avoir.');
      if (doc.date > aujourdhui) bloque('date', 'Une facture ne peut pas être datée dans le futur.');
      if (dateMin && doc.date < dateMin) bloque('date', 'La dernière facture émise est du ' + O.dateFr(dateMin) + ' : celle-ci ne peut pas être plus ancienne.');
      if (!e.siret) conseil('entreprise', 'Ton SIRET n\u2019est pas rempli : la facture portera « SIRET en cours d\u2019attribution ».');
      if (e.regimeTva === 'reel' && !e.tvaIntra) conseil('entreprise', 'Ton numéro de TVA manque : il est obligatoire si tu factures la TVA.');
      if (estPro(client) && !O.siren(client.siret)) conseil('client', 'Le SIREN du client manque : c\u2019est une mention obligatoire entre professionnels.');
      if (doc.modeTva === 'autoliquidation' && client && !client.tvaIntra) conseil('client', 'Avec l\u2019autoliquidation, le numéro de TVA du client doit figurer sur la facture.');
      if (doc.modeTva === 'autoliquidation' && client && client.type === 'particulier') bloque('client', 'L\u2019autoliquidation ne vaut qu\u2019entre professionnels.');
      if (doc.type !== 'avoir' && doc.echeance && doc.echeance < doc.date) bloque('echeance', 'L\u2019échéance est avant la date de la facture.');
      if (estPro(client) && client.type === 'pro' && doc.echeance && O.ecartJours(doc.date, doc.echeance) > 76) conseil('echeance', 'Entre professionnels, le délai ne dépasse pas 60 jours, ou 45 jours fin de mois.');
      if (doc.retenue && doc.retenue.taux > 5) bloque('retenue', 'La retenue de garantie ne peut pas dépasser 5 %.');
      if (!e.iban && doc.type !== 'avoir') conseil('entreprise', 'Ton IBAN n\u2019est pas rempli : le client ne saura pas où virer.');
    } else {
      if (doc.validite && doc.validite < doc.date) bloque('validite', 'La date de validité est avant la date du devis.');
      if (doc.travaux !== false && !dechets(doc)) conseil('dechets', 'Devis de travaux : la gestion des déchets est obligatoire (quantité, tri, point de collecte, coût).');
      if (!((e.assurance || {}).assureur)) conseil('entreprise', 'Ton assurance professionnelle n\u2019est pas remplie : pour un artisan, elle doit figurer sur le devis.');
      if (!estPro(client) && client && !((e.mediateur || {}).nom)) conseil('entreprise', 'Client particulier : le nom de ton médiateur de la consommation est attendu.');
      if (doc.horsEtablissement && c.acompte > 0) conseil('acompte', 'Signé chez le client : n\u2019encaisse rien avant 7 jours.');
    }
    if (tauxReduits(doc).length && !facture) conseil('tva', 'TVA réduite : le client doit certifier que les conditions sont remplies. Le texte est ajouté au devis, relis-le.');
    return r;
  }

  const mentions = {
    FORMES, NATURES, franchise, autoliquidation, mentionTva, nomLegal, identite, texteTauxPenalites, estPro, assurance, mediateur,
    attestationReduite, tauxReduits, paiementDevis, dechets, pourDevis, pourFacture, controler
  };

  if (noeud) module.exports = mentions;
  else (racine.DF = racine.DF || {}).mentions = mentions;
})(typeof globalThis !== 'undefined' ? globalThis : this);
