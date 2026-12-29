/*
 * Petits outils partagés : nombres et montants à la française, dates, contrôles
 * de SIRET et d'IBAN, recherche sans accents. Aucune dépendance, aucun accès à la page.
 */
(function (racine) {
  'use strict';

  const INSECABLE = '\u00A0';
  const FINE = '\u202F';

  /** « : », « ? », « € »… ne commencent jamais une ligne : l'espace qui les précède devient insécable. */
  const souder = texte => texte.replace(/ (?=[:;!?%€»])/g, INSECABLE).replace(/« /g, '«' + INSECABLE);

  /* ---------- nombres ---------- */

  function grouper(entier) {
    return entier.replace(/\B(?=(\d{3})+(?!\d))/g, FINE);
  }

  /** 123456 (centimes) devient « 1 234,56 € ». */
  function euros(centimes, options) {
    const { symbole = true, signe = false } = options || {};
    const n = Math.round(Number(centimes) || 0);
    const abs = Math.abs(n);
    const texte = grouper(String(Math.floor(abs / 100))) + ',' + String(abs % 100).padStart(2, '0');
    const avant = n < 0 ? '\u2212' : signe && n > 0 ? '+' : '';
    return avant + texte + (symbole ? INSECABLE + '€' : '');
  }

  /** Montant arrondi à l'euro, pour les grands chiffres de l'accueil. */
  function eurosRonds(centimes) {
    const n = Math.round((Number(centimes) || 0) / 100);
    return (n < 0 ? '\u2212' : '') + grouper(String(Math.abs(n))) + INSECABLE + '€';
  }

  /** 12.5 devient « 12,5 » ; decimalesMin garde les zéros utiles (« 12,50 »). */
  function nombre(valeur, decimalesMax = 4, decimalesMin = 0) {
    const n = Number(valeur);
    if (!Number.isFinite(n)) return '';
    let [entier, dec = ''] = Math.abs(n).toFixed(decimalesMax).split('.');
    while (dec.length > decimalesMin && dec.endsWith('0')) dec = dec.slice(0, -1);
    entier = grouper(entier);
    const nul = Number(n.toFixed(decimalesMax)) === 0;
    return (n < 0 && !nul ? '\u2212' : '') + entier + (dec ? ',' + dec : '');
  }

  /** Prix unitaire en euros : au moins deux décimales, quatre au plus. */
  function prix(valeur) {
    return valeur === null || valeur === undefined || valeur === '' ? '' : nombre(valeur, 4, 2) + INSECABLE + '€';
  }

  /** Lit « 1 234,50 », « 1234.5 », « 12 € » ; rend null si ce n'est pas un nombre. */
  function lireNombre(texte) {
    if (typeof texte === 'number') return Number.isFinite(texte) ? texte : null;
    let t = String(texte === null || texte === undefined ? '' : texte)
      .replace(/[\s\u00A0\u202F\u2009€%]/g, '')
      .replace(/\u2212/g, '-');
    if (!t) return null;
    if (t.includes(',') && t.includes('.')) {
      // « 1.234,50 » ou « 1,234.50 » : le dernier signe est la virgule décimale
      t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
    } else {
      t = t.replace(',', '.');
    }
    return /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : null;
  }

  /** Lit un montant en euros et le rend en centimes. */
  function lireCentimes(texte) {
    const n = lireNombre(texte);
    return n === null ? null : Math.round(Number((n * 100).toFixed(4)));
  }

  /* ---------- dates : toujours des textes AAAA-MM-JJ, sans heure ni fuseau ---------- */

  const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const MOIS_COURTS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

  const deux = n => String(n).padStart(2, '0');

  function isoDe(date) {
    return date.getFullYear() + '-' + deux(date.getMonth() + 1) + '-' + deux(date.getDate());
  }

  /** La date du jour chez la personne, jamais en heure universelle. */
  function aujourdhui() {
    return isoDe(new Date());
  }

  function dateValide(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return false;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
  }

  const enUtc = iso => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  const deUtc = ms => new Date(ms).toISOString().slice(0, 10);

  function ajouterJours(iso, jours) {
    return dateValide(iso) ? deUtc(enUtc(iso) + Math.round(jours) * 86400000) : '';
  }

  function finDeMois(iso) {
    return dateValide(iso) ? deUtc(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7), 0)) : '';
  }

  /** Même jour, n mois plus tard ; le 31 devient le dernier jour du mois s'il n'existe pas. */
  function ajouterMois(iso, mois) {
    if (!dateValide(iso)) return '';
    const total = +iso.slice(0, 4) * 12 + (+iso.slice(5, 7) - 1) + mois;
    const an = Math.floor(total / 12);
    const m = total % 12;
    const dernier = new Date(Date.UTC(an, m + 1, 0)).getUTCDate();
    return an + '-' + deux(m + 1) + '-' + deux(Math.min(+iso.slice(8, 10), dernier));
  }

  /** Nombre de jours de a vers b (négatif si b est avant a). */
  function ecartJours(a, b) {
    return dateValide(a) && dateValide(b) ? Math.round((enUtc(b) - enUtc(a)) / 86400000) : 0;
  }

  function dateFr(iso) {
    return dateValide(iso) ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '';
  }

  function dateLongue(iso) {
    if (!dateValide(iso)) return '';
    const j = +iso.slice(8, 10);
    return (j === 1 ? '1er' : j) + ' ' + MOIS[+iso.slice(5, 7) - 1] + ' ' + iso.slice(0, 4);
  }

  /** « 12 mars », ou « 12 mars 2025 » si ce n'est pas l'année en cours. */
  function dateCourte(iso, reference) {
    if (!dateValide(iso)) return '';
    const an = (reference || aujourdhui()).slice(0, 4);
    const j = +iso.slice(8, 10);
    return j + ' ' + MOIS_COURTS[+iso.slice(5, 7) - 1] + (iso.slice(0, 4) === an ? '' : ' ' + iso.slice(0, 4));
  }

  function moisLong(isoOuMois) {
    const m = /^(\d{4})-(\d{2})/.exec(isoOuMois || '');
    return m ? MOIS[+m[2] - 1] + ' ' + m[1] : '';
  }

  /* ---------- identifiants et contrôles ---------- */

  /** Identifiant court, en minuscules et chiffres : il peut servir dans une adresse #devis-… */
  function id() {
    const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
    const octets = new Uint8Array(12);
    if (racine.crypto && racine.crypto.getRandomValues) racine.crypto.getRandomValues(octets);
    else for (let i = 0; i < octets.length; i++) octets[i] = Math.floor(Math.random() * 256);
    return Array.from(octets, o => alphabet[o % alphabet.length]).join('');
  }

  const chiffres = t => String(t || '').replace(/\D/g, '');

  function luhn(numero) {
    let somme = 0;
    for (let i = 0; i < numero.length; i++) {
      let c = +numero[numero.length - 1 - i];
      if (i % 2) { c *= 2; if (c > 9) c -= 9; }
      somme += c;
    }
    return somme % 10 === 0;
  }

  function sirenValide(t) {
    const n = chiffres(t);
    return n.length === 9 && luhn(n);
  }

  function siretValide(t) {
    const n = chiffres(t);
    if (n.length !== 14) return false;
    if (luhn(n)) return true;
    // établissements de La Poste : la somme des chiffres est un multiple de 5
    return n.startsWith('356000000') && [...n].reduce((s, c) => s + +c, 0) % 5 === 0;
  }

  /** Rend le SIREN à partir d'un SIREN ou d'un SIRET. */
  function siren(t) {
    const n = chiffres(t);
    return n.length === 14 || n.length === 9 ? n.slice(0, 9) : '';
  }

  function formatSiret(t) {
    const n = chiffres(t);
    if (n.length === 14) return n.replace(/(\d{3})(\d{3})(\d{3})(\d{5})/, '$1 $2 $3 $4');
    if (n.length === 9) return n.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3');
    return String(t || '').trim();
  }

  /** Numéro de TVA français déduit du SIREN. */
  function tvaDepuisSiren(t) {
    const n = siren(t);
    if (!n) return '';
    const cle = (12 + 3 * (Number(n) % 97)) % 97;
    return 'FR' + deux(cle) + n;
  }

  function formatTva(t) {
    const n = String(t || '').replace(/\s/g, '').toUpperCase();
    return /^FR[0-9A-Z]{2}\d{9}$/.test(n) ? n.replace(/^(FR)(..)(\d{3})(\d{3})(\d{3})$/, '$1 $2 $3 $4 $5') : n;
  }

  const nettoyerIban = t => String(t || '').replace(/[^0-9a-z]/gi, '').toUpperCase();

  function ibanValide(t) {
    const n = nettoyerIban(t);
    if (!/^[A-Z]{2}\d{2}[0-9A-Z]{11,30}$/.test(n)) return false;
    if (n.startsWith('FR') && n.length !== 27) return false;
    let reste = 0;
    for (const c of n.slice(4) + n.slice(0, 4)) {
      const v = c >= 'A' ? String(c.charCodeAt(0) - 55) : c;
      for (const d of v) reste = (reste * 10 + +d) % 97;
    }
    return reste === 1;
  }

  const formatIban = t => nettoyerIban(t).replace(/(.{4})(?=.)/g, '$1 ');

  function formatTelephone(t) {
    const n = String(t || '').replace(/[^\d+]/g, '');
    if (/^0\d{9}$/.test(n)) return n.replace(/(\d{2})(?=\d)/g, '$1 ');
    if (/^\+33\d{9}$/.test(n)) return ('0' + n.slice(3)).replace(/(\d{2})(?=\d)/g, '$1 ');
    return String(t || '').trim();
  }

  /** Numéro pour un lien WhatsApp : 0612… devient 33612… */
  function telephoneInternational(t) {
    const n = String(t || '').replace(/[^\d+]/g, '');
    if (/^0\d{9}$/.test(n)) return '33' + n.slice(1);
    if (/^00\d{8,}$/.test(n)) return n.slice(2);
    if (/^\+\d{8,}$/.test(n)) return n.slice(1);
    return '';
  }

  const emailValide = t => /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"'.]{2,}$/.test(String(t || '').trim());

  /* ---------- textes ---------- */

  /** Pour chercher : sans accents, en minuscules. */
  function cle(t) {
    return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }

  function contient(textes, recherche) {
    const mots = cle(recherche).split(/\s+/).filter(Boolean);
    if (!mots.length) return true;
    const tout = textes.map(cle).join(' ');
    const colle = tout.replace(/[\s.-]/g, '');
    return mots.every(m => tout.includes(m) || colle.includes(m.replace(/[\s.-]/g, '')));
  }

  /** Nom de fichier lisible, sans caractère interdit. */
  function nomFichier(t) {
    return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\w-]+/g, '-').replace(/-+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90);
  }

  const pluriel = (n, un, plusieurs) => n + INSECABLE + (Math.abs(n) >= 2 ? plusieurs || un + 's' : un);

  function adresseLignes(a) {
    if (!a) return [];
    const ville = [a.codePostal, a.ville].filter(Boolean).join(' ').trim();
    const pays = a.pays && a.pays !== 'FR' && a.pays !== 'France' ? a.pays : '';
    return [...String(a.adresse || '').split('\n'), ville, pays].map(l => l.trim()).filter(Boolean);
  }

  const outils = {
    INSECABLE, FINE, MOIS, MOIS_COURTS, souder,
    euros, eurosRonds, nombre, prix, lireNombre, lireCentimes,
    isoDe, aujourdhui, dateValide, ajouterJours, ajouterMois, finDeMois, ecartJours,
    dateFr, dateLongue, dateCourte, moisLong,
    id, chiffres, luhn, sirenValide, siretValide, siren, formatSiret, tvaDepuisSiren, formatTva,
    nettoyerIban, ibanValide, formatIban, formatTelephone, telephoneInternational, emailValide,
    cle, contient, nomFichier, pluriel, adresseLignes
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = outils;
  else (racine.DF = racine.DF || {}).outils = outils;
})(typeof globalThis !== 'undefined' ? globalThis : this);
