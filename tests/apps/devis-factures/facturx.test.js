/**
 * Tests de apps/devis-factures/js/facturx.js : le fichier XML joint aux factures.
 * Les règles de calcul de la norme EN 16931 (BR-CO-10 à 17) sont refaites ici à partir du XML.
 *
 * Lancer : node tests/apps/devis-factures/facturx.test.js
 */

const assert = require('assert');
const { D, banc, charger, clientParticulier, clientPro, emettre, ligne, micro, societe, somme } = require('./banc');

const X = charger('facturx');
const { test, lancer } = banc('devis-factures : Factur-X');

/** Lit le XML et vérifie que chaque balise est bien fermée. Rend un arbre simple. */
function lireXml(texte) {
  const racine = { nom: '', enfants: [], texte: '', attributs: {} };
  const pile = [racine];
  const jeton = /<\?[^>]*\?>|<(\/?)([\w:]+)((?:\s+[\w:]+="[^"<]*")*)\s*(\/?)>|([^<]+)/gy;
  let fin = 0;
  for (let m = jeton.exec(texte); m; m = jeton.exec(texte)) {
    fin = jeton.lastIndex;
    const haut = pile[pile.length - 1];
    if (m[5] !== undefined) {
      assert.doesNotMatch(m[5], /&(?!(amp|lt|gt|quot);)/, 'caractère non protégé');
      haut.texte += m[5].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    } else if (m[1]) {
      assert.strictEqual(haut.nom, m[2], 'balise mal fermée');
      pile.pop();
    } else if (m[2]) {
      const n = { nom: m[2], enfants: [], texte: '', attributs: Object.fromEntries([...m[3].matchAll(/([\w:]+)="([^"]*)"/g)].map(a => [a[1], a[2]])) };
      haut.enfants.push(n);
      if (!m[4]) pile.push(n);
    }
  }
  assert.strictEqual(fin, texte.length, 'XML illisible après le caractère ' + fin);
  assert.strictEqual(pile.length, 1, 'balise jamais fermée');
  return racine.enfants[0];
}

function tous(noeud, nom) {
  return noeud.enfants.flatMap(n => [...(n.nom === nom ? [n] : []), ...tous(n, nom)]);
}
const un = (noeud, nom) => tous(noeud, nom)[0];
const cents = n => Math.round(Number(n.texte) * 100);

/** Vérifie les additions que tout logiciel de réception refera. */
function verifier(doc, e) {
  assert.deepStrictEqual(X.manques(doc, e), []);
  const a = lireXml(X.xml(doc, e));
  const pied = un(a, 'ram:SpecifiedTradeSettlementHeaderMonetarySummation');
  const total = nom => { const n = un(pied, nom); return n ? cents(n) : 0; };
  const lignes = tous(a, 'ram:IncludedSupplyChainTradeLineItem');
  assert.strictEqual(somme(lignes, l => cents(un(l, 'ram:LineTotalAmount'))), total('ram:LineTotalAmount'), 'somme des lignes');
  for (const l of lignes) {
    const prix = Number(un(l, 'ram:ChargeAmount').texte);
    const remise = un(l, 'ram:ActualAmount');
    assert.ok(prix >= 0, 'prix négatif interdit');
    assert.strictEqual(Math.round(Number(un(l, 'ram:BilledQuantity').texte) * prix * 100 + (prix ? 1e-6 : 0)) - (remise ? cents(remise) : 0), cents(un(l, 'ram:LineTotalAmount')), 'total d’une ligne');
  }
  assert.strictEqual(total('ram:LineTotalAmount') - total('ram:AllowanceTotalAmount'), total('ram:TaxBasisTotalAmount'), 'base');
  assert.strictEqual(total('ram:TaxBasisTotalAmount') + total('ram:TaxTotalAmount'), total('ram:GrandTotalAmount'), 'total');
  const taxes = un(a, 'ram:ApplicableHeaderTradeSettlement').enfants.filter(n => n.nom === 'ram:ApplicableTradeTax');
  assert.strictEqual(somme(taxes, t => cents(un(t, 'ram:BasisAmount'))), total('ram:TaxBasisTotalAmount'), 'bases par taux');
  assert.strictEqual(somme(taxes, t => cents(un(t, 'ram:CalculatedAmount'))), total('ram:TaxTotalAmount'), 'TVA par taux');
  return { arbre: a, taxes, total };
}

function chantier() {
  const e = societe();
  const d = D.nouveauDevis(e, { client: clientPro(e), date: '2026-06-10', objet: 'Toiture & zinguerie', remise: { type: 'pct', valeur: 3 }, retenueTaux: 5 });
  d.lignes = [ligne('Dépose', 42.5, 18, 10), ligne('Isolant <120 mm>', 42.5, 64.9, 5.5), ligne('Membrane', 42.5, 52.4, 10, { remise: 5 }), ligne('Meuble', 1, 690, 20)];
  const devis = { ...emettre([], d, e), etat: 'signe' };
  const factures = [];
  emettre(factures, D.factureAcompte(devis, e, { type: 'pct', valeur: 30 }, { date: '2026-06-16' }), e);
  emettre(factures, D.factureSituation(devis, e, factures, Object.fromEntries(d.lignes.map((l, i) => [l.id, [100, 60, 30, 0][i]])), { date: '2026-07-31' }), e);
  emettre(factures, D.factureSolde(devis, e, factures, { date: '2026-10-05' }), e);
  emettre(factures, D.avoirTotal(factures[2], e, { factures, date: '2026-10-20' }), e);
  return { e, factures };
}

test('additionne juste pour un acompte, une situation, un solde et un avoir', () => {
  const { e, factures } = chantier();
  const codes = factures.map(f => {
    const { arbre, total } = verifier(f, e);
    assert.strictEqual(total('ram:GrandTotalAmount'), f.totaux.ttc);
    return un(un(arbre, 'rsm:ExchangedDocument'), 'ram:TypeCode').texte;
  });
  assert.deepStrictEqual(codes, ['386', '380', '380', '381']);
});

test('cite la facture d’acompte déduite et la facture corrigée', () => {
  const { e, factures } = chantier();
  const citees = f => tous(lireXml(X.xml(f, e)), 'ram:InvoiceReferencedDocument').map(n => un(n, 'ram:IssuerAssignedID').texte);
  assert.deepStrictEqual(citees(factures[1]), [factures[0].numero]);
  assert.deepStrictEqual(citees(factures[3]), [factures[2].numero]);
});

test('protège les caractères spéciaux du texte', () => {
  const { e, factures } = chantier();
  const a = lireXml(X.xml(factures[1], e));
  assert.ok(tous(a, 'ram:Name').some(n => n.texte === 'Isolant <120 mm>'));
  assert.ok(tous(a, 'ram:Content').some(n => n.texte === 'Toiture & zinguerie'));
  assert.strictEqual(X.echapper('a\u0000b\u000Bc'), 'abc');
});

test('justifie l’absence de TVA en franchise et en autoliquidation', () => {
  const m = micro();
  const f = { ...D.nouvelleFacture(m, { client: clientPro(m), date: '2027-01-04' }), numero: 'F-2027-001', etat: 'emise', lignes: [ligne('Dossier', 2, 90, 0)] };
  const franchise = verifier(f, m).taxes[0];
  assert.deepStrictEqual(['ram:CategoryCode', 'ram:ExemptionReasonCode', 'ram:ExemptionReason'].map(n => un(franchise, n).texte), ['E', 'VATEX-FR-FRANCHISE', 'TVA non applicable, art. L. 233-3 du CIBS']);
  const e = societe();
  const auto = verifier({ ...f, modeTva: 'autoliquidation' }, e).taxes[0];
  assert.deepStrictEqual(['ram:CategoryCode', 'ram:ExemptionReasonCode'].map(n => un(auto, n).texte), ['AE', 'VATEX-EU-AE']);
});

test('met le signe moins sur la quantité, jamais sur le prix', () => {
  const e = societe();
  const f = { ...D.nouvelleFacture(e, { client: clientParticulier(e), date: '2026-12-01' }), numero: 'F-2026-001', etat: 'emise', lignes: [ligne('Pose', 1, 100, 20), ligne('Geste', 1, -15.5, 20)] };
  const quantites = tous(verifier(f, e).arbre, 'ram:BilledQuantity').map(n => Number(n.texte));
  assert.deepStrictEqual(quantites, [1, -1]);
});

test('dit ce qui manque au lieu de fabriquer un fichier incomplet', () => {
  const e = societe();
  const f = D.nouvelleFacture(e, { client: { ...clientPro(e), adresse: '', codePostal: '' }, date: '2026-12-01' });
  assert.deepStrictEqual(X.manques(f, { ...e, siret: '', tvaIntra: '' }), ['ton SIRET', 'ton numéro de TVA', 'l’adresse complète du client']);
});

lancer();
