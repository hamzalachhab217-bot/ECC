/*
 * Accueil (chiffres, choses à faire, encaissements), première ouverture, listes de documents.
 */
(function (racine) {
  'use strict';

  const { html, useState, useMemo, useEffect } = racine.htmPreact;
  const { outils: O, calcul: C, documents: D, mentions: L, ui, actions: A, ecrans: E } = racine.DF;
  const { Icone, Pion, Somme, Texte, Zone, Liste, Choix, Vide } = ui;

  /* ---------- encaissements des 12 derniers mois ---------- */

  const PAS = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -3, PageUp: 3, Home: -12, End: 12 };

  /** Une règle de douze mois : l'aiguille se pose sur l'un d'eux, ses chiffres se lisent au-dessus. */
  function Graphe({ mois, annee, total, retenues }) {
    const dernier = mois.length - 1;
    const [vu, setVu] = useState(dernier);
    const max = Math.max(...mois.map(m => m.encaisse));
    const nom = m => O.moisLong(m.mois);
    if (max <= 0) return html`<p class="petit">Dès qu\u2019un paiement est noté, tes encaissements s\u2019affichent ici, mois par mois.</p>`;
    const borner = i => Math.min(dernier, Math.max(0, i));
    const viser = e => { const r = e.currentTarget.getBoundingClientRect(); setVu(borner(Math.floor(((e.clientX - r.left) / r.width) * mois.length))); };
    const m = mois[vu];
    return html`<div class="graphe" style=${'--v:' + vu}>
      <div class="lectures">
        <a href="#compta">Encaissé en ${annee}<strong class="montant">${O.eurosRonds(total)}</strong><u>${retenues ? 'dont ' + O.eurosRonds(retenues) + ' de retenues' : 'Voir la comptabilité'}</u></a>
        <p>${nom(m)}<strong class="montant">${O.eurosRonds(m.encaisse)}</strong>${O.eurosRonds(m.facture)} facturés</p>
      </div>
      <div class="aire" role="slider" tabindex="0" aria-label="Encaissé par mois" aria-valuemin="0" aria-valuemax=${dernier} aria-valuenow=${vu} aria-valuetext=${nom(m) + ' : ' + O.eurosRonds(m.encaisse) + ' encaissés, ' + O.eurosRonds(m.facture) + ' facturés'}
        onPointerDown=${viser} onPointerMove=${e => { if (e.pointerType === 'mouse' || e.buttons) viser(e); }}
        onKeyDown=${e => { if (PAS[e.key]) { e.preventDefault(); setVu(borner(vu + PAS[e.key])); } }}>
        <span class="aiguille"></span>
        ${mois.map((x, i) => html`<span key=${x.mois} class=${'barre' + (x.encaisse > 0 ? '' : ' zero') + (i === vu ? ' vue' : '')}><i style=${'height:' + Math.max(0, (x.encaisse / max) * 100).toFixed(1) + '%'}></i></span>`)}
      </div>
      <div class="gradue"></div>
      <div class="mois" aria-hidden="true">${mois.map((x, i) => html`<span key=${x.mois} class=${i === vu ? 'vue' : ''}>${O.MOIS[+x.mois.slice(5) - 1][0].toUpperCase()}</span>`)}</div>
      <details><summary>Voir tous les chiffres</summary>
        <table class="chiffres"><thead><tr><th>Mois</th><th>Encaissé</th><th>Facturé</th></tr></thead><tbody>${[...mois].reverse().map(x => html`<tr key=${x.mois}><td>${nom(x)}</td><td class="montant">${O.euros(x.encaisse)}</td><td class="montant">${O.euros(x.facture)}</td></tr>`)}</tbody></table>
      </details>
    </div>`;
  }

  /* ---------- accueil ---------- */

  /** Ce qui manque dans la fiche de l'entreprise pour des documents complets. */
  function aCompleter(e) {
    const m = [];
    if (!e.siret) m.push('SIRET');
    if (!e.iban) m.push('IBAN');
    if (e.regimeTva === 'reel' && !e.tvaIntra) m.push('numéro de TVA');
    if (e.travaux !== false && !(e.assurance && e.assurance.assureur)) m.push('assurance');
    if (e.travaux !== false && !(e.dechets && e.dechets.point)) m.push('collecte des déchets');
    if (!(e.mediateur && e.mediateur.nom)) m.push('médiateur');
    return m;
  }

  const PIONS = { relance: ['cloche', 'rouge'], retenue: ['cadenas', 'jaune'], rembourser: ['avoir', 'rouge'], facturer: ['facture', 'vert'], envoyer: ['envoyer', ''], relanceDevis: ['cloche', 'jaune'], brouillon: ['crayon', ''] };

  function Taches({ taches, manque }) {
    const [tout, setTout] = useState(false);
    const vues = tout ? taches : taches.slice(0, 5);
    const nombre = taches.length + (manque.length ? 1 : 0);
    if (!nombre) return html`<section><h2 class="titre-compte">À faire</h2><p class="carte">Rien en attente. Tout est à jour.</p></section>`;
    return html`<section><h2 class="titre-compte">À faire<span class="compte">${nombre}</span></h2>
      <ul class="liste">
        ${vues.map(t => html`<li key=${t.genre + t.doc.id}><a class="rang orne tache" href=${'#' + A.routeDe(t.doc)}><${Pion} icone=${PIONS[t.genre][0]} ton=${PIONS[t.genre][1]} /><strong>${t.titre}</strong><span class="montant">${t.montant ? O.euros(t.montant) : ''}</span><span class="sous">${t.detail}</span></a></li>`)}
        ${manque.length > 0 && html`<li><a class="rang orne tache" href="#entreprise"><${Pion} icone="entreprise" /><strong>Compléter la fiche de ton entreprise</strong><span></span><span class="sous">Il manque : ${manque.join(', ')}</span></a></li>`}
      </ul>
      ${taches.length > 5 && html`<button type="button" class="b large suite" onClick=${() => setTout(!tout)}>${tout ? 'Voir moins' : 'Voir les ' + taches.length}</button>`}
    </section>`;
  }

  /** Le haut d'une vraie page, à l'en-tête de l'entreprise. */
  const Papier = ({ entreprise }) => html`<div class="papier"><${E.ApercuEntete} entreprise=${entreprise} /></div>`;

  function Accueil({ entreprise, donnees, nouveau }) {
    const c = useMemo(() => D.chiffres(donnees.devis, donnees.factures), [donnees]);
    const taches = useMemo(() => D.aFaire(donnees.devis, donnees.factures), [donnees]);
    // tant que rien n'est parti chez un client, des zéros n'apprennent rien : on montre son en-tête
    const lance = donnees.devis.some(d => d.etat !== 'brouillon') || donnees.factures.some(f => f.etat === 'emise');
    const departs = html`<div class="departs">
      <button type="button" class="b principal" id="accueil-devis" onClick=${() => nouveau('devis')}><${Icone} nom="ajouter" />Devis</button>
      <button type="button" class="b" id="accueil-facture" onClick=${() => nouveau('facture')}><${Icone} nom="ajouter" />Facture</button>
    </div>`;
    return html`<div class="page-in"><div class="accueil">
      <div class="bande">${lance ? html`
        <a class="chiffre" href="#factures"><span class="nom">À encaisser</span><${Somme} centimes=${c.aEncaisser} rond /></a>
        ${(c.enRetard > 0 || c.nbDevisAttente > 0) && html`<div class="reperes">
          ${c.enRetard > 0 && html`<a class="rouge" href="#factures"><strong class="montant">${O.eurosRonds(c.enRetard)}</strong>en retard</a>`}
          ${c.nbDevisAttente > 0 && html`<a href="#devis"><strong class="montant">${O.eurosRonds(c.devisAttente)}</strong>de devis en attente</a>`}
        </div>`}
        ${departs}
        <${Graphe} mois=${c.mois} annee=${O.aujourdhui().slice(0, 4)} total=${c.encaisseAnnee} retenues=${c.retenues} />` : html`
        <div class="presente"><h2 class="grand-titre">Prêt pour ton premier devis</h2>
          <a class="vers-papier" href="#entreprise"><${Papier} entreprise=${entreprise} /><span class="b petit-b"><${Icone} nom=${entreprise.logo ? 'crayon' : 'photo'} />${entreprise.logo ? 'Changer l\u2019en-tête' : 'Ajouter ton logo'}</span></a>
        </div>
        ${departs}`}
      </div>
      <${Taches} taches=${taches} manque=${aCompleter(entreprise)} />
    </div></div>`;
  }

  /* ---------- première ouverture ---------- */

  /** autre : la personne a déjà une entreprise et en ajoute une. */
  function Bienvenue({ autre }) {
    const [e, setE] = useState(() => D.nouvelleEntreprise());
    const [essai, setEssai] = useState(false);
    const [occupe, setOccupe] = useState(false);
    const poser = champs => setE(v => ({ ...v, ...champs }));
    const seul = (L.FORMES[e.forme] || {}).ei;
    const creer = async () => {
      setEssai(true);
      const manque = !e.nom.trim() ? 'ent-nom' : !e.adresse.trim() ? 'ent-adresse' : !e.ville.trim() ? 'ent-ville' : '';
      if (manque) { document.getElementById(manque).focus(); return; }
      const propre = { ...e, nom: e.nom.trim(), titulaire: e.nom.trim(), tvaIntra: e.regimeTva === 'reel' && O.siretValide(e.siret) ? O.tvaDepuisSiren(e.siret) : '' };
      A.garder('entreprises', propre);
      A.choisirEntreprise(propre.id);
      A.aller('accueil');
    };
    // l'en-tête se dessine à mesure qu'on écrit, avec un court retard pour ne pas gêner la frappe
    const [vue, setVue] = useState(e);
    useEffect(() => { const t = setTimeout(() => setVue(e), 180); return () => clearTimeout(t); }, [e]);
    const exemple = async () => { setOccupe(true); await ui.tenter(() => A.installerExemple()); setOccupe(false); };
    return html`<div class="page-in etroit"><div class="bienvenue">
      <div class="presente">
        <div class="mots">${!autre && html`<h1>Ton entreprise d\u2019abord</h1>`}
          <p class="intro">${autre ? 'Elle aura ses propres clients, ses numéros et ses couleurs.' : 'Voici le haut de tes devis et de tes factures. Il se remplit avec toi, et tu pourras tout changer ensuite.'}</p></div>
        <${Papier} entreprise=${{ ...vue, nom: vue.nom.trim() || 'Ton entreprise', adresse: vue.adresse || 'Ton adresse', ville: vue.ville || 'Ta ville' }} />
      </div>
      <div>
      <div class="champs">
        <${Liste} id="ent-forme" nom="Statut" valeur=${e.forme} changer=${forme => poser({ forme, regimeTva: forme === 'micro' ? 'franchise' : e.regimeTva })} options=${Object.entries(L.FORMES).map(([k, f]) => [k, f.nom || 'Autre'])} />
        <${Texte} id="ent-nom" nom=${seul ? 'Ton nom et ton prénom' : 'Nom de la société'} valeur=${e.nom} changer=${nom => poser({ nom })} faute=${essai && !e.nom.trim() && 'Il me faut un nom.'} autocomplete=${seul ? 'name' : 'organization'} />
        <${Texte} id="ent-commercial" nom="Nom commercial" option valeur=${e.nomCommercial} changer=${nomCommercial => poser({ nomCommercial })} aide="Celui que tes clients connaissent, imprimé en grand." autocomplete="off" />
        <${Zone} id="ent-adresse" nom="Adresse" une valeur=${e.adresse} changer=${adresse => poser({ adresse })} faute=${essai && !e.adresse.trim() && 'L\u2019adresse est obligatoire sur une facture.'} autocomplete="street-address" />
        <div class="ville">
          <${Texte} id="ent-cp" nom="Code postal" valeur=${e.codePostal} changer=${codePostal => poser({ codePostal })} inputmode="numeric" autocomplete="postal-code" />
          <${Texte} id="ent-ville" nom="Ville" valeur=${e.ville} changer=${ville => poser({ ville })} faute=${essai && !e.ville.trim() && 'Il manque la ville.'} autocomplete="address-level2" />
        </div>
        <${Texte} id="ent-siret" nom="SIRET" option="pas encore reçu ? laisse vide" valeur=${e.siret} changer=${siret => poser({ siret })} inputmode="numeric" faute=${O.chiffres(e.siret).length === 14 && !O.siretValide(e.siret) && 'Ce numéro ne semble pas valable. Vérifie les 14 chiffres.'} autocomplete="off" />
        <${Choix} id="ent-tva" nom="TVA" piles valeur=${e.regimeTva} changer=${regimeTva => poser({ regimeTva })} options=${[
          ['franchise', 'Je ne facture pas la TVA', 'Franchise en base : le cas de la plupart des micro-entreprises'],
          ['reel', 'Je facture la TVA', 'Taux de 20 %, 10 % ou 5,5 %']]} />
        <${Texte} id="ent-tel" nom="Téléphone" option type="tel" valeur=${e.telephone} changer=${telephone => poser({ telephone })} autocomplete="tel" />
        <${Texte} id="ent-email" nom="Courriel" option type="email" valeur=${e.email} changer=${email => poser({ email })} autocomplete="email" autocapitalize="none" />
      </div>
      <div class="boutons egaux fin-saisie">
        <button type="button" class="b principal" id="ent-creer" onClick=${creer}>${autre ? 'Ajouter' : 'Commencer'}</button>
        ${!A.entreprises().some(x => x.exemple) && html`<button type="button" class="b" id="ent-exemple" disabled=${occupe} onClick=${exemple}>${occupe ? 'J\u2019installe l\u2019exemple…' : 'Essayer avec un exemple'}</button>`}
      </div>
      ${!autre && html`<p class="petit">L\u2019exemple crée une entreprise inventée avec ses clients, ses devis et ses factures. Il s\u2019efface en un geste.</p>`}
      </div>
    </div></div>`;
  }

  /* ---------- listes ---------- */

  const FILTRES = {
    devis: [['', 'Tous'], ['finir', 'À finir', ['brouillon', 'valide']], ['attente', 'En attente', ['envoye', 'expire']], ['signes', 'Signés', ['signe', 'encours']], ['factures', 'Facturés', ['facture']], ['refuses', 'Refusés', ['refuse']]],
    factures: [['', 'Toutes'], ['encaisser', 'À encaisser', ['attente', 'partielle', 'retard', 'retenue', 'rembourser']], ['retard', 'En retard', ['retard']], ['payees', 'Payées', ['payee']], ['brouillons', 'Brouillons', ['brouillon']], ['avoirs', 'Avoirs', ['avoir', 'annulee']]]
  };
  /** Les documents, déjà triés, rangés sous leur mois. */
  function parMois(vus) {
    const r = [];
    for (const { d } of vus) {
      const mois = (d.date || '').slice(0, 7);
      if (!r.length || r[r.length - 1].mois !== mois) r.push({ mois, documents: [] });
      r[r.length - 1].documents.push(d);
    }
    return r;
  }

  const etats = { devis: { filtre: '', q: '' }, factures: { filtre: '', q: '' } };

  function ListeDocuments({ genre, donnees, nouveau }) {
    const [etat, setEtat] = useState(etats[genre]);
    const [combien, setCombien] = useState(60);
    const poser = champs => { etats[genre] = { ...etats[genre], ...champs }; setEtat(etats[genre]); setCombien(60); };
    const devis = genre === 'devis';
    const tous = useMemo(() => donnees[genre].map(d => ({ d, code: (devis ? D.statutDevis(d, D.suiviDevis(d, donnees.factures)) : D.statutFacture(d, donnees.factures)).code }))
      .sort((a, b) => (a.d.date === b.d.date ? ((a.d.creeLe || '') < (b.d.creeLe || '') ? 1 : -1) : a.d.date < b.d.date ? 1 : -1)), [donnees, genre]);
    const cherches = tous.filter(({ d }) => O.contient([d.numero, d.objet, d.client && d.client.nom, d.chantier && d.chantier.nom, d.chantier && d.chantier.ville, String((d.totaux || C.resume(d)).ttc / 100).replace('.', ',')], etat.q));
    const nombre = f => (f[2] ? cherches.filter(x => f[2].includes(x.code)).length : cherches.length);
    const actif = FILTRES[genre].find(f => f[0] === etat.filtre);
    const vus = actif[2] ? cherches.filter(x => actif[2].includes(x.code)) : cherches;
    const bouton = html`<button type="button" class="b vif flottant" id=${'nouveau-' + genre} onClick=${() => nouveau(devis ? 'devis' : 'facture')}><${Icone} nom="ajouter" />${devis ? 'Devis' : 'Facture'}</button>`;
    if (!tous.length) return html`<div class="page-in etroit"><${Vide} action=${bouton}>${devis ? 'Aucun devis pour l\u2019instant.' : 'Aucune facture pour l\u2019instant. Le plus simple est de partir d\u2019un devis signé.'}<//></div>`;
    return html`<div class="page-in etroit">
      <div class="outils-liste">
        <div class="recherche"><${Icone} nom="chercher" /><input id=${genre + '-recherche'} type="search" aria-label="Chercher" placeholder="Client, objet, numéro" value=${etat.q} onInput=${e => poser({ q: e.target.value })} /></div>
        ${bouton}
      </div>
      <div class="filtres" role="group" aria-label="Filtrer">${FILTRES[genre].map(f => { const n = nombre(f); return (n > 0 || !f[0] || f[0] === etat.filtre) && html`<button type="button" key=${f[0]} aria-pressed=${f[0] === etat.filtre ? 'true' : 'false'} onClick=${() => poser({ filtre: f[0] })}>${f[1]}${f[0] && html`<b>${n}</b>`}</button>`; })}</div>
      ${vus.length ? html`<div class="par-mois">${parMois(vus.slice(0, combien)).map(m => html`<section key=${m.mois}><h2>${m.mois ? O.moisLong(m.mois) : 'Sans date'}</h2><ul class="liste">${m.documents.map(d => html`<${E.RangDocument} key=${d.id} doc=${d} donnees=${donnees} />`)}</ul></section>`)}</div>` : html`<${Vide}>Rien ne correspond.<//>`}
      ${vus.length > combien && html`<button type="button" class="b large suite" onClick=${() => setCombien(n => n + 60)}>Voir la suite</button>`}
    </div>`;
  }

  Object.assign(E, { Accueil, Bienvenue, ListeDocuments, aCompleter, Graphe });
})(typeof globalThis !== 'undefined' ? globalThis : this);
