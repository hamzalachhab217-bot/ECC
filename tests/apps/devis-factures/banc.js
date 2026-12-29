/*
 * Banc d'essai commun aux tests de l'application « devis-factures ».
 * Ce fichier n'est pas un test : run-all.js ne lance que les *.test.js.
 */

const path = require('path');

const APP = path.resolve(__dirname, '../../../apps/devis-factures');
const charger = nom => require(path.join(APP, 'js', nom + '.js'));

/** Range les tests, les joue dans l'ordre et affiche le bilan attendu par run-all.js. */
function banc(titre) {
  const tests = [];
  return {
    test(nom, jouer) { tests.push([nom, jouer]); },
    async lancer() {
      console.log(`\n=== ${titre} ===\n`);
      let reussis = 0;
      let rates = 0;
      for (const [nom, jouer] of tests) {
        try {
          await jouer();
          console.log(`  ✓ ${nom}`);
          reussis += 1;
        } catch (e) {
          console.log(`  ✗ ${nom}`);
          console.log(`    Error: ${e.message}`);
          rates += 1;
        }
      }
      console.log(`\nPassed: ${reussis}`);
      console.log(`Failed: ${rates}`);
      console.log(`Total:  ${reussis + rates}\n`);
      process.exit(rates ? 1 : 0);
    }
  };
}

/** Suite de nombres toujours la même pour une graine donnée : un échec peut être rejoué. */
function hasard(graine) {
  let a = graine >>> 0;
  const suivant = () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    entier: (min, max) => min + Math.floor(suivant() * (max - min + 1)),
    parmi: liste => liste[Math.floor(suivant() * liste.length)],
    oui: chance => suivant() < chance
  };
}

const D = charger('documents');
const C = charger('calcul');
const N = charger('numerotation');

/** Une société inventée, au réel, avec tout ce qu'il faut pour émettre. */
const societe = champs => D.nouvelleEntreprise({
  nom: 'Exemple Rénovation', forme: 'sarl', capital: '10 000', adresse: '12 rue des Tilleuls', codePostal: '60000', ville: 'Beauvais',
  siret: '732 829 320 00074', rcs: 'RCS Beauvais 732 829 320', tvaIntra: 'FR44732829320', telephone: '0600000000', email: 'contact@exemple.fr',
  regimeTva: 'reel', tauxDefaut: 10, iban: 'FR7630006000011234567890189', bic: 'AGRIFRPP', titulaire: 'Exemple Rénovation',
  assurance: { assureur: 'Assureur Exemple', contrat: '123', zone: 'France métropolitaine' },
  mediateur: { nom: 'Médiateur Exemple', adresse: '', site: 'mediateur.exemple.fr' },
  dechets: { point: 'Déchèterie Exemple', adresse: 'Beauvais', type: 'plateforme de tri', tri: 'tri sur place' }, ...champs
});

const micro = champs => D.nouvelleEntreprise({
  nom: 'Marc Exemple', adresse: '3 place de l’Église', codePostal: '60000', ville: 'Beauvais', siret: '732 829 320 00074', ...champs
});

const clientPro = e => D.nouveauClient(e.id, {
  type: 'pro', nom: 'Entreprise Générale Martin', adresse: '45 avenue de la République', codePostal: '95000', ville: 'Cergy',
  siret: '356 000 000 00048', tvaIntra: 'FR39356000000', telephone: '0600000001', email: 'martin@exemple.fr'
});

const clientParticulier = e => D.nouveauClient(e.id, {
  type: 'particulier', nom: 'Mme Claire Durand', adresse: '8 allée des Rosiers', codePostal: '60200', ville: 'Compiègne', telephone: '0600000002'
});

const ligne = (designation, quantite, prix, tva, champs) => D.nouvelleLigne({ designation, quantite, prix, tva, ...champs });

/** Émet un document comme le fait l'application : numéro suivant, puis montants figés. */
function emettre(liste, doc, e) {
  const genre = N.genreDe(doc);
  const freres = liste.filter(d => N.genreDe(d) === genre).map(d => d.numero);
  const numero = N.prochain(e, genre, doc.date.slice(0, 4), freres).numero;
  const fini = D.figer({ ...doc, numero, etat: doc.type === 'devis' ? 'valide' : 'emise' }, e);
  liste.push(fini);
  return fini;
}

const payer = (doc, montant, date) => { doc.paiements = [...(doc.paiements || []), { id: 'p' + (doc.paiements || []).length, date, montant, mode: 'Virement', note: '' }]; return doc; };
const somme = (liste, f) => liste.reduce((s, x) => s + f(x), 0);

module.exports = { APP, C, D, N, banc, charger, clientParticulier, clientPro, emettre, hasard, ligne, micro, payer, societe, somme };
