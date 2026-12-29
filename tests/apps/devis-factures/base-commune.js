/*
 * Une base partagée par plusieurs appareils, imitée pour les tests : mêmes appels que celle
 * de Claude, réponses en retard, pannes et coupures. Ce fichier n'est pas un test.
 */

const { N, charger, hasard } = require('./banc');

const attendre = ms => new Promise(r => setTimeout(r, ms));
const copie = x => JSON.parse(JSON.stringify(x));

function baseCommune(graine) {
  const h = hasard(graine);
  const docs = new Map();
  const baux = new Map();
  const ecoutes = new Set();
  const etat = { docs, pannes: 0, ecritures: 0 };
  const erreur = code => Object.assign(new Error(code), { code });
  const retard = () => attendre(h.entier(1, 6));
  const vue = c => ({ docs: [...docs].filter(([k]) => k.startsWith(c + '/')).map(([k, v]) => ({ id: k.split('/')[1], data: () => copie(v) })), metadata: { fromCache: false } });
  const prevenir = c => { for (const e of ecoutes) if (e.c === c) setTimeout(() => { if (!e.lien.coupe) e.f(vue(c)); }, h.entier(1, 5)); };
  const panne = () => { if (etat.pannes > 0) { etat.pannes -= 1; throw erreur('invalid_argument'); } };

  /** Accès d'un appareil. lien.coupe : il peut écrire, mais n'apprend plus ce que font les autres. */
  etat.lien = () => {
    const lien = { coupe: false };
    /** Fin de la coupure : l'appareil reçoit d'un coup tout ce qu'il a manqué. */
    lien.rebrancher = () => { lien.coupe = false; for (const e of ecoutes) if (e.lien === lien) e.f(vue(e.c)); };
    lien.db = {
      collection: c => ({
        onSnapshot(f) { const e = { c, f, lien }; ecoutes.add(e); setTimeout(() => f(vue(c)), 1); return () => ecoutes.delete(e); },
        async get() { await retard(); return vue(c); }
      }),
      doc: k => ({
        async get() { await retard(); const v = docs.get(k); return { exists: !!v, data: () => copie(v) }; },
        async set(v) { await retard(); panne(); docs.set(k, copie(v)); etat.ecritures += 1; prevenir(k.split('/')[0]); },
        async delete() { await retard(); docs.delete(k); prevenir(k.split('/')[0]); },
        async acquire({ holder }) {
          await retard();
          const b = baux.get(k);
          if (b && b.holder !== holder && b.fin > Date.now()) return { acquired: false };
          baux.set(k, { holder, fin: Date.now() + 150 }); // bail court, pour des tests rapides
          return { acquired: true };
        }
      })
    };
    return lien;
  };
  return etat;
}

/** Les modules de la page qui touchent aux données lisent leurs voisins dans l'objet global DF. */
function chargerPage(...noms) {
  globalThis.DF = {
    outils: charger('outils'), calcul: charger('calcul'), documents: charger('documents'), mentions: charger('mentions'),
    numerotation: N, exports: charger('exports'), exemple: charger('exemple')
  };
  const { APP } = require('./banc');
  for (const nom of noms) {
    if (nom === 'ui') { globalThis.DF.ui = interfaceMuette(); continue; }
    delete require.cache[require.resolve(`${APP}/js/${nom}.js`)];
    charger(nom);
  }
  return globalThis.DF;
}

/** À la place de l'écran : retient les messages montrés à la personne. */
function interfaceMuette() {
  const messages = [];
  return {
    messages,
    annoncer: texte => { messages.push(texte); },
    async tenter(action) { try { await action(); return true; } catch (e) { messages.push(e.message); return false; } }
  };
}

/** Attend qu'une condition soit vraie, sans dépasser deux secondes. */
async function jusqua(condition, quoi) {
  for (const fin = Date.now() + 2000; !condition();) {
    if (Date.now() > fin) throw new Error('toujours pas : ' + quoi);
    await attendre(2);
  }
}

module.exports = { attendre, baseCommune, chargerPage, copie, jusqua };
