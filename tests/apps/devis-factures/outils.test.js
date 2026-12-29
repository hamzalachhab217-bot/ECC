/**
 * Tests de apps/devis-factures/js/outils.js : nombres, dates et contrôles.
 *
 * Lancer : node tests/apps/devis-factures/outils.test.js
 */

const assert = require('assert');
const { banc, charger } = require('./banc');

const O = charger('outils');
const { test, lancer } = banc('devis-factures : outils');
// l'espace fine et l'espace insécable se lisent mal dans un test : on les remplace
const lisible = t => t.replace(/[\u00A0\u202F]/g, ' ').replace(/\u2212/g, '-');

test('écrit les montants à la française', () => {
  assert.strictEqual(lisible(O.euros(123456)), '1 234,56 €');
  assert.strictEqual(lisible(O.euros(5)), '0,05 €');
  assert.strictEqual(lisible(O.euros(-123456789)), '-1 234 567,89 €');
  assert.strictEqual(lisible(O.euros(undefined)), '0,00 €');
  assert.strictEqual(lisible(O.eurosRonds(149950)), '1 500 €');
  assert.strictEqual(lisible(O.prix(12.5)), '12,50 €');
  assert.strictEqual(lisible(O.prix(0.1234)), '0,1234 €');
  assert.strictEqual(O.prix(null), '');
});

test('ne montre jamais de zéro négatif', () => {
  assert.strictEqual(lisible(O.nombre(-0.00001)), '0');
  assert.strictEqual(lisible(O.euros(-0)), '0,00 €');
});

test('lit les nombres comme on les tape', () => {
  for (const [texte, attendu] of [['1 234,50', 1234.5], ['1234.5', 1234.5], ['1.234,50', 1234.5], ['1,234.50', 1234.5], ['12 €', 12], ['5,5 %', 5.5], ['-3', -3], ['\u22123,2', -3.2], [',5', 0.5]]) {
    assert.strictEqual(O.lireNombre(texte), attendu, texte);
  }
  for (const texte of ['', 'abc', '12m', '1-2', null, undefined, NaN, Infinity]) assert.strictEqual(O.lireNombre(texte), null, String(texte));
});

test('garde le centime juste en lisant un montant', () => {
  assert.strictEqual(O.lireCentimes('19,99'), 1999);
  assert.strictEqual(O.lireCentimes('1,005'), 101);
  assert.strictEqual(O.lireCentimes('0,29'), 29);
  assert.strictEqual(O.lireCentimes('x'), null);
});

test('refuse les dates impossibles', () => {
  assert.ok(O.dateValide('2028-02-29'));
  for (const d of ['2027-02-29', '2026-13-01', '2026-00-10', '26-01-01', '', null]) assert.ok(!O.dateValide(d), String(d));
});

test('compte les jours et les mois sans se tromper de fin de mois', () => {
  assert.strictEqual(O.ajouterJours('2026-12-29', 30), '2027-01-28');
  assert.strictEqual(O.ajouterJours('2026-03-28', 1), '2026-03-29');
  assert.strictEqual(O.ajouterMois('2026-01-31', 1), '2026-02-28');
  assert.strictEqual(O.ajouterMois('2026-01-15', -1), '2025-12-15');
  assert.strictEqual(O.ajouterMois('2027-12-31', 2), '2028-02-29');
  assert.strictEqual(O.finDeMois('2028-02-03'), '2028-02-29');
  assert.strictEqual(O.ecartJours('2026-12-29', '2027-01-28'), 30);
  assert.strictEqual(O.ecartJours('2026-10-26', '2026-10-24'), -2);
});

test('écrit les dates en français', () => {
  assert.strictEqual(O.dateFr('2026-12-29'), '29/12/2026');
  assert.strictEqual(O.dateLongue('2026-08-01'), '1er août 2026');
  assert.strictEqual(O.dateCourte('2026-03-12', '2026-12-29'), '12 mars');
  assert.strictEqual(O.dateCourte('2025-03-12', '2026-12-29'), '12 mars 2025');
  assert.strictEqual(O.moisLong('2026-02'), 'février 2026');
  assert.strictEqual(O.dateFr('rien'), '');
});

test('contrôle SIREN, SIRET et numéro de TVA', () => {
  assert.ok(O.siretValide('732 829 320 00074'));
  assert.ok(!O.siretValide('732 829 320 00075'));
  assert.ok(O.sirenValide('732829320'));
  assert.ok(O.siretValide('356 000 000 00048'), 'La Poste, clé classique');
  assert.strictEqual(O.siren('732 829 320 00074'), '732829320');
  assert.strictEqual(O.siren('123'), '');
  assert.strictEqual(O.formatSiret('73282932000074'), '732 829 320 00074');
  assert.strictEqual(O.tvaDepuisSiren('732829320'), 'FR44732829320');
  assert.strictEqual(O.formatTva('fr44732829320'), 'FR 44 732 829 320');
});

test('contrôle les IBAN', () => {
  assert.ok(O.ibanValide('FR14 2004 1010 0505 0001 3M02 606'));
  assert.ok(O.ibanValide('DE89370400440532013000'));
  assert.ok(!O.ibanValide('FR14 2004 1010 0505 0001 3M02 607'));
  assert.ok(!O.ibanValide('FR14 2004'));
  assert.strictEqual(O.formatIban('fr1420041010050500013m02606'), 'FR14 2004 1010 0505 0001 3M02 606');
});

test('reconnaît les téléphones et les courriels', () => {
  assert.strictEqual(O.formatTelephone('0612345678'), '06 12 34 56 78');
  assert.strictEqual(O.formatTelephone('+33612345678'), '06 12 34 56 78');
  assert.strictEqual(O.telephoneInternational('06 12 34 56 78'), '33612345678');
  assert.strictEqual(O.telephoneInternational('0032 471 12 34 56'), '32471123456');
  assert.strictEqual(O.telephoneInternational('12'), '');
  assert.ok(O.emailValide('a.b@exemple.fr'));
  for (const t of ['a@b', 'a b@c.fr', '<a@b.fr>', '']) assert.ok(!O.emailValide(t), t);
});

test('cherche sans tenir compte des accents ni des espaces', () => {
  assert.ok(O.contient(['Mme Hélène Lefèvre', '06 12 34 56 78'], 'helene lefe'));
  assert.ok(O.contient(['F-2026-012'], 'f2026012'));
  assert.ok(O.contient(['06 12 34 56 78'], '0612345678'));
  assert.ok(!O.contient(['Mme Hélène'], 'paul'));
  assert.ok(O.contient(['x'], '  '));
});

test('fabrique des noms de fichier sûrs', () => {
  assert.strictEqual(O.nomFichier('Facture F-2026-001 M. Élie Noël'), 'Facture-F-2026-001-M-Elie-Noel');
  assert.strictEqual(O.nomFichier('../../etc/passwd'), 'etc-passwd');
  assert.ok(O.nomFichier('a'.repeat(300)).length <= 90);
});

test('écrit une adresse sans ligne vide', () => {
  assert.deepStrictEqual(O.adresseLignes({ adresse: '1 rue A\n\nBât. B', codePostal: '75001', ville: 'Paris', pays: 'FR' }), ['1 rue A', 'Bât. B', '75001 Paris']);
  assert.deepStrictEqual(O.adresseLignes({ ville: 'Bruxelles', pays: 'BE' }), ['Bruxelles', 'BE']);
  assert.deepStrictEqual(O.adresseLignes(null), []);
});

test('donne des identifiants utilisables dans une adresse, tous différents', () => {
  const ids = new Set(Array.from({ length: 2000 }, () => O.id()));
  assert.strictEqual(ids.size, 2000);
  for (const i of ids) assert.match(i, /^[a-z0-9]{12}$/);
});

test('la ponctuation française ne se retrouve jamais seule au début d’une ligne', () => {
  assert.strictEqual(O.souder('Reste : 30 % de « 12 € » ; ok ? oui !'), 'Reste\u00A0: 30\u00A0% de «\u00A012\u00A0€\u00A0»\u00A0; ok\u00A0? oui\u00A0!');
  assert.strictEqual(O.souder(O.souder('Reste : 1')), O.souder('Reste : 1'));
  assert.strictEqual(O.souder('https://exemple.fr/?a=1'), 'https://exemple.fr/?a=1');
});

lancer();
