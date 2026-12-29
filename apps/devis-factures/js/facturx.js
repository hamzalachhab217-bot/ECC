/*
 * Fichier XML Factur-X (profil EN 16931) à joindre au PDF d'une facture.
 * L'ordre des éléments est imposé par la norme CII : ne pas le changer.
 */
(function (racine) {
  'use strict';

  const noeud = typeof module !== 'undefined' && module.exports;
  const O = noeud ? require('./outils.js') : racine.DF.outils;
  const C = noeud ? require('./calcul.js') : racine.DF.calcul;
  const D = noeud ? require('./documents.js') : racine.DF.documents;
  const L = noeud ? require('./mentions.js') : racine.DF.mentions;

  const PROFIL = 'urn:cen.eu:en16931:2017';
  const TYPES = { facture: '380', situation: '380', solde: '380', acompte: '386', avoir: '381' };
  const UNITES = { 'm²': 'MTK', ml: 'MTR', m: 'MTR', 'm³': 'MTQ', h: 'HUR', jour: 'DAY', mois: 'MON', kg: 'KGM', L: 'LTR', km: 'KMT', t: 'TNE' };

  /* eslint-disable-next-line no-control-regex */
  const INTERDITS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;
  const echapper = t => String(t === null || t === undefined ? '' : t).replace(INTERDITS, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  /** Construit un élément ; un contenu vide ne produit rien. */
  function x(nom, contenu, attributs) {
    const dedans = Array.isArray(contenu) ? contenu.filter(Boolean).join('') : contenu === null || contenu === undefined || contenu === '' ? '' : echapper(contenu);
    if (!dedans) return '';
    const a = Object.entries(attributs || {}).map(([k, v]) => ' ' + k + '="' + echapper(v) + '"').join('');
    return '<' + nom + a + '>' + dedans + '</' + nom + '>';
  }

  const montant = centimes => (centimes / 100).toFixed(2);
  const decimal = (n, max) => {
    let t = Number(n || 0).toFixed(max);
    while (t.includes('.') && t.endsWith('0') && t.split('.')[1].length > 2) t = t.slice(0, -1);
    return t;
  };
  const jour = iso => iso.replace(/-/g, '');
  const dateUdt = (nom, iso) => (O.dateValide(iso) ? '<' + nom + '><udt:DateTimeString format="102">' + jour(iso) + '</udt:DateTimeString></' + nom + '>' : '');
  const indicateur = v => '<ram:ChargeIndicator><udt:Indicator>' + v + '</udt:Indicator></ram:ChargeIndicator>';

  /** Ce qui manque pour produire un Factur-X valable ; liste vide si tout va bien. */
  function manques(doc, e) {
    const m = [];
    if (!O.siren(e.siret)) m.push('ton SIRET');
    if (!e.nom || !e.adresse || !e.codePostal || !e.ville) m.push('ton adresse complète');
    if (doc.modeTva === 'normale' && !e.tvaIntra) m.push('ton numéro de TVA');
    const c = doc.client || {};
    if (!c.nom || !c.adresse || !c.codePostal || !c.ville) m.push('l\u2019adresse complète du client');
    if (doc.modeTva === 'autoliquidation' && !c.tvaIntra && !O.siren(c.siret)) m.push('le numéro de TVA ou le SIREN du client');
    return m;
  }

  function categorie(doc, taux) {
    if (doc.modeTva === 'franchise') return 'E';
    if (doc.modeTva === 'autoliquidation') return 'AE';
    return taux > 0 ? 'S' : 'Z';
  }

  function adresse(a) {
    const l = String(a.adresse || '').split('\n').map(t => t.trim()).filter(Boolean);
    return x('ram:PostalTradeAddress', [
      x('ram:PostcodeCode', a.codePostal), x('ram:LineOne', l[0]), x('ram:LineTwo', l[1]), x('ram:LineThree', l.slice(2).join(', ')),
      x('ram:CityName', a.ville), x('ram:CountryID', /^[A-Z]{2}$/.test(a.pays || '') ? a.pays : 'FR')
    ]);
  }

  function partie(nom, p, vendeur) {
    const siret = O.chiffres(p.siret);
    const siren = O.siren(p.siret);
    const contact = vendeur && (p.telephone || p.email);
    return x(nom, [
      siret.length === 14 && x('ram:GlobalID', siret, { schemeID: '0009' }),
      x('ram:Name', vendeur ? L.nomLegal(p) : p.nom),
      siren && x('ram:SpecifiedLegalOrganization', [x('ram:ID', siren, { schemeID: '0002' }), vendeur && x('ram:TradingBusinessName', p.nomCommercial)]),
      contact && x('ram:DefinedTradeContact', [
        x('ram:PersonName', p.nom),
        p.telephone && x('ram:TelephoneUniversalCommunication', [x('ram:CompleteNumber', p.telephone)]),
        p.email && x('ram:EmailURIUniversalCommunication', [x('ram:URIID', p.email)])
      ]),
      adresse(p),
      p.tvaIntra
        ? x('ram:SpecifiedTaxRegistration', [x('ram:ID', p.tvaIntra.replace(/\s/g, '').toUpperCase(), { schemeID: 'VA' })])
        : vendeur && siren && x('ram:SpecifiedTaxRegistration', [x('ram:ID', siren, { schemeID: 'FC' })])
    ]);
  }

  const taxe = (doc, taux) => [x('ram:TypeCode', 'VAT'), x('ram:CategoryCode', categorie(doc, taux)), x('ram:RateApplicablePercent', decimal(taux, 2))];

  function ligneXml(doc, numero, l) {
    return x('ram:IncludedSupplyChainTradeLineItem', [
      x('ram:AssociatedDocumentLineDocument', [x('ram:LineID', String(numero))]),
      x('ram:SpecifiedTradeProduct', [x('ram:Name', l.nom), x('ram:Description', l.detail)]),
      x('ram:SpecifiedLineTradeAgreement', [x('ram:NetPriceProductTradePrice', [x('ram:ChargeAmount', decimal(l.prix, 4))])]),
      x('ram:SpecifiedLineTradeDelivery', [x('ram:BilledQuantity', decimal(l.quantite, 4), { unitCode: UNITES[l.unite] || 'C62' })]),
      x('ram:SpecifiedLineTradeSettlement', [
        x('ram:ApplicableTradeTax', taxe(doc, l.taux)),
        l.remise && x('ram:SpecifiedTradeAllowanceCharge', [indicateur(false), x('ram:ActualAmount', montant(l.remise)), x('ram:Reason', 'Remise')]),
        x('ram:SpecifiedTradeSettlementLineMonetarySummation', [x('ram:LineTotalAmount', montant(l.net))])
      ])
    ]);
  }

  /** Les lignes telles que la norme les attend : montants cumulés remplacés par la part facturée. */
  function lignes(doc, c) {
    const r = [];
    for (const l of doc.lignes || []) {
      const v = c.lignes.get(l.id);
      if (!v || v.option || !C.estLigne(l)) continue;
      const nom = String(l.designation || 'Prestation').trim();
      if (doc.avancement) {
        if (!v.net) continue;
        r.push({
          nom, taux: v.taux, net: v.net, quantite: v.net < 0 ? -1 : 1, unite: 'forfait', prix: Math.abs(v.net) / 100,
          detail: 'Avancement de ' + O.nombre(l.precedent || 0, 2) + ' % à ' + O.nombre(l.cumul || 0, 2) + ' % sur ' + O.euros(v.marche)
        });
      } else {
        const p = Number(l.prix) || 0;
        // la norme refuse un prix négatif : le signe passe sur la quantité
        r.push({ nom, detail: l.description, taux: v.taux, net: v.net, remise: v.remise, unite: l.unite, quantite: p < 0 ? -v.quantite : v.quantite, prix: Math.abs(p) });
      }
    }
    for (const d of doc.deductions || []) {
      for (const p of d.parts) {
        const taux = doc.modeTva === 'normale' ? p.taux : 0;
        r.push({ nom: 'Acompte déjà facturé, facture ' + d.numero + ' du ' + O.dateFr(d.date), taux, net: -p.ht, quantite: -1, unite: 'forfait', prix: p.ht / 100 });
      }
    }
    return r;
  }

  function notes(doc, e) {
    const r = [];
    const note = (texte, code) => r.push(x('ram:IncludedNote', [x('ram:Content', texte), code && x('ram:SubjectCode', code)]));
    if (doc.objet) note(doc.objet);
    if (doc.nature) note('Nature de l\u2019opération : ' + L.NATURES[doc.nature]);
    if (doc.type !== 'avoir' && L.estPro(doc.client)) {
      note('Indemnité forfaitaire pour frais de recouvrement en cas de retard de paiement : 40 €.', 'PMT');
      note('Pénalités de retard ' + L.texteTauxPenalites(e.penalites) + ', dues dès le lendemain de l\u2019échéance.', 'PMD');
      note('Escompte pour paiement anticipé : néant.', 'AAB');
    }
    return r.join('');
  }

  function xml(doc, e) {
    const c = C.calculer(doc);
    const ls = lignes(doc, c);
    const totalLignes = ls.reduce((s, l) => s + l.net, 0);
    const ch = doc.chantier;
    const livraison = ch && ch.ville && ch.adresse ? x('ram:ShipToTradeParty', [x('ram:Name', ch.nom || (doc.client && doc.client.nom)), adresse(ch)]) : '';
    const exoneration = L.mentionTva(doc);
    const codeExo = doc.modeTva === 'franchise' ? 'VATEX-FR-FRANCHISE' : doc.modeTva === 'autoliquidation' ? 'VATEX-EU-AE' : '';
    const dateTva = doc.modeTva !== 'normale' ? '' : e.tvaDebits ? '5' : doc.nature === 'biens' ? '29' : '72';
    const references = [doc.origine, ...(doc.deductions || [])].filter(r => r && r.numero);
    const conditions = [
      doc.echeance ? 'Paiement au plus tard le ' + O.dateFr(doc.echeance) + '.' : '',
      c.retenue ? 'Retenue de garantie de ' + O.euros(c.retenue) + ' déduite du paiement' + (doc.retenue.liberation ? ', à payer le ' + O.dateFr(doc.retenue.liberation) : '') + '.' : ''
    ].filter(Boolean).join(' ');

    return '<?xml version="1.0" encoding="UTF-8"?>\n'
      + '<rsm:CrossIndustryInvoice xmlns:rsm="urn:un:unece:uncefact:data:standard:CrossIndustryInvoice:100" xmlns:qdt="urn:un:unece:uncefact:data:standard:QualifiedDataType:100" xmlns:ram="urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100" xmlns:udt="urn:un:unece:uncefact:data:standard:UnqualifiedDataType:100">'
      + x('rsm:ExchangedDocumentContext', [x('ram:GuidelineSpecifiedDocumentContextParameter', [x('ram:ID', PROFIL)])])
      + x('rsm:ExchangedDocument', [x('ram:ID', doc.numero), x('ram:TypeCode', TYPES[doc.type] || '380'), dateUdt('ram:IssueDateTime', doc.date), notes(doc, e)])
      + x('rsm:SupplyChainTradeTransaction', [
        ls.map((l, i) => ligneXml(doc, i + 1, l)).join(''),
        x('ram:ApplicableHeaderTradeAgreement', [
          x('ram:BuyerReference', doc.client && doc.client.reference),
          partie('ram:SellerTradeParty', e, true),
          partie('ram:BuyerTradeParty', doc.client || {}, false),
          doc.devis && doc.devis.numero && x('ram:ContractReferencedDocument', [x('ram:IssuerAssignedID', doc.devis.numero)])
        ]),
        x('ram:ApplicableHeaderTradeDelivery', [livraison, x('ram:ActualDeliverySupplyChainEvent', [dateUdt('ram:OccurrenceDateTime', O.dateValide(doc.datePrestation) ? doc.datePrestation : doc.date)])]),
        x('ram:ApplicableHeaderTradeSettlement', [
          x('ram:PaymentReference', doc.numero),
          x('ram:InvoiceCurrencyCode', 'EUR'),
          e.iban && doc.type !== 'avoir' && x('ram:SpecifiedTradeSettlementPaymentMeans', [
            x('ram:TypeCode', '58'),
            x('ram:PayeePartyCreditorFinancialAccount', [x('ram:IBANID', O.nettoyerIban(e.iban)), x('ram:AccountName', e.titulaire || e.nom)]),
            e.bic && x('ram:PayeeSpecifiedCreditorFinancialInstitution', [x('ram:BICID', e.bic.replace(/\s/g, ''))])
          ]),
          c.tva.map(t => x('ram:ApplicableTradeTax', [
            x('ram:CalculatedAmount', montant(t.montant)), x('ram:TypeCode', 'VAT'), x('ram:ExemptionReason', exoneration),
            x('ram:BasisAmount', montant(t.base)), x('ram:CategoryCode', categorie(doc, t.taux)), x('ram:ExemptionReasonCode', codeExo),
            x('ram:DueDateTypeCode', dateTva), x('ram:RateApplicablePercent', decimal(t.taux, 2))
          ])).join(''),
          c.tva.filter(t => t.remise).map(t => x('ram:SpecifiedTradeAllowanceCharge', [
            indicateur(false), x('ram:ActualAmount', montant(t.remise)), x('ram:Reason', 'Remise'), x('ram:CategoryTradeTax', taxe(doc, t.taux))
          ])).join(''),
          x('ram:SpecifiedTradePaymentTerms', [x('ram:Description', conditions || (doc.type === 'avoir' ? 'Avoir' : 'Paiement à réception')), dateUdt('ram:DueDateDateTime', doc.echeance)]),
          x('ram:SpecifiedTradeSettlementHeaderMonetarySummation', [
            x('ram:LineTotalAmount', montant(totalLignes)), c.remise ? x('ram:AllowanceTotalAmount', montant(c.remise)) : '',
            x('ram:TaxBasisTotalAmount', montant(c.ht)), x('ram:TaxTotalAmount', montant(c.totalTva), { currencyID: 'EUR' }),
            x('ram:GrandTotalAmount', montant(c.ttc)), x('ram:DuePayableAmount', montant(c.ttc))
          ]),
          references.map(r => x('ram:InvoiceReferencedDocument', [
            x('ram:IssuerAssignedID', r.numero),
            O.dateValide(r.date) && '<ram:FormattedIssueDateTime><qdt:DateTimeString format="102">' + jour(r.date) + '</qdt:DateTimeString></ram:FormattedIssueDateTime>'
          ])).join('')
        ])
      ])
      + '</rsm:CrossIndustryInvoice>\n';
  }

  const facturx = { PROFIL, TYPES, UNITES, manques, xml, echapper, typeNom: D.TYPES };

  if (noeud) module.exports = facturx;
  else (racine.DF = racine.DF || {}).facturx = facturx;
})(typeof globalThis !== 'undefined' ? globalThis : this);
