/**
 * Tests de apps/devis-factures/js/documents.js : du devis au solde, avoirs, paiements, statuts.
 *
 * Lancer : node tests/apps/devis-factures/documents.test.js
 */

const assert = require('assert');
const { C, D, banc, clientParticulier, clientPro, emettre, hasard, ligne, micro, payer, societe, somme } = require('./banc');

const { test, lancer } = banc('devis-factures : cycle de vie des documents');

/** Un devis signé, avec trois taux de TVA, une remise et une option. */
function devisSigne(e, champs) {
  const d = D.nouveauDevis(e, { client: clientPro(e), date: '2026-06-10', objet: 'Toiture', ...champs });
  if (!champs || !champs.lignes) {
    d.lignes = [D.nouveauTitre('Terrasse'), ligne('Dépose', 42.5, 18, 10), ligne('Isolant', 42.5, 64.9, 5.5), ligne('Membrane', 42.5, 52.4, 10, { remise: 5 }),
      D.nouveauTitre('Salle de bain'), ligne('Meuble', 1, 690, 20), ligne('Sèche-serviettes', 1, 420, 20, { option: true })];
  }
  const fini = emettre([], d, e);
  return { ...fini, etat: 'signe', signeLe: '2026-06-15' };
}

const avancer = (devis, pct) => Object.fromEntries(devis.lignes.filter(C.estLigne).map(l => [l.id, pct]));

test('prépare un devis avec les réglages de l’entreprise', () => {
  const e = societe({ conditions: { validiteJours: 60, acompte: 40, delaiPaiement: 30, modes: ['Chèque'], exclusions: 'Hors peinture', devis: 'Note' } });
  const d = D.nouveauDevis(e, { client: clientParticulier(e), date: '2026-12-29' });
  assert.deepStrictEqual([d.etat, d.numero, d.validite, d.modeTva], ['brouillon', '', '2027-02-27', 'normale']);
  assert.deepStrictEqual([d.acompte, d.conditions.exclusions, d.conditions.notes], [{ type: 'pct', valeur: 40 }, 'Hors peinture', 'Note']);
  assert.strictEqual(D.nouveauDevis(micro()).modeTva, 'franchise');
});

test('donne un délai plus court aux particuliers', () => {
  const e = societe();
  assert.strictEqual(D.echeanceDe(e, '2026-12-01', clientParticulier(e)), '2026-12-16');
  assert.strictEqual(D.echeanceDe(e, '2026-12-01', clientPro(e)), '2026-12-31');
  const fin = societe({ conditions: { delaiPaiement: 45, finDeMois: true } });
  assert.strictEqual(D.echeanceDe(fin, '2026-12-01', clientPro(fin)), '2027-01-31');
});

test('va du devis au solde : acompte, situations, solde, et le total retombe juste', () => {
  const e = societe();
  const devis = devisSigne(e, { remise: { type: 'pct', valeur: 3 } });
  const factures = [];
  const acompte = emettre(factures, D.factureAcompte(devis, e, { type: 'pct', valeur: 30 }, { date: '2026-06-16' }), e);
  assert.strictEqual(acompte.lignes.length, 3, 'une ligne par taux de TVA');
  assert.strictEqual(acompte.totaux.ht, somme(C.resume(devis).parTaux, t => C.pourcent(t.ht, 30)));

  const s1 = emettre(factures, D.factureSituation(devis, e, factures, avancer(devis, 40), { date: '2026-07-31' }), e);
  const s2 = emettre(factures, D.factureSituation(devis, e, factures, avancer(devis, 75), { date: '2026-08-31' }), e);
  assert.deepStrictEqual([s1.situation, s2.situation], [1, 2]);
  assert.ok(s1.deductions.length && s2.deductions.length, 'l’acompte se déduit au fil des situations');

  const solde = emettre(factures, D.factureSolde(devis, e, factures, { date: '2026-10-05' }), e);
  assert.strictEqual(solde.type, 'solde');
  assert.strictEqual(somme(factures, f => f.totaux.ht), C.resume(devis).ht);
  const suivi = D.suiviDevis(devis, factures);
  assert.deepStrictEqual([suivi.complet, suivi.resteHt, suivi.acomptes[0].reste.get(10)], [true, 0, 0]);
  assert.strictEqual(D.statutDevis(devis, suivi, '2026-10-06').code, 'facture');
});

test('retombe juste sur 300 chantiers tirés au hasard', () => {
  const h = hasard(2026);
  for (let n = 0; n < 300; n++) {
    const e = societe();
    const lignes = Array.from({ length: h.entier(1, 9) }, (_, i) => ligne('L' + i, h.entier(1, 9000) / 100, h.entier(1, 90000) / 100, h.parmi([20, 10, 5.5]), { remise: h.oui(0.2) ? h.entier(1, 30) : 0, option: h.oui(0.1) }));
    const remise = h.oui(0.4) ? h.parmi([{ type: 'pct', valeur: h.entier(1, 20) }, { type: 'montant', valeur: h.entier(1, 50) }]) : null;
    const devis = devisSigne(e, { lignes, remise });
    const factures = [];
    if (h.oui(0.6)) emettre(factures, D.factureAcompte(devis, e, { type: 'pct', valeur: h.entier(5, 50) }), e);
    let pct = 0;
    for (let i = h.entier(0, 3); i > 0; i--) {
      pct = Math.min(99, pct + h.entier(5, 40));
      emettre(factures, D.factureSituation(devis, e, factures, avancer(devis, pct), { deduction: h.parmi(['prorata', 'tout', 'rien']) }), e);
    }
    emettre(factures, D.factureSolde(devis, e, factures), e);
    const total = C.resume(devis);
    assert.strictEqual(somme(factures, f => f.totaux.ht), total.ht, 'HT du chantier ' + n);
    // la TVA est arrondie sur chaque facture : l'écart reste d'un centime au plus par facture et par taux
    assert.ok(Math.abs(somme(factures, f => f.totaux.ttc) - total.ttc) <= factures.length * 3, 'TTC du chantier ' + n);
  }
});

test('empêche de facturer deux fois le même devis', () => {
  const e = societe();
  const devis = devisSigne(e);
  const factures = [];
  const premiere = D.factureSolde(devis, e, factures);
  const seconde = D.factureSolde(devis, e, factures);
  assert.strictEqual(D.depassee(premiere, devis, factures), '');
  emettre(factures, premiere, e);
  assert.match(D.depassee(seconde, devis, factures), /déjà entièrement facturé/);
});

test('refuse un solde préparé avant un acompte', () => {
  const e = societe();
  const devis = devisSigne(e);
  const factures = [];
  const solde = D.factureSolde(devis, e, factures);
  emettre(factures, D.factureAcompte(devis, e, { type: 'pct', valeur: 30 }), e);
  assert.match(D.depassee(solde, devis, factures), /n’est pas déduit/);
});

test('un avoir total annule la facture et rouvre le devis', () => {
  const e = societe();
  const devis = devisSigne(e);
  const factures = [];
  const f = emettre(factures, D.factureSolde(devis, e, factures), e);
  const avoir = emettre(factures, D.avoirTotal(f, e, { factures }), e);
  assert.strictEqual(avoir.numero.slice(0, 2), 'A-');
  assert.deepStrictEqual([avoir.totaux.ht, avoir.totaux.ttc], [f.totaux.ht, f.totaux.ttc]);
  assert.ok(D.estAnnulee(f, factures));
  assert.strictEqual(D.statutFacture(f, factures).code, 'annulee');
  assert.strictEqual(D.suiviDevis(devis, factures).complet, false);
  assert.strictEqual(D.depassee(D.factureSolde(devis, e, factures), devis, factures), '');
});

test('un avoir partiel baisse ce qui reste dû', () => {
  const e = societe();
  const factures = [];
  const f = D.nouvelleFacture(e, { client: clientPro(e), date: '2026-12-01' });
  f.lignes = [ligne('Pose', 1, 1000, 20)];
  const emise = emettre(factures, f, e);
  const avoir = D.avoirPartiel(emise, e, { date: '2026-12-05' });
  avoir.lignes[0] = { ...avoir.lignes[0], designation: 'Geste commercial', prix: 100 };
  emettre(factures, avoir, e);
  assert.strictEqual(D.solde(emise, factures).reste, 108000);
  assert.strictEqual(D.resteAvoirable(emise, factures), 108000);
  assert.strictEqual(D.estAnnulee(emise, factures), false);
});

test('suit paiements, retards et trop-perçu', () => {
  const e = societe();
  const factures = [];
  const brut = D.nouvelleFacture(e, { client: clientPro(e), date: '2026-11-01' });
  brut.lignes = [ligne('Pose', 1, 1000, 20)];
  const f = emettre(factures, brut, e);
  const statut = jour => D.statutFacture(f, factures, jour).code;
  assert.strictEqual(statut('2026-11-10'), 'attente');
  assert.strictEqual(statut(f.echeance), 'attente', 'le jour de l’échéance n’est pas un retard');
  assert.strictEqual(statut('2026-12-02'), 'retard');
  payer(f, 50000, '2026-11-15');
  assert.strictEqual(statut('2026-11-20'), 'partielle');
  payer(f, 70000, '2026-11-25');
  assert.strictEqual(statut('2026-12-02'), 'payee');
  payer(f, 1000, '2026-11-26');
  assert.deepStrictEqual([statut('2026-12-02'), D.solde(f, factures).tropPercu], ['rembourser', 1000]);
});

test('met la retenue de garantie de côté, puis la réclame', () => {
  const e = societe();
  const devis = devisSigne(e, { lignes: [ligne('Pose', 1, 10000, 20)], retenueTaux: 5 });
  const factures = [];
  const f = emettre(factures, D.factureSolde(devis, e, factures, { date: '2026-01-10' }), e);
  payer(f, 1140000, '2026-01-20');
  f.retenue = { ...f.retenue, liberation: '2027-01-15' };
  assert.strictEqual(D.statutFacture(f, factures, '2026-12-29').code, 'payee');
  assert.deepStrictEqual([D.solde(f, factures, '2026-12-29').reste, D.solde(f, factures, '2026-12-29').retenueBloquee], [0, 60000]);
  assert.strictEqual(D.statutFacture(f, factures, '2027-01-15').code, 'retenue');
  assert.strictEqual(D.solde(f, factures, '2027-01-15').reste, 60000);
});

test('fige l’identité et les montants à l’émission', () => {
  const e = societe();
  const f = D.nouvelleFacture(e, { client: clientPro(e) });
  f.lignes = [ligne('Pose', 1, 100, 20)];
  const fini = D.figer(f, e);
  e.nom = 'Autre nom';
  e.conditions.delaiPaiement = 90;
  assert.deepStrictEqual([fini.emetteur.nom, fini.emetteur.conditions.delaiPaiement, fini.totaux.ttc], ['Exemple Rénovation', 30, 12000]);
});

test('duplique et complète un devis sans garder la signature ni le numéro', () => {
  const e = societe();
  const devis = { ...devisSigne(e), signature: { nom: 'Paul' }, emetteur: { nom: 'x' } };
  const double = D.dupliquerDevis(devis, e, { date: '2026-12-29' });
  assert.deepStrictEqual([double.numero, double.etat, double.signature, double.emetteur, double.validite], ['', 'brouillon', null, null, '2027-01-28']);
  assert.ok(double.lignes.every((l, i) => l.id !== devis.lignes[i].id));
  const plus = D.avenant(devis, e, { date: '2026-12-29' });
  assert.deepStrictEqual([plus.lignes, plus.avenantDe.numero, plus.objet], [[], devis.numero, 'Avenant : Toiture']);
});

test('un devis copié ne garde ni ancienne relance, ni ancien total, ni ancienne adresse', () => {
  const e = societe();
  const devis = { ...devisSigne(e), relanceLe: '2026-06-20', envoyeLe: '2026-06-12' };
  const double = D.dupliquerDevis(devis, e, { date: '2026-12-29', client: D.instantaneClient({ ...clientPro(e), adresse: '1 rue Neuve' }) });
  assert.deepStrictEqual([double.relanceLe, double.envoyeLe, double.totaux, double.client.adresse], [null, null, null, '1 rue Neuve']);
  const envoye = { ...double, etat: 'envoye', numero: 'D-2026-009', envoyeLe: '2026-12-29' };
  assert.deepStrictEqual(D.aFaire([envoye], [], '2026-12-30'), [], 'rien à relancer le lendemain');
  assert.strictEqual(D.avenant(devis, e).totaux, null);
});

test('une copie faite après la franchise reprend un vrai taux de TVA', () => {
  const avant = micro();
  const devis = { ...D.nouveauDevis(avant), lignes: [ligne('Pose', 1, 100, 0)] };
  const facture = { ...D.nouvelleFacture(avant), lignes: [ligne('Pose', 1, 100, 0)] };
  const apres = { ...avant, regimeTva: 'reel', tauxDefaut: 10 };
  for (const x of [D.dupliquerDevis(devis, apres), D.dupliquerFacture(facture, apres)]) {
    assert.deepStrictEqual([x.modeTva, x.lignes[0].tva, C.resume(x).ttc], ['normale', 10, 11000]);
  }
  const voulu = { ...D.nouvelleFacture(apres), lignes: [ligne('Exonéré', 1, 100, 0)] };
  assert.strictEqual(D.dupliquerFacture(voulu, apres).lignes[0].tva, 0, 'un 0 % choisi reste à 0 %');
  assert.strictEqual(D.dupliquerFacture({ ...voulu, modeTva: 'autoliquidation' }, apres).modeTva, 'autoliquidation');
  assert.strictEqual(D.dupliquerFacture({ ...voulu, modeTva: 'autoliquidation' }, avant).modeTva, 'franchise');
});

test('refuse un acompte plus grand que ce qui reste du devis', () => {
  const e = societe();
  const devis = devisSigne(e);
  const factures = [];
  const acompte = montant => D.factureAcompte(devis, e, montant);
  emettre(factures, acompte({ type: 'pct', valeur: 60 }), e);
  assert.strictEqual(D.depassee(acompte({ type: 'pct', valeur: 40 }), devis, factures), '');
  assert.match(D.depassee(acompte({ type: 'pct', valeur: 50 }), devis, factures), /dépasse ce qui reste/);
  const total = C.resume(devis);
  assert.strictEqual(C.resume(acompte({ type: 'montant', valeur: total.ttc / 100 })).ht, total.ht, 'demander tout le devis ne le dépasse pas d’un centime');
  assert.match(D.depassee(acompte({ type: 'montant', valeur: 9000 }), devis, []), /dépasse ce qui reste/, 'une somme trop grande est refusée, pas rabotée en silence');
});

test('classe ce qu’il y a à faire, l’argent en retard d’abord', () => {
  const e = societe();
  const factures = [];
  const faire = date => { const f = D.nouvelleFacture(e, { client: clientPro(e), date }); f.lignes = [ligne('Pose', 1, 100, 20)]; return f; };
  const retard = { ...emettre(factures, faire('2026-10-01'), e) };
  factures[0] = retard;
  factures.push({ ...faire('2026-12-28') });
  const signe = devisSigne(e);
  const taches = D.aFaire([signe], factures, '2026-12-29');
  assert.deepStrictEqual(taches.map(t => t.genre), ['relance', 'facturer', 'brouillon']);
  assert.match(taches[0].detail, /en retard de 59/);
});

test('additionne les chiffres de l’accueil', () => {
  const e = societe();
  const factures = [];
  const faire = (date, prix) => { const f = D.nouvelleFacture(e, { client: clientPro(e), date }); f.lignes = [ligne('Pose', 1, prix, 20)]; return emettre(factures, f, e); };
  payer(faire('2026-10-01', 100), 12000, '2026-11-03');
  faire('2026-10-15', 50);
  faire('2026-12-20', 10);
  const envoye = { ...devisSigne(e, { lignes: [ligne('Pose', 1, 200, 20)] }), etat: 'envoye', validite: '2027-01-30' };
  const c = D.chiffres([envoye], factures, '2026-12-29');
  assert.deepStrictEqual([c.aEncaisser, c.nbAEncaisser, c.enRetard, c.nbRetard], [7200, 2, 6000, 1]);
  assert.deepStrictEqual([c.devisAttente, c.nbDevisAttente, c.encaisseAnnee, c.mois.length], [24000, 1, 12000, 12]);
  assert.strictEqual(c.mois.find(m => m.mois === '2026-11').encaisse, 12000);
});

test('reconnaît un brouillon jamais commencé', () => {
  const e = societe();
  assert.ok(D.estSansRien(D.nouveauDevis(e)));
  assert.ok(!D.estSansRien(D.nouveauDevis(e, { objet: 'Terrasse' })));
  assert.ok(!D.estSansRien({ ...D.nouveauDevis(e), lignes: [ligne('Pose', 1, null, 20)] }));
});

lancer();
