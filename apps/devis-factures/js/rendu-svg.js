/*
 * Aperçu à l'écran : dessine une page de mise-en-page.js en SVG.
 * Tout passe par le DOM (textContent, setAttribute) : aucun texte saisi ne peut devenir du code.
 */
(function (racine) {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const FAMILLES = {
    texte: ['Barlow, "Barlow PDF", Arial, sans-serif', 400],
    gras: ['Barlow, Arial, sans-serif', 600],
    titre: ['"Barlow Condensed", "Arial Narrow", Arial, sans-serif', 600]
  };

  function element(nom, attributs) {
    const e = document.createElementNS(NS, nom);
    for (const [k, v] of Object.entries(attributs)) if (v !== undefined && v !== null) e.setAttribute(k, v);
    return e;
  }

  const cheminDe = (traits, k, x, y) => traits.map(t => {
    const pts = [];
    for (let i = 0; i < t.length; i += 2) pts.push((x + t[i] * k).toFixed(2) + ' ' + (y + t[i + 1] * k).toFixed(2));
    return pts.length === 1 ? 'M' + pts[0] + 'l0.1 0' : 'M' + pts.join('L');
  }).join('');

  const IMAGE_SURE = /^data:image\/(png|jpeg);base64,[a-z0-9+/=]+$/i;

  function objet(o) {
    if (o.genre === 'texte') {
      const [famille, graisse] = FAMILLES[o.police];
      const e = element('text', { x: o.x, y: o.y, fill: o.couleur, 'font-size': o.taille, 'font-family': famille, 'font-weight': graisse, 'text-anchor': o.ancre === 'd' ? 'end' : 'start' });
      e.textContent = o.texte;
      return e;
    }
    if (o.genre === 'rect') return element('rect', { x: o.x, y: o.y, width: o.l, height: o.h, rx: o.arrondi || 0, fill: o.couleur, stroke: o.bord, 'stroke-width': o.bord ? 0.8 : null });
    if (o.genre === 'ligne') return element('line', { x1: o.x1, y1: o.y1, x2: o.x2, y2: o.y2, stroke: o.couleur, 'stroke-width': o.epaisseur });
    if (o.genre === 'trace') return element('path', { d: cheminDe(o.traits, o.echelle, o.x, o.y), fill: 'none', stroke: o.couleur, 'stroke-width': o.epaisseur, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    if (o.genre === 'image' && IMAGE_SURE.test(o.source)) return element('image', { x: o.x, y: o.y, width: o.l, height: o.h, href: o.source, preserveAspectRatio: 'none' });
    return null;
  }

  /** Remplit l'élément svg avec la page. */
  function dessiner(svg, page) {
    svg.setAttribute('viewBox', '0 0 ' + page.l + ' ' + page.h);
    const morceaux = document.createDocumentFragment();
    morceaux.append(element('rect', { x: 0, y: 0, width: page.l, height: page.h, fill: '#ffffff' }));
    for (const o of page.objets) { const e = objet(o); if (e) morceaux.append(e); }
    svg.replaceChildren(morceaux);
  }

  (racine.DF = racine.DF || {}).renduSvg = { dessiner, cheminDe };
  if (typeof module !== 'undefined' && module.exports) module.exports = racine.DF.renduSvg;
})(typeof globalThis !== 'undefined' ? globalThis : this);
