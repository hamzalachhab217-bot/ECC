/*
 * Calculs d'un devis, d'une facture ou d'un avoir.
 *
 * Tous les montants sont en centimes entiers. Les règles suivent la norme européenne
 * EN 16931, celle de la facture électronique :
 *   - total d'une ligne = quantité × prix, arrondi au centime, moins sa remise arrondie ;
 *   - la remise globale est partagée entre les taux de TVA, au centime près ;
 *   - la TVA se calcule une fois par taux, sur la base de ce taux ;
 *   - la retenue de garantie ne change ni le HT, ni la TVA, ni le TTC : elle baisse
 *     seulement le net à payer maintenant.
 */
(function (racine) {
  'use strict';

  /** Nombre décimal vers un entier exact, décalé de « decimales » chiffres. */
  function entier(valeur, decimales) {
    const n = Number(valeur);
    // au-delà, toFixed écrirait « 1e+21 » : un chiffre resté appuyé ne doit pas casser l'écran
    if (!Number.isFinite(n) || Math.abs(n) >= 1e15) return 0n;
    return BigInt(n.toFixed(decimales).replace('.', ''));
  }

  /** Division arrondie au plus proche ; la moitié s'éloigne de zéro, comme en comptabilité. */
  function diviser(a, b) {
    const negatif = (a < 0n) !== (b < 0n);
    const x = a < 0n ? -a : a;
    const y = b < 0n ? -b : b;
    const q = (2n * x + y) / (2n * y);
    return negatif ? -q : q;
  }

  /** quantité × prix unitaire en euros, en centimes. */
  function produit(quantite, prix) {
    return Number(diviser(entier(quantite, 4) * entier(prix, 4), 1000000n));
  }

  /** taux % d'un montant en centimes. */
  function pourcent(centimes, taux) {
    return Number(diviser(BigInt(Math.round(centimes)) * entier(taux, 6), 100000000n));
  }

  /** a × num / den, en centimes. */
  function prorata(centimes, num, den) {
    if (!den) return 0;
    return Number(diviser(BigInt(Math.round(centimes)) * BigInt(Math.round(num)), BigInt(Math.round(den))));
  }

  /** Partage un total selon des poids ; la somme des parts vaut toujours le total. */
  function repartir(total, poids) {
    const somme = poids.reduce((s, p) => s + p, 0);
    if (!somme || !total) return poids.map(() => 0);
    const signe = Math.sign(total) * Math.sign(somme);
    const t = BigInt(Math.abs(Math.round(total)));
    const s = BigInt(Math.abs(somme));
    const parts = poids.map((p, i) => {
      const x = t * BigInt(Math.round(p * Math.sign(somme)));
      let q = x / s;
      let r = x % s;
      if (r < 0n) { r += s; q -= 1n; }
      return { i, q: Number(q), r };
    });
    let reste = Math.abs(Math.round(total)) - parts.reduce((n, p) => n + p.q, 0);
    for (const p of [...parts].sort((a, b) => (a.r === b.r ? a.i - b.i : a.r > b.r ? -1 : 1))) {
      if (reste <= 0) break;
      p.q += 1;
      reste -= 1;
    }
    return parts.map(p => p.q * signe || 0);
  }

  const estLigne = l => !l.type || l.type === 'ligne';
  const aUnPrix = l => l.prix !== null && l.prix !== undefined && l.prix !== '';

  /** Taux de TVA qui compte vraiment pour cette ligne, selon le régime du document. */
  function tauxDe(ligne, modeTva) {
    return modeTva === 'normale' || !modeTva ? Number(ligne.tva) || 0 : 0;
  }

  function calculerLigne(ligne, doc) {
    const quantite = ligne.quantite === null || ligne.quantite === undefined || ligne.quantite === '' ? 1 : ligne.quantite;
    const brut = produit(quantite, ligne.prix || 0);
    const remise = pourcent(brut, ligne.remise || 0);
    const marche = brut - remise;
    const r = { id: ligne.id, quantite: Number(quantite), brut, remise, marche, net: marche, taux: tauxDe(ligne, doc.modeTva), option: !!ligne.option };
    if (doc.avancement) {
      r.cumul = pourcent(marche, ligne.cumul || 0);
      r.deja = pourcent(marche, ligne.precedent || 0);
      r.net = r.cumul - r.deja;
    }
    return r;
  }

  function montantRemise(remise, total) {
    if (!remise || !remise.valeur || total <= 0) return 0;
    const m = remise.type === 'montant' ? Math.round(remise.valeur * 100) : pourcent(total, remise.valeur);
    return Math.max(0, Math.min(m, total));
  }

  /**
   * Partage la remise globale entre les taux. En facture d'avancement, on prend la remise
   * due sur le cumul, moins celle déjà accordée : la somme des situations retombe sur le devis.
   */
  function remisesParTaux(doc, lignes, taux) {
    const somme = (cle, t) => lignes.filter(l => l.taux === t).reduce((s, l) => s + l[cle], 0);
    const total = cle => lignes.reduce((s, l) => s + l[cle], 0);
    if (!doc.avancement) {
      return repartir(montantRemise(doc.remise, total('net')), taux.map(t => somme('net', t)));
    }
    const marche = total('marche');
    const entiere = montantRemise(doc.remise, marche);
    const surCumul = repartir(prorata(entiere, total('cumul'), marche), taux.map(t => somme('cumul', t)));
    const surDeja = repartir(prorata(entiere, total('deja'), marche), taux.map(t => somme('deja', t)));
    return surCumul.map((v, i) => v - surDeja[i]);
  }

  /**
   * Calcule tout le document.
   * doc : { lignes, remise, modeTva, avancement, deductions, retenue, acompte }
   */
  function calculer(doc) {
    const source = (doc.lignes || []).filter(l => l);
    const parId = new Map();
    const comptees = [];
    const options = [];
    const sections = [];
    let section = null;
    let sansPrix = 0;

    for (const l of source) {
      if (l.type === 'titre') {
        section = { id: l.id, titre: l.designation || '', total: 0, lignes: 0 };
        sections.push(section);
        continue;
      }
      if (!estLigne(l)) continue;
      const r = calculerLigne(l, doc);
      r.sansPrix = !aUnPrix(l);
      parId.set(l.id, r);
      if (r.option) { options.push(r); continue; }
      if (r.sansPrix) sansPrix += 1;
      comptees.push(r);
      if (section) { section.total += r.net; section.lignes += 1; }
    }

    const sousTotal = comptees.reduce((s, l) => s + l.net, 0);
    const deductions = doc.deductions || [];
    const taux = [...new Set([...comptees.map(l => l.taux), ...deductions.flatMap(d => d.parts.map(p => (doc.modeTva && doc.modeTva !== 'normale' ? 0 : p.taux)))])].sort((a, b) => a - b);
    const remises = remisesParTaux(doc, comptees, taux);
    const remise = remises.reduce((s, r) => s + r, 0);

    const deduit = deductions.map(d => ({ ...d, ht: d.parts.reduce((s, p) => s + p.ht, 0) }));
    const totalDeduit = deduit.reduce((s, d) => s + d.ht, 0);

    const tva = taux.map((t, i) => {
      const lignes = comptees.filter(l => l.taux === t).reduce((s, l) => s + l.net, 0);
      const moins = deductions.reduce((s, d) => s + d.parts.filter(p => (doc.modeTva && doc.modeTva !== 'normale' ? 0 : p.taux) === t).reduce((n, p) => n + p.ht, 0), 0);
      const base = lignes - remises[i] - moins;
      return { taux: t, lignes, remise: remises[i], deduit: moins, base, montant: pourcent(base, t) };
    });

    const ht = tva.reduce((s, t) => s + t.base, 0);
    const totalTva = tva.reduce((s, t) => s + t.montant, 0);
    const ttc = ht + totalTva;

    const r = {
      lignes: parId, comptees, options, sections, sansPrix,
      sousTotal, remise, deductions: deduit, totalDeduit,
      tva, ht, totalTva, ttc,
      optionsHt: options.reduce((s, o) => s + o.net, 0),
      retenue: 0, net: ttc, acompte: 0
    };
    if (doc.avancement) {
      r.marche = comptees.reduce((s, l) => s + l.marche, 0);
      r.cumul = comptees.reduce((s, l) => s + l.cumul, 0);
      r.deja = comptees.reduce((s, l) => s + l.deja, 0);
    }
    if (doc.retenue && ttc > 0) {
      r.retenue = doc.retenue.montant !== undefined && doc.retenue.montant !== null
        ? Math.min(doc.retenue.montant, ttc)
        : pourcent(ttc, doc.retenue.taux || 0);
      r.net = ttc - r.retenue;
    }
    if (doc.acompte && doc.acompte.valeur > 0) {
      r.acompte = doc.acompte.type === 'montant' ? Math.min(Math.round(doc.acompte.valeur * 100), ttc) : pourcent(ttc, doc.acompte.valeur);
    }
    return r;
  }

  /** Les quatre montants à garder sur le document, pour les listes et les exports. */
  function resume(doc) {
    const c = calculer(doc);
    return {
      ht: c.ht, tva: c.totalTva, ttc: c.ttc, net: c.net, retenue: c.retenue,
      parTaux: c.tva.map(t => ({ taux: t.taux, ht: t.base, tva: t.montant }))
    };
  }

  const calcul = { produit, pourcent, prorata, repartir, calculerLigne, montantRemise, calculer, resume, estLigne, aUnPrix, tauxDe };

  if (typeof module !== 'undefined' && module.exports) module.exports = calcul;
  else (racine.DF = racine.DF || {}).calcul = calcul;
})(typeof globalThis !== 'undefined' ? globalThis : this);
