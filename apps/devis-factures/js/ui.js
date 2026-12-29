/*
 * Briques d'interface : icônes, champs, fenêtres, messages, fichiers.
 * Preact construit la page par le DOM : un texte saisi reste du texte, jamais du code.
 */
(function (racine) {
  'use strict';

  const { html: assembler, useState, useEffect, useLayoutEffect, useRef, useReducer, useMemo } = racine.htmPreact;
  const { outils: O, stockage: { Souci } } = racine.DF;

  /* ---------- textes ---------- */

  const vus = new WeakSet();
  const NUMERO = /([A-Z0-9_]{1,8}-\d{4}-\d{3,})/;

  /** Ponctuation française, et numéros de document qui ne se coupent pas en bout de ligne. */
  function ecrire(texte) {
    const t = O.souder(texte);
    if (!NUMERO.test(t)) return t;
    return t.split(NUMERO).map((m, i) => {
      if (i % 2 === 0) return m;
      const entier = assembler`<span class="num">${m}</span>`;
      vus.add(entier);
      return entier;
    });
  }

  /** Passe sur les textes d'un morceau de page, une seule fois chacun. */
  function soigner(x) {
    if (typeof x === 'string') return ecrire(x);
    if (Array.isArray(x)) return x.map(soigner);
    if (x && x.props && !vus.has(x)) {
      vus.add(x);
      if (x.props.children) x.props.children = soigner(x.props.children);
    }
    return x;
  }

  /** Tous les écrans écrivent par ici : la ponctuation française y est réglée d'un seul endroit. */
  const html = (...morceaux) => soigner(assembler(...morceaux));
  racine.htmPreact.html = html;

  /* ---------- icônes, dessinées au trait ---------- */

  const TRACES = {
    accueil: 'M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-6h4v6',
    devis: 'M14 3H6v18h12V7zM14 3v4h4M9 12h6M9 16h4',
    facture: 'M6 3v18l2-1.5 2 1.5 2-1.5 2 1.5 2-1.5 2 1.5V3l-2 1.5L14 3l-2 1.5L10 3 8 4.5zM9 9h6M9 13h6',
    clients: 'M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.4 2.7-5.8 6-5.8s6 2.4 6 5.8M15.5 4.8a3.5 3.5 0 0 1 0 6.4M17.6 14.6c2 .9 3.4 2.9 3.4 5.4',
    plus: 'M4 7h16M4 12h16M4 17h16',
    ajouter: 'M12 5v14M5 12h14',
    retour: 'M15 5l-7 7 7 7',
    suite: 'M9 5l7 7-7 7',
    bas: 'M6 9.5l6 6 6-6',
    fermer: 'M6 6l12 12M18 6L6 18',
    chercher: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5L20 20',
    photo: 'M3.5 8H7l1.5-2.5h7L17 8h3.5v11h-17zM12 16.5a3.3 3.3 0 1 0 0-6.6 3.3 3.3 0 0 0 0 6.6z',
    texte: 'M5 6h14M5 11h14M5 16h9',
    modele: 'M4 5h16v5H4zM4 14h7v5H4zM15 14h5v5h-5z',
    copier: 'M9 9h11v11H9zM5 15H4V4h11v1',
    page: 'M14 3H6v18h12V7zM14 3v4h4',
    poubelle: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5',
    monter: 'M12 19V5M6 11l6-6 6 6',
    descendre: 'M12 5v14M6 13l6 6 6-6',
    telecharger: 'M12 4v11M7 10.5l5 5 5-5M5 20h14',
    envoyer: 'M21 3L10 14M21 3l-7 18-4-7-7-4z',
    stylo: 'M4 17c4 0 5-10 8-10s-2 10 1 10 2.5-4 4-4 .5 3 3 3M4 21h16',
    crayon: 'M15 5l4 4L8.5 19.5 4 20l.5-4.5z',
    euro: 'M17.5 6.5a6.5 6.5 0 1 0 0 11M4 10.5h9M4 13.5h9',
    alerte: 'M12 4l9 16H3zM12 10v4.5M12 17.2v.3',
    ok: 'M5 12.5l4.5 4.5L19 7.5',
    info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 7.8v.2',
    entreprise: 'M5 21V4h9v17M14 9h5v12M3 21h18M8 8h3M8 12h3M8 16h3',
    catalogue: 'M4 6h10M4 12h10M4 18h10M18 6h2M18 12h2M18 18h2',
    compta: 'M4 20h16M7 20v-7M12 20V6M17 20V10',
    sauvegarde: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2.2 2.2 4.3-4.2',
    aide: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.1.9-1.1 1.7M12 16.6v.2',
    oeil: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    avoir: 'M9 14l-5-5 5-5M4 9h10a5.5 5.5 0 0 1 0 11h-3',
    cloche: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5h4',
    situation: 'M4 6h16M4 12h10M4 18h5M4 6v0',
    cadenas: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
    papier: 'M14 3H6v18h12V7zM14 3v4h4M9 15l2 2 4-4.5',
    attendre: 'M6 12v.01M12 12v.01M18 12v.01',
    courriel: 'M3.5 6h17v12.5h-17zM3.5 7l8.5 6.5L20.5 7',
    telephone: 'M7 3.5l3 4.5-2 2.5c1.2 2.4 3 4.2 5.5 5.5l2.5-2 4.5 3c0 2-1.5 3.5-3.5 3.5C9.5 20.5 3.5 14.5 3.5 7 3.5 5 5 3.5 7 3.5z'
  };

  const Icone = ({ nom }) => html`<svg class="icone" viewBox="0 0 24 24" aria-hidden="true"><path d=${TRACES[nom]} /></svg>`;

  /* ---------- pastilles rondes, montants, règle ---------- */

  const TITRES = /^(m|mr|mme|mlle|me|dr|monsieur|madame|mademoiselle|sci|sarl|sas|sasu|eurl|ets|et|de|du|des|d|le|la|les|l|à|a|au|aux)$/i;

  /** « Mme Claire Fontaine » donne CF, « Mairie de Bron » donne MB, un sigle court reste entier. */
  function initiales(nom) {
    const mots = String(nom || '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    const utiles = mots.filter(m => !TITRES.test(m));
    const vus = utiles.length ? utiles : mots;
    if (!vus.length) return '';
    if (vus.length === 1) return /^[\p{Lu}\p{N}]{2,3}$/u.test(vus[0]) ? vus[0] : vus[0][0].toUpperCase();
    return (vus[0][0] + vus[vus.length - 1][0]).toUpperCase();
  }

  /** Une icône, un texte très court, ou les initiales d'un client. */
  function Pion({ nom, icone, texte, ton }) {
    const lettres = texte || (icone ? '' : initiales(nom));
    return html`<span class=${'pion' + (ton ? ' ' + ton : '') + (lettres.length > 2 ? ' long' : '')} aria-hidden="true">${lettres || html`<${Icone} nom=${icone || 'clients'} />`}</span>`;
  }

  /** L'entreprise : son logo, sinon ses initiales sur sa propre couleur. */
  function PionEntreprise({ entreprise: e, grand }) {
    const genre = 'pion' + (grand ? ' grand' : '');
    if (e.logo && e.logo.source) return html`<span class=${genre} aria-hidden="true"><img src=${e.logo.source} alt="" /></span>`;
    const lettres = initiales(e.nomCommercial || e.nom);
    const { texteSur } = racine.DF.miseEnPage;
    const fond = /^#[0-9a-f]{6}$/i.test(e.couleur || '') ? e.couleur : '#111214';
    return html`<span class=${genre + (lettres.length > 2 ? ' long' : '')} style=${'background:' + fond + ';color:' + texteSur(fond)} aria-hidden="true">${lettres || html`<${Icone} nom="entreprise" />`}</span>`;
  }

  /** Un montant en grand, les centimes en retrait ; --n donne la place qu'il prend, pour qu'il tienne toujours. */
  function Somme({ centimes, rond, signe = '' }) {
    const texte = signe + (rond ? O.eurosRonds(centimes) : O.euros(centimes));
    const coupe = rond ? texte.length - 2 : texte.lastIndexOf(',');
    const tete = texte.slice(0, coupe);
    const queue = texte.slice(coupe);
    const n = tete.replace(/\s/g, '').length + 0.45 * (tete.length - tete.replace(/\s/g, '').length) + 0.5 * queue.length;
    return html`<span class="somme montant" style=${'--n:' + n.toFixed(2)}>${tete}<small>${queue}</small></span>`;
  }

  const borne = v => Math.min(100, Math.max(0, v));

  /** La règle graduée : part de 0 à 100, limite quand un délai est dépassé. */
  function Regle({ part, limite, nom }) {
    const style = '--p:' + borne(part).toFixed(2) + '%';
    return html`<span class="regle" role="img" aria-label=${nom} style=${style}>${limite === undefined ? html`<i></i>` : html`<i style=${'--p:' + borne(limite).toFixed(2) + '%'}></i><i class="trop" style=${'--l:' + borne(limite).toFixed(2) + '%'}></i>`}<b></b></span>`;
  }

  /* ---------- champs ---------- */

  /** Le nom est écrit dans la case, au-dessus de la réponse. */
  function Champ({ id, nom, option, aide, faute, genre, children }) {
    return html`<div class="champ">
      <div class=${'boite' + (genre ? ' ' + genre : '') + (faute ? ' fautive' : '')}>
        <label for=${id}>${nom}${option && html`<span class="option"> (${option === true ? 'facultatif' : option})</span>`}</label>
        ${children}
      </div>
      ${faute ? html`<p class="faute" id=${id + '-note'}>${faute}</p>` : aide && html`<p class="aide" id=${id + '-note'}>${aide}</p>`}
    </div>`;
  }

  const cadre = ({ id, nom, option, aide, faute }) => ({ id, nom, option, aide, faute });
  const lien = p => (p.aide || p.faute ? { 'aria-describedby': p.id + '-note', 'aria-invalid': p.faute ? 'true' : undefined } : {});

  function Texte(p) {
    const { valeur, changer, type = 'text', indice, ...reste } = p;
    return html`<${Champ} ...${cadre(p)}>
      <input id=${p.id} type=${type} value=${valeur || ''} placeholder=${indice} onInput=${e => changer(e.target.value)} ...${lien(p)} ...${attributs(reste)} />
    <//>`;
  }

  function Zone(p) {
    const { valeur, changer, indice, une, ...reste } = p;
    return html`<${Champ} ...${cadre(p)}>
      <textarea id=${p.id} class=${une ? 'une' : ''} rows=${une ? 1 : 3} placeholder=${indice} value=${valeur || ''} onInput=${e => changer(e.target.value)} ...${lien(p)} ...${attributs(reste)}></textarea>
    <//>`;
  }

  /** Attributs HTML passés tels quels au champ. */
  function attributs(p) {
    const r = {};
    for (const k of ['inputmode', 'autocomplete', 'maxlength', 'autocapitalize', 'spellcheck', 'onBlur', 'onKeyDown', 'min', 'max', 'list', 'enterkeyhint', 'readonly', 'disabled']) if (p[k] !== undefined) r[k] = p[k];
    return r;
  }

  /** Un nombre à la française : on peut écrire « 12,50 », la valeur rendue est 12.5 ou null. */
  function Nombre(p) {
    const { id, valeur, changer, unite, max = 4, min = 0, indice, disabled } = p;
    const enTexte = v => (v === null || v === undefined || v === '' ? '' : O.nombre(v, max, min).replace(/\u202F/g, ' ').replace('\u2212', '-'));
    const [frappe, setFrappe] = useState(null);
    const texte = frappe === null ? enTexte(valeur) : frappe;
    const faux = frappe !== null && frappe.trim() !== '' && O.lireNombre(frappe) === null;
    const champ = html`<input id=${id} type="text" inputmode="decimal" autocomplete="off" value=${texte} placeholder=${indice} disabled=${disabled}
      aria-invalid=${faux ? 'true' : undefined} aria-label=${p.nom ? undefined : p.libelle}
      onFocus=${e => { const c = e.target; setFrappe(enTexte(valeur)); setTimeout(() => { try { c.select(); } catch { /* champ parti */ } }, 0); }}
      onInput=${e => {
        const t = e.target.value;
        setFrappe(t);
        if (!t.trim()) changer(null);
        else { const n = O.lireNombre(t); if (n !== null) changer(n); }
      }}
      onBlur=${() => setFrappe(null)} />`;
    const contenu = unite ? html`<div class="avec-unite">${champ}<span>${unite}</span></div>` : champ;
    return p.nom ? html`<${Champ} ...${cadre(p)}>${contenu}<//>` : contenu;
  }

  function DateChamp(p) {
    const { valeur, changer } = p;
    return html`<${Champ} ...${cadre(p)}><input id=${p.id} type="date" value=${valeur || ''} onInput=${e => changer(e.target.value)} ...${lien(p)} ...${attributs(p)} /><//>`;
  }

  /** options : liste de [valeur, texte]. */
  function Liste(p) {
    const { valeur, changer, options } = p;
    return html`<${Champ} ...${cadre(p)} genre="liste-choix">
      <select id=${p.id} value=${String(valeur)} onChange=${e => changer(options.find(o => String(o[0]) === e.target.value)[0])}>
        ${options.map(o => html`<option key=${o[0]} value=${String(o[0])} selected=${String(o[0]) === String(valeur)}>${o[1]}</option>`)}
      </select>
    <//>`;
  }

  /** Quelques choix côte à côte, ou empilés avec une explication : [valeur, texte, détail]. */
  function Choix({ id, nom, valeur, changer, options, piles, masquerNom, aide }) {
    return html`<fieldset class="champ">
      <legend class=${masquerNom ? 'masque' : ''}>${nom}</legend>
      <div class=${'segments' + (piles ? ' piles' : '')}>
        ${options.map(([v, t, d], i) => html`<label key=${v} for=${id + '-' + i}><input id=${id + '-' + i} type="radio" name=${id} checked=${v === valeur} onChange=${() => changer(v)} /><span>${t}${d && html`<small>${d}</small>`}</span></label>`)}
      </div>
      ${aide && html`<p class="aide">${aide}</p>`}
    </fieldset>`;
  }

  const Bascule = ({ id, valeur, changer, detail, children }) => html`<label class="bascule" for=${id}>
    <input id=${id} type="checkbox" role="switch" checked=${!!valeur} onChange=${e => changer(e.target.checked)} />
    <span>${children}${detail && html`<small>${detail}</small>`}</span>
  </label>`;

  const Statut = ({ s }) => html`<span class=${'statut ' + s.ton}>${s.texte}</span>`;

  const Vide = ({ children, action }) => html`<div class="vide">
    <svg class="feuillets" viewBox="0 0 148 116" aria-hidden="true"><rect class="dos" x="58" y="10" width="68" height="92" rx="9" transform="rotate(9 92 56)" /><rect class="face" x="30" y="12" width="72" height="96" rx="9" /><path d="M44 34h26M44 50h44M44 62h44M44 74h30" /><path class="vif" d="M74 94h16" /></svg>
    <p>${children}</p>${action}</div>`;

  /** Action secondaire d'une fiche : une icône et son nom. */
  const Tuile = ({ icone, id, clic, children }) => html`<button type="button" id=${id} class="tuile" onClick=${clic}><${Icone} nom=${icone} />${children}</button>`;

  /** Bloc repliable : garde son état tant que l'écran est ouvert. */
  function Pli({ id, nom, resume, ouvert, children }) {
    const [ouvre, setOuvre] = useState(!!ouvert);
    return html`<details class="pli" id=${id} open=${ouvre} onToggle=${e => setOuvre(e.currentTarget.open)}>
      <summary>${nom}${resume && html`<small>${resume}</small>`}</summary>
      ${ouvre && html`<div class="dedans">${children}</div>`}
    </details>`;
  }

  /* ---------- fenêtres ---------- */

  let numero = 0;

  /** Tirer la fenêtre vers le bas pour la fermer ; relâchée trop tôt, elle remonte. */
  function useTirer(ref, fermer) {
    const depart = useRef(null);
    const poser = y => { ref.current.style.translate = y ? '0 ' + y + 'px' : ''; };
    return {
      onPointerDown: e => { if (e.pointerType !== 'mouse' && !e.target.closest('button')) depart.current = { y: e.clientY, quand: e.timeStamp }; },
      onPointerMove: e => { if (depart.current) poser(Math.max(0, e.clientY - depart.current.y)); },
      onPointerUp: e => {
        const d = depart.current;
        if (!d) return;
        depart.current = null;
        const y = e.clientY - d.y;
        if (y > 110 || (y > 30 && y / (e.timeStamp - d.quand) > 0.6)) fermer(); else poser(0);
      },
      onPointerCancel: () => { depart.current = null; poser(0); }
    };
  }

  /** leger : un simple menu, rien à perdre ; il se ferme en touchant à côté ou en le tirant. */
  function Fenetre({ titre, fermer, pied, genre, leger, children }) {
    const ref = useRef(null);
    const tirer = useTirer(ref, fermer);
    const id = useMemo(() => 'fenetre-' + (++numero), []);
    useEffect(() => {
      const d = ref.current;
      const avant = document.activeElement;
      if (!d.open) d.showModal();
      d.querySelector('h2').focus({ preventScroll: true });
      return () => {
        if (d.open) d.close();
        if (avant && avant.isConnected && avant.focus) avant.focus({ preventScroll: true });
      };
    }, []);
    return html`<dialog ref=${ref} class=${(genre || '') + (leger ? ' leger' : '')} aria-labelledby=${id}
      onCancel=${e => { if (e.target === ref.current) { e.preventDefault(); fermer(); } }}
      onMouseDown=${e => { if (leger && e.target === ref.current) fermer(); }}>
      <header ...${leger ? tirer : {}}><h2 id=${id} tabindex="-1">${titre}</h2><button class="rond" type="button" aria-label="Fermer" onClick=${fermer}><${Icone} nom="fermer" /></button></header>
      <div class="contenu">${children}</div>
      ${pied && html`<footer>${pied}</footer>`}
    </dialog>`;
  }

  /* ---------- annonces et confirmations, une seule fois au bout de la page ---------- */

  const dessus = { annonces: [], question: null, maj: () => {} };
  let rang = 0;

  function retirer(id) { dessus.annonces = dessus.annonces.filter(a => a.id !== id); dessus.maj(); }

  /** Petit message en haut de l'écran, loin des boutons ; on le touche pour l'enlever. options : { action, bouton, duree }. */
  function annoncer(texte, options) {
    const a = { id: ++rang, texte, ...options };
    // un message en chasse un autre, sauf s'il propose encore d'annuler
    dessus.annonces = [...dessus.annonces.filter(x => x.action).slice(-1), a];
    dessus.maj();
    setTimeout(() => retirer(a.id), a.duree || (a.action ? 9000 : 4500));
  }

  /** Question oui ou non : rend une promesse de booléen. */
  function confirmer(question) {
    return new Promise(resoudre => {
      dessus.question = { ...question, repondre: r => { dessus.question = null; dessus.maj(); resoudre(r); } };
      dessus.maj();
    });
  }

  function Dessus() {
    const [, maj] = useReducer(x => x + 1, 0);
    const ref = useRef(null);
    dessus.maj = maj;
    // au-dessus des fenêtres ouvertes, dans les navigateurs qui le permettent
    useLayoutEffect(() => {
      const e = ref.current;
      if (!e || !e.showPopover) return;
      try { if (e.matches(':popover-open')) e.hidePopover(); if (dessus.annonces.length) e.showPopover(); } catch { /* sans gravité */ }
    }, [dessus.annonces]);
    const q = dessus.question;
    return html`
      ${q && html`<${Fenetre} titre=${q.titre} fermer=${() => q.repondre(false)} leger pied=${html`
        <button class="b" type="button" onClick=${() => q.repondre(false)}>${q.non || 'Annuler'}</button>
        <button class="b principal" type="button" id="confirmer-oui" onClick=${() => q.repondre(true)}>${q.oui}</button>`}><p>${q.texte}</p><//>`}
      <div id="annonces" popover="manual" ref=${ref} role="status">
        ${dessus.annonces.map(a => html`<div class="annonce" key=${a.id} onClick=${() => retirer(a.id)}><span>${a.texte}</span>${a.action && html`<button type="button" onClick=${() => a.action()}>${a.bouton || 'Annuler'}</button>`}</div>`)}
      </div>`;
  }

  /** Lance une action ; montre l'erreur en clair au lieu de la laisser passer. */
  async function tenter(action) {
    try { return await action(); } catch (e) {
      if (!(e instanceof Souci)) racine.console.error(e);
      annoncer(e instanceof Souci ? e.message : 'Ça n\u2019a pas marché. Réessaie.', { duree: 7000 });
      return undefined;
    }
  }

  /** Bouton qui se bloque pendant que son action tourne. */
  function Bouton({ action, genre = '', icone, id, disabled, children, patience, tuile }) {
    const [occupe, setOccupe] = useState(false);
    const vivant = useRef(true);
    useEffect(() => () => { vivant.current = false; }, []);
    const clic = async () => {
      if (occupe) return;
      setOccupe(true);
      await tenter(action);
      if (vivant.current) setOccupe(false);
    };
    return html`<button type="button" id=${id} class=${(tuile ? 'tuile ' : 'b ') + genre} disabled=${disabled || occupe} aria-busy=${occupe ? 'true' : undefined} onClick=${clic}>${icone && html`<${Icone} nom=${icone} />`}${occupe && patience ? patience : children}</button>`;
  }

  /* ---------- aperçu d'un document ---------- */

  function Feuille({ page, titre }) {
    const ref = useRef(null);
    useLayoutEffect(() => { racine.DF.renduSvg.dessiner(ref.current, page); }, [page]);
    return html`<svg ref=${ref} class="a4" role="group" aria-label=${titre} viewBox=${'0 0 ' + page.l + ' ' + page.h}></svg>`;
  }

  function Feuilles({ doc, entreprise, grand }) {
    const pages = useMemo(() => racine.DF.miseEnPage.composer(doc, entreprise).pages, [doc, entreprise]);
    return html`<div class=${'feuilles-a4' + (grand ? ' grand' : '')}>${pages.map((p, i) => html`<${Feuille} key=${i} page=${p} titre=${'Page ' + (i + 1) + ' sur ' + pages.length} />`)}</div>`;
  }

  /** Aperçu qui suit la frappe avec un léger retard, pour ne pas ralentir la saisie. */
  function FeuillesSouples({ doc, entreprise }) {
    const [vu, setVu] = useState(doc);
    useEffect(() => { const t = setTimeout(() => setVu(doc), 220); return () => clearTimeout(t); }, [doc]);
    return html`<${Feuilles} doc=${vu} entreprise=${entreprise} />`;
  }

  /* ---------- fichiers ---------- */

  const scripts = new Map();

  function chargerScript(adresse) {
    if (!scripts.has(adresse)) {
      scripts.set(adresse, new Promise((ok, non) => {
        const s = document.createElement('script');
        s.src = adresse;
        s.onload = ok;
        s.onerror = () => { scripts.delete(adresse); s.remove(); non(new Souci('Il manque une partie de l\u2019application. Vérifie ta connexion et réessaie.')); };
        document.head.append(s);
      }));
    }
    return scripts.get(adresse);
  }

  const capacites = new Map();

  /** Une capacité de Claude (fichiers, lecture d'image…) ou null si cette fenêtre ne l'a pas. */
  function capacite(nom) {
    if (!capacites.has(nom)) capacites.set(nom, racine.claude && racine.claude.use ? Promise.resolve(racine.claude.use(nom)).catch(() => null) : Promise.resolve(null));
    return capacites.get(nom);
  }

  function useCapacite(nom) {
    const [c, setC] = useState(null);
    useEffect(() => { let la = true; capacite(nom).then(v => { if (la) setC(() => v); }); return () => { la = false; }; }, [nom]);
    return c;
  }

  const REFUS_FICHIER = {
    rate_limited: 'Trop de fichiers d\u2019un coup. Attends quelques secondes et réessaie.',
    host_unavailable: 'Cette fenêtre ne permet pas d\u2019enregistrer un fichier. Ouvre l\u2019application dans ton navigateur.',
    too_large: 'Ce fichier est trop lourd. Choisis une période plus courte.'
  };

  /** Propose un fichier à enregistrer ou à partager. Rend false si la personne a renoncé. */
  async function enregistrerFichier(nom, octets, type) {
    const blob = new Blob([octets], { type });
    const d = await capacite('downloads');
    if (d) {
      try { await d.save({ filename: nom, data: blob }); annoncer('Fichier prêt : ' + nom); return true; } catch (e) {
        if (e && e.code === 'declined') return false;
        throw new Souci(REFUS_FICHIER[e && e.code] || 'Le fichier n\u2019a pas pu être enregistré. Réessaie, ou ouvre l\u2019application dans ton navigateur.');
      }
    }
    if (racine.claude && racine.top !== racine.self) throw new Souci(REFUS_FICHIER.host_unavailable);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nom;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    annoncer('Fichier prêt : ' + nom);
    return true;
  }

  /** Copie un texte ; à appeler directement dans le clic. */
  async function copierTexte(texte) {
    try { await navigator.clipboard.writeText(texte); annoncer('Copié.'); return true; } catch { annoncer('La copie est bloquée ici. Appuie longtemps sur le texte pour le copier.'); return false; }
  }

  const PDFS = ['lib/pdf-lib.min.js', 'lib/fontkit.min.js', 'lib/polices-pdf.js'];
  const preparerPdf = () => Promise.all(PDFS.map(chargerScript));

  const NOMS = { devis: 'Devis', facture: 'Facture', acompte: 'Facture-acompte', situation: 'Facture-situation', solde: 'Facture-solde', avoir: 'Avoir' };
  const nomPdf = doc => O.nomFichier([NOMS[doc.type], doc.numero || 'brouillon', doc.client && doc.client.nom].filter(Boolean).join('-')) + '.pdf';

  /** Fabrique le PDF d'un document ; joint les données Factur-X si rien ne manque. */
  async function fabriquerPdf(doc, entreprise) {
    await preparerPdf();
    const { miseEnPage, facturx, renduPdf, mentions, policesPdf } = racine.DF;
    const { pages, titre } = miseEnPage.composer(doc, entreprise);
    const e = doc.emetteur || entreprise;
    let xml = '';
    let manques = [];
    if (doc.type !== 'devis' && doc.etat === 'emise') {
      manques = facturx.manques(doc, e);
      if (!manques.length) xml = facturx.xml(doc, e);
    }
    const octets = await renduPdf.creer({
      pages, xml, PDFLib: racine.PDFLib, fontkit: racine.fontkit, donnees: policesPdf,
      meta: { titre: titre + (doc.numero ? ' ' + doc.numero : ''), auteur: mentions.nomLegal(e), sujet: doc.objet || titre }
    });
    return { octets, nom: nomPdf(doc), manques, facturx: !!xml };
  }

  /* ---------- images et pdf à lire ---------- */

  async function ouvrirImage(fichier) {
    try { return await createImageBitmap(fichier); } catch { /* autre voie ci-dessous */ }
    const adresse = URL.createObjectURL(fichier);
    try {
      const i = new Image();
      i.src = adresse;
      await i.decode();
      return i;
    } catch { throw new Souci('« ' + fichier.name + ' » ne peut pas être lu. Essaie une photo JPEG ou PNG.'); } finally { URL.revokeObjectURL(adresse); }
  }

  function reduire(image, coteMax, fond) {
    const l0 = image.width || image.naturalWidth;
    const h0 = image.height || image.naturalHeight;
    const k = Math.min(1, coteMax / Math.max(l0, h0));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(l0 * k));
    c.height = Math.max(1, Math.round(h0 * k));
    const x = c.getContext('2d');
    if (fond) { x.fillStyle = fond; x.fillRect(0, 0, c.width, c.height); }
    x.imageSmoothingQuality = 'high';
    x.drawImage(image, 0, 0, c.width, c.height);
    return c;
  }

  const enBlob = (toile, type, qualite) => new Promise(r => toile.toBlob(r, type, qualite));

  /** Pages d'un PDF en images, pour les faire lire. */
  async function pagesPdf(fichier, max) {
    // le « worker » chargé comme un script ordinaire : rien à ouvrir hors de la page
    await chargerScript('lib/pdf.worker.min.js');
    await chargerScript('lib/pdf.min.js');
    const lib = racine.pdfjsLib;
    let pdf;
    try { pdf = await lib.getDocument({ data: new Uint8Array(await fichier.arrayBuffer()), isEvalSupported: false }).promise; } catch { throw new Souci('« ' + fichier.name + ' » ne peut pas être lu : PDF abîmé ou protégé par un mot de passe.'); }
    const images = [];
    for (let n = 1; n <= Math.min(max, pdf.numPages); n++) {
      const page = await pdf.getPage(n);
      const taille = page.getViewport({ scale: 1 });
      const vue = page.getViewport({ scale: Math.min(3, 1700 / Math.max(taille.width, taille.height)) });
      const c = document.createElement('canvas');
      c.width = Math.round(vue.width);
      c.height = Math.round(vue.height);
      await page.render({ canvasContext: c.getContext('2d'), viewport: vue }).promise;
      images.push(await enBlob(c, 'image/jpeg', 0.88));
    }
    return images;
  }

  /** Transforme les fichiers choisis en images légères, dans l'ordre. */
  async function enImages(fichiers, max = 8) {
    const r = [];
    for (const f of fichiers) {
      if (r.length >= max) break;
      if (/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)) r.push(...await pagesPdf(f, max - r.length));
      else r.push(await enBlob(reduire(await ouvrirImage(f), 2000, '#ffffff'), 'image/jpeg', 0.86));
    }
    return r;
  }

  /** Logo : réduit, posé sur blanc, gardé dans la fiche de l'entreprise. */
  async function lireLogo(fichier) {
    const image = await ouvrirImage(fichier);
    for (const cote of [560, 420, 300]) {
      const c = reduire(image, cote, '#ffffff');
      const png = c.toDataURL('image/png');
      const jpeg = c.toDataURL('image/jpeg', 0.9);
      const source = png.length < 60000 || png.length < jpeg.length ? png : jpeg;
      if (source.length < 110000 || cote === 300) return { source, l: c.width, h: c.height };
    }
    return null;
  }

  /* ---------- Claude ---------- */

  const REFUS_CLAUDE = {
    not_granted: 'Tu n\u2019as pas autorisé Claude à répondre dans cette page.',
    sampling_disabled: 'Claude n\u2019est pas disponible sur ce compte.',
    session_expired: 'Ta session Claude a expiré. Reconnecte-toi puis réessaie.',
    rate_limited: 'Trop de demandes, ou limite d\u2019usage atteinte. Réessaie un peu plus tard.',
    image_rejected: 'Cette image ne peut pas être lue. Essaie une photo plus nette.',
    images_unavailable: 'Claude ne peut pas lire d\u2019image dans cette fenêtre. Décris plutôt les travaux par écrit.',
    invalid_json: 'La lecture n\u2019a rien donné de clair. Reprends la photo de plus près.',
    refused: 'Claude n\u2019a pas voulu lire ce contenu.',
    prompt_too_large: 'Le texte est trop long. Envoie-le en deux fois.'
  };

  /** Demande un JSON à Claude. Rend null si la personne a arrêté. */
  async function demanderClaude(consigne, { images, signal } = {}) {
    const s = await capacite('sample');
    if (!s) throw new Souci('Claude n\u2019est pas disponible dans cette fenêtre.');
    const options = { cache: false, signal };
    if (images && images.length) {
      const l = await s.limits().catch(() => null);
      if (!l || !l.images) throw new Souci(REFUS_CLAUDE.images_unavailable);
      options.images = images.slice(0, l.images.maxCount);
    }
    try { return await s.json(consigne, options); } catch (e) {
      if ((signal && signal.aborted) || (e && e.code === 'cancelled')) return null;
      throw new Souci(REFUS_CLAUDE[e && e.code] || 'Claude n\u2019a pas répondu. Réessaie dans un instant.', e && e.code);
    }
  }

  racine.DF.ui = {
    Icone, Pion, PionEntreprise, Somme, Regle, Champ, Texte, Zone, Nombre, DateChamp, Liste, Choix, Bascule, Statut, Vide, Tuile, Pli, Fenetre, Dessus, Bouton, Feuilles, FeuillesSouples,
    annoncer, confirmer, tenter, chargerScript, capacite, useCapacite, enregistrerFichier, copierTexte, preparerPdf, fabriquerPdf, nomPdf,
    enImages, lireLogo, demanderClaude
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
