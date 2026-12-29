/**
 * Tests de apps/devis-factures/js/calcul.js : totaux, TVA, remises, retenue, avancement.
 *
 * Lancer : node tests/apps/devis-factures/calcul.test.js
 */

const assert = require('assert');
const { C, D, banc, hasard, ligne, somme } = require('./banc');

const { test, lancer } = banc('devis-factures : calculs');
const doc = (lignes, champs) => ({ modeTva: 'normale', lignes, ...champs });

test('arrondit au centime, la moitié vers le haut', () => {
  assert.strictEqual(C.produit(42.5, 18), 76500);
  assert.strictEqual(C.produit(0.1, 0.2), 2);
  assert.strictEqual(C.produit(1, 1.005), 101);
  assert.strictEqual(C.produit(-1, 1.005), -101);
  assert.strictEqual(C.produit(3, 33.3333), 10000);
  assert.strictEqual(C.pourcent(45455, 10), 4546);
  assert.strictEqual(C.pourcent(-45455, 10), -4546);
  assert.strictEqual(C.pourcent(10000, 5.5), 550);
  assert.strictEqual(C.prorata(100, 1, 3), 33);
  assert.strictEqual(C.prorata(100, 1, 0), 0);
});

test('calcule la TVA une fois par taux, sur la base du taux', () => {
  // trois lignes à 0,33 € : 20 % de 0,99 € font 0,20 € ; ligne par ligne on aurait 0,21 €
  const c = C.calculer(doc([ligne('a', 1, 0.33, 20), ligne('b', 1, 0.33, 20), ligne('c', 1, 0.33, 20)]));
  assert.deepStrictEqual([c.ht, c.totalTva, c.ttc], [99, 20, 119]);
});

test('sépare plusieurs taux et partage la remise au centime près', () => {
  const c = C.calculer(doc([ligne('a', 1, 100, 20), ligne('b', 1, 100, 10), ligne('c', 1, 100, 5.5)], { remise: { type: 'montant', valeur: 100 } }));
  assert.strictEqual(c.remise, 10000);
  assert.strictEqual(somme(c.tva, t => t.remise), 10000);
  assert.deepStrictEqual(c.tva.map(t => t.taux), [5.5, 10, 20]);
  assert.strictEqual(c.ht, 20000);
  assert.strictEqual(c.ttc, c.ht + c.totalTva);
});

test('une remise ne dépasse jamais le total', () => {
  const c = C.calculer(doc([ligne('a', 1, 50, 20)], { remise: { type: 'montant', valeur: 80 } }));
  assert.deepStrictEqual([c.remise, c.ht, c.ttc], [5000, 0, 0]);
});

test('compte la remise d’une ligne avant la TVA', () => {
  const c = C.calculer(doc([ligne('a', 42.5, 52.4, 10, { remise: 5 })]));
  const r = [...c.lignes.values()][0];
  assert.deepStrictEqual([r.brut, r.remise, r.net], [222700, 11135, 211565]);
});

test('laisse les options hors du total', () => {
  const c = C.calculer(doc([ligne('a', 1, 100, 20), ligne('b', 1, 40, 20, { option: true })]));
  assert.deepStrictEqual([c.ht, c.optionsHt], [10000, 4000]);
});

test('signale les lignes sans prix et n’invente rien', () => {
  const c = C.calculer(doc([ligne('a', 1, null, 20), ligne('b', 1, 0, 20), ligne('c', 1, '', 20, { option: true })]));
  assert.deepStrictEqual([c.sansPrix, c.ht], [1, 0]);
});

test('totalise chaque partie', () => {
  const c = C.calculer(doc([D.nouveauTitre('Dépose'), ligne('a', 2, 10, 10), D.nouveauTitre('Pose'), ligne('b', 1, 30, 10), ligne('c', 1, 5, 10)]));
  assert.deepStrictEqual(c.sections.map(s => [s.titre, s.total, s.lignes]), [['Dépose', 2000, 1], ['Pose', 3500, 2]]);
});

test('ne compte aucune TVA en franchise ni en autoliquidation', () => {
  for (const modeTva of ['franchise', 'autoliquidation']) {
    const c = C.calculer({ modeTva, lignes: [ligne('a', 1, 100, 20)] });
    assert.deepStrictEqual([c.ht, c.totalTva, c.ttc], [10000, 0, 10000], modeTva);
  }
});

test('la retenue de garantie ne baisse que le net à payer', () => {
  const c = C.calculer(doc([ligne('a', 1, 1000, 20)], { retenue: { taux: 5 } }));
  assert.deepStrictEqual([c.ht, c.totalTva, c.ttc, c.retenue, c.net], [100000, 20000, 120000, 6000, 114000]);
});

test('calcule l’acompte demandé, en pourcentage ou en montant', () => {
  const l = [ligne('a', 1, 1000, 20)];
  assert.strictEqual(C.calculer(doc(l, { acompte: { type: 'pct', valeur: 30 } })).acompte, 36000);
  assert.strictEqual(C.calculer(doc(l, { acompte: { type: 'montant', valeur: 500 } })).acompte, 50000);
  assert.strictEqual(C.calculer(doc(l, { acompte: { type: 'montant', valeur: 9999 } })).acompte, 120000);
});

test('partage toujours exactement le total', () => {
  assert.deepStrictEqual(C.repartir(100, [1, 1, 1]), [34, 33, 33]);
  assert.deepStrictEqual(C.repartir(-100, [1, 1, 1]), [-34, -33, -33]);
  assert.deepStrictEqual(C.repartir(100, [0, 0]), [0, 0]);
  const h = hasard(7);
  for (let i = 0; i < 2000; i++) {
    const poids = Array.from({ length: h.entier(1, 5) }, () => h.entier(0, 90000));
    const total = h.entier(-50000, 50000);
    const parts = C.repartir(total, poids);
    assert.strictEqual(somme(parts, p => p), somme(poids, p => p) ? total : 0);
  }
});

test('un nombre absurde ne bloque pas l’écran', () => {
  for (const valeur of [1e21, 1e300, NaN, Infinity, 'abc']) assert.doesNotThrow(() => C.calculer(doc([ligne('a', valeur, valeur, 20)])));
});

lancer();
