/**
 * Tests de apps/devis-factures/js/mentions.js : mentions imprimées et contrôles avant validation.
 *
 * Lancer : node tests/apps/devis-factures/mentions.test.js
 */

const assert = require('assert');
const { D, banc, charger, clientParticulier, clientPro, ligne, micro, societe } = require('./banc');

const L = charger('mentions');
const { test, lancer } = banc('devis-factures : mentions légales');
const titres = blocs => blocs.map(b => b.titre);
const texteDe = (blocs, titre) => (blocs.find(b => b.titre === titre) || {}).texte || '';
const bloquants = r => r.filter(c => c.bloque).map(c => c.champ);

function devis(e, champs) {
  return { ...D.nouveauDevis(e, { client: clientPro(e), date: '2026-12-01', objet: 'Pose' }), lignes: [ligne('Pose', 1, 1000, e.regimeTva === 'franchise' ? 0 : 20)], ...champs };
}

function facture(e, champs) {
  return { ...D.nouvelleFacture(e, { client: clientPro(e), date: '2026-12-01', objet: 'Pose' }), lignes: [ligne('Pose', 1, 1000, e.regimeTva === 'franchise' ? 0 : 20)], ...champs };
}

test('change la mention de franchise au 1er janvier 2027', () => {
  assert.strictEqual(L.mentionTva({ modeTva: 'franchise', date: '2026-12-31' }), 'TVA non applicable, art. 293 B du CGI');
  assert.strictEqual(L.mentionTva({ modeTva: 'franchise', date: '2027-01-01' }), 'TVA non applicable, art. L. 233-3 du CIBS');
  assert.strictEqual(L.mentionTva({ modeTva: 'normale', date: '2027-01-01' }), '');
});

test('écrit toujours « Autoliquidation » en sous-traitance', () => {
  for (const date of ['2026-06-01', '2027-06-01']) assert.match(L.mentionTva({ modeTva: 'autoliquidation', date }), /^Autoliquidation : /);
});

test('ajoute « EI » au nom d’un entrepreneur individuel, une seule fois', () => {
  assert.strictEqual(L.nomLegal(micro()), 'Marc Exemple EI');
  assert.strictEqual(L.nomLegal(micro({ nom: 'Marc Exemple EI' })), 'Marc Exemple EI');
  assert.strictEqual(L.nomLegal(micro({ nom: 'EI Marc Exemple' })), 'EI Marc Exemple');
  assert.strictEqual(L.nomLegal(micro({ nom: 'Marc Eiffel' })), 'Marc Eiffel EI');
  assert.strictEqual(L.nomLegal(societe()), 'Exemple Rénovation');
});

test('imprime l’identité complète de l’entreprise', () => {
  const pied = L.identite(societe()).join(' | ').replace(/[\u00A0\u202F]/g, ' ');
  for (const morceau of ['SARL au capital de 10 000 €', '60000 Beauvais', 'SIRET 732 829 320 00074', 'RCS Beauvais', 'TVA FR 44 732 829 320']) assert.ok(pied.includes(morceau), morceau);
  assert.ok(L.identite(micro({ siret: '' })).includes('SIRET en cours d’attribution'));
});

test('réserve les pénalités de retard aux professionnels', () => {
  const e = societe();
  const pro = L.pourFacture(facture(e), e);
  assert.match(texteDe(pro, 'Retard de paiement'), /majoré de 10 points.*40 €/);
  assert.match(texteDe(pro, 'Escompte'), /Néant/);
  const particulier = L.pourFacture(facture(e, { client: D.instantaneClient(clientParticulier(e)) }), e);
  assert.ok(!titres(particulier).includes('Retard de paiement'));
  assert.ok(titres(particulier).includes('Médiation'));
});

test('ajoute la rétractation seulement pour un particulier hors établissement', () => {
  const e = societe();
  const particulier = D.instantaneClient(clientParticulier(e));
  assert.match(texteDe(L.pourDevis(devis(e, { client: particulier, horsEtablissement: true }), e), 'Droit de rétractation'), /14 jours.*7 jours/);
  assert.ok(!titres(L.pourDevis(devis(e, { client: particulier }), e)).includes('Droit de rétractation'));
  assert.ok(!titres(L.pourDevis(devis(e, { horsEtablissement: true }), e)).includes('Droit de rétractation'));
});

test('parle des déchets sur un devis de travaux, pas ailleurs', () => {
  const e = societe();
  const avec = devis(e);
  avec.dechets = { ...avec.dechets, quantite: '3 m³', cout: '280 € compris' };
  assert.match(texteDe(L.pourDevis(avec, e), 'Déchets du chantier'), /^Quantité estimée : 3 m³ ; .*Déchèterie Exemple.*280 €/);
  assert.ok(!titres(L.pourDevis({ ...avec, travaux: false }, e)).includes('Déchets du chantier'));
});

test('demande l’attestation du client pour un taux réduit réellement facturé', () => {
  const e = societe();
  const l = tva => [ligne('Isolation', 1, 100, tva)];
  assert.match(texteDe(L.pourDevis(devis(e, { lignes: l(5.5) }), e), 'Attestation du client'), /5,5 %.*énergétique/);
  assert.doesNotMatch(texteDe(L.pourDevis(devis(e, { lignes: l(10) }), e), 'Attestation du client'), /énergétique/);
  assert.ok(!titres(L.pourDevis(devis(e, { lignes: l(20) }), e)).includes('Attestation du client'));
  assert.deepStrictEqual(L.tauxReduits(devis(e, { lignes: [ligne('Option', 1, 100, 10, { option: true })] })), []);
});

test('annonce la même somme d’acompte que le total', () => {
  const e = societe();
  assert.match(L.paiementDevis(devis(e), e).replace(/[\u00A0\u202F]/g, ' '), /^Acompte de 30 %, soit 360,00 € à la commande, .*payables à 30 jours\. Moyens de paiement : virement, chèque\.$/);
  assert.match(L.paiementDevis(devis(e, { acompte: { type: 'pct', valeur: 0 }, travaux: false }), e), /^Paiement à la fin de la prestation\./);
});

test('laisse passer une facture complète', () => {
  const e = societe();
  assert.deepStrictEqual(L.controler(facture(e), e, { aujourdhui: '2026-12-01' }), []);
});

test('bloque ce qui rendrait une facture fausse', () => {
  const e = societe();
  const o = { aujourdhui: '2026-12-01' };
  const voir = (champs, entreprise = e, options = o) => bloquants(L.controler(facture(e, champs), entreprise, options));
  assert.deepStrictEqual(voir({ client: null }), ['client']);
  assert.deepStrictEqual(voir({ client: { type: 'pro', nom: 'X', siret: '732829320' } }), ['client'], 'adresse du client');
  assert.deepStrictEqual(voir({ lignes: [] }), ['lignes']);
  assert.deepStrictEqual(voir({ lignes: [ligne('Pose', 1, null, 20)] }), ['lignes'], 'prix manquant');
  assert.deepStrictEqual(voir({ lignes: [ligne('  ', 1, 10, 20)] }), ['lignes'], 'désignation manquante');
  assert.deepStrictEqual(voir({ lignes: [ligne('Remise', 1, -10, 20)] }), ['lignes'], 'total négatif');
  assert.deepStrictEqual(voir({ date: '2026-12-02', echeance: '' }), ['date'], 'dans le futur');
  assert.deepStrictEqual(voir({}, e, { ...o, dateMin: '2026-12-02' }), ['date'], 'plus ancienne que la dernière');
  assert.deepStrictEqual(voir({ echeance: '2026-11-30' }), ['echeance']);
  assert.deepStrictEqual(voir({ retenue: { taux: 6 } }), ['retenue']);
  assert.deepStrictEqual(voir({}, { ...e, adresse: '' }), ['entreprise']);
  assert.deepStrictEqual(voir({ modeTva: 'autoliquidation', client: { ...D.instantaneClient(clientParticulier(e)), tvaIntra: 'FR39356000000' } }), ['client']);
});

test('conseille sans bloquer quand il manque une information', () => {
  const e = micro({ siret: '' });
  const r = L.controler(facture(e, { client: { ...D.instantaneClient(clientPro(e)), siret: '' } }), e, { aujourdhui: '2026-12-01' });
  assert.deepStrictEqual(bloquants(r), []);
  const tout = r.map(c => c.texte).join(' ');
  for (const mot of ['SIRET', 'SIREN du client', 'IBAN']) assert.ok(tout.includes(mot), mot);
});

test('prévient quand la TVA du document ne va pas avec l’entreprise', () => {
  const dire = (doc, e) => L.controler(doc, e, { aujourdhui: '2026-12-01' }).filter(c => !c.bloque).map(c => c.texte).join(' ');
  const e = societe();
  const m = micro();
  assert.match(dire(facture(e, { modeTva: 'franchise' }), e), /sans TVA, alors que ton entreprise la facture/);
  assert.match(dire(facture(m, { modeTva: 'normale', lignes: [ligne('Pose', 1, 100, 20)] }), m), /porte de la TVA, alors que ton entreprise est en franchise/);
  assert.match(dire(facture(e, { lignes: [ligne('Pose', 1, 100, 20), ligne('Autre', 1, 5, 0)] }), e), /à 0 % de TVA/);
  assert.match(dire(facture(e, { lignes: [ligne('Offert', 1, 0, 20)] }), e), /total est de 0 €/);
});

test('refuse une situation où rien n’a avancé', () => {
  const e = societe();
  const situation = cumul => ({ ...facture(e), type: 'situation', avancement: true, lignes: [{ ...ligne('Pose', 1, 100, 20), precedent: 40, cumul }] });
  assert.deepStrictEqual(bloquants(L.controler(situation(40), e, { aujourdhui: '2026-12-01' })), ['lignes']);
  assert.deepStrictEqual(bloquants(L.controler(situation(60), e, { aujourdhui: '2026-12-01' })), []);
});

test('accepte un taux de pénalité écrit à la main', () => {
  assert.strictEqual(L.texteTauxPenalites('12,5').replace(/[\u00A0\u202F]/g, ' '), 'au taux annuel de 12,5 %');
  assert.match(L.texteTauxPenalites('n’importe quoi'), /Banque centrale européenne/);
});

lancer();
