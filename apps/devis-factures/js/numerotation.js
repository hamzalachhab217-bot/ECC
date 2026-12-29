/*
 * Numéros de devis, de factures et d'avoirs : une suite par genre et par année,
 * sans trou ni doublon. Le numéro n'est donné qu'au moment où le document est validé.
 */
(function (racine) {
  'use strict';

  const GENRES = { devis: 'D', facture: 'F', avoir: 'A' };

  /** Un avoir a sa propre suite ; acomptes, situations et soldes suivent celle des factures. */
  const genreDe = doc => (doc.type === 'devis' ? 'devis' : doc.type === 'avoir' ? 'avoir' : 'facture');

  function prefixe(entreprise, genre) {
    const p = entreprise && entreprise.numerotation && entreprise.numerotation[genre];
    return String(p === undefined || p === null || p === '' ? GENRES[genre] : p).toUpperCase().replace(/[^A-Z0-9_/]/g, '').slice(0, 8) || GENRES[genre];
  }

  const format = (pre, annee, rang) => pre + '-' + annee + '-' + String(rang).padStart(3, '0');

  /** Rang d'un numéro dans la suite demandée, ou 0 s'il appartient à une autre suite. */
  function rang(numero, pre, annee) {
    const debut = pre + '-' + annee + '-';
    const n = String(numero || '');
    if (!n.startsWith(debut)) return 0;
    const suite = n.slice(debut.length);
    return /^\d+$/.test(suite) ? Number(suite) : 0;
  }

  /**
   * Prochain numéro libre. numeros : tous ceux déjà donnés pour cette entreprise.
   * plancher : dernier rang connu du compteur, au cas où un document aurait disparu.
   */
  function prochain(entreprise, genre, annee, numeros, plancher) {
    const pre = prefixe(entreprise, genre);
    let max = Number(plancher) || 0;
    for (const n of numeros) max = Math.max(max, rang(n, pre, annee));
    const depart = entreprise && entreprise.numerotation && entreprise.numerotation.depart && entreprise.numerotation.depart[genre];
    if (depart && String(depart.annee) === String(annee)) max = Math.max(max, (Number(depart.rang) || 1) - 1);
    return { numero: format(pre, annee, max + 1), rang: max + 1 };
  }

  /**
   * Une facture ne peut pas porter une date plus ancienne que la précédente de sa suite :
   * les numéros doivent se suivre dans l'ordre du temps.
   */
  function dateMinimale(entreprise, genre, annee, documents) {
    const pre = prefixe(entreprise, genre);
    let derniere = '';
    for (const d of documents) if (rang(d.numero, pre, annee) && d.date > derniere) derniere = d.date;
    return derniere;
  }

  const numerotation = { GENRES, genreDe, prefixe, format, rang, prochain, dateMinimale };

  if (typeof module !== 'undefined' && module.exports) module.exports = numerotation;
  else (racine.DF = racine.DF || {}).numerotation = numerotation;
})(typeof globalThis !== 'undefined' ? globalThis : this);
