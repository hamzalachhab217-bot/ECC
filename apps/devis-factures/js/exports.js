/*
 * Exports : journal des ventes, livre des recettes, fichiers zip, sauvegarde complète.
 */
(function (racine) {
  'use strict';

  const noeud = typeof module !== 'undefined' && module.exports;
  const O = noeud ? require('./outils.js') : racine.DF.outils;
  const C = noeud ? require('./calcul.js') : racine.DF.calcul;
  const D = noeud ? require('./documents.js') : racine.DF.documents;
  const L = noeud ? require('./mentions.js') : racine.DF.mentions;

  /* ---------- périodes ---------- */

  function periode(genre, reference) {
    const an = reference.slice(0, 4);
    const m = +reference.slice(5, 7);
    if (genre === 'annee') return { debut: an + '-01-01', fin: an + '-12-31', nom: 'Année ' + an, code: an };
    if (genre === 'trimestre') {
      const t = Math.ceil(m / 3);
      const debut = an + '-' + String(t * 3 - 2).padStart(2, '0') + '-01';
      return { debut, fin: O.finDeMois(O.ajouterMois(debut, 2)), nom: (t === 1 ? '1er' : t + 'e') + ' trimestre ' + an, code: an + '-T' + t };
    }
    const debut = reference.slice(0, 7) + '-01';
    const nom = O.moisLong(debut);
    return { debut, fin: O.finDeMois(debut), nom: nom[0].toUpperCase() + nom.slice(1), code: debut.slice(0, 7) };
  }

  function decaler(genre, reference, pas) {
    return O.ajouterMois(reference.slice(0, 7) + '-01', pas * (genre === 'annee' ? 12 : genre === 'trimestre' ? 3 : 1));
  }

  const dans = (date, p) => date >= p.debut && date <= p.fin;

  /* ---------- csv, lisible tel quel par Excel en français ---------- */

  function cellule(v) {
    if (typeof v === 'number') return String(v).replace('.', ',');
    let t = String(v === null || v === undefined ? '' : v);
    // un texte qui commence par = + - @ serait pris pour une formule
    if (/^[=+\-@\t\r]/.test(t)) t = '\'' + t;
    return /[";\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  }

  const csv = lignes => '\uFEFF' + lignes.map(l => l.map(cellule).join(';')).join('\r\n') + '\r\n';
  const e = centimes => Number((centimes / 100).toFixed(2));

  function journalVentes(factures, p, aujourdhui) {
    const choisies = factures.filter(f => f.etat === 'emise' && dans(f.date, p)).sort((a, b) => (a.date + a.numero < b.date + b.numero ? -1 : 1));
    const taux = [...new Set(choisies.flatMap(f => C.resume(f).parTaux.map(t => t.taux)))].sort((a, b) => a - b);
    const lignes = [['Numéro', 'Type', 'Date', 'Échéance', 'Client', 'SIREN client', 'Objet', 'Total HT',
      ...taux.flatMap(t => ['Base ' + O.nombre(t) + ' %', 'TVA ' + O.nombre(t) + ' %']), 'Total TVA', 'Total TTC', 'Retenue de garantie', 'Encaissé', 'Reste à encaisser', 'Statut']];
    for (const f of choisies) {
      const s = f.type === 'avoir' ? -1 : 1;
      const r = C.resume(f);
      const argent = f.type === 'avoir' ? { paye: 0, reste: 0 } : D.solde(f, factures, aujourdhui);
      lignes.push([f.numero, D.TYPES[f.type], O.dateFr(f.date), O.dateFr(f.echeance), (f.client && f.client.nom) || '', O.siren(f.client && f.client.siret), f.objet || '', e(s * r.ht),
        ...taux.flatMap(t => { const x = r.parTaux.find(q => q.taux === t); return x ? [e(s * x.ht), e(s * x.tva)] : [0, 0]; }),
        e(s * r.tva), e(s * r.ttc), e(r.retenue), e(argent.paye), e(argent.reste), D.statutFacture(f, factures, aujourdhui).texte]);
    }
    return { lignes, factures: choisies, ht: choisies.reduce((n, f) => n + (f.type === 'avoir' ? -1 : 1) * C.resume(f).ht, 0), tva: choisies.reduce((n, f) => n + (f.type === 'avoir' ? -1 : 1) * C.resume(f).tva, 0), ttc: choisies.reduce((n, f) => n + (f.type === 'avoir' ? -1 : 1) * C.resume(f).ttc, 0) };
  }

  /** Livre des recettes : obligatoire en micro-entreprise, un encaissement par ligne, dans l'ordre. */
  function livreRecettes(factures, p) {
    const recus = D.encaissements(factures).filter(r => dans(r.date, p));
    const lignes = [['Date', 'Facture', 'Client', 'Nature', 'Montant', 'Moyen de paiement', 'Note']];
    for (const r of recus) lignes.push([O.dateFr(r.date), r.facture.numero, r.client, L.NATURES[r.nature] || r.nature, e(r.montant), r.mode || '', r.note]);
    const parNature = {};
    for (const r of recus) parNature[r.nature] = (parNature[r.nature] || 0) + r.montant;
    return { lignes, recus, total: recus.reduce((s, r) => s + r.montant, 0), parNature };
  }

  /**
   * TVA de la période, taux par taux : facturée (d'après les dates de facture) et
   * encaissée (d'après les paiements reçus, chacun réparti comme sa facture).
   */
  function tvaPeriode(factures, p) {
    const facturee = new Map();
    const encaissee = new Map();
    const ajouter = (m, taux, base, montant) => { const t = m.get(taux) || { taux, base: 0, montant: 0 }; t.base += base; t.montant += montant; m.set(taux, t); };
    for (const f of factures) {
      if (f.etat !== 'emise' || !dans(f.date, p)) continue;
      for (const t of C.resume(f).parTaux) ajouter(facturee, t.taux, (f.type === 'avoir' ? -1 : 1) * t.ht, (f.type === 'avoir' ? -1 : 1) * t.tva);
    }
    for (const r of D.encaissements(factures)) {
      if (!dans(r.date, p)) continue;
      const total = C.resume(r.facture);
      if (!total.ttc) continue;
      const s = r.facture.type === 'avoir' ? -1 : 1;
      for (const t of total.parTaux) ajouter(encaissee, t.taux, (s * r.montant * t.ht) / total.ttc, (s * r.montant * t.tva) / total.ttc);
    }
    const ranger = m => [...m.values()].map(t => ({ taux: t.taux, base: Math.round(t.base), montant: Math.round(t.montant) })).filter(t => t.base || t.montant).sort((a, b) => b.taux - a.taux);
    return { facturee: ranger(facturee), encaissee: ranger(encaissee) };
  }

  /* Plafonds de chiffre d'affaires pour 2026, 2027 et 2028, en centimes. */
  const PLAFONDS = { micro: { services: 8360000, vente: 20310000 }, tva: { services: 3750000, vente: 8500000 } };

  /** Où en est l'année par rapport aux plafonds : liste de { nom, plafond, valeur }. */
  function plafonds(entreprise, factures, annee) {
    const { parNature, total } = livreRecettes(factures, periode('annee', annee + '-01-01'));
    // ce qui mêle travaux et fournitures compte avec les services, le plafond le plus bas
    const services = total - (parNature.biens || 0);
    const r = [];
    const suivre = (nom, genre) => {
      const vente = entreprise.activite === 'vente' || entreprise.activite === 'mixte';
      r.push({ nom, plafond: PLAFONDS[genre][vente ? 'vente' : 'services'], valeur: total });
      if (entreprise.activite === 'mixte') r.push({ nom: nom + ', part des services', plafond: PLAFONDS[genre].services, valeur: services });
    };
    if (entreprise.regimeTva === 'franchise') suivre('Franchise de TVA', 'tva');
    if (entreprise.forme === 'micro') suivre('Micro-entreprise', 'micro');
    return r;
  }

  /* ---------- zip sans compression : des PDF, déjà compacts ---------- */

  const TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();

  function crc32(octets) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < octets.length; i++) c = TABLE[(c ^ octets[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  /** fichiers : [{ nom, octets }] ; rend les octets de l'archive. */
  function zip(fichiers, date = new Date()) {
    const heure = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
    const jour = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
    const encodeur = new TextEncoder();
    const blocs = [];
    const annuaire = [];
    let position = 0;
    const champs = valeurs => {
      const b = new Uint8Array(valeurs.reduce((s, [taille]) => s + taille, 0));
      const v = new DataView(b.buffer);
      let i = 0;
      for (const [taille, valeur] of valeurs) { if (taille === 2) v.setUint16(i, valeur, true); else v.setUint32(i, valeur, true); i += taille; }
      return b;
    };
    for (const f of fichiers) {
      const nom = encodeur.encode(f.nom);
      const crc = crc32(f.octets);
      const n = f.octets.length;
      const commun = [[2, 20], [2, 0x0800], [2, 0], [2, heure], [2, jour], [4, crc], [4, n], [4, n], [2, nom.length], [2, 0]];
      blocs.push(champs([[4, 0x04034b50], ...commun]), nom, f.octets);
      annuaire.push(champs([[4, 0x02014b50], [2, 20], ...commun, [2, 0], [2, 0], [2, 0], [4, 0], [4, position]]), nom);
      position += 30 + nom.length + n;
    }
    const taille = annuaire.reduce((s, b) => s + b.length, 0);
    const fin = champs([[4, 0x06054b50], [2, 0], [2, 0], [2, fichiers.length], [2, fichiers.length], [4, taille], [4, position], [2, 0]]);
    const tous = [...blocs, ...annuaire, fin];
    const r = new Uint8Array(tous.reduce((s, b) => s + b.length, 0));
    let i = 0;
    for (const b of tous) { r.set(b, i); i += b.length; }
    return r;
  }

  /* ---------- sauvegarde ---------- */

  const FORMAT = 'devis-factures';
  const COLLECTIONS = ['entreprises', 'clients', 'articles', 'modeles', 'devis', 'factures', 'compteurs'];

  function sauvegarde(donnees) {
    const r = { format: FORMAT, version: 1, date: new Date().toISOString(), donnees: {} };
    for (const c of COLLECTIONS) r.donnees[c] = donnees[c] || [];
    return JSON.stringify(r, null, 1);
  }

  /** Lit une sauvegarde ; lève une erreur en français si le fichier n'en est pas une. */
  function lireSauvegarde(texte) {
    let r;
    try { r = JSON.parse(texte); } catch { throw new Error('Ce fichier n\u2019est pas une sauvegarde de l\u2019application.'); }
    if (!r || r.format !== FORMAT || typeof r.donnees !== 'object' || !r.donnees) throw new Error('Ce fichier n\u2019est pas une sauvegarde de l\u2019application.');
    if (r.version > 1) throw new Error('Cette sauvegarde vient d\u2019une version plus récente de l\u2019application.');
    const donnees = {};
    for (const c of COLLECTIONS) {
      const liste = Array.isArray(r.donnees[c]) ? r.donnees[c] : [];
      donnees[c] = liste.filter(d => d && typeof d === 'object' && /^[A-Za-z0-9_-]{1,64}$/.test(d.id || ''));
    }
    return { date: r.date, donnees, total: COLLECTIONS.reduce((s, c) => s + donnees[c].length, 0) };
  }

  const exportsApp = { periode, decaler, dans, csv, cellule, journalVentes, livreRecettes, tvaPeriode, plafonds, PLAFONDS, crc32, zip, sauvegarde, lireSauvegarde, COLLECTIONS };

  if (noeud) module.exports = exportsApp;
  else (racine.DF = racine.DF || {}).exports = exportsApp;
})(typeof globalThis !== 'undefined' ? globalThis : this);
