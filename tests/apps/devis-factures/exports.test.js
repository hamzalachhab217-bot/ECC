/**
 * Tests de apps/devis-factures/js/exports.js : tableurs, archive zip, sauvegarde, TVA et plafonds.
 *
 * Lancer : node tests/apps/devis-factures/exports.test.js
 */

const assert = require('assert');
const { D, banc, charger, clientPro, emettre, ligne, micro, payer, societe, somme } = require('./banc');

const X = charger('exports');
const { creer } = charger('exemple');
const { test, lancer } = banc('devis-factures : exports');

function jeu() {
  const e = societe();
  const factures = [];
  const faire = (date, prix, tva) => { const f = D.nouvelleFacture(e, { client: clientPro(e), date, objet: 'Pose' }); f.lignes = [ligne('Pose', 1, prix, tva)]; return emettre(factures, f, e); };
  payer(faire('2026-10-05', 1000, 20), 120000, '2026-11-02');
  payer(faire('2026-11-10', 500, 10), 27500, '2026-12-01');
  const avoir = D.avoirPartiel(factures[0], e, { date: '2026-11-20' });
  avoir.lignes = [ligne('Geste', 1, 100, 20)];
  emettre(factures, avoir, e);
  return { e, factures };
}

test('découpe l’année en mois et en trimestres', () => {
  const { debut, fin, nom, code } = X.periode('trimestre', '2028-02-10');
  assert.deepStrictEqual([debut, fin, nom, code], ['2028-01-01', '2028-03-31', '1er trimestre 2028', '2028-T1']);
  assert.deepStrictEqual([X.periode('mois', '2028-02-10').fin, X.periode('mois', '2028-02-10').nom], ['2028-02-29', 'Février 2028']);
  assert.strictEqual(X.periode('annee', '2026-07-01').fin, '2026-12-31');
  assert.strictEqual(X.decaler('trimestre', '2026-01-31', -1), '2025-10-01');
});

test('écrit un tableur lisible par Excel en français', () => {
  const t = X.csv([['Prix', 'Nom'], [12.5, 'Dupont; "fils"']]);
  assert.strictEqual(t, '\uFEFFPrix;Nom\r\n12,5;"Dupont; ""fils"""\r\n');
});

test('empêche un texte d’être pris pour une formule', () => {
  for (const t of ['=1+1', '+33', '-x', '@SOMME(A1)']) assert.ok(X.cellule(t).startsWith('\''), t);
  assert.strictEqual(X.cellule(-12.5), '-12,5', 'un vrai nombre reste un nombre');
});

test('compte les avoirs en moins dans le journal des ventes', () => {
  const { factures } = jeu();
  const j = X.journalVentes(factures, X.periode('annee', '2026-01-01'), '2026-12-29');
  assert.deepStrictEqual([j.ht, j.tva, j.ttc], [140000, 23000, 163000]);
  assert.strictEqual(j.lignes.length, 4);
  assert.ok(j.lignes.every(l => l.length === j.lignes[0].length), 'mêmes colonnes partout');
  assert.strictEqual(X.journalVentes(factures, X.periode('mois', '2026-10-01'), '2026-12-29').factures.length, 1);
});

test('classe les recettes par date de paiement', () => {
  const { factures } = jeu();
  const l = X.livreRecettes(factures, X.periode('trimestre', '2026-12-01'));
  assert.deepStrictEqual(l.lignes.slice(1).map(x => [x[0], x[1], x[4]]), [['02/11/2026', 'F-2026-001', 1200], ['01/12/2026', 'F-2026-002', 275]]);
  assert.strictEqual(l.total, 147500);
});

test('sépare la TVA facturée de la TVA encaissée', () => {
  const { factures } = jeu();
  const novembre = X.tvaPeriode(factures, X.periode('mois', '2026-11-01'));
  assert.deepStrictEqual(novembre.facturee, [{ taux: 20, base: -10000, montant: -2000 }, { taux: 10, base: 50000, montant: 5000 }]);
  assert.deepStrictEqual(novembre.encaissee, [{ taux: 20, base: 100000, montant: 20000 }]);
});

test('compare les recettes aux bons plafonds', () => {
  const e = micro();
  const f = D.nouvelleFacture(e, { client: clientPro(e), date: '2026-05-01' });
  f.lignes = [ligne('Pose', 1, 30000, 0)];
  const factures = [];
  payer(emettre(factures, f, e), 3000000, '2026-05-20');
  assert.deepStrictEqual(X.plafonds(e, factures, '2026').map(p => [p.nom, p.plafond, p.valeur]), [['Franchise de TVA', 3750000, 3000000], ['Micro-entreprise', 8360000, 3000000]]);
  assert.deepStrictEqual(X.plafonds({ ...e, activite: 'vente' }, factures, '2026').map(p => p.plafond), [8500000, 20310000]);
  assert.deepStrictEqual(X.plafonds(societe(), factures, '2026'), []);
});

test('fabrique une archive zip que n’importe quel outil peut ouvrir', () => {
  const texte = t => new TextEncoder().encode(t);
  assert.strictEqual(X.crc32(texte('123456789')), 0xCBF43926);
  const fichiers = [{ nom: 'été.txt', octets: texte('bonjour') }, { nom: 'b.txt', octets: texte('') }];
  const z = X.zip(fichiers, new Date(2026, 11, 29, 10, 30, 0));
  const v = new DataView(z.buffer);
  const fin = z.length - 22;
  assert.strictEqual(v.getUint32(fin, true), 0x06054b50);
  assert.strictEqual(v.getUint16(fin + 10, true), 2);
  let p = v.getUint32(fin + 16, true);
  for (const f of fichiers) {
    assert.strictEqual(v.getUint32(p, true), 0x02014b50);
    const nom = v.getUint16(p + 28, true);
    const debut = v.getUint32(p + 42, true);
    assert.strictEqual(new TextDecoder().decode(z.subarray(p + 46, p + 46 + nom)), f.nom);
    assert.strictEqual(v.getUint32(debut, true), 0x04034b50);
    assert.deepStrictEqual([...z.subarray(debut + 30 + nom, debut + 30 + nom + f.octets.length)], [...f.octets]);
    assert.strictEqual(v.getUint32(p + 16, true), X.crc32(f.octets));
    p += 46 + nom;
  }
});

test('retrouve toutes les données dans une sauvegarde', () => {
  const donnees = creer('2026-12-29');
  const s = X.lireSauvegarde(X.sauvegarde(donnees));
  assert.strictEqual(s.total, somme(X.COLLECTIONS, c => donnees[c].length));
  for (const c of X.COLLECTIONS) assert.deepStrictEqual(s.donnees[c], JSON.parse(JSON.stringify(donnees[c])), c);
});

test('refuse un fichier qui n’est pas une sauvegarde', () => {
  for (const t of ['', '{', '[]', 'null', '{"a":1}', '{"format":"autre","donnees":{}}']) assert.throws(() => X.lireSauvegarde(t), /n’est pas une sauvegarde/, t);
  assert.throws(() => X.lireSauvegarde('{"format":"devis-factures","version":9,"donnees":{}}'), /version plus récente/);
  const louche = JSON.stringify({ format: 'devis-factures', version: 1, donnees: { clients: [{ id: '../x' }, { id: 'ok' }, null, 3], inconnu: [{ id: 'a' }] } });
  assert.deepStrictEqual([X.lireSauvegarde(louche).total, X.lireSauvegarde(louche).donnees.clients], [1, [{ id: 'ok' }]]);
});

lancer();
