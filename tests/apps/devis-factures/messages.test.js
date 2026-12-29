/**
 * Tests des messages au client (js/messages.js) et de l'exemple inventé (js/exemple.js).
 *
 * Lancer : node tests/apps/devis-factures/messages.test.js
 */

const assert = require('assert');
const { C, D, banc, charger, clientParticulier, clientPro, emettre, ligne, payer, societe } = require('./banc');

const M = charger('messages');
const { creer } = charger('exemple');
const { test, lancer } = banc('devis-factures : messages');
const lisible = t => t.replace(/[\u00A0\u202F]/g, ' ');

function facture(champs, paiements) {
  const e = societe();
  const factures = [];
  const f = { ...D.nouvelleFacture(e, { client: clientPro(e), date: '2026-11-01', objet: 'Pose' }), lignes: [ligne('Pose', 1, 1000, 20)], ...champs };
  const fini = emettre(factures, f, e);
  for (const [montant, date] of paiements || []) payer(fini, montant, date);
  return { e, factures, f: fini };
}
const codes = (x, aujourdhui) => M.pour(x.f, x.e, { factures: x.factures, aujourdhui }).map(m => m.code);

test('salue la personne sans se tromper', () => {
  assert.strictEqual(M.bonjour({ type: 'particulier', nom: 'Mme Claire Durand' }), 'Bonjour Madame Durand,');
  assert.strictEqual(M.bonjour({ type: 'particulier', nom: 'M. Paul Moreau' }), 'Bonjour Monsieur Moreau,');
  assert.strictEqual(M.bonjour({ type: 'particulier', nom: 'Claude Martin' }), 'Bonjour,');
  assert.strictEqual(M.bonjour({ type: 'pro', nom: 'Mme Services' }), 'Bonjour,');
  assert.strictEqual(M.bonjour(null), 'Bonjour,');
});

test('durcit le ton au fil des relances', () => {
  const x = facture();
  assert.strictEqual(codes(x, '2026-11-10')[0], 'envoiFacture');
  assert.strictEqual(codes(x, '2026-12-10')[0], 'relance1');
  x.f.relances = [{ date: '2026-12-10' }];
  assert.strictEqual(codes(x, '2026-12-20')[0], 'relance2');
  x.f.relances.push({ date: '2026-12-20' });
  assert.strictEqual(codes(x, '2026-12-29')[0], 'miseEnDemeure');
});

test('réclame seulement ce qui reste dû', () => {
  const x = facture({}, [[50000, '2026-11-20']]);
  const rappel = lisible(M.pour(x.f, x.e, { factures: x.factures, aujourdhui: '2026-12-10' })[0].texte);
  assert.match(rappel, /Montant : 700,00 € \(reste dû après vos règlements\)/);
  assert.match(rappel, /IBAN FR76 3000 6000 0112 3456 7890 189/);
});

test('réserve les 40 € aux professionnels dans la mise en demeure', () => {
  const texte = client => { const x = facture({ client: D.instantaneClient(client), relances: [{}, {}] }); return M.pour(x.f, x.e, { factures: x.factures, aujourdhui: '2026-12-29' })[0].texte; };
  const e = societe();
  assert.match(lisible(texte(clientPro(e))), /40 €/);
  assert.doesNotMatch(texte(clientParticulier(e)), /40/);
});

test('n’écrit jamais « undefined » ni de date vide, quel que soit le document', () => {
  const x = creer('2026-12-29');
  const e = x.entreprises[0];
  for (const doc of [...x.devis.filter(d => d.numero), ...x.factures]) {
    const suivi = doc.type === 'devis' ? D.suiviDevis(doc, x.factures) : null;
    const messages = M.pour(doc, e, { factures: x.factures, suivi, aujourdhui: '2026-12-29' });
    assert.ok(messages.length, doc.numero);
    for (const m of messages) assert.doesNotMatch(m.objet + m.texte, /undefined|null|NaN|\[object|le \.|du \.| {2}/, doc.numero + ' ' + m.code);
  }
});

test('ouvre WhatsApp et le courriel avec un texte intact', () => {
  assert.strictEqual(M.lienWhatsApp('06 12 34 56 78', 'Total : 5 € & merci'), 'https://wa.me/33612345678?text=Total%20%3A%205%20%E2%82%AC%20%26%20merci');
  const lien = M.lienCourriel('a@exemple.fr', 'Devis & facture', 'Bonjour,\nMerci');
  assert.strictEqual(lien, 'mailto:a@exemple.fr?subject=Devis%20%26%20facture&body=Bonjour%2C%0D%0AMerci');
  assert.ok(!M.lienCourriel('a@b.fr?cc=x@y.fr', '', '').includes('?cc='), 'une adresse ne peut pas ajouter de destinataire');
});

test('l’exemple est cohérent à toutes les dates', () => {
  for (const jour of ['2026-12-29', '2027-01-01', '2028-02-29', '2027-07-14']) {
    const x = creer(jour);
    const numeros = [...x.devis, ...x.factures].map(d => d.numero).filter(Boolean);
    assert.strictEqual(new Set(numeros).size, numeros.length, 'numéros uniques');
    for (const f of x.factures) {
      assert.ok(f.date <= jour, 'aucune facture dans le futur');
      assert.deepStrictEqual(f.totaux, C.resume(f), f.numero);
      assert.ok((f.paiements || []).every(p => p.date >= f.date && p.date <= jour), 'paiement après la facture');
    }
    assert.ok([...x.entreprises, ...x.clients, ...x.devis, ...x.factures, ...x.articles].every(d => d.exemple), 'tout porte la marque « exemple »');
  }
});

lancer();
