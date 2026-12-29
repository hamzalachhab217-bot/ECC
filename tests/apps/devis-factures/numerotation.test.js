/**
 * Tests de la numérotation et de l'enregistrement : js/numerotation.js et js/stockage.js.
 * Une base partagée par plusieurs appareils est imitée ici, avec ses lenteurs et ses pannes.
 *
 * Lancer : node tests/apps/devis-factures/numerotation.test.js
 */

const assert = require('assert');
const { D, N, banc, clientPro, ligne, societe } = require('./banc');
const { baseCommune, chargerPage, copie, jusqua } = require('./base-commune');

const { Magasin, DansClaude, DansNavigateur, Souci } = chargerPage('stockage').stockage;
const { test, lancer } = banc('devis-factures : numéros et enregistrement');

async function appareil(base) {
  const m = new Magasin();
  m.lien = base.lien();
  m.brancher(new DansClaude(m.lien.db));
  await jusqua(() => m.pret, 'données reçues');
  return m;
}

function facture(e, date, numero) {
  const f = D.nouvelleFacture(e, { client: clientPro(e), date, objet: 'Travail ' + numero });
  f.lignes = [ligne('Travail ' + numero, 1, 100, 20)];
  return D.figer({ ...f, etat: 'emise' }, e);
}

test('suit une série par genre et par année', () => {
  const e = societe();
  assert.strictEqual(N.prochain(e, 'facture', '2026', []).numero, 'F-2026-001');
  assert.strictEqual(N.prochain(e, 'facture', '2026', ['F-2026-001', 'F-2026-009', 'F-2025-040', 'D-2026-030']).numero, 'F-2026-010');
  assert.strictEqual(N.prochain(e, 'facture', '2027', ['F-2026-009']).numero, 'F-2027-001');
  assert.strictEqual(N.prochain(e, 'devis', '2026', ['F-2026-009']).numero, 'D-2026-001');
  assert.strictEqual(N.prochain(e, 'facture', '2026', ['F-2026-999']).numero, 'F-2026-1000');
});

test('range acomptes, situations et soldes dans la série des factures', () => {
  assert.deepStrictEqual(['devis', 'facture', 'acompte', 'situation', 'solde', 'avoir'].map(type => N.genreDe({ type })), ['devis', 'facture', 'facture', 'facture', 'facture', 'avoir']);
});

test('ne reprend pas un numéro déjà donné, même si le document a disparu', () => {
  assert.strictEqual(N.prochain(societe(), 'facture', '2026', ['F-2026-002'], 7).numero, 'F-2026-008');
});

test('continue une série commencée ailleurs', () => {
  const e = societe({ numerotation: { devis: 'D', facture: 'fac', avoir: 'A', depart: { facture: { annee: '2026', rang: 48 } } } });
  assert.strictEqual(N.prochain(e, 'facture', '2026', []).numero, 'FAC-2026-048');
  assert.strictEqual(N.prochain(e, 'facture', '2026', ['FAC-2026-048']).numero, 'FAC-2026-049');
  assert.strictEqual(N.prochain(e, 'facture', '2027', []).numero, 'FAC-2027-001');
});

test('nettoie un préfixe douteux', () => {
  const e = societe({ numerotation: { facture: '<b> é ', devis: '', avoir: 'AV/2-' } });
  assert.strictEqual(N.prefixe(e, 'facture'), 'B');
  assert.strictEqual(N.prefixe(e, 'devis'), 'D');
  assert.strictEqual(N.prefixe(e, 'avoir'), 'AV/2');
});

test('connaît la date de la dernière facture de la série', () => {
  const liste = [{ numero: 'F-2026-001', date: '2026-02-01' }, { numero: 'F-2026-002', date: '2026-05-09' }, { numero: 'F-2025-080', date: '2025-12-31' }, { numero: '', date: '2026-12-31' }];
  assert.strictEqual(N.dateMinimale(societe(), 'facture', '2026', liste), '2026-05-09');
  assert.strictEqual(N.dateMinimale(societe(), 'facture', '2027', liste), '');
});

test('plusieurs factures émises en même temps sur une page se suivent sans doublon', async () => {
  const base = baseCommune(1);
  const m = await appareil(base);
  const e = societe();
  const recues = await Promise.all(Array.from({ length: 8 }, (_, i) => m.numeroter('factures', facture(e, '2026-12-01', i), e)));
  assert.deepStrictEqual(recues.map(f => f.numero).sort(), Array.from({ length: 8 }, (_, i) => 'F-2026-00' + (i + 1)));
});

test('deux appareils qui émettent ensemble ne prennent jamais le même numéro', async () => {
  const base = baseCommune(2);
  const [telephone, ordinateur] = await Promise.all([appareil(base), appareil(base)]);
  const e = societe();
  const lot = (m, debut) => Promise.all([0, 1].map(i => m.numeroter('factures', facture(e, '2026-12-01', debut + i), e)));
  const recues = (await Promise.all([lot(telephone, 0), lot(ordinateur, 10)])).flat();
  assert.deepStrictEqual(recues.map(f => f.numero).sort(), ['F-2026-001', 'F-2026-002', 'F-2026-003', 'F-2026-004']);
  assert.strictEqual([...base.docs.keys()].filter(k => k.startsWith('factures/')).length, 4);
});

test('demander deux fois le numéro d’une même facture n’en donne qu’un', async () => {
  const m = await appareil(baseCommune(3));
  const e = societe();
  const f = facture(e, '2026-12-01', 1);
  const [a, b] = await Promise.all([m.numeroter('factures', f, e), m.numeroter('factures', f, e)]);
  assert.deepStrictEqual([a.numero, b.numero], ['F-2026-001', 'F-2026-001']);
});

test('un refus au dernier moment ne consomme aucun numéro', async () => {
  const m = await appareil(baseCommune(4));
  const e = societe();
  await m.numeroter('factures', facture(e, '2026-12-10', 1), e);
  const vus = [];
  const verifier = dateMin => { vus.push(dateMin); throw new Souci('trop ancienne'); };
  await assert.rejects(m.numeroter('factures', facture(e, '2026-12-01', 2), e, { verifier }), /trop ancienne/);
  assert.deepStrictEqual(vus, ['2026-12-10']);
  assert.strictEqual((await m.numeroter('factures', facture(e, '2026-12-11', 3), e)).numero, 'F-2026-002');
});

test('deux suites réglées sur la même lettre se partagent les numéros', async () => {
  const m = await appareil(baseCommune(8));
  const e = societe();
  e.numerotation.avoir = 'F';
  const avoir = { ...facture(e, '2026-12-03', 2), type: 'avoir' };
  const numeros = [];
  for (const f of [facture(e, '2026-12-02', 1), avoir, facture(e, '2026-12-04', 3)]) numeros.push((await m.numeroter('factures', f, e)).numero);
  assert.deepStrictEqual(numeros, ['F-2026-001', 'F-2026-002', 'F-2026-003']);
});

test('ne donne pas de numéro tant que la dernière saisie n’est pas enregistrée', async () => {
  const base = baseCommune(9);
  const m = await appareil(base);
  const e = societe();
  const f = { ...facture(e, '2026-12-01', 1), etat: 'brouillon', objet: 'Dernière phrase' };
  m.differer('factures', f);
  base.pannes = 1;
  await assert.rejects(m.numeroter('factures', { ...f, etat: 'emise' }, e), Souci);
  assert.strictEqual(m.echecs.size, 1, 'la saisie reste à enregistrer');
  assert.strictEqual(base.docs.size, 0, 'aucun numéro pris');
  await m.recommencer();
  assert.deepStrictEqual([base.docs.get('factures/' + f.id).objet, base.docs.get('factures/' + f.id).numero], ['Dernière phrase', '']);
  assert.strictEqual((await m.numeroter('factures', { ...f, etat: 'emise' }, e)).numero, 'F-2026-001');
});

test('un brouillon resté sur un appareil n’efface jamais un numéro donné sur l’autre', async () => {
  for (const coupe of [false, true]) {
    const base = baseCommune(10);
    const [telephone, ordinateur] = await Promise.all([appareil(base), appareil(base)]);
    const e = societe();
    const f = { ...facture(e, '2026-12-01', 1), etat: 'brouillon' };
    await telephone.ecrire('factures', f);
    await jusqua(() => ordinateur.trouver('factures', f.id), 'brouillon sur l’ordinateur');
    // l'ordinateur n'arrive pas à enregistrer une phrase, puis le téléphone émet la facture
    base.pannes = 1;
    await assert.rejects(ordinateur.ecrire('factures', { ...f, objet: 'Trop tard' }), Souci);
    ordinateur.lien.coupe = coupe;
    await telephone.numeroter('factures', { ...f, etat: 'emise' }, e);
    if (!coupe) await jusqua(() => ordinateur.trouver('factures', f.id).numero, 'numéro sur l’ordinateur');
    await ordinateur.recommencer();
    assert.deepStrictEqual([base.docs.get('factures/' + f.id).numero, base.docs.get('factures/' + f.id).etat], ['F-2026-001', 'emise']);
    assert.deepStrictEqual([ordinateur.trouver('factures', f.id).numero, ordinateur.echecs.size], ['F-2026-001', 0]);
  }
});

test('relit les factures au moment d’émettre : deux soldes du même devis ne passent pas', async () => {
  const base = baseCommune(11);
  const [telephone, ordinateur] = await Promise.all([appareil(base), appareil(base)]);
  const e = societe();
  const devis = D.figer({ ...D.nouveauDevis(e, { client: clientPro(e) }), etat: 'signe', numero: 'D-2026-001', lignes: [ligne('Pose', 1, 100, 20)] }, e);
  const verifier = f => ({ verifier: (_, factures) => { const x = D.depassee(f, devis, factures); if (x) throw new Souci(x); } });
  const r = await Promise.allSettled([telephone, ordinateur].map(m => { const f = D.figer({ ...D.factureSolde(devis, e, []), etat: 'emise' }, e); return m.numeroter('factures', f, e, verifier(f)); }));
  assert.deepStrictEqual(r.map(x => x.status).sort(), ['fulfilled', 'rejected']);
  assert.match(r.find(x => x.status === 'rejected').reason.message, /déjà entièrement facturé/);
});

test('remettre une sauvegarde ne touche ni aux factures émises ni aux numéros donnés', async () => {
  const base = baseCommune(12);
  const m = await appareil(base);
  const e = societe();
  const f = { ...facture(e, '2026-12-01', 1), etat: 'brouillon' };
  const devis = { ...D.nouveauDevis(e, { objet: 'Avant' }), id: 'devis1' };
  const client = { ...clientPro(e), id: 'client1' };
  for (const [c, d] of [['entreprises', e], ['clients', client], ['factures', f], ['devis', devis]]) await m.ecrire(c, d);
  await jusqua(() => m.donnees.devis.length && m.donnees.factures.length && m.donnees.clients.length, 'tout reçu');
  const sauvegarde = globalThis.DF.exports.lireSauvegarde(globalThis.DF.exports.sauvegarde({ ...copie(m.donnees), compteurs: [{ id: e.id, series: { 'F-2026': 0, 'F-2025': 12 } }] }));
  await m.numeroter('factures', { ...f, etat: 'emise' }, e);
  await m.numeroter('devis', { ...devis, etat: 'valide' }, e);
  await m.ecrire('clients', { ...client, nom: 'Changé depuis' });
  await m.restaurer(sauvegarde.donnees);
  assert.deepStrictEqual([base.docs.get('factures/' + f.id).numero, base.docs.get('devis/devis1').numero], ['F-2026-001', 'D-2026-001']);
  assert.strictEqual(base.docs.get('clients/client1').nom, client.nom, 'le reste reprend son ancien contenu');
  assert.deepStrictEqual(base.docs.get('compteurs/' + e.id).series, { 'F-2026': 1, 'D-2026': 1, 'F-2025': 12 });
});

test('garde la saisie quand l’enregistrement échoue, puis la fait partir', async () => {
  const base = baseCommune(5);
  const m = await appareil(base);
  const e = societe();
  base.pannes = 1;
  await assert.rejects(m.ecrire('entreprises', e), x => x instanceof Souci && !/invalid_argument/.test(x.message));
  assert.strictEqual(m.trouver('entreprises', e.id).nom, e.nom);
  assert.strictEqual(m.echecs.size, 1);
  await m.recommencer();
  assert.strictEqual(m.echecs.size, 0);
  assert.strictEqual(base.docs.get('entreprises/' + e.id).nom, e.nom);
});

test('une frappe rapide ne fait qu’un enregistrement, avec le dernier texte', async () => {
  const base = baseCommune(6);
  const m = await appareil(base);
  const e = societe();
  for (const nom of ['E', 'Ex', 'Exemple']) m.differer('entreprises', { ...e, nom });
  assert.strictEqual(m.trouver('entreprises', e.id).nom, 'Exemple');
  await m.vider();
  assert.deepStrictEqual([base.ecritures, base.docs.get('entreprises/' + e.id).nom], [1, 'Exemple']);
});

test('refuse un document trop lourd avant de l’envoyer', async () => {
  const base = baseCommune(7);
  const m = await appareil(base);
  await assert.rejects(m.ecrire('entreprises', societe({ logo: { source: 'x'.repeat(260 * 1024) } })), /trop lourd/);
  assert.strictEqual(base.ecritures, 0);
});

test('signale une saisie trop lourde au lieu de l’oublier', async () => {
  const m = await appareil(baseCommune(13));
  const e = societe({ logo: { source: 'x'.repeat(260 * 1024) } });
  m.differer('entreprises', e);
  await m.vider();
  assert.deepStrictEqual([...m.echecs.keys()], ['entreprises/' + e.id]);
});

test('n’affiche pas une base vide tant que rien n’est confirmé', () => {
  const m = new Magasin();
  const recus = {};
  m.brancher({ ecouter(c, f) { recus[c] = f; } });
  for (const c of Object.keys(recus)) recus[c]([], false);
  assert.strictEqual(m.pret, false);
  recus.entreprises([societe()], false);
  assert.deepStrictEqual([m.pret, m.copieGardee], [false, true]);
  m.ouvrirSansAttendre();
  assert.deepStrictEqual([m.pret, m.copieGardee], [true, true]);
  for (const c of Object.keys(recus)) recus[c](m.donnees[c], true);
  assert.deepStrictEqual([m.pret, m.copieGardee], [true, false]);
});

test('hors de Claude, tout marche aussi sans mémoire durable', async () => {
  const m = new Magasin();
  const support = new DansNavigateur();
  support.durable = false; // comme un navigateur en navigation privée
  m.brancher(support);
  await jusqua(() => m.pret, 'données reçues');
  const e = societe();
  const recues = await Promise.all([1, 2, 3].map(i => m.numeroter('factures', facture(e, '2026-12-01', i), e)));
  assert.deepStrictEqual(recues.map(f => f.numero), ['F-2026-001', 'F-2026-002', 'F-2026-003']);
});

lancer();
