/**
 * Tests de la mise en page et du PDF : js/mise-en-page.js et js/rendu-pdf.js.
 *
 * Lancer : node tests/apps/devis-factures/mise-en-page.test.js
 */

const assert = require('assert');
const path = require('path');
const zlib = require('zlib');
const { APP, D, banc, charger, clientParticulier, clientPro, emettre, ligne, micro, societe } = require('./banc');

const P = charger('mise-en-page');
const { creer } = charger('exemple');
const { test, lancer } = banc('devis-factures : mise en page et PDF');

const MARGE = 40;
const textes = page => page.objets.filter(o => o.genre === 'texte');
const tout = pages => pages.map(p => textes(p).map(o => o.texte).join('\n')).join('\n').replace(/[\u00A0\u202F]/g, ' ');

/** Rien ne doit sortir des marges ni passer sous le pied de page. */
function verifier(nom, { pages }) {
  pages.forEach((page, n) => {
    const pied = page.h - 44;
    for (const o of textes(page)) {
      const l = P.mesurer(o.texte, o.police, o.taille);
      const gauche = o.ancre === 'd' ? o.x - l : o.x;
      assert.ok(gauche >= MARGE - 0.5 && gauche + l <= page.l - MARGE + 0.5, `${nom}, page ${n + 1}, hors marge : ${o.texte}`);
      assert.ok(o.y > 0 && (o.y <= pied || o.taille < 7.5), `${nom}, page ${n + 1}, sous le pied de page : ${o.texte}`);
    }
    assert.ok(tout([page]).includes(`page ${n + 1}/${pages.length}`), nom + ' : numéro de page');
  });
}

function devis(lignes, champs) {
  const e = societe();
  const d = D.nouveauDevis(e, { client: clientParticulier(e), date: '2026-12-01', objet: 'Rénovation', ...champs });
  return [{ ...d, lignes }, e];
}

test('garde tout l’exemple dans les marges', () => {
  const x = creer('2026-12-29');
  for (const doc of [...x.devis, ...x.factures]) verifier(doc.numero || 'brouillon', P.composer(doc, x.entreprises[0]));
});

test('coupe proprement un devis de 150 lignes, avec l’en-tête du tableau sur chaque page', () => {
  const lignes = Array.from({ length: 150 }, (_, i) => (i % 25 ? ligne('Ouvrage numéro ' + i, 12.5, 1234.5, 20, { description: 'Description détaillée du travail à faire. '.repeat(1 + (i % 4)) }) : D.nouveauTitre('Partie ' + i)));
  const m = P.composer(...devis(lignes));
  verifier('long', m);
  assert.ok(m.pages.length > 4);
  assert.strictEqual(m.pages.filter(p => tout([p]).includes('Désignation')).length >= m.pages.length - 1, true);
  for (let i = 1; i < 25; i++) assert.ok(tout(m.pages).includes('Ouvrage numéro ' + i));
});

test('supporte des textes extrêmes', () => {
  const long = 'Anticonstitutionnellement'.repeat(12);
  const [d, e] = devis([ligne(long, 999999, 99999.9999, 20, { description: long }), ligne('\u{1F3E0} été → « fin »\tœuvre', 1, 1, 5.5)], { objet: long.slice(0, 200) });
  d.client = { ...d.client, nom: long.slice(0, 120), adresse: long.slice(0, 200) };
  d.conditions.notes = 'Phrase. '.repeat(900);
  verifier('extrême', P.composer(d, { ...e, nomCommercial: long.slice(0, 90), site: 'www.' + long.slice(0, 60) + '.fr' }));
});

test('un document vide s’affiche quand même', () => {
  const e = micro();
  verifier('vide', P.composer(D.nouveauDevis(e), e));
  assert.match(tout(P.composer(D.nouveauDevis(e), e).pages), /Client à choisir/);
});

test('imprime ce que la loi demande sur une facture en franchise', () => {
  const e = micro({ iban: 'FR7630006000011234567890189' });
  const f = emettre([], { ...D.nouvelleFacture(e, { client: clientPro(e), date: '2027-01-04', objet: 'Dossier' }), lignes: [ligne('Dossier', 1, 290, 0)] }, e);
  const t = tout(P.composer(f, e).pages);
  for (const morceau of ['N° F-2027-001', 'Marc Exemple EI', 'TVA non applicable, art. L. 233-3 du CIBS', 'SIRET 732 829 320 00074', 'Entreprise Générale Martin', 'Total à payer', '290,00 €', '40 €', 'Prestation de services']) assert.ok(t.includes(morceau), morceau);
  assert.ok(!t.includes('TVA 0 %'));
});

test('joint le formulaire de rétractation à un devis signé chez un particulier', () => {
  const l = [ligne('Pose', 1, 1000, 10)];
  assert.match(tout(P.composer(...devis(l, { horsEtablissement: true })).pages), /Formulaire de rétractation/);
  assert.doesNotMatch(tout(P.composer(...devis(l)).pages), /Formulaire de rétractation/);
});

test('garde le texte lisible sur toutes les couleurs d’entreprise', () => {
  for (const c of ['#ff6a13', '#ffe600', '#ffffff', '#000000', '#0b6e99', '#7f7f7f', '#00ff00']) {
    assert.ok(P.contraste(c, P.texteSur(c)) >= 4.5, 'texte sur ' + c);
    assert.ok(P.contraste(P.lisible(c, 4.5), '#ffffff') >= 4.45, c + ' assombrie sur blanc');
  }
});

test('fabrique un PDF avec le fichier Factur-X joint', async () => {
  const lib = nom => require(path.join(APP, 'lib', nom));
  const PDFLib = lib('pdf-lib.min.js');
  const module = lib('fontkit.min.js');
  const e = societe();
  const f = emettre([], { ...D.nouvelleFacture(e, { client: clientPro(e), date: '2026-12-01', objet: 'Pose' }), lignes: [ligne('Pose', 1, 1000, 20)] }, e);
  const m = P.composer(f, e);
  const xml = charger('facturx').xml(f, e);
  const octets = await charger('rendu-pdf').creer({
    pages: m.pages, xml, PDFLib, fontkit: module.default || module, donnees: lib('polices-pdf.js'), meta: { titre: 'Facture ' + f.numero, auteur: e.nom, sujet: f.objet }
  });
  const brut = Buffer.from(octets).toString('latin1');
  assert.ok(brut.startsWith('%PDF-1.'));
  const relu = await PDFLib.PDFDocument.load(octets, { updateMetadata: false });
  assert.deepStrictEqual([relu.getPageCount(), relu.getTitle()], [m.pages.length, 'Facture F-2026-001']);
  const { PDFName, PDFRawStream } = PDFLib;
  const flux = relu.context.enumerateIndirectObjects().map(o => o[1]).filter(o => o instanceof PDFRawStream);
  const joint = flux.find(s => String(s.dict.get(PDFName.of('Type'))) === '/EmbeddedFile');
  assert.ok(joint, 'fichier joint');
  const contenu = Buffer.from(joint.contents);
  assert.strictEqual((String(joint.dict.get(PDFName.of('Filter'))) === '/FlateDecode' ? zlib.inflateSync(contenu) : contenu).toString('utf8'), xml);
});

lancer();
