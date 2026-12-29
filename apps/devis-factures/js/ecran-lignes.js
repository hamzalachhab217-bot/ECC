/*
 * Saisie des lignes d'un devis ou d'une facture : prestations, parties, textes,
 * catalogue, et pourcentages d'avancement pour une situation.
 */
(function (racine) {
  'use strict';

  const { html, useState, useLayoutEffect } = racine.htmPreact;
  const { outils: O, calcul: C, documents: D, assistant, ui, actions: A } = racine.DF;
  const { Icone, Texte, Zone, Nombre, Liste, Bascule, Fenetre, Bouton, annoncer, useCapacite, demanderClaude } = ui;

  const uniteTexte = u => (u === 'u' ? '' : ' ' + u);

  /** « 12 m² × 45,00 € » */
  function detailLigne(ligne, normale) {
    if (!C.aUnPrix(ligne)) return null;
    const q = O.nombre(ligne.quantite === null || ligne.quantite === undefined ? 1 : ligne.quantite);
    return q + uniteTexte(ligne.unite) + ' × ' + O.prix(ligne.prix) + (normale ? ', TVA ' + O.nombre(ligne.tva) + ' %' : '') + (ligne.remise ? ', remise ' + O.nombre(ligne.remise) + ' %' : '');
  }

  function LigneFermee({ ligne, montant, normale, ouvrir }) {
    if (ligne.type === 'titre') return html`<button type="button" class="resume" onClick=${ouvrir}><strong>${ligne.designation || 'Partie sans titre'}</strong><span class="montant">${montant === null ? '' : O.euros(montant)}</span></button>`;
    if (ligne.type === 'texte') return html`<button type="button" class="resume" onClick=${ouvrir}><span class="sous">${ligne.designation || 'Texte vide'}</span></button>`;
    const detail = detailLigne(ligne, normale);
    return html`<button type="button" class="resume" onClick=${ouvrir}>
      <strong>${ligne.designation || 'Ligne sans désignation'}</strong><span class="montant">${detail ? O.euros(montant) : ''}</span>
      <span class=${'sous' + (detail ? '' : ' manque')}>${detail || 'Prix à mettre'}${ligne.option ? ' (option)' : ''}</span>
    </button>`;
  }

  /** Articles du catalogue qui ressemblent à ce qui est tapé. */
  function Propositions({ texte, articles, choisir }) {
    if (O.cle(texte).length < 2) return null;
    const trouves = articles.filter(a => O.contient([a.designation], texte) && O.cle(a.designation) !== O.cle(texte)).slice(0, 4);
    if (!trouves.length) return null;
    return html`<ul class="propositions">${trouves.map(a => html`<li key=${a.id}><button type="button" onClick=${() => choisir(a)}>${a.designation}<small>${O.prix(a.prix) || 'sans prix'}${uniteTexte(a.unite) && ' /' + uniteTexte(a.unite)}</small></button></li>`)}</ul>`;
  }

  function LigneOuverte({ ligne, montant, doc, poser, gestes, premier, dernier, entreprise, articles }) {
    const normale = doc.modeTva === 'normale';
    const claude = useCapacite('sample');
    const [detail, setDetail] = useState(!!ligne.description);
    const [plus, setPlus] = useState(!!(ligne.remise || ligne.option));
    const id = 'l-' + ligne.id;

    // la ligne qu'on vient d'ajouter attend d'être écrite ; tout de suite, sinon le clavier du téléphone ne s'ouvre pas
    useLayoutEffect(() => { if (!ligne.designation) { const c = document.getElementById(id + '-nom'); if (c) { c.focus({ preventScroll: true }); c.closest('.ligne-doc').scrollIntoView({ block: 'nearest' }); } } }, []);

    const mieuxEcrire = async () => {
      const avant = { designation: ligne.designation, description: ligne.description };
      const r = await demanderClaude(assistant.consigneTexte(ligne.designation, ligne.description || ''));
      if (!r || typeof r.designation !== 'string' || !r.designation.trim()) return;
      poser({ designation: r.designation.trim().slice(0, 300), description: typeof r.description === 'string' ? r.description.trim().slice(0, 1500) : ligne.description });
      if (r.description) setDetail(true);
      annoncer('Texte réécrit. Relis-le.', { action: () => poser(avant), bouton: 'Remettre' });
    };

    const barre = html`<div class="gestes">
      <button type="button" class="rond" aria-label="Monter" disabled=${premier} onClick=${() => gestes.deplacer(-1)}><${Icone} nom="monter" /></button>
      <button type="button" class="rond" aria-label="Descendre" disabled=${dernier} onClick=${() => gestes.deplacer(1)}><${Icone} nom="descendre" /></button>
      <button type="button" class="rond" aria-label="Dupliquer" onClick=${gestes.dupliquer}><${Icone} nom="copier" /></button>
      <button type="button" class="rond" aria-label="Supprimer la ligne" onClick=${gestes.supprimer}><${Icone} nom="poubelle" /></button>
      <span class="pousse"></span>
      <button type="button" class="b petit-b" onClick=${gestes.fermer}>Terminé</button>
    </div>`;

    if (ligne.type === 'titre') {
      return html`<${Texte} id=${id + '-nom'} nom="Titre de la partie" valeur=${ligne.designation} changer=${designation => poser({ designation })} onKeyDown=${e => { if (e.key === 'Enter') { e.preventDefault(); gestes.fermer(); } }} enterkeyhint="done" autocomplete="off" />${barre}`;
    }
    if (ligne.type === 'texte') return html`<${Zone} id=${id + '-nom'} nom="Texte libre" valeur=${ligne.designation} changer=${designation => poser({ designation })} />${barre}`;

    const unites = D.UNITES.includes(ligne.unite) ? D.UNITES : [ligne.unite, ...D.UNITES];
    return html`
      <div>
        <${Zone} id=${id + '-nom'} nom="Désignation" une valeur=${ligne.designation} changer=${designation => poser({ designation })} />
        <${Propositions} texte=${ligne.designation} articles=${articles} choisir=${a => { const n = A.ligneDepuisArticle(a, entreprise); poser({ designation: n.designation, description: n.description, unite: n.unite, prix: n.prix, tva: n.tva }); if (n.description) setDetail(true); }} />
      </div>
      ${detail && html`<${Zone} id=${id + '-detail'} nom="Détail" option valeur=${ligne.description} changer=${description => poser({ description })} aide="Marque, épaisseur, façon de faire…" />`}
      <div class="quatre">
        <${Nombre} id=${id + '-quantite'} nom="Quantité" valeur=${ligne.quantite} changer=${quantite => poser({ quantite })} />
        <${Liste} id=${id + '-unite'} nom="Unité" valeur=${ligne.unite} changer=${unite => poser({ unite })} options=${unites.map(u => [u, u])} />
        <${Nombre} id=${id + '-prix'} nom=${normale ? 'Prix HT' : 'Prix'} unite="€" min=${2} valeur=${ligne.prix} changer=${prix => poser({ prix })} />
        ${normale
          ? html`<${Liste} id=${id + '-tva'} nom="TVA" valeur=${ligne.tva} changer=${tva => poser({ tva })} options=${D.TAUX_TVA.map(t => [t, O.nombre(t) + ' %'])} />`
          : html`<div class="champ"><span class="nom">Total</span><p style="padding:11px 0" class="montant">${C.aUnPrix(ligne) ? O.euros(montant) : ''}</p></div>`}
      </div>
      ${plus && html`<div class="deux"><${Nombre} id=${id + '-remise'} nom="Remise" unite="%" max=${2} valeur=${ligne.remise || null} changer=${r => poser({ remise: r && r > 0 ? Math.min(100, r) : 0 })} />
        ${doc.type === 'devis' && html`<${Bascule} id=${id + '-option'} valeur=${ligne.option} changer=${option => poser({ option })} detail="Proposée au client, hors total">En option<//>`}</div>`}
      <div class="boutons">
        ${!detail && html`<button type="button" class="b nu petit-b" onClick=${() => setDetail(true)}>Ajouter un détail</button>`}
        ${!plus && html`<button type="button" class="b nu petit-b" onClick=${() => setPlus(true)}>${doc.type === 'devis' ? 'Remise, option' : 'Remise'}</button>`}
        ${claude && ligne.designation.trim().length > 3 && html`<${Bouton} genre="nu petit-b" action=${mieuxEcrire} patience="Claude réécrit…">Mieux écrire<//>`}
        ${ligne.designation.trim() && C.aUnPrix(ligne) && html`<button type="button" class="b nu petit-b" onClick=${() => A.garderArticle(entreprise, ligne)}>Garder dans le catalogue</button>`}
      </div>
      ${barre}`;
  }

  /** Choix dans le catalogue : on coche, tout s'ajoute d'un coup. */
  function ChoixCatalogue({ articles, ajouter, fermer }) {
    const [q, setQ] = useState('');
    const [choisis, setChoisis] = useState([]);
    const vus = articles.filter(a => O.contient([a.designation, a.description], q));
    return html`<${Fenetre} titre="Ton catalogue" fermer=${fermer} pied=${html`<button type="button" class="b principal" disabled=${!choisis.length} onClick=${() => ajouter(articles.filter(a => choisis.includes(a.id)))}>${choisis.length ? 'Ajouter ' + O.pluriel(choisis.length, 'ligne') : 'Choisis des lignes'}</button>`}>
      <div class="recherche"><${Icone} nom="chercher" /><input id="catalogue-choix" type="search" aria-label="Chercher dans le catalogue" placeholder="Chercher" value=${q} onInput=${e => setQ(e.target.value)} /></div>
      <ul class="lu">${vus.map(a => html`<li key=${a.id}><label for=${'cat-' + a.id}><input id=${'cat-' + a.id} type="checkbox" checked=${choisis.includes(a.id)} onChange=${e => setChoisis(l => (e.target.checked ? [...l, a.id] : l.filter(x => x !== a.id)))} /><span>${a.designation}</span><span class="montant">${O.prix(a.prix)}${uniteTexte(a.unite) && ' /' + uniteTexte(a.unite)}</span></label></li>`)}</ul>
      ${!vus.length && html`<p class="petit">Rien ne correspond.</p>`}
    <//>`;
  }

  function BlocLignes({ doc, calcul, changer, entreprise, donnees, lirePhoto }) {
    // un avoir partiel commence par sa raison : la ligne vide s'ouvre d'elle-même
    const [ouverte, setOuverte] = useState(() => {
      const vide = doc.type === 'avoir' && doc.lignes.find(l => C.estLigne(l) && !l.designation && !C.aUnPrix(l));
      return vide ? vide.id : '';
    });
    const [catalogue, setCatalogue] = useState(false);
    const normale = doc.modeTva === 'normale';
    const lignes = doc.lignes;
    const sections = new Map(calcul.sections.map(s => [s.id, s]));

    const poser = (id, champs) => changer(d => ({ lignes: d.lignes.map(l => (l.id === id ? { ...l, ...champs } : l)) }));

    /** Ajoute après la ligne ouverte, sinon à la fin. */
    const ajouter = (nouvelles, ouvrir) => {
      changer(d => {
        const i = d.lignes.findIndex(l => l.id === ouverte);
        const l = d.lignes.slice();
        l.splice(i < 0 ? l.length : i + 1, 0, ...nouvelles);
        return { lignes: l };
      });
      setOuverte(ouvrir ? nouvelles[0].id : '');
    };
    const nouvelleLigne = () => {
      const derniere = [...lignes].reverse().find(l => C.estLigne(l));
      ajouter([D.nouvelleLigne({ tva: entreprise.regimeTva === 'franchise' ? 0 : derniere ? derniere.tva : entreprise.tauxDefaut })], true);
    };
    const gestesDe = (ligne, i) => ({
      fermer: () => setOuverte(''),
      deplacer: pas => changer(d => {
        const l = d.lignes.slice();
        const k = l.findIndex(x => x.id === ligne.id);
        if (k + pas < 0 || k + pas >= l.length) return {};
        [l[k], l[k + pas]] = [l[k + pas], l[k]];
        return { lignes: l };
      }),
      dupliquer: () => { const n = { ...ligne, id: O.id() }; ajouter([n], true); },
      supprimer: () => {
        changer(d => ({ lignes: d.lignes.filter(l => l.id !== ligne.id) }));
        setOuverte('');
        if (ligne.designation || C.aUnPrix(ligne)) annoncer('Ligne supprimée.', { action: () => changer(d => { const l = d.lignes.slice(); l.splice(Math.min(i, l.length), 0, ligne); return { lignes: l }; }) });
      }
    });

    return html`<section class="bloc" id="bloc-lignes"><h2>Lignes</h2>
      ${lignes.length > 0 && html`<div class="lignes">${lignes.map((l, i) => {
        const r = calcul.lignes.get(l.id);
        const montant = l.type === 'titre' ? (sections.get(l.id) && sections.get(l.id).lignes ? sections.get(l.id).total : null) : r ? r.net : 0;
        const ouvert = ouverte === l.id;
        return html`<div key=${l.id} class=${'ligne-doc' + (l.type === 'titre' ? ' titre' : '') + (ouvert ? ' ouverte' : '')}>
          ${ouvert
            ? html`<${LigneOuverte} ligne=${l} montant=${montant} doc=${doc} poser=${c => poser(l.id, c)} gestes=${gestesDe(l, i)} premier=${i === 0} dernier=${i === lignes.length - 1} entreprise=${entreprise} articles=${donnees.articles} />`
            : html`<${LigneFermee} ligne=${l} montant=${montant} normale=${normale} ouvrir=${() => setOuverte(l.id)} />`}
        </div>`;
      })}</div>`}
      <div class="ajouts">
        <button type="button" class="b" id="ajouter-ligne" onClick=${nouvelleLigne}><${Icone} nom="ajouter" />Ligne</button>
        <button type="button" class="b" id="ajouter-titre" onClick=${() => ajouter([D.nouveauTitre('')], true)}><${Icone} nom="ajouter" />Partie</button>
        ${donnees.articles.length > 0 && html`<button type="button" class="b" id="ajouter-catalogue" onClick=${() => setCatalogue(true)}><${Icone} nom="catalogue" />Catalogue</button>`}
        ${lirePhoto && html`<button type="button" class="b" id="ajouter-photo" onClick=${lirePhoto}><${Icone} nom="photo" />Photo, texte</button>`}
      </div>
      ${catalogue && html`<${ChoixCatalogue} articles=${donnees.articles} fermer=${() => setCatalogue(false)} ajouter=${choisis => { setCatalogue(false); ajouter(choisis.map(a => A.ligneDepuisArticle(a, entreprise))); }} />`}
    </section>`;
  }

  /** Situation : pour chaque ligne du devis, le pourcentage réalisé depuis le début. */
  function BlocAvancement({ doc, calcul, changer }) {
    const [tout, setTout] = useState(null);
    const poser = (id, valeur) => changer(d => ({ lignes: d.lignes.map(l => (l.id === id ? { ...l, cumul: Math.max(0, Math.min(100, valeur || 0)) } : l)) }));
    const appliquer = () => {
      if (tout === null) return;
      changer(d => ({ lignes: d.lignes.map(l => (C.estLigne(l) ? { ...l, cumul: Math.max(l.precedent || 0, Math.min(100, Math.max(0, tout))) } : l)) }));
    };
    return html`<section class="bloc" id="bloc-lignes"><h2>Avancement</h2>
      <p class="petit">Pour chaque ligne, écris ce qui est fait depuis le début du chantier, en pourcentage.</p>
      <div style="display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:end">
        <${Nombre} id="avancement-tout" nom="Même avancement partout" unite="%" max=${2} valeur=${tout} changer=${setTout} />
        <button type="button" class="b" onClick=${appliquer} disabled=${tout === null}>Appliquer</button>
      </div>
      <div class="lignes">${doc.lignes.map(l => {
        if (l.type === 'titre') return html`<div key=${l.id} class="ligne-doc titre" style="padding:10px 12px"><h3>${l.designation}</h3></div>`;
        if (!C.estLigne(l)) return null;
        const r = calcul.lignes.get(l.id);
        const recul = (l.cumul || 0) < (l.precedent || 0);
        return html`<div key=${l.id} class="ligne-doc" style="display:grid;grid-template-columns:minmax(0,1fr) 112px;gap:4px 14px;padding:12px 0;align-items:center">
          <div><strong>${l.designation}</strong><p class="petit">${O.euros(r.marche)}${l.precedent ? ', déjà facturé à ' + O.nombre(l.precedent) + ' %' : ''}</p></div>
          <${Nombre} id=${'av-' + l.id} libelle=${'Avancement de ' + l.designation} unite="%" max=${2} valeur=${l.cumul} changer=${v => poser(l.id, v)} />
          <p class="petit">Sur cette facture</p><p class="montant" style="text-align:right">${O.euros(r.net)}</p>
          ${recul && html`<p class="faute petit" style="grid-column:1/-1;color:var(--rouge)">C\u2019est moins que la situation précédente : la facture déduit la différence.</p>`}
        </div>`;
      })}</div>
    </section>`;
  }

  Object.assign(racine.DF.ecrans, { BlocLignes, BlocAvancement, detailLigne });
})(typeof globalThis !== 'undefined' ? globalThis : this);
