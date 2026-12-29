/**
 * Tests de apps/devis-factures/js/actions.js : ce que font les boutons, sur une base partagée imitée.
 *
 * Lancer : node tests/apps/devis-factures/actions.test.js
 */

const assert = require('assert');
const { C, D, banc, clientPro, ligne, micro, societe } = require('./banc');
const { baseCommune, chargerPage, jusqua } = require('./base-commune');

const { test, lancer } = banc('devis-factures : actions');
globalThis.location = { hash: '' };

/** Une page ouverte sur un appareil : ses propres actions, son propre magasin, la base commune. */
async function page(base) {
  const DF = chargerPage('ui', 'stockage', 'actions');
  const { actions: A, stockage, ui } = DF;
  A.messages = ui.messages;
  A.magasin.brancher(new stockage.DansClaude(base.lien().db));
  await jusqua(() => A.magasin.pret, 'données reçues');
  return A;
}

/** Entreprise, client et devis signé, enregistrés dans la base. */
async function chantier(A, e = societe()) {
  const client = clientPro(e);
  await A.garder('entreprises', e);
  await A.garder('clients', client);
  const devis = { ...D.nouveauDevis(e, { client, objet: 'Toiture' }), lignes: [ligne('Pose', 10, 100, 20)] };
  await A.garder('devis', devis);
  await A.signerDevis(await A.validerDevis(devis.id));
  return { e, client, devis: A.magasin.trouver('devis', devis.id) };
}

test('va du devis validé à la facture émise, avec ses numéros', async () => {
  const A = await page(baseCommune(21));
  const { e, devis } = await chantier(A);
  assert.match(devis.numero, /^D-\d{4}-001$/);
  assert.deepStrictEqual([devis.etat, devis.totaux.ttc, devis.emetteur.nom], ['signe', 120000, e.nom]);
  const f = D.factureSolde(devis, e, []);
  A.ouvrirNouveau(f);
  assert.strictEqual(globalThis.location.hash, 'facture-' + f.id);
  const emise = await A.emettre(f.id);
  assert.match(emise.numero, /^F-\d{4}-001$/);
  A.modifier(emise, { objet: 'Changé après coup' });
  await A.magasin.vider();
  assert.strictEqual(A.magasin.trouver('factures', f.id).objet, 'Toiture', 'une facture émise ne se modifie plus');
});

test('deux appareils ne peuvent pas facturer deux fois le même devis', async () => {
  const base = baseCommune(22);
  const telephone = await page(base);
  const { e, devis } = await chantier(telephone);
  const ordinateur = await page(base);
  const ids = [telephone, ordinateur].map(A => { const f = D.factureSolde(devis, e, []); A.garder('factures', f); return f.id; });
  const r = await Promise.allSettled([telephone.emettre(ids[0]), ordinateur.emettre(ids[1])]);
  assert.deepStrictEqual(r.map(x => x.status).sort(), ['fulfilled', 'rejected']);
  assert.match(r.find(x => x.status === 'rejected').reason.message, /déjà entièrement facturé/);
});

test('refuse un avoir plus grand que la facture', async () => {
  const A = await page(baseCommune(23));
  const { e, devis } = await chantier(A);
  const f = D.factureSolde(devis, e, []);
  await A.garder('factures', f);
  const emise = await A.emettre(f.id);
  const avoir = D.avoirPartiel(emise, e);
  avoir.lignes = [ligne('Geste', 1, 1500, 20)];
  await A.garder('factures', avoir);
  await assert.rejects(A.emettre(avoir.id), /dépasse ce qui reste/);
  await A.garder('factures', { ...avoir, lignes: [ligne('Geste', 1, 50, 20)] });
  assert.match((await A.emettre(avoir.id)).numero, /^A-\d{4}-001$/);
});

test('passer de la franchise à la TVA ne laisse rien partir à 0 %', async () => {
  const A = await page(baseCommune(24));
  const e = micro({ tauxDefaut: 10 });
  await A.garder('entreprises', e);
  const brouillon = { ...D.nouveauDevis(e, { objet: 'Peinture' }), lignes: [ligne('Murs', 1, 100, 0)] };
  await A.garder('devis', brouillon);
  A.garderArticle(e, brouillon.lignes[0]);
  A.garderModele(e, brouillon, 'Peinture');
  const reel = { ...e, regimeTva: 'reel' };
  await A.enregistrerEntreprise(reel);
  const { articles, modeles } = A.donneesDe(reel);
  const suivi = A.magasin.trouver('devis', brouillon.id);
  assert.deepStrictEqual([suivi.modeTva, suivi.lignes[0].tva], ['normale', 10]);
  assert.strictEqual(A.ligneDepuisArticle(articles[0], reel).tva, 10);
  assert.strictEqual(A.ligneDepuisArticle(articles[0], e).tva, 0);
  const duModele = A.devisDepuisModele(reel, modeles[0]);
  assert.deepStrictEqual([duModele.modeTva, duModele.lignes[0].tva, C.resume(duModele).ttc], ['normale', 10, 11000]);
});

test('une adresse corrigée arrive dans les brouillons, pas dans les documents émis', async () => {
  const A = await page(baseCommune(25));
  const { e, client, devis } = await chantier(A);
  const f = D.factureAcompte(devis, e, { type: 'pct', valeur: 30 });
  await A.garder('factures', f);
  await A.enregistrerClient({ ...client, adresse: '1 rue Neuve' });
  assert.strictEqual(A.magasin.trouver('factures', f.id).client.adresse, '1 rue Neuve');
  assert.strictEqual(A.magasin.trouver('devis', devis.id).client.adresse, client.adresse);
  assert.strictEqual(A.clientActuel(devis).client.adresse, '1 rue Neuve');
  assert.deepStrictEqual(A.clientActuel({ clientId: 'disparu' }), {});
});

test('installe l’exemple puis l’efface sans rien laisser', async () => {
  const base = baseCommune(26);
  const A = await page(base);
  await A.installerExemple();
  const e = A.entrepriseActive();
  assert.ok(e.exemple && A.donneesDe(e).factures.length > 3);
  await A.supprimerEntreprise(e.id);
  assert.deepStrictEqual([...base.docs.keys()], []);
});

lancer();
