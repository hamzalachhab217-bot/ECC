/*
 * Écrit les pages de mise-en-page.js dans un PDF/A-3, le format d'archivage que demande
 * Factur-X : polices incluses, profil de couleur, métadonnées, fichier XML joint.
 * pdf-lib et fontkit sont passés en paramètre : la page ne les charge qu'au premier PDF.
 */
(function (racine) {
  'use strict';

  const noeud = typeof module !== 'undefined' && module.exports;
  const M = noeud ? require('./mise-en-page.js') : racine.DF.miseEnPage;
  const X = noeud ? require('./facturx.js') : racine.DF.facturx;

  const LOGICIEL = 'Devis et factures';

  function octets(base64) {
    const b = atob(base64);
    const r = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) r[i] = b.charCodeAt(i);
    return r;
  }

  const hexa = n => n.toString(16).padStart(2, '0');

  function identifiant() {
    const o = new Uint8Array(16);
    if (racine.crypto && racine.crypto.getRandomValues) racine.crypto.getRandomValues(o);
    else for (let i = 0; i < 16; i++) o[i] = Math.floor(Math.random() * 256);
    return Array.from(o, hexa).join('').toUpperCase();
  }

  function xmp({ titre, auteur, sujet, date, facturx }) {
    const e = X.echapper;
    const propriete = (nom, description) => '<rdf:li rdf:parseType="Resource"><pdfaProperty:name>' + nom + '</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>' + description + '</pdfaProperty:description></rdf:li>';
    const bloc = (espace, contenu) => '<rdf:Description rdf:about="" ' + espace + '>' + contenu + '</rdf:Description>\n';
    return '<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>\n<x:xmpmeta xmlns:x="adobe:ns:meta/">\n<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">\n'
      + bloc('xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"', '<pdfaid:part>3</pdfaid:part><pdfaid:conformance>B</pdfaid:conformance>')
      + bloc('xmlns:dc="http://purl.org/dc/elements/1.1/"', '<dc:title><rdf:Alt><rdf:li xml:lang="x-default">' + e(titre) + '</rdf:li></rdf:Alt></dc:title><dc:creator><rdf:Seq><rdf:li>' + e(auteur) + '</rdf:li></rdf:Seq></dc:creator><dc:description><rdf:Alt><rdf:li xml:lang="x-default">' + e(sujet) + '</rdf:li></rdf:Alt></dc:description>')
      + bloc('xmlns:pdf="http://ns.adobe.com/pdf/1.3/"', '<pdf:Producer>' + LOGICIEL + '</pdf:Producer>')
      + bloc('xmlns:xmp="http://ns.adobe.com/xap/1.0/"', '<xmp:CreatorTool>' + LOGICIEL + '</xmp:CreatorTool><xmp:CreateDate>' + date + '</xmp:CreateDate><xmp:ModifyDate>' + date + '</xmp:ModifyDate>')
      + (facturx
        ? bloc('xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/" xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#" xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#"',
          '<pdfaExtension:schemas><rdf:Bag><rdf:li rdf:parseType="Resource"><pdfaSchema:schema>Factur-X PDFA Extension Schema</pdfaSchema:schema><pdfaSchema:namespaceURI>urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#</pdfaSchema:namespaceURI><pdfaSchema:prefix>fx</pdfaSchema:prefix><pdfaSchema:property><rdf:Seq>'
          + propriete('DocumentFileName', 'name of the embedded XML invoice file') + propriete('DocumentType', 'INVOICE')
          + propriete('Version', 'The actual version of the Factur-X XML schema') + propriete('ConformanceLevel', 'The conformance level of the embedded Factur-X data')
          + '</rdf:Seq></pdfaSchema:property></rdf:li></rdf:Bag></pdfaExtension:schemas>')
        + bloc('xmlns:fx="urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#"', '<fx:DocumentType>INVOICE</fx:DocumentType><fx:DocumentFileName>factur-x.xml</fx:DocumentFileName><fx:Version>1.0</fx:Version><fx:ConformanceLevel>EN 16931</fx:ConformanceLevel>')
        : '')
      + '</rdf:RDF>\n</x:xmpmeta>\n<?xpacket end="w"?>';
  }

  async function image(pdf, source) {
    const m = /^data:image\/(png|jpeg);base64,(.+)$/i.exec(source || '');
    if (!m) return null;
    return m[1].toLowerCase() === 'png' ? pdf.embedPng(octets(m[2])) : pdf.embedJpg(octets(m[2]));
  }

  /** Dessine une page : les textes sont placés à la largeur mesurée, comme dans l'aperçu. */
  function dessinerPage(page, contenu, outils) {
    const { PDFLib, polices, images } = outils;
    const { rgb } = PDFLib;
    const couleur = hex => rgb(...[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255));
    const H = contenu.h;
    for (const o of contenu.objets) {
      if (o.genre === 'texte') {
        const x = o.ancre === 'd' ? o.x - M.mesurer(o.texte, o.police, o.taille) : o.x;
        page.drawText(o.texte, { x, y: H - o.y, size: o.taille, font: polices[o.police], color: couleur(o.couleur) });
      } else if (o.genre === 'rect') {
        rectangle(page, o, H, couleur, PDFLib);
      } else if (o.genre === 'ligne') {
        page.drawLine({ start: { x: o.x1, y: H - o.y1 }, end: { x: o.x2, y: H - o.y2 }, thickness: o.epaisseur, color: couleur(o.couleur) });
      } else if (o.genre === 'image') {
        const im = images.get(o.source);
        if (im) page.drawImage(im, { x: o.x, y: H - o.y - o.h, width: o.l, height: o.h });
      } else if (o.genre === 'trace') {
        tracer(page, o, H, couleur, PDFLib);
      }
    }
  }

  function tracer(page, o, H, couleur, PDFLib) {
    const ops = PDFLib;
    const c = couleur(o.couleur);
    page.pushOperators(ops.pushGraphicsState(), ops.setStrokingRgbColor(c.red, c.green, c.blue), ops.setLineWidth(o.epaisseur), ops.setLineCap(1), ops.setLineJoin(1));
    for (const t of o.traits) {
      const pt = i => [o.x + t[i] * o.echelle, H - (o.y + t[i + 1] * o.echelle)];
      page.pushOperators(ops.moveTo(...pt(0)));
      if (t.length === 2) page.pushOperators(ops.lineTo(pt(0)[0] + 0.1, pt(0)[1]));
      for (let i = 2; i < t.length; i += 2) page.pushOperators(ops.lineTo(...pt(i)));
      page.pushOperators(ops.stroke());
    }
    page.pushOperators(ops.popGraphicsState());
  }

  function rectangle(page, o, H, couleur, PDFLib) {
    const { pushGraphicsState, popGraphicsState, moveTo, lineTo, appendBezierCurve, closePath, fill, fillAndStroke, setFillingRgbColor, setStrokingRgbColor, setLineWidth } = PDFLib;
    const r = Math.min(o.arrondi || 0, o.l / 2, o.h / 2);
    const k = r * 0.4477;
    const x0 = o.x;
    const x1 = o.x + o.l;
    const y1 = H - o.y;
    const y0 = y1 - o.h;
    const c = couleur(o.couleur);
    const ops = [pushGraphicsState(), setFillingRgbColor(c.red, c.green, c.blue)];
    if (o.bord) { const b = couleur(o.bord); ops.push(setStrokingRgbColor(b.red, b.green, b.blue), setLineWidth(0.8)); }
    ops.push(moveTo(x0 + r, y0), lineTo(x1 - r, y0));
    if (r) ops.push(appendBezierCurve(x1 - k, y0, x1, y0 + k, x1, y0 + r));
    ops.push(lineTo(x1, y1 - r));
    if (r) ops.push(appendBezierCurve(x1, y1 - k, x1 - k, y1, x1 - r, y1));
    ops.push(lineTo(x0 + r, y1));
    if (r) ops.push(appendBezierCurve(x0 + k, y1, x0, y1 - k, x0, y1 - r));
    ops.push(lineTo(x0, y0 + r));
    if (r) ops.push(appendBezierCurve(x0, y0 + k, x0 + k, y0, x0 + r, y0));
    ops.push(closePath(), o.bord ? fillAndStroke() : fill(), popGraphicsState());
    page.pushOperators(...ops);
  }

  /**
   * pages : résultat de composer() ; meta : { titre, auteur, sujet } ; xml : Factur-X ou vide.
   * Rend les octets du PDF.
   */
  async function creer({ pages, meta, xml, PDFLib, fontkit, donnees, date = new Date() }) {
    const { PDFDocument, PDFName, PDFHexString, PDFString, AFRelationship } = PDFLib;
    const pdf = await PDFDocument.create({ updateMetadata: false });
    pdf.registerFontkit(fontkit);
    const polices = {};
    for (const p of ['texte', 'gras', 'titre']) polices[p] = await pdf.embedFont(octets(donnees[p]), { subset: false });
    const images = new Map();
    for (const p of pages) for (const o of p.objets) if (o.genre === 'image' && !images.has(o.source)) images.set(o.source, await image(pdf, o.source));
    for (const p of pages) dessinerPage(pdf.addPage([p.l, p.h]), p, { PDFLib, polices, images });

    const quand = new Date(Math.floor(date.getTime() / 1000) * 1000);
    pdf.setTitle(meta.titre);
    pdf.setAuthor(meta.auteur);
    pdf.setSubject(meta.sujet);
    pdf.setProducer(LOGICIEL);
    pdf.setCreator(LOGICIEL);
    pdf.setCreationDate(quand);
    pdf.setModificationDate(quand);
    pdf.setLanguage('fr-FR');

    if (xml) {
      await pdf.attach(new TextEncoder().encode(xml), 'factur-x.xml', {
        mimeType: 'text/xml', description: 'Facture au format Factur-X', creationDate: quand, modificationDate: quand, afRelationship: AFRelationship.Alternative
      });
    }
    const ctx = pdf.context;
    const metadonnees = ctx.stream(new TextEncoder().encode(xmp({ ...meta, date: quand.toISOString().slice(0, 19) + 'Z', facturx: !!xml })), { Type: 'Metadata', Subtype: 'XML' });
    pdf.catalog.set(PDFName.of('Metadata'), ctx.register(metadonnees));
    const icc = ctx.register(ctx.flateStream(octets(donnees.icc), { N: 3 }));
    pdf.catalog.set(PDFName.of('OutputIntents'), ctx.obj([ctx.obj({
      Type: 'OutputIntent', S: 'GTS_PDFA1', OutputConditionIdentifier: PDFString.of('sRGB'), Info: PDFString.of('sRGB IEC61966-2.1'), DestOutputProfile: icc
    })]));
    const id = PDFHexString.of(identifiant());
    ctx.trailerInfo.ID = ctx.obj([id, id]);
    return pdf.save({ useObjectStreams: false });
  }

  const renduPdf = { creer, octets };

  if (noeud) module.exports = renduPdf;
  else (racine.DF = racine.DF || {}).renduPdf = renduPdf;
})(typeof globalThis !== 'undefined' ? globalThis : this);
