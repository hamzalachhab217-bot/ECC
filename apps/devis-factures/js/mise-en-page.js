/*
 * Mise en page d'un document sur des feuilles A4.
 *
 * Le résultat est une liste de pages, chacune avec des objets simples (texte, ligne,
 * rectangle, image, tracé) placés en points, l'origine en haut à gauche. L'aperçu à
 * l'écran (rendu-svg.js) et le PDF (rendu-pdf.js) dessinent la même liste : ce qu'on
 * voit est exactement ce qu'on envoie.
 */
(function (racine) {
  'use strict';

  const noeud = typeof module !== 'undefined' && module.exports;
  const O = noeud ? require('./outils.js') : racine.DF.outils;
  const C = noeud ? require('./calcul.js') : racine.DF.calcul;
  const D = noeud ? require('./documents.js') : racine.DF.documents;
  const L = noeud ? require('./mentions.js') : racine.DF.mentions;
  const metriques = noeud ? require('./metriques.js') : racine.DF.metriques;

  const FEUILLE = { l: 595.28, h: 841.89 };
  const MARGE = { g: 40, d: 40, h: 38, b: 60 };
  const LARGEUR = FEUILLE.l - MARGE.g - MARGE.d;
  const DROITE = FEUILLE.l - MARGE.d;
  const BAS = FEUILLE.h - MARGE.b;
  const ENCRE = '#1b1a18';
  const DOUX = '#5f5b55';
  const TRAIT = '#dcd9d4';

  /* ---------- couleurs ---------- */

  const rvb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const versHex = c => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const couleurValide = hex => /^#[0-9a-f]{6}$/i.test(hex || '');

  function luminance(hex) {
    const [r, g, b] = rvb(hex).map(v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function contraste(a, b) {
    const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
    return (x + 0.05) / (y + 0.05);
  }

  /** Assombrit la couleur jusqu'à ce qu'elle se lise sur du blanc. */
  function lisible(hex, minimum) {
    let c = rvb(hex);
    for (let i = 0; i < 60 && contraste(versHex(c), '#ffffff') < minimum; i++) c = c.map(v => v * 0.96);
    return versHex(c);
  }

  const melange = (hex, part) => versHex(rvb(hex).map(v => 255 + (v - 255) * part));
  const texteSur = hex => (contraste(hex, '#ffffff') >= contraste(hex, '#17120d') ? '#ffffff' : '#17120d');

  /* ---------- mesure du texte ---------- */

  const largeurs = {};
  for (const [police, suites] of Object.entries(metriques)) {
    const m = new Map();
    for (const s of suites) for (let i = 1; i < s.length; i++) m.set(s[0] + i - 1, s[i]);
    largeurs[police] = m;
  }

  const REMPLACEMENTS = { '\u2192': '->', '\u2190': '<-', '\u2011': '-', '\u2010': '-', '\u2032': '\'', '\u2033': '"', '\u25CF': '\u2022', '\u25E6': '\u2022', '\u2219': '\u2022', '\u00AD': '', '\t': '    ', '\u2002': ' ', '\u2003': ' ', '\uFB01': 'fi', '\uFB02': 'fl' };

  /** Garde seulement des caractères présents dans la police, pour ne jamais imprimer de carré vide. */
  function nettoyer(texte) {
    const t = O.souder(String(texte === null || texte === undefined ? '' : texte).normalize('NFC').replace(/\r\n?/g, '\n'));
    let r = '';
    for (const c of t) {
      if (c === '\n' || largeurs.texte.has(c.codePointAt(0))) { r += c; continue; }
      if (c in REMPLACEMENTS) { r += REMPLACEMENTS[c]; continue; }
      const nu = c.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
      for (const d of nu) if (largeurs.texte.has(d.codePointAt(0))) r += d;
    }
    return r;
  }

  function mesurer(texte, police, taille) {
    const m = largeurs[police];
    let n = 0;
    for (const c of texte) n += m.get(c.codePointAt(0)) || 0;
    return (n * taille) / 1000;
  }

  /** Coupe un texte en lignes qui tiennent dans la largeur, sans couper les mots sauf s'ils sont trop longs. */
  function couper(texte, police, taille, largeur) {
    const lignes = [];
    for (const para of nettoyer(texte).split('\n')) {
      let ligne = '';
      for (const mot of para.split(' ')) {
        const essai = ligne ? ligne + ' ' + mot : mot;
        if (mesurer(essai, police, taille) <= largeur) { ligne = essai; continue; }
        if (ligne) lignes.push(ligne);
        let reste = mot;
        while (mesurer(reste, police, taille) > largeur) {
          let n = reste.length;
          while (n > 1 && mesurer(reste.slice(0, n), police, taille) > largeur) n -= 1;
          lignes.push(reste.slice(0, n));
          reste = reste.slice(n);
        }
        ligne = reste;
      }
      lignes.push(ligne);
    }
    while (lignes.length && !lignes[lignes.length - 1].trim()) lignes.pop();
    return lignes;
  }

  /* ---------- feuilles ---------- */

  class Feuilles {
    /** serre : espacements un peu réduits, pour gagner une page. */
    constructor(serre) { this.serre = !!serre; this.pages = []; this.y = MARGE.h; this.suite = null; this.nouvelle(); }

    nouvelle() {
      this.objets = [];
      this.pages.push({ l: FEUILLE.l, h: FEUILLE.h, objets: this.objets });
      this.y = MARGE.h;
      if (this.pages.length > 1 && this.suite) this.suite();
    }

    /** Passe à la page suivante s'il reste moins de h points. */
    assurer(h) { if (this.y + h > BAS) { this.nouvelle(); return true; } return false; }

    texte(x, y, texte, options) {
      const { police = 'texte', taille = 9, couleur = ENCRE, ancre = 'g' } = options || {};
      const t = nettoyer(texte).replace(/\n/g, ' ');
      if (t) this.objets.push({ genre: 'texte', x, y, texte: t, police, taille, couleur, ancre });
    }

    /** Écrit un paragraphe et rend la hauteur utilisée. */
    paragraphe(x, y, texte, largeur, options) {
      const { police = 'texte', taille = 9, interligne = 1.32 } = options || {};
      const lignes = Array.isArray(texte) ? texte : couper(texte, police, taille, largeur);
      lignes.forEach((l, i) => this.texte(options && options.ancre === 'd' ? x + largeur : x, y + taille * 0.95 + i * taille * interligne, l, options));
      return lignes.length * taille * interligne;
    }

    rect(x, y, l, h, couleur, options) { this.objets.push({ genre: 'rect', x, y, l, h, couleur, ...options }); }
    ligne(x1, y1, x2, y2, couleur = TRAIT, epaisseur = 0.6) { this.objets.push({ genre: 'ligne', x1, y1, x2, y2, couleur, epaisseur }); }
    image(x, y, l, h, source) { this.objets.push({ genre: 'image', x, y, l, h, source }); }
    trace(x, y, echelle, traits, couleur = '#1c2f7a', epaisseur = 1.4) { this.objets.push({ genre: 'trace', x, y, echelle, traits, couleur, epaisseur }); }
  }

  /* ---------- morceaux de document ---------- */

  function theme(entreprise) {
    const accent = couleurValide(entreprise.couleur) ? entreprise.couleur : '#ff6a13';
    return { accent, surAccent: texteSur(accent), titre: lisible(accent, 3), fonce: lisible(accent, 4.5), fond: melange(accent, 0.09) };
  }

  const titreDoc = doc => {
    if (doc.type === 'situation') return 'Situation n° ' + (doc.situation || 1);
    if (doc.type === 'solde' && doc.avancement) return 'Décompte final';
    return doc.type === 'devis' && doc.avenantDe ? 'Avenant' : D.TYPES[doc.type] || 'Document';
  };

  function reperes(doc) {
    const r = [['Date', O.dateFr(doc.date)]];
    if (doc.type === 'devis') r.push(['Valable jusqu\u2019au', O.dateFr(doc.validite)]);
    if (doc.type !== 'devis' && doc.type !== 'avoir' && doc.echeance) r.push(['À payer avant le', O.dateFr(doc.echeance)]);
    if (doc.origine) r.push(['Sur la facture', doc.origine.numero + ' du ' + O.dateFr(doc.origine.date)]);
    if (doc.avenantDe && doc.avenantDe.numero) r.push(['Au devis', doc.avenantDe.numero + ' du ' + O.dateFr(doc.avenantDe.date)]);
    if (doc.devis && doc.devis.numero && doc.type !== 'avoir') r.push(['Devis', doc.devis.numero + ' du ' + O.dateFr(doc.devis.date)]);
    if (doc.prestation) r.push(['Réalisé', doc.prestation]);
    if (doc.type !== 'devis' && doc.nature) r.push(['Nature', L.NATURES[doc.nature]]);
    if (doc.client && doc.client.reference) r.push(['Votre référence', doc.client.reference]);
    return r;
  }

  function enTete(f, doc, e, entreprise, t) {
    let y = MARGE.h;
    const logo = entreprise.logo && entreprise.logo.source ? entreprise.logo : null;
    if (logo) {
      const k = Math.min(170 / logo.l, 58 / logo.h, 1.5);
      f.image(MARGE.g, y, logo.l * k, logo.h * k, logo.source);
      y += logo.h * k + 9;
      y += f.paragraphe(MARGE.g, y, L.nomLegal(e), 250, { police: 'gras', taille: 9.5 });
    } else {
      y += f.paragraphe(MARGE.g, y - 2, e.nomCommercial || L.nomLegal(e), 260, { police: 'titre', taille: 21, interligne: 1.05 }) + 3;
      if (e.nomCommercial) y += f.paragraphe(MARGE.g, y, L.nomLegal(e), 250, { police: 'gras', taille: 9 });
    }
    const contact = [...O.adresseLignes(e), [O.formatTelephone(e.telephone), e.email].filter(Boolean).join('  \u2022  '), e.site].filter(Boolean);
    for (const l of contact) y += f.paragraphe(MARGE.g, y, l, 250, { taille: 8.6, couleur: DOUX });
    const basGauche = y;

    y = MARGE.h;
    f.texte(DROITE, y + 20, titreDoc(doc), { police: 'titre', taille: 27, couleur: t.titre, ancre: 'd' });
    y += 36;
    f.texte(DROITE, y, doc.numero ? 'N° ' + doc.numero : 'Brouillon', { police: 'gras', taille: 11, ancre: 'd' });
    y += 9;
    const lignes = reperes(doc);
    const colonne = Math.max(...lignes.map(l => mesurer(nettoyer(l[1]), 'texte', 8.6)));
    for (const [nom, valeur] of lignes) {
      f.texte(DROITE - colonne - 8, y + 8.2, nom, { taille: 8.6, couleur: DOUX, ancre: 'd' });
      f.texte(DROITE - colonne, y + 8.2, valeur, { taille: 8.6 });
      y += 11.6;
    }
    f.y = f.serre ? Math.max(basGauche, y, 124) + 8 : Math.max(basGauche, y, 138) + 14;
  }

  /** Client à droite (fenêtre d'enveloppe), chantier à gauche. */
  function parties(f, doc) {
    const haut = f.y;
    const xc = 312;
    const lc = DROITE - xc;
    let y = haut;
    const c = doc.client || {};
    f.texte(xc, y + 8, 'Client', { taille: 8.6, couleur: DOUX });
    y += 13;
    y += f.paragraphe(xc, y, c.nom || 'Client à choisir', lc, { police: 'gras', taille: 10.5 });
    if (c.contact) y += f.paragraphe(xc, y, c.contact, lc, { taille: 9.2 });
    for (const l of O.adresseLignes(c)) y += f.paragraphe(xc, y, l, lc, { taille: 9.2 });
    const ids = [c.siret && L.estPro(c) && (O.chiffres(c.siret).length === 14 ? 'SIRET ' : 'SIREN ') + O.formatSiret(c.siret), c.tvaIntra && 'TVA ' + O.formatTva(c.tvaIntra)].filter(Boolean);
    if (ids.length) y += 2 + f.paragraphe(xc, y + 2, ids.join('  \u2022  '), lc, { taille: 8.2, couleur: DOUX });
    const basClient = y;

    y = haut;
    const ch = doc.chantier;
    const lignes = ch ? [ch.nom, ...O.adresseLignes(ch)].filter(Boolean) : [];
    if (lignes.length) {
      f.texte(MARGE.g, y + 8, doc.type !== 'devis' && doc.travaux === undefined && !doc.devis ? 'Lieu' : 'Chantier', { taille: 8.6, couleur: DOUX });
      y += 13;
      lignes.forEach((l, i) => { y += f.paragraphe(MARGE.g, y, l, 250, { taille: 9.2, police: i === 0 && ch.nom ? 'gras' : 'texte' }); });
    }
    f.y = Math.max(basClient, y) + (f.serre ? 6 : 12);
    if (doc.objet) {
      f.y += f.paragraphe(MARGE.g, f.y, doc.objet, LARGEUR, { police: 'titre', taille: 14, interligne: 1.15 }) + (f.serre ? 5 : 7);
    }
  }

  function colonnes(doc, c) {
    const montre = doc.modeTva === 'normale' || !doc.modeTva;
    if (doc.avancement) {
      const plusieurs = montre && c.tva.length > 1;
      return [
        { cle: 'numero', titre: '', l: 26 },
        { cle: 'designation', titre: 'Désignation', l: 0 },
        { cle: 'marche', titre: 'Devis HT', l: 62, ancre: 'd' },
        { cle: 'precedentPct', titre: 'Avant', l: 38, ancre: 'd' },
        { cle: 'cumulPct', titre: 'À ce jour', l: 44, ancre: 'd' },
        ...(plusieurs ? [{ cle: 'tva', titre: 'TVA', l: 36, ancre: 'd' }] : []),
        { cle: 'net', titre: 'À facturer HT', l: 72, ancre: 'd' }
      ];
    }
    return [
      { cle: 'numero', titre: '', l: 26 },
      { cle: 'designation', titre: 'Désignation', l: 0 },
      { cle: 'quantite', titre: 'Quantité', l: 50, ancre: 'd' },
      { cle: 'unite', titre: '', l: 38 },
      { cle: 'prix', titre: montre ? 'Prix HT' : 'Prix', l: 62, ancre: 'd' },
      ...(montre ? [{ cle: 'tva', titre: 'TVA', l: 38, ancre: 'd' }] : []),
      { cle: 'net', titre: montre ? 'Total HT' : 'Total', l: 70, ancre: 'd' }
    ];
  }

  function tableau(f, doc, c, t) {
    const cols = colonnes(doc, c);
    const fixe = cols.reduce((s, x) => s + x.l, 0);
    let x = MARGE.g;
    for (const col of cols) { if (!col.l) col.l = LARGEUR - fixe; col.x = x; x += col.l; }
    const des = cols.find(col => col.cle === 'designation');
    const place = (col, y, texte, options) => f.texte(col.ancre === 'd' ? col.x + col.l - 6 : col.x + 6, y, texte, { taille: 9, ...options, ancre: col.ancre || 'g' });

    const tete = () => {
      f.rect(MARGE.g, f.y, LARGEUR, 20, t.accent, { arrondi: 3 });
      for (const col of cols) if (col.titre) place(col, f.y + 13.3, col.titre, { police: 'gras', taille: 8.8, couleur: t.surAccent });
      f.y += 20;
    };

    const source = (doc.lignes || []).filter(l => l && !(l.type === 'ligne' && D.estVide(l)));
    const aSections = c.sections.length > 0;
    let numSection = 0;
    let numLigne = 0;
    let section = -1;

    f.assurer(90);
    tete();

    const finSection = () => {
      if (section < 0 || c.sections.filter(s => s.lignes).length < 2) return;
      const s = c.sections[section];
      if (!s.lignes) return;
      if (f.assurer(20)) tete();
      const bas = f.serre ? 11.5 : 13;
      f.texte(DROITE - 82, f.y + bas, 'Sous-total ' + (s.titre || ''), { taille: 8.8, couleur: DOUX, ancre: 'd' });
      f.texte(DROITE - 6, f.y + bas, O.euros(s.total), { police: 'gras', taille: 9, ancre: 'd' });
      f.y += f.serre ? 17 : 21;
    };

    source.forEach((l, i) => {
      if (l.type === 'titre') {
        finSection();
        section += 1; numSection += 1; numLigne = 0;
        const lignes = couper(l.designation || 'Partie ' + numSection, 'titre', 12, LARGEUR - 40);
        const h = lignes.length * 14 + (f.serre ? 5 : 9);
        const bas = f.serre ? 13.2 : 15.2;
        if (f.assurer(h + 34)) tete();
        f.rect(MARGE.g, f.y, LARGEUR, h, t.fond);
        place(cols[0], f.y + bas, String(numSection), { police: 'titre', taille: 12, couleur: t.fonce });
        lignes.forEach((texte, n) => f.texte(des.x + 6, f.y + bas + n * 14, texte, { police: 'titre', taille: 12 }));
        f.y += h;
        return;
      }
      if (l.type === 'texte') {
        const lignes = couper(l.designation, 'texte', 8.8, LARGEUR - 12);
        lignes.forEach((texte, n) => {
          if (f.assurer(13)) tete();
          f.texte(MARGE.g + 6, f.y + 11 + (n ? 0 : 1), texte, { taille: 8.8, couleur: DOUX });
          f.y += 11.8;
        });
        f.y += 5;
        return;
      }
      const r = c.lignes.get(l.id);
      if (!r) return;
      numLigne += 1;
      const largeur = des.l - 12;
      const titre = couper((l.option ? 'Option : ' : '') + (l.designation || ''), 'gras', 9.2, largeur);
      const details = couper(l.description || '', 'texte', 8.4, largeur);
      if (r.remise) details.push('Remise ' + O.nombre(l.remise) + ' % : ' + O.euros(-r.remise) + ' sur ' + O.euros(r.brut));
      const hTitre = titre.length * 12.1;
      const air = f.serre ? 4 : 6;
      const hTotal = air + hTitre + details.length * 11 + air;
      if (f.assurer(Math.min(hTotal, 120))) tete();
      const y = f.y + air;
      const encre = l.option ? DOUX : ENCRE;
      place(cols[0], y + 8.8, aSections ? numSection + '.' + numLigne : String(numLigne), { taille: 8, couleur: DOUX });
      titre.forEach((texte, n) => f.texte(des.x + 6, y + 8.8 + n * 12.1, texte, { police: 'gras', taille: 9.2, couleur: encre }));
      const valeurs = {
        quantite: O.nombre(r.quantite), unite: l.unite || '', prix: C.aUnPrix(l) ? O.prix(l.prix) : 'à préciser',
        tva: O.nombre(l.tva || 0) + ' %', net: C.aUnPrix(l) ? O.euros(r.net) : '',
        marche: O.euros(r.marche), precedentPct: O.nombre(l.precedent || 0, 2) + ' %', cumulPct: O.nombre(l.cumul || 0, 2) + ' %'
      };
      for (const col of cols) if (valeurs[col.cle] !== undefined) place(col, y + 8.8, valeurs[col.cle], { couleur: encre, police: col.cle === 'net' && !l.option ? 'gras' : 'texte' });
      f.y = y + hTitre;
      details.forEach(texte => {
        if (f.assurer(12)) tete();
        f.texte(des.x + 6, f.y + 7.6, texte, { taille: 8.4, couleur: DOUX });
        f.y += 11;
      });
      f.y += air;
      const suivante = source[i + 1];
      if (!suivante || suivante.type !== 'titre') f.ligne(MARGE.g, f.y, DROITE, f.y, TRAIT, 0.5);
    });
    finSection();
    f.y += f.serre ? 7 : 10;
  }

  /** Lignes du bloc des totaux : [libellé, montant, style]. */
  function lignesTotaux(doc, c) {
    const normale = doc.modeTva === 'normale' || !doc.modeTva;
    const r = [];
    const aDeduire = c.deductions.length > 0;
    if (c.remise || aDeduire) r.push([normale ? 'Sous-total HT' : 'Sous-total', O.euros(c.sousTotal)]);
    if (c.remise) r.push(['Remise' + (doc.remise && doc.remise.type !== 'montant' ? ' ' + O.nombre(doc.remise.valeur) + ' %' : ''), O.euros(-c.remise)]);
    for (const d of c.deductions) r.push(['Acompte ' + d.numero + ' du ' + O.dateFr(d.date) + (normale ? ' HT' : ''), O.euros(-d.ht)]);
    if (normale) {
      r.push(['Total HT', O.euros(c.ht), 'gras']);
      for (const t of c.tva) if (t.base || t.lignes) r.push(['TVA ' + O.nombre(t.taux) + ' %' + (c.tva.length > 1 ? ' sur ' + O.euros(t.base) : ''), O.euros(t.montant)]);
    }
    return r;
  }

  function totaux(f, doc, c, e, t) {
    const l = 238;
    const x = DROITE - l;
    const normale = doc.modeTva === 'normale' || !doc.modeTva;
    const lignes = lignesTotaux(doc, c);
    const mention = L.mentionTva(doc);
    const avoir = doc.type === 'avoir';
    const retenue = c.retenue > 0;
    const sousMention = mention ? couper(mention, 'texte', 8.6, l - 12) : [];
    const hauteur = lignes.length * 15 + 34 + (retenue ? 48 : 0) + sousMention.length * 11.4 + (c.acompte && doc.type === 'devis' ? 22 : 0) + (c.optionsHt ? 16 : 0) + 6;
    const gauche = blocGauche(doc, c, e);
    f.assurer(Math.max(hauteur, gauche.hauteur));
    const haut = f.y;
    let y = haut;
    for (const [nom, montant, style] of lignes) {
      const police = style === 'gras' ? 'gras' : 'texte';
      const n = couper(nom, police, 9.2, l - 88);
      f.texte(x + 8, y + 10.5, n[0], { taille: 9.2, police, couleur: style === 'gras' ? ENCRE : DOUX });
      f.texte(DROITE - 8, y + 10.5, montant, { taille: 9.2, police, ancre: 'd' });
      y += 15;
    }
    y += 3;
    const nomTotal = avoir ? (normale ? 'Total de l\u2019avoir TTC' : 'Total de l\u2019avoir') : normale ? 'Total TTC' : retenue ? 'Total' : doc.type === 'devis' ? 'Total' : 'Total à payer';
    f.rect(x, y, l, 27, t.accent, { arrondi: 4 });
    f.texte(x + 10, y + 18.3, nomTotal, { police: 'titre', taille: 14, couleur: t.surAccent });
    f.texte(DROITE - 10, y + 18.6, O.euros(c.ttc), { police: 'titre', taille: 16, couleur: t.surAccent, ancre: 'd' });
    y += 31;
    if (retenue) {
      f.texte(x + 8, y + 10.5, 'Retenue de garantie' + (doc.retenue.montant === undefined || doc.retenue.montant === null ? ' ' + O.nombre(doc.retenue.taux) + ' %' : ''), { taille: 9.2, couleur: DOUX });
      f.texte(DROITE - 8, y + 10.5, O.euros(-c.retenue), { taille: 9.2, ancre: 'd' });
      f.texte(x + 8, y + 28, 'Net à payer', { police: 'gras', taille: 11.5 });
      f.texte(DROITE - 8, y + 28, O.euros(c.net), { police: 'gras', taille: 11.5, ancre: 'd' });
      y += 40;
    }
    for (const m of sousMention) { f.texte(x + 8, y + 9, m, { taille: 8.6, couleur: ENCRE }); y += 11.4; }
    if (c.acompte && doc.type === 'devis') {
      y += 3;
      f.texte(x + 8, y + 10.5, 'Acompte à la commande' + (doc.acompte.type === 'pct' ? ' (' + O.nombre(doc.acompte.valeur) + ' %)' : ''), { police: 'gras', taille: 9.2 });
      f.texte(DROITE - 8, y + 10.5, O.euros(c.acompte), { police: 'gras', taille: 9.2, ancre: 'd' });
      y += 17;
    }
    if (c.optionsHt) {
      f.texte(x + 8, y + 10.5, 'Options non comprises' + (normale ? ' HT' : ''), { taille: 8.8, couleur: DOUX });
      f.texte(DROITE - 8, y + 10.5, O.euros(c.optionsHt), { taille: 8.8, couleur: DOUX, ancre: 'd' });
      y += 16;
    }
    gauche.dessiner(f, haut);
    f.y = Math.max(y, haut + gauche.hauteur) + (f.serre ? 8 : 12);
  }

  /** À gauche des totaux : comment payer, et l'avancement du marché s'il y en a un. */
  function blocGauche(doc, c, e) {
    const l = 252;
    const lignes = [];
    if (doc.avancement && c.marche) {
      lignes.push(['Avancement du chantier', null]);
      lignes.push(['Montant du devis HT', O.euros(c.marche)]);
      lignes.push(['Réalisé à ce jour (' + O.nombre((c.cumul * 100) / c.marche, 1) + ' %)', O.euros(c.cumul)]);
      lignes.push(['Déjà facturé en situations', O.euros(c.deja)]);
      lignes.push(['Reste à réaliser', O.euros(c.marche - c.cumul)]);
    }
    const paie = doc.type !== 'devis' && doc.type !== 'avoir';
    if (paie) {
      if (lignes.length) lignes.push(['', undefined]);
      const modes = ((e.conditions && e.conditions.modes) || (doc.modes) || []);
      lignes.push([doc.echeance && doc.echeance !== doc.date ? 'À payer avant le ' + O.dateLongue(doc.echeance) : 'À payer dès réception', null]);
      if (e.iban) {
        lignes.push(['Virement', e.titulaire || e.nom]);
        lignes.push(['IBAN', O.formatIban(e.iban)]);
        if (e.bic) lignes.push(['BIC', e.bic]);
      }
      const autres = modes.filter(m => m !== 'Virement');
      if (autres.length) lignes.push([e.iban ? 'Accepté aussi' : 'Moyens de paiement', (e.iban ? autres : modes).join(', ').toLowerCase()]);
      if (doc.numero) lignes.push(['À rappeler', doc.numero]);
    }
    if (doc.type === 'devis' && c.acompte && e.iban && !doc.signature) {
      lignes.push(['Pour verser l\u2019acompte', null]);
      lignes.push(['Virement', e.titulaire || e.nom]);
      lignes.push(['IBAN', O.formatIban(e.iban)]);
      if (e.bic) lignes.push(['BIC', e.bic]);
      if (doc.numero) lignes.push(['À rappeler', doc.numero]);
    }
    const hauteur = lignes.reduce((s, x) => s + (x[1] === undefined ? 5 : x[1] === null ? 17 : 13), 0);
    return {
      hauteur,
      dessiner(f, haut) {
        let y = haut;
        for (const [nom, valeur] of lignes) {
          if (valeur === undefined) { y += 5; continue; }
          if (valeur === null) { f.texte(MARGE.g, y + 10.5, nom, { police: 'gras', taille: 9.6 }); y += 17; continue; }
          f.texte(MARGE.g, y + 9.5, nom, { taille: 8.8, couleur: DOUX });
          const chiffre = /€$/.test(valeur);
          const v = couper(valeur, 'texte', 8.8, chiffre ? 100 : l - 92)[0] || '';
          f.texte(chiffre ? MARGE.g + l - 20 : MARGE.g + 88, y + 9.5, v, { taille: 8.8, ancre: chiffre ? 'd' : 'g' });
          y += 13;
        }
      }
    };
  }

  /** Conditions en deux colonnes équilibrées ; un paragraphe n'est coupé que s'il ne tient nulle part. */
  function conditions(f, blocs) {
    if (!blocs.length) return;
    const taille = 8.2;
    const pas = 10.7;
    const lc = (LARGEUR - 22) / 2;
    const tete = 12.5;
    const apres = 5.5;
    const prets = blocs.map(b => ({ titre: b.titre, lignes: couper(b.texte, 'texte', taille, lc) }));
    const hauteur = b => tete + b.lignes.length * pas + apres;
    const ecrire = (b, x, y) => {
      if (b.titre) { f.texte(x, y + 8.6, b.titre, { police: 'gras', taille: 8.6 }); y += tete; }
      for (const l of b.lignes) { f.texte(x, y + 7.8, l, { taille, couleur: '#3d3a36' }); y += pas; }
      return y + apres;
    };
    const somme = liste => liste.reduce((s, b) => s + hauteur(b), 0);

    let reste = prets;
    while (reste.length) {
      if (BAS - f.y < 60) f.nouvelle();
      const dispo = BAS - f.y;
      // meilleur partage en deux colonnes, sans couper de paragraphe
      let choix = null;
      for (let k = 1; k <= reste.length; k++) {
        const h = Math.max(somme(reste.slice(0, k)), somme(reste.slice(k)));
        if (!choix || h < choix.h) choix = { k, h };
      }
      if (choix.h <= dispo) {
        const haut = f.y;
        let g = haut;
        let d = haut;
        reste.slice(0, choix.k).forEach(b => { g = ecrire(b, MARGE.g, g); });
        reste.slice(choix.k).forEach(b => { d = ecrire(b, MARGE.g + lc + 22, d); });
        f.y = Math.max(g, d) + 4;
        return;
      }
      // trop long pour la page : on remplit les deux colonnes, puis on continue plus loin
      const haut = f.y;
      const suite = reste.slice();
      for (let col = 0; col < 2 && suite.length; col++) {
        const x = MARGE.g + col * (lc + 22);
        let y = haut;
        while (suite.length) {
          const b = suite[0];
          const place = BAS - y;
          if (hauteur(b) <= place) { y = ecrire(b, x, y); suite.shift(); continue; }
          const n = Math.floor((place - (b.titre ? tete : 0)) / pas);
          if (n >= 3 && b.lignes.length - n >= 2) {
            ecrire({ titre: b.titre, lignes: b.lignes.slice(0, n) }, x, y);
            suite[0] = { titre: '', lignes: b.lignes.slice(n) };
          }
          break;
        }
      }
      if (suite.length === reste.length && suite[0].lignes.length === reste[0].lignes.length && f.y <= MARGE.h + 24) {
        // sécurité : un paragraphe plus grand qu'une page entière est écrit quand même
        ecrire({ titre: suite[0].titre, lignes: suite[0].lignes.slice(0, 60) }, MARGE.g, haut);
        suite[0] = { titre: '', lignes: suite[0].lignes.slice(60) };
        if (!suite[0].lignes.length) suite.shift();
      }
      reste = suite;
      if (reste.length) f.nouvelle(); else f.y = BAS;
    }
  }

  function acceptation(f, doc, t) {
    // un peu moins haut quand cela évite une page presque vide
    const libre = BAS - f.y - 4;
    const h = libre >= 86 && libre < 104 ? libre : 104;
    f.assurer(h + 4);
    const y = f.y + 2;
    const xs = MARGE.g + 262;
    const s = doc.signature;
    f.rect(MARGE.g, y, LARGEUR, h, '#ffffff', { arrondi: 5, bord: TRAIT });
    f.texte(MARGE.g + 12, y + 19, 'Bon pour accord', { police: 'titre', taille: 14, couleur: t.fonce });
    if (s) {
      const quand = O.dateLongue(s.date) + (s.heure ? ' à ' + s.heure : '');
      f.paragraphe(MARGE.g + 12, y + 28, 'Devis accepté et signé à l\u2019écran le ' + quand + (s.lieu ? ', à ' + s.lieu : '') + '.', 238, { taille: 8.8 });
      const yn = y + Math.max(62, h - 36);
      f.texte(MARGE.g + 12, yn, s.nom || '', { police: 'gras', taille: 9.5 });
      if (s.qualite) f.texte(MARGE.g + 12, yn + 13, s.qualite, { taille: 8.8, couleur: DOUX });
      if (s.traits && s.traits.length) {
        const k = Math.min(228 / s.largeur, (h - 16) / s.hauteur);
        f.trace(xs + (241 - s.largeur * k) / 2, y + 8 + (h - 16 - s.hauteur * k) / 2, k, s.traits);
      }
      return void (f.y = y + h + 8);
    }
    f.paragraphe(MARGE.g + 12, y + 27, 'Le client reconnaît avoir reçu ce devis' + (doc.gratuit === false ? '' : ' gratuit') + ' avant le début ' + (doc.travaux !== false ? 'des travaux' : 'de la prestation') + ' et en accepte les conditions.', 236, { taille: 8.6, couleur: DOUX });
    f.texte(MARGE.g + 12, y + h - 34, 'Date :', { taille: 9 });
    f.ligne(MARGE.g + 40, y + h - 33, MARGE.g + 130, y + h - 33, TRAIT, 0.8);
    f.texte(MARGE.g + 12, y + h - 14, 'Nom et qualité :', { taille: 9 });
    f.ligne(MARGE.g + 80, y + h - 13, MARGE.g + 246, y + h - 13, TRAIT, 0.8);
    f.texte(xs, y + 19, 'Signature, avec la mention « Bon pour accord »', { taille: 8.6, couleur: DOUX });
    f.y = y + h + 8;
  }

  /** Formulaire type de rétractation, sur une feuille à part. */
  function retractation(f, doc, e) {
    f.nouvelle();
    f.y += f.paragraphe(MARGE.g, f.y, 'Formulaire de rétractation', LARGEUR, { police: 'titre', taille: 20 }) + 4;
    f.y += f.paragraphe(MARGE.g, f.y, 'Veuillez compléter et renvoyer ce formulaire uniquement si vous souhaitez vous rétracter du contrat.', LARGEUR, { taille: 9.5, couleur: DOUX }) + 14;
    const ecrire = (texte, apres = 9) => { f.y += f.paragraphe(MARGE.g, f.y, texte, LARGEUR, { taille: 10 }) + apres; };
    ecrire('À l\u2019attention de ' + [L.nomLegal(e), O.adresseLignes(e).join(', '), O.formatTelephone(e.telephone), e.email].filter(Boolean).join(', ') + ' :');
    ecrire('Je/nous (*) vous notifie/notifions (*) par la présente ma/notre (*) rétractation du contrat portant sur la vente du bien (*)/pour la prestation de services (*) ci-dessous :', 14);
    const champs = [
      ['Devis', [doc.numero && 'n° ' + doc.numero, 'du ' + O.dateFr(doc.date), doc.objet].filter(Boolean).join(', ')],
      ['Commandé le (*)/reçu le (*)', ''],
      ['Nom du ou des consommateurs', (doc.client && doc.client.nom) || ''],
      ['Adresse du ou des consommateurs', O.adresseLignes(doc.client).join(', ')],
      ['Signature (seulement si ce formulaire est envoyé sur papier)', ''],
      ['Date', '']
    ];
    for (const [nom, valeur] of champs) {
      f.texte(MARGE.g, f.y + 10, nom + ' :', { taille: 10 });
      const x = MARGE.g + mesurer(nom + ' : ', 'texte', 10) + 4;
      if (valeur) f.paragraphe(x, f.y + 0.5, valeur, DROITE - x, { taille: 10, police: 'gras' });
      else f.ligne(x, f.y + 12, DROITE, f.y + 12, TRAIT, 0.8);
      f.y += 27;
    }
    f.y += 4;
    f.paragraphe(MARGE.g, f.y, '(*) Rayez la mention inutile.', LARGEUR, { taille: 9, couleur: DOUX });
  }

  function piedDePage(f, doc, e) {
    const total = f.pages.length;
    const texte = L.identite(e).join('  \u2022  ');
    const lignes = couper(texte, 'texte', 7.4, LARGEUR - 90).slice(0, 3);
    f.pages.forEach((p, i) => {
      f.objets = p.objets;
      const y = FEUILLE.h - 44;
      f.ligne(MARGE.g, y, DROITE, y, TRAIT, 0.6);
      lignes.forEach((l, n) => f.texte(MARGE.g, y + 12 + n * 9.6, l, { taille: 7.4, couleur: DOUX }));
      f.texte(DROITE, y + 12, (doc.numero ? doc.numero + '  \u2022  ' : '') + 'page ' + (i + 1) + '/' + total, { taille: 7.4, couleur: DOUX, ancre: 'd' });
    });
  }

  function disposer(doc, entreprise, serre) {
    const e = doc.emetteur ? { conditions: entreprise.conditions, ...doc.emetteur } : entreprise;
    const c = C.calculer(doc);
    const t = theme(entreprise);
    const f = new Feuilles(serre);
    const rappel = [titreDoc(doc) + (doc.numero ? ' ' + doc.numero : ''), doc.client && doc.client.nom].filter(Boolean).join('  \u2022  ');
    f.suite = () => {
      f.texte(MARGE.g, f.y + 8, rappel, { taille: 8.4, couleur: DOUX });
      f.texte(DROITE, f.y + 8, L.nomLegal(e), { taille: 8.4, couleur: DOUX, ancre: 'd' });
      f.y += 20;
    };
    enTete(f, doc, e, entreprise, t);
    parties(f, doc);
    tableau(f, doc, c, t);
    totaux(f, doc, c, e, t);
    conditions(f, doc.type === 'devis' ? L.pourDevis(doc, e) : L.pourFacture(doc, e));
    if (doc.type === 'devis') acceptation(f, doc, t);
    if (doc.type === 'devis' && doc.horsEtablissement && !L.estPro(doc.client)) retractation(f, doc, e);
    piedDePage(f, doc, e);
    return { pages: f.pages, calcul: c, titre: titreDoc(doc) };
  }

  /**
   * Compose le document entier. S'il suffit de resserrer un peu les lignes pour gagner
   * une page, c'est cette version qui sert : pas de feuille presque vide en plus.
   * entreprise : la fiche actuelle (logo, couleur) ; l'identité imprimée vient de
   * doc.emetteur dès que le document est figé.
   */
  function composer(doc, entreprise) {
    const aere = disposer(doc, entreprise, false);
    if (aere.pages.length < 2) return aere;
    const serre = disposer(doc, entreprise, true);
    return serre.pages.length < aere.pages.length ? serre : aere;
  }

  const miseEnPage = { FEUILLE, composer, mesurer, couper, nettoyer, contraste, lisible, melange, texteSur, titreDoc };

  if (noeud) module.exports = miseEnPage;
  else (racine.DF = racine.DF || {}).miseEnPage = miseEnPage;
})(typeof globalThis !== 'undefined' ? globalThis : this);
