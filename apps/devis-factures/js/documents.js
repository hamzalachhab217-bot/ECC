/*
 * Cycle de vie des documents : créer un devis, le transformer en facture (complète,
 * acompte, situation, solde), faire un avoir, suivre les paiements et les statuts.
 * Que des fonctions pures : elles reçoivent des données et en rendent de nouvelles.
 */
(function (racine) {
  'use strict';

  const noeud = typeof module !== 'undefined' && module.exports;
  const O = noeud ? require('./outils.js') : racine.DF.outils;
  const C = noeud ? require('./calcul.js') : racine.DF.calcul;

  const TYPES = {
    devis: 'Devis',
    facture: 'Facture',
    acompte: 'Facture d\u2019acompte',
    situation: 'Facture de situation',
    solde: 'Facture de solde',
    avoir: 'Avoir'
  };

  const UNITES = ['u', 'm²', 'ml', 'm³', 'h', 'jour', 'forfait', 'ens.', 'kg', 'L', 'mois', 'km'];
  const TAUX_TVA = [20, 10, 5.5, 2.1, 0];
  const MODES_PAIEMENT = ['Virement', 'Chèque', 'Espèces', 'Carte bancaire', 'Prélèvement', 'Autre'];

  const copie = x => JSON.parse(JSON.stringify(x === undefined ? null : x));
  const maintenant = () => new Date().toISOString();

  /* ---------- entreprise et client ---------- */

  const CHAMPS_EMETTEUR = ['nom', 'nomCommercial', 'forme', 'capital', 'adresse', 'codePostal', 'ville', 'pays', 'siret', 'rcs',
    'codeApe', 'tvaIntra', 'telephone', 'email', 'site', 'regimeTva', 'tvaDebits', 'activite', 'iban', 'bic', 'titulaire',
    'assurance', 'mediateur', 'penalites', 'mentionsFacture'];

  /** L'identité de l'entreprise telle qu'elle sera imprimée : elle ne bouge plus une fois la facture émise. */
  function emetteur(entreprise) {
    const e = {};
    for (const c of CHAMPS_EMETTEUR) if (entreprise && entreprise[c] !== undefined) e[c] = copie(entreprise[c]);
    // les délais et moyens de paiement imprimés ne doivent pas bouger non plus
    const { delaiPaiement, delaiParticulier, finDeMois, modes } = (entreprise && entreprise.conditions) || {};
    e.conditions = copie({ delaiPaiement, delaiParticulier, finDeMois, modes });
    return e;
  }

  const CHAMPS_CLIENT = ['type', 'nom', 'contact', 'adresse', 'codePostal', 'ville', 'pays', 'siret', 'tvaIntra', 'email', 'telephone', 'reference'];

  function instantaneClient(client) {
    const c = {};
    if (!client) return null;
    for (const k of CHAMPS_CLIENT) if (client[k]) c[k] = client[k];
    return c;
  }

  function nouvelleEntreprise(champs) {
    return {
      id: O.id(), nom: '', forme: 'micro', capital: '', adresse: '', codePostal: '', ville: '', pays: 'FR',
      siret: '', rcs: '', codeApe: '', tvaIntra: '', telephone: '', email: '', site: '',
      regimeTva: 'franchise', tvaDebits: false, tauxDefaut: 20, activite: 'services', travaux: true,
      iban: '', bic: '', titulaire: '', couleur: '#ff6a13', logo: null,
      assurance: { assureur: '', contrat: '', zone: 'France métropolitaine' },
      mediateur: { nom: '', adresse: '', site: '' },
      penalites: 'bce10',
      conditions: { validiteJours: 30, acompte: 30, delaiPaiement: 30, finDeMois: false, modes: ['Virement', 'Chèque'], devis: '', exclusions: '' },
      dechets: { point: '', adresse: '', type: '', tri: '' },
      numerotation: { devis: 'D', facture: 'F', avoir: 'A', depart: {} },
      creeLe: maintenant(), majLe: maintenant(), ...champs
    };
  }

  function nouveauClient(entrepriseId, champs) {
    return {
      id: O.id(), entrepriseId, type: 'particulier', nom: '', contact: '', adresse: '', codePostal: '', ville: '', pays: 'FR',
      siret: '', tvaIntra: '', email: '', telephone: '', notes: '', creeLe: maintenant(), majLe: maintenant(), ...champs
    };
  }

  /* ---------- lignes ---------- */

  function nouvelleLigne(champs) {
    return { id: O.id(), type: 'ligne', designation: '', description: '', quantite: 1, unite: 'u', prix: null, tva: 20, remise: 0, option: false, ...champs };
  }

  const nouveauTitre = texte => ({ id: O.id(), type: 'titre', designation: texte || '' });

  const copierLignes = lignes => (lignes || []).map(l => ({ ...copie(l), id: O.id() }));

  /**
   * Lignes reprises d'un autre document, d'un modèle ou du catalogue. Un taux resté vide, ou celui d'un
   * document en franchise, ne vaut rien quand on facture la TVA : il devient le taux courant de l'entreprise.
   */
  function lignesPour(lignes, entreprise, modeSource) {
    const courant = entreprise.regimeTva === 'franchise' ? 0 : entreprise.tauxDefaut;
    const vide = t => t === null || t === undefined || (modeSource === 'franchise' && !t);
    return (lignes || []).map(l => (C.estLigne(l) && vide(l.tva) ? { ...l, tva: courant } : l));
  }

  const estVide = l => l.type === 'ligne' && !l.designation && !l.description && !C.aUnPrix(l);

  /* ---------- devis ---------- */

  function modeTvaPour(entreprise) {
    return entreprise.regimeTva === 'franchise' ? 'franchise' : 'normale';
  }

  function nouveauDevis(entreprise, options) {
    const { client = null, date = O.aujourdhui(), ...reste } = options || {};
    const c = entreprise.conditions || {};
    return {
      id: O.id(), entrepriseId: entreprise.id, type: 'devis', numero: '', etat: 'brouillon', date,
      validite: O.ajouterJours(date, c.validiteJours || 30),
      clientId: client ? client.id : '', client: instantaneClient(client),
      chantier: null, objet: '', lignes: [], remise: null, modeTva: modeTvaPour(entreprise),
      acompte: { type: 'pct', valeur: c.acompte === undefined ? 30 : c.acompte },
      retenueTaux: 0,
      travaux: entreprise.travaux !== false,
      horsEtablissement: false,
      conditions: { debut: '', duree: '', paiement: '', exclusions: c.exclusions || '', notes: c.devis || '' },
      dechets: { quantite: '', cout: '', ...(entreprise.dechets || {}) },
      signature: null, creeLe: maintenant(), majLe: maintenant(), ...reste
    };
  }

  function dupliquerDevis(devis, entreprise, options) {
    const { date = O.aujourdhui(), ...reste } = options || {};
    const jours = Math.max(1, O.ecartJours(devis.date, devis.validite)) || 30;
    return {
      ...copie(devis), id: O.id(), numero: '', etat: 'brouillon', date, validite: O.ajouterJours(date, jours),
      lignes: copierLignes(lignesPour(devis.lignes, entreprise, devis.modeTva)), signature: null, emetteur: null, totaux: null, avenantDe: null,
      envoyeLe: null, relanceLe: null, signeLe: null, refuseLe: null, relances: [], modeTva: modeTvaPour(entreprise) === 'franchise' ? 'franchise' : devis.modeTva === 'franchise' ? 'normale' : devis.modeTva,
      creeLe: maintenant(), majLe: maintenant(), ...reste
    };
  }

  /** Travaux en plus : un nouveau devis rattaché au premier. */
  function avenant(devis, entreprise, options) {
    const d = dupliquerDevis(devis, entreprise, options);
    return { ...d, lignes: [], remise: null, objet: devis.objet ? 'Avenant : ' + devis.objet : 'Avenant', avenantDe: { id: devis.id, numero: devis.numero, date: devis.date } };
  }

  /* ---------- suivi d'un devis : ce qui a déjà été facturé ---------- */

  const avoirsDe = (facture, factures) => factures.filter(a => a.type === 'avoir' && a.etat === 'emise' && a.origine && a.origine.id === facture.id);
  const ttcDe = f => (f.totaux ? f.totaux.ttc : C.resume(f).ttc);

  function estAnnulee(facture, factures) {
    if (facture.type === 'avoir' || facture.etat !== 'emise') return false;
    const avoirs = avoirsDe(facture, factures);
    return avoirs.length > 0 && avoirs.reduce((s, a) => s + ttcDe(a), 0) >= ttcDe(facture);
  }

  function parTaux(doc) {
    const m = new Map();
    for (const t of (doc.totaux || C.resume(doc)).parTaux) m.set(t.taux, (m.get(t.taux) || 0) + t.ht);
    return m;
  }

  /**
   * État de facturation d'un devis à partir de toutes les factures.
   * Les brouillons sont signalés à part : ils ne comptent pas encore.
   */
  function suiviDevis(devis, factures) {
    const liees = factures.filter(f => f.devis && f.devis.id === devis.id && f.type !== 'avoir');
    const valides = liees.filter(f => f.etat === 'emise' && !estAnnulee(f, factures)).sort((a, b) => (a.date + a.numero < b.date + b.numero ? -1 : 1));
    const totaux = C.resume(devis);
    const net = f => {
      const av = avoirsDe(f, factures);
      return { ht: C.resume(f).ht - av.reduce((s, a) => s + C.resume(a).ht, 0), ttc: ttcDe(f) - av.reduce((s, a) => s + ttcDe(a), 0) };
    };
    const situations = valides.filter(f => f.avancement).sort((a, b) => (a.situation || 0) - (b.situation || 0));
    const derniere = situations[situations.length - 1] || null;
    const avancement = {};
    if (derniere) for (const l of derniere.lignes) if (C.estLigne(l)) avancement[l.source || l.id] = l.cumul || 0;

    // acomptes : ce qui reste à déduire, taux par taux
    const acomptes = valides.filter(f => f.type === 'acompte').map(f => {
      const reste = parTaux(f);
      for (const a of avoirsDe(f, factures)) for (const [t, ht] of parTaux(a)) reste.set(t, (reste.get(t) || 0) - ht);
      const total = new Map(reste);
      for (const g of valides) {
        for (const d of g.deductions || []) if (d.id === f.id) for (const p of d.parts) reste.set(p.taux, (reste.get(p.taux) || 0) - p.ht);
      }
      return { id: f.id, numero: f.numero, date: f.date, total, reste };
    });

    const factureHt = valides.reduce((s, f) => s + net(f).ht, 0);
    const factureTtc = valides.reduce((s, f) => s + net(f).ttc, 0);
    const complet = valides.some(f => f.type === 'facture' || f.type === 'solde');
    return {
      liees, valides, brouillons: liees.filter(f => f.etat === 'brouillon'), situations, derniere, avancement, acomptes,
      factureHt, factureTtc, resteHt: totaux.ht - factureHt, resteTtc: totaux.ttc - factureTtc, complet,
      commence: valides.length > 0, prochaineSituation: situations.length + 1, totaux
    };
  }

  /* ---------- factures ---------- */

  function echeanceDe(entreprise, date, client) {
    const c = entreprise.conditions || {};
    const jours = c.delaiPaiement === undefined ? 30 : c.delaiPaiement;
    // un particulier a son propre délai, plus court si rien n'est réglé
    if (client && client.type === 'particulier') return O.ajouterJours(date, c.delaiParticulier === undefined ? Math.min(15, jours) : c.delaiParticulier);
    const e = O.ajouterJours(date, jours);
    return c.finDeMois ? O.finDeMois(e) : e;
  }

  function nouvelleFacture(entreprise, options) {
    const { client = null, date = O.aujourdhui(), ...reste } = options || {};
    return {
      id: O.id(), entrepriseId: entreprise.id, type: 'facture', numero: '', etat: 'brouillon', date,
      echeance: echeanceDe(entreprise, date, client), prestation: '',
      clientId: client ? client.id : '', client: instantaneClient(client),
      chantier: null, objet: '', lignes: [], remise: null, modeTva: modeTvaPour(entreprise),
      nature: entreprise.activite === 'vente' ? 'biens' : entreprise.activite === 'mixte' ? 'mixte' : 'services',
      retenue: null, deductions: [], paiements: [], relances: [], conditions: { notes: '' },
      creeLe: maintenant(), majLe: maintenant(), ...reste
    };
  }

  /** Refait la même facture à la date du jour, sans rien de ce qui a été payé ou déduit. */
  function dupliquerFacture(facture, entreprise, options) {
    const f = nouvelleFacture(entreprise, options);
    return {
      ...f, objet: facture.objet || '', chantier: copie(facture.chantier), remise: copie(facture.remise), nature: facture.nature || f.nature,
      modeTva: facture.modeTva === 'autoliquidation' && f.modeTva === 'normale' ? 'autoliquidation' : f.modeTva,
      attestation: facture.attestation || null, lignes: copierLignes(lignesPour(facture.lignes, entreprise, facture.modeTva))
    };
  }

  /** Ce que toutes les factures tirées d'un devis reprennent de lui. */
  function base(devis, entreprise, options) {
    const { date = O.aujourdhui() } = options || {};
    const client = devis.client ? { id: devis.clientId, ...devis.client } : null;
    const f = nouvelleFacture(entreprise, { client, date });
    return {
      ...f, chantier: copie(devis.chantier), objet: devis.objet || '', modeTva: devis.modeTva,
      devis: { id: devis.id, numero: devis.numero, date: devis.date },
      retenue: devis.retenueTaux ? { taux: devis.retenueTaux, liberation: '', libereeLe: '' } : null,
      attestation: devis.attestation || null
    };
  }

  /** Lignes du devis sans les options que le client n'a pas prises. */
  const lignesRetenues = devis => (devis.lignes || []).filter(l => l.type !== 'ligne' || !l.option);

  function factureAcompte(devis, entreprise, montant, options) {
    const totaux = C.resume(devis);
    const f = base(devis, entreprise, options);
    const parts = totaux.parTaux.filter(t => t.ht > 0);
    const intitule = 'Acompte' + (montant.type === 'pct' ? ' de ' + O.nombre(montant.valeur) + ' %' : '')
      + ' sur le devis ' + (devis.numero || '') + (devis.date ? ' du ' + O.dateFr(devis.date) : '');
    let hts;
    if (montant.type === 'pct') hts = parts.map(p => C.pourcent(p.ht, montant.valeur));
    else {
      const demande = Math.round(montant.valeur * 100);
      const ttcs = C.repartir(demande, parts.map(p => p.ht + p.tva));
      hts = ttcs.map((t, i) => {
        const ht = Math.round((t * 100) / (100 + parts[i].taux));
        // demander tout le devis ne doit pas le dépasser d'un centime à cause de l'arrondi
        return demande <= totaux.ttc ? Math.min(ht, parts[i].ht) : ht;
      });
    }
    return {
      ...f, type: 'acompte', retenue: null, echeance: f.date,
      lignes: parts.map((p, i) => nouvelleLigne({
        designation: intitule + (parts.length > 1 ? ' (travaux à ' + O.nombre(p.taux) + ' % de TVA)' : ''),
        quantite: 1, unite: 'forfait', prix: hts[i] / 100, tva: p.taux
      }))
    };
  }

  const deductionDe = (a, parts) => ({ id: a.id, numero: a.numero, date: a.date, parts: parts.filter(p => p.ht) });

  /**
   * Situation d'avancement. avancements : { idLigneDuDevis: pourcentage cumulé }.
   * deduction : 'prorata' (selon l'avancement), 'tout' (en une fois) ou 'rien' (plus tard).
   */
  function factureSituation(devis, entreprise, factures, avancements, options) {
    const { deduction = 'prorata', final = false } = options || {};
    const suivi = suiviDevis(devis, factures);
    const f = base(devis, entreprise, options);
    const lignes = lignesRetenues(devis).map(l => (C.estLigne(l)
      ? { ...copie(l), source: l.id, precedent: suivi.avancement[l.id] || 0, cumul: final ? 100 : Math.max(0, Math.min(100, Number(avancements[l.id]) || 0)) }
      : copie(l)));
    const s = {
      ...f, type: final ? 'solde' : 'situation', avancement: true, situation: suivi.prochaineSituation,
      lignes, remise: copie(devis.remise)
    };
    s.deductions = deductionsPour(s, suivi, final ? 'tout' : deduction);
    return s;
  }

  /** Acomptes à retirer d'une situation ou d'un solde. */
  function deductionsPour(doc, suivi, mode) {
    if (mode === 'rien') return [];
    const c = C.calculer({ ...doc, deductions: [] });
    const cumul = new Map();
    const marche = new Map();
    for (const l of c.comptees) {
      cumul.set(l.taux, (cumul.get(l.taux) || 0) + (doc.avancement ? l.cumul : l.net));
      marche.set(l.taux, (marche.get(l.taux) || 0) + l.marche);
    }
    return suivi.acomptes.map(a => deductionDe(a, [...a.reste].map(([taux, reste]) => {
      if (mode === 'tout' || !doc.avancement) return { taux, ht: reste };
      const du = C.prorata(a.total.get(taux) || 0, cumul.get(taux) || 0, marche.get(taux) || 0) - ((a.total.get(taux) || 0) - reste);
      return { taux, ht: Math.max(0, Math.min(du, reste)) };
    }))).filter(d => d.parts.length);
  }

  /** Facture complète, ou solde si un acompte ou des situations ont déjà été facturés. */
  function factureSolde(devis, entreprise, factures, options) {
    const suivi = suiviDevis(devis, factures);
    if (suivi.situations.length) return factureSituation(devis, entreprise, factures, {}, { ...options, final: true });
    const f = base(devis, entreprise, options);
    const s = {
      ...f, type: suivi.acomptes.length ? 'solde' : 'facture', remise: copie(devis.remise),
      lignes: lignesRetenues(devis).map(l => ({ ...copie(l), source: l.id }))
    };
    s.deductions = deductionsPour(s, suivi, 'tout');
    return s;
  }

  /**
   * Avant d'émettre une facture tirée d'un devis : vérifie que rien n'a été facturé entre-temps.
   * Rend une phrase à montrer, ou une chaîne vide si tout va bien.
   */
  function depassee(facture, devis, factures) {
    if (!devis || facture.type === 'avoir' || !facture.devis) return '';
    const suivi = suiviDevis(devis, factures.filter(f => f.id !== facture.id));
    const refaire = ' Supprime ce brouillon et refais-le depuis le devis.';
    if (suivi.complet) return 'Ce devis est déjà entièrement facturé.' + refaire;
    if (facture.type === 'acompte' && C.resume(facture).ht > suivi.resteHt) return 'Cet acompte dépasse ce qui reste à facturer sur le devis : ' + O.euros(Math.max(0, suivi.resteTtc)) + '.';
    if (facture.avancement && suivi.prochaineSituation !== facture.situation) return 'Une autre situation a été émise depuis.' + refaire;
    if (!facture.avancement && facture.type !== 'acompte' && suivi.situations.length) return 'Une situation a été émise depuis.' + refaire;
    if (facture.type === 'solde' || facture.type === 'facture' || facture.avancement) {
      const reste = new Map(suivi.acomptes.map(a => [a.id, a.reste]));
      const deduits = new Set((facture.deductions || []).map(d => d.id));
      for (const d of facture.deductions || []) {
        const r = reste.get(d.id);
        if (!r || d.parts.some(p => p.ht > (r.get(p.taux) || 0))) return 'Un acompte a changé depuis.' + refaire;
      }
      const oubli = suivi.acomptes.some(a => !deduits.has(a.id) && [...a.reste.values()].some(v => v > 0));
      if (oubli && (facture.type === 'solde' || facture.type === 'facture')) return 'Un acompte a été facturé depuis et n\u2019est pas déduit.' + refaire;
    }
    return '';
  }

  /** Ce qu'un avoir peut encore annuler sur une facture, en centimes TTC. */
  const resteAvoirable = (facture, factures) => ttcDe(facture) - avoirsDe(facture, factures).reduce((s, a) => s + ttcDe(a), 0);

  /** Avoir du montant total : une ligne par taux de TVA, au centime près. */
  function avoirTotal(facture, entreprise, options) {
    const { date = O.aujourdhui(), factures = [] } = options || {};
    const deja = new Map();
    for (const a of avoirsDe(facture, factures)) for (const [t, ht] of parTaux(a)) deja.set(t, (deja.get(t) || 0) + ht);
    const parts = C.resume(facture).parTaux.map(t => ({ taux: t.taux, ht: t.ht - (deja.get(t.taux) || 0) })).filter(p => p.ht);
    const texte = 'Annulation de la facture ' + facture.numero + ' du ' + O.dateFr(facture.date);
    return avoirBase(facture, entreprise, date, parts.map(p => nouvelleLigne({
      designation: texte + (parts.length > 1 ? ' (TVA ' + O.nombre(p.taux) + ' %)' : ''),
      quantite: 1, unite: 'forfait', prix: p.ht / 100, tva: p.taux
    })));
  }

  function avoirPartiel(facture, entreprise, options) {
    const { date = O.aujourdhui() } = options || {};
    return avoirBase(facture, entreprise, date, [nouvelleLigne({ designation: '', tva: C.resume(facture).parTaux[0]?.taux || 0, unite: 'forfait' })]);
  }

  function avoirBase(facture, entreprise, date, lignes) {
    const f = nouvelleFacture(entreprise, { date });
    return {
      ...f, type: 'avoir', echeance: '', clientId: facture.clientId, client: copie(facture.client), chantier: copie(facture.chantier),
      objet: facture.objet || '', modeTva: facture.modeTva, nature: facture.nature, lignes,
      devis: copie(facture.devis) || null,
      origine: { id: facture.id, numero: facture.numero, date: facture.date }
    };
  }

  /** Fige un document au moment où il reçoit son numéro : identité de l'entreprise et montants ne bougent plus. */
  const figer = (doc, entreprise) => ({ ...doc, emetteur: emetteur(entreprise), totaux: C.resume(doc) });

  /** Un brouillon ouvert puis quitté sans rien écrire : inutile de le garder. */
  const estSansRien = doc => doc.etat === 'brouillon' && !doc.numero && !doc.objet && !doc.client && !doc.devis && !doc.origine && !doc.avenantDe
    && !(doc.lignes || []).some(l => l.designation || l.description || C.aUnPrix(l));

  /* ---------- argent ---------- */

  function solde(facture, factures, aujourdhui) {
    const jour = aujourdhui || O.aujourdhui();
    const t = facture.totaux || C.resume(facture);
    const paye = (facture.paiements || []).reduce((s, p) => s + p.montant, 0);
    const avoirs = avoirsDe(facture, factures || []).reduce((s, a) => s + ttcDe(a), 0);
    const r = facture.retenue;
    const retenue = t.retenue || 0;
    const exigible = !!retenue && !!(r && (r.libereeLe || (r.liberation && r.liberation <= jour)));
    const total = t.ttc - avoirs - paye;
    const bloquee = exigible ? 0 : Math.max(0, Math.min(retenue, total));
    return {
      ttc: t.ttc, net: t.ttc - retenue, retenue, paye, avoirs, total,
      reste: Math.max(0, total - bloquee), retenueBloquee: bloquee, retenueExigible: exigible && total > 0,
      tropPercu: total < 0 ? -total : 0
    };
  }

  /* ---------- statuts ---------- */

  function statutDevis(devis, suivi, aujourdhui) {
    const jour = aujourdhui || O.aujourdhui();
    switch (devis.etat) {
      case 'brouillon': return { code: 'brouillon', texte: 'Brouillon', ton: 'neutre' };
      case 'refuse': return { code: 'refuse', texte: 'Refusé', ton: 'gris' };
      case 'signe':
        if (suivi && suivi.complet) return { code: 'facture', texte: 'Facturé', ton: 'vert' };
        if (suivi && suivi.commence) return { code: 'encours', texte: 'En cours', ton: 'vert' };
        return { code: 'signe', texte: 'Signé', ton: 'vert' };
      default:
        if (devis.validite && devis.validite < jour) return { code: 'expire', texte: 'Expiré', ton: 'gris' };
        if (devis.etat === 'valide') return { code: 'valide', texte: 'À envoyer', ton: 'neutre' };
        return { code: 'envoye', texte: 'Envoyé', ton: 'jaune' };
    }
  }

  function statutFacture(facture, factures, aujourdhui) {
    const jour = aujourdhui || O.aujourdhui();
    if (facture.etat !== 'emise') return { code: 'brouillon', texte: 'Brouillon', ton: 'neutre' };
    if (facture.type === 'avoir') return { code: 'avoir', texte: 'Avoir', ton: 'gris' };
    if (estAnnulee(facture, factures)) {
      const s = solde(facture, factures, jour);
      return s.tropPercu ? { code: 'rembourser', texte: 'À rembourser', ton: 'rouge' } : { code: 'annulee', texte: 'Annulée', ton: 'gris' };
    }
    const s = solde(facture, factures, jour);
    if (s.tropPercu) return { code: 'rembourser', texte: 'À rembourser', ton: 'rouge' };
    if (s.reste <= 0) return { code: 'payee', texte: 'Payée', ton: 'vert' };
    if (s.retenueExigible && s.reste <= s.retenue) return { code: 'retenue', texte: 'Retenue à réclamer', ton: 'rouge' };
    if (facture.echeance && facture.echeance < jour) return { code: 'retard', texte: 'En retard', ton: 'rouge' };
    if (s.paye > 0) return { code: 'partielle', texte: 'Payée en partie', ton: 'jaune' };
    return { code: 'attente', texte: 'À encaisser', ton: 'jaune' };
  }

  /* ---------- à faire et chiffres de l'accueil ---------- */

  function aFaire(devis, factures, aujourdhui) {
    const jour = aujourdhui || O.aujourdhui();
    const taches = [];
    for (const f of factures) {
      const s = statutFacture(f, factures, jour);
      const nom = (f.client && f.client.nom) || 'Client à préciser';
      if (s.code === 'retard') {
        const j = O.ecartJours(f.echeance, jour);
        taches.push({ genre: 'relance', poids: 1000 + j, doc: f, montant: solde(f, factures, jour).reste, titre: 'Relancer ' + nom, detail: 'Facture ' + f.numero + ', en retard de ' + O.pluriel(j, 'jour') });
      } else if (s.code === 'retenue') {
        taches.push({ genre: 'retenue', poids: 900, doc: f, montant: solde(f, factures, jour).reste, titre: 'Réclamer la retenue à ' + nom, detail: 'Facture ' + f.numero + ', libérable depuis le ' + O.dateFr(f.retenue.libereeLe || f.retenue.liberation) });
      } else if (s.code === 'rembourser') {
        taches.push({ genre: 'rembourser', poids: 850, doc: f, montant: solde(f, factures, jour).tropPercu, titre: 'Rembourser ' + nom, detail: 'Trop-perçu sur la facture ' + f.numero });
      } else if ((s.code === 'attente' || s.code === 'avoir') && !f.envoyeLe) {
        taches.push({ genre: 'envoyer', poids: 700, doc: f, montant: ttcDe(f), titre: 'Envoyer ' + (f.type === 'avoir' ? 'l\u2019avoir' : 'la facture') + ' à ' + nom, detail: f.numero + ' du ' + O.dateFr(f.date) });
      } else if (s.code === 'brouillon') {
        taches.push({ genre: 'brouillon', poids: 300, doc: f, montant: ttcDe(f), titre: 'Finir ' + (f.type === 'avoir' ? 'l\u2019avoir' : 'la facture') + (f.client && f.client.nom ? ' de ' + nom : f.type === 'avoir' ? ' commencé' : ' commencée'), detail: 'Brouillon du ' + O.dateFr(f.date) });
      }
    }
    for (const d of devis) {
      const suivi = suiviDevis(d, factures);
      const s = statutDevis(d, suivi, jour);
      const nom = (d.client && d.client.nom) || 'Client à préciser';
      if (s.code === 'signe') {
        taches.push({ genre: 'facturer', poids: 800, doc: d, montant: suivi.resteTtc, titre: 'Facturer ' + nom, detail: 'Devis ' + d.numero + ' signé' + (d.signeLe ? ' le ' + O.dateFr(d.signeLe) : '') });
      } else if (s.code === 'valide') {
        taches.push({ genre: 'envoyer', poids: 650, doc: d, montant: suivi.totaux.ttc, titre: 'Envoyer le devis à ' + nom, detail: d.numero + ' du ' + O.dateFr(d.date) });
      } else if (s.code === 'envoye') {
        const envoye = d.envoyeLe || d.date;
        const age = O.ecartJours(d.relanceLe || envoye, jour);
        if (age >= 7) taches.push({ genre: 'relanceDevis', poids: 500 + age, doc: d, montant: suivi.totaux.ttc, titre: 'Demander une réponse à ' + nom, detail: 'Devis ' + d.numero + ' envoyé il y a ' + O.pluriel(O.ecartJours(envoye, jour), 'jour') });
      } else if (s.code === 'brouillon') {
        taches.push({ genre: 'brouillon', poids: 200, doc: d, montant: suivi.totaux.ttc, titre: 'Finir le devis ' + (d.client && d.client.nom ? 'de ' + nom : 'commencé'), detail: 'Brouillon du ' + O.dateFr(d.date) });
      }
    }
    return taches.sort((a, b) => b.poids - a.poids);
  }

  /** Les encaissements, un par ligne : ils servent au livre des recettes et au graphique. */
  function encaissements(factures) {
    return factures.filter(f => f.etat === 'emise').flatMap(f => (f.paiements || []).map(p => ({
      date: p.date, montant: p.montant, mode: p.mode, facture: f, client: (f.client && f.client.nom) || '', nature: f.nature || 'services', note: p.note || ''
    }))).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.facture.numero < b.facture.numero ? -1 : 1));
  }

  function chiffres(devis, factures, aujourdhui) {
    const jour = aujourdhui || O.aujourdhui();
    const emises = factures.filter(f => f.etat === 'emise');
    const r = { aEncaisser: 0, enRetard: 0, nbAEncaisser: 0, nbRetard: 0, devisAttente: 0, nbDevisAttente: 0, retenues: 0, mois: [] };
    for (const f of emises) {
      if (f.type === 'avoir') continue;
      const s = solde(f, factures, jour);
      r.retenues += s.retenueBloquee;
      if (s.reste > 0) {
        r.aEncaisser += s.reste;
        r.nbAEncaisser += 1;
        if (f.echeance && f.echeance < jour) { r.enRetard += s.reste; r.nbRetard += 1; }
      }
    }
    for (const d of devis) {
      if (['envoye', 'valide'].includes(statutDevis(d, null, jour).code)) { r.devisAttente += (d.totaux || C.resume(d)).ttc; r.nbDevisAttente += 1; }
    }
    const recus = encaissements(factures);
    for (let i = 11; i >= 0; i--) {
      const cle = O.ajouterMois(jour.slice(0, 7) + '-01', -i).slice(0, 7);
      const facture = emises.filter(f => f.date.slice(0, 7) === cle).reduce((s, f) => s + (f.type === 'avoir' ? -1 : 1) * ttcDe(f), 0);
      r.mois.push({ mois: cle, facture, encaisse: recus.filter(p => p.date.slice(0, 7) === cle).reduce((s, p) => s + p.montant, 0) });
    }
    const an = jour.slice(0, 4);
    r.encaisseAnnee = recus.filter(p => p.date.slice(0, 4) === an).reduce((s, p) => s + p.montant, 0);
    r.factureAnnee = emises.filter(f => f.date.slice(0, 4) === an).reduce((s, f) => s + (f.type === 'avoir' ? -1 : 1) * C.resume(f).ht, 0);
    return r;
  }

  const documents = {
    TYPES, UNITES, TAUX_TVA, MODES_PAIEMENT, copie, maintenant, emetteur, instantaneClient, nouvelleEntreprise, nouveauClient,
    nouvelleLigne, nouveauTitre, copierLignes, lignesPour, estVide, modeTvaPour, nouveauDevis, dupliquerDevis, avenant, avoirsDe, estAnnulee,
    suiviDevis, echeanceDe, nouvelleFacture, dupliquerFacture, factureAcompte, factureSituation, factureSolde, deductionsPour, depassee, resteAvoirable, avoirTotal, avoirPartiel, figer, estSansRien,
    solde, statutDevis, statutFacture, aFaire, encaissements, chiffres
  };

  if (noeud) module.exports = documents;
  else (racine.DF = racine.DF || {}).documents = documents;
})(typeof globalThis !== 'undefined' ? globalThis : this);
