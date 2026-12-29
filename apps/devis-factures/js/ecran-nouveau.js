/*
 * Commencer un devis ou une facture : photo ou texte lus par Claude, modèle, copie, page blanche.
 */
(function (racine) {
  'use strict';

  const { html, useState, useEffect, useRef } = racine.htmPreact;
  const { outils: O, calcul: C, documents: D, assistant, modeles, ui, actions: A, ecrans: E } = racine.DF;
  const { Icone, Zone, Bascule, Fenetre, annoncer, useCapacite, enImages, demanderClaude } = ui;

  /* ---------- lecture par Claude ---------- */

  function LectureClaude({ entreprise, donnees, fermer, fait, creation }) {
    const claude = useCapacite('sample');
    const [avecImages, setAvecImages] = useState(null);
    const [images, setImages] = useState([]);
    const [texte, setTexte] = useState('');
    const [etape, setEtape] = useState('saisie');
    const [erreur, setErreur] = useState('');
    const [lu, setLu] = useState(null);
    const [choisis, setChoisis] = useState([]);
    const [ttc, setTtc] = useState(false);
    const arret = useRef(null);

    useEffect(() => { if (claude) claude.limits().then(l => setAvecImages(!!(l && l.images)), () => setAvecImages(false)); }, [claude]);
    // les images choisies ne servent qu'à la lecture : rien n'est gardé
    useEffect(() => () => { if (arret.current) arret.current.abort(); images.forEach(i => URL.revokeObjectURL(i.adresse)); }, []);

    const ajouter = async e => {
      const fichiers = [...e.target.files];
      e.target.value = '';
      if (!fichiers.length) return;
      setErreur('');
      setEtape('preparation');
      try {
        const nouvelles = (await enImages(fichiers, 8 - images.length)).filter(Boolean);
        setImages(l => [...l, ...nouvelles.map(blob => ({ blob, adresse: URL.createObjectURL(blob) }))]);
      } catch (x) { setErreur(x.message); }
      setEtape('saisie');
    };

    const lire = async () => {
      setErreur('');
      setEtape('lecture');
      arret.current = new AbortController();
      try {
        const consigne = assistant.consigne({ texte: texte.trim(), images: images.length > 0, articles: donnees.articles, entreprise });
        const reponse = await demanderClaude(consigne, { images: images.map(i => i.blob), signal: arret.current.signal });
        if (reponse === null) { setEtape('saisie'); return; }
        const r = assistant.lire(reponse, entreprise);
        if (!r.lignes.length) { setErreur('Je n\u2019ai trouvé aucune ligne. Reprends la photo de plus près, bien à plat.'); setEtape('saisie'); return; }
        setLu(r);
        setTtc(r.prixTtc);
        setChoisis(r.lignes.map(l => l.id));
        setEtape('relecture');
      } catch (x) { setErreur(x.message); setEtape('saisie'); }
    };

    if (etape === 'lecture' || etape === 'preparation') {
      return html`<${Fenetre} titre=${etape === 'lecture' ? 'Lecture en cours' : 'Préparation'} fermer=${() => { if (arret.current) arret.current.abort(); fermer(); }} pied=${etape === 'lecture' && html`<button type="button" class="b" onClick=${() => arret.current.abort()}>Arrêter</button>`}>
        <div class="attente courte" role="status"><div class="roue"></div><p>${etape === 'lecture' ? 'Claude lit et met au propre. Compte environ une minute.' : 'Je prépare les images.'}</p></div>
      <//>`;
    }

    if (etape === 'relecture') {
      const ecrites = lu.lignes.filter(l => choisis.includes(l.id));
      const lignes = ttc ? assistant.enHt(ecrites) : ecrites;
      const total = C.calculer({ lignes, remise: creation ? lu.remise : null, modeTva: D.modeTvaPour(entreprise) });
      const sansPrix = lignes.filter(l => C.estLigne(l) && !C.aUnPrix(l)).length;
      const adresse = [lu.client.adresse, [lu.client.codePostal, lu.client.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ');
      // des prix passés de TTC en HT peuvent s'écarter d'un centime par ligne
      const ecart = lu.totalLu !== null && Math.abs(lu.totalLu * 100 - total.ht) > 1 && Math.abs(lu.totalLu * 100 - total.ttc) > (ttc ? 1 + lignes.length : 1);
      const { remise } = lu;
      const aussi = creation ? [lu.acompte !== null && 'acompte de ' + O.nombre(lu.acompte) + ' %', remise && 'remise de ' + (remise.type === 'pct' ? O.nombre(remise.valeur) + ' %' : O.euros(remise.valeur * 100)), lu.debut && 'début : ' + lu.debut, lu.duree && 'durée : ' + lu.duree].filter(Boolean) : [];
      return html`<${Fenetre} titre="Vérifie avant d\u2019ajouter" genre="large" fermer=${fermer} pied=${html`<button type="button" class="b" onClick=${() => setEtape('saisie')}>Relire autrement</button><button type="button" class="b principal" id="lecture-ajouter" disabled=${!lignes.length} onClick=${() => fait(lu, lignes)}>${creation ? 'Créer le devis' : 'Ajouter ' + O.pluriel(lignes.length, 'ligne')}</button>`}>
        ${lu.aVerifier.length > 0 && html`<div class="note jaune"><strong>À vérifier</strong><ul class="points">${lu.aVerifier.map((t, i) => html`<li key=${i}>${t}</li>`)}</ul></div>`}
        ${creation && lu.client.nom && html`<p><strong>${lu.client.nom}</strong>${adresse && html`<br /><span class="petit">${adresse}</span>`}</p>`}
        ${lu.objet && html`<p>${lu.objet}</p>`}
        ${aussi.length > 0 && html`<p class="petit">Lu aussi : ${aussi.join(', ')}.</p>`}
        ${entreprise.regimeTva !== 'franchise' && ecrites.some(C.aUnPrix) && html`<${Bascule} id="lecture-ttc" valeur=${ttc} changer=${setTtc} detail="Je les passe en HT, à un centime près par ligne">Les prix écrits sont TTC<//>`}
        <ul class="lu">${lu.lignes.map(l => {
          const titre = l.type === 'titre';
          const prix = !titre && C.aUnPrix(l);
          return html`<li key=${l.id}><label for=${'lu-' + l.id}><input id=${'lu-' + l.id} type="checkbox" checked=${choisis.includes(l.id)} onChange=${e => setChoisis(c => (e.target.checked ? lu.lignes.map(x => x.id).filter(x => x === l.id || c.includes(x)) : c.filter(x => x !== l.id)))} />
            <span class=${titre ? 'titre' : ''}>${l.designation}${!titre && html`<br /><span class="petit">${(prix ? E.detailLigne(l, false) + (ttc ? ' TTC' : '') : O.nombre(l.quantite) + ' ' + l.unite + ', prix à mettre') + (l.option ? ' (option, hors total)' : '')}</span>`}</span>
            <span class="montant">${prix ? O.euros(C.produit(l.quantite, l.prix)) : ''}</span></label></li>`;
        })}</ul>
        <div class="totaux"><div><span>Total calculé, hors taxes</span><span class="montant">${O.euros(total.ht)}</span></div>
          ${ttc && html`<div><span>Total calculé, TTC</span><span class="montant">${O.euros(total.ttc)}</span></div>`}
          ${lu.totalLu !== null && html`<div class="doux"><span>Total écrit sur le document</span><span class="montant">${O.euros(Math.round(lu.totalLu * 100))}</span></div>`}</div>
        ${ecart && html`<p class="note rouge">Les deux totaux ne sont pas les mêmes. Compare les prix et les quantités avec l\u2019original.</p>`}
        ${sansPrix > 0 && html`<p class="petit">${O.pluriel(sansPrix, 'ligne')} sans prix : tu les complètes ensuite.</p>`}
      <//>`;
    }

    return html`<${Fenetre} titre=${creation ? 'Photo ou description' : 'Ajouter des lignes'} fermer=${fermer} pied=${html`<button type="button" class="b principal" id="lecture-lancer" disabled=${!images.length && texte.trim().length < 4} onClick=${lire}><${Icone} nom="papier" />Mettre au propre</button>`}>
      ${avecImages && html`<p>Un devis écrit à la main, des notes de chantier, un tableau en photo : Claude lit, tu vérifies.</p>
        ${images.length > 0 && html`<div class="vignettes">${images.map((i, n) => html`<div key=${i.adresse}><img src=${i.adresse} alt=${'Image ' + (n + 1)} /><button type="button" class="rond" aria-label=${'Retirer l\u2019image ' + (n + 1)} onClick=${() => { URL.revokeObjectURL(i.adresse); setImages(l => l.filter(x => x !== i)); }}><${Icone} nom="fermer" /></button></div>`)}</div>`}
        ${images.length < 8 && html`<label class=${'b fichier' + (images.length ? '' : ' depot')}><${Icone} nom="photo" />${images.length ? 'Ajouter une page' : 'Prendre ou choisir une photo'}<input id="lecture-fichiers" type="file" accept="image/*,application/pdf" multiple onChange=${ajouter} /></label>`}`}
      <${Zone} id="lecture-texte" nom=${avecImages ? 'Précisions' : 'Décris les travaux'} option=${avecImages ? true : ''} valeur=${texte} changer=${setTexte} indice="Peinture salon 40 m², deux couches, 18 € le m². Dépose de l\u2019ancien papier peint…" aide="Tu peux dicter avec le micro de ton clavier." />
      ${erreur && html`<p class="note rouge" role="alert">${erreur}</p>`}
      <p class="petit">Aucun prix n\u2019est inventé : ce qui n\u2019est pas écrit reste vide. Les images sont envoyées à Claude pour la lecture, l\u2019application ne les garde pas.</p>
    <//>`;
  }

  /** Crée le devis à partir de la lecture ; retrouve le client s'il existe déjà. */
  function devisDepuisLecture(entreprise, donnees, lu, lignes, client) {
    let c = client || null;
    if (!c && lu.client.nom) {
      c = donnees.clients.find(x => O.cle(x.nom) === O.cle(lu.client.nom)) || D.nouveauClient(entreprise.id, lu.client);
      if (!donnees.clients.includes(c)) A.garder('clients', c);
    }
    const chantier = Object.values(lu.chantier).some(Boolean) ? lu.chantier : null;
    const devis = D.nouveauDevis(entreprise, { client: c });
    return {
      ...devis, objet: lu.objet, chantier, lignes, remise: lu.remise, acompte: lu.acompte === null ? devis.acompte : { type: 'pct', valeur: lu.acompte },
      conditions: { ...devis.conditions, debut: lu.debut, duree: lu.duree }
    };
  }

  /* ---------- listes à choisir ---------- */

  function ChoisirDocument({ titre, documents, donnees, choisir, fermer, retour, vide }) {
    const [q, setQ] = useState('');
    const vus = documents.filter(d => O.contient([d.numero, d.objet, d.client && d.client.nom], q)).slice(0, 40);
    return html`<${Fenetre} titre=${titre} fermer=${fermer} pied=${html`<button type="button" class="b" onClick=${retour}>Retour</button>`}>
      ${documents.length > 6 && html`<div class="recherche"><${Icone} nom="chercher" /><input id="choix-recherche" type="search" aria-label="Chercher" placeholder="Client, objet ou numéro" value=${q} onInput=${e => setQ(e.target.value)} /></div>`}
      ${vus.length ? html`<ul class="liste">${vus.map(d => html`<li key=${d.id}><button type="button" class="rang" onClick=${() => choisir(d)}>
        <strong>${(d.client && d.client.nom) || 'Sans client'}</strong><span class="montant">${O.euros((d.totaux || C.resume(d)).ttc)}</span>
        <span class="sous">${[d.numero, d.objet].filter(Boolean).join(', ') || 'Brouillon'}</span><span class="sous droite">${d.type === 'devis' && D.suiviDevis(d, donnees.factures).commence ? 'déjà commencé' : O.dateCourte(d.date)}</span>
      </button></li>`)}</ul>` : html`<p class="petit">${vide}</p>`}
    <//>`;
  }

  function ChoisirModele({ entreprise, donnees, choisir, fermer, retour }) {
    return html`<${Fenetre} titre="Partir d\u2019un modèle" fermer=${fermer} pied=${html`<button type="button" class="b" onClick=${retour}>Retour</button>`}>
      ${donnees.modeles.length > 0 && html`<h3>Les tiens</h3><div class="choix">${donnees.modeles.map(m => html`<button type="button" key=${m.id} onClick=${() => choisir(A.devisDepuisModele(entreprise, m))}><${Icone} nom="modele" /><strong>${m.nom}</strong><small>${O.pluriel(m.lignes.filter(C.estLigne).length, 'ligne')}</small></button>`)}</div><h3>Pour démarrer</h3>`}
      <div class="choix">${modeles.MODELES.map(m => html`<button type="button" key=${m.id} onClick=${() => {
        const x = modeles.appliquer(m, entreprise);
        const d = D.nouveauDevis(entreprise);
        choisir({ ...d, objet: x.objet, travaux: x.travaux, lignes: x.lignes, conditions: { ...d.conditions, exclusions: d.conditions.exclusions || x.exclusions } });
      }}><${Icone} nom="modele" /><strong>${m.nom}</strong><small>${O.pluriel(m.lignes.filter(l => typeof l !== 'string').length, 'ligne')} à garder ou à effacer, sans prix</small></button>`)}</div>
    <//>`;
  }

  /* ---------- point de départ ---------- */

  function NouveauDevis({ entreprise, donnees, fermer }) {
    const claude = useCapacite('sample');
    const [etape, setEtape] = useState('');
    const partir = d => { fermer(); A.ouvrirNouveau(d); };
    const retour = () => setEtape('');
    if (etape === 'lire') return html`<${LectureClaude} creation entreprise=${entreprise} donnees=${donnees} fermer=${fermer} fait=${(lu, lignes) => { partir(devisDepuisLecture(entreprise, donnees, lu, lignes)); annoncer('Devis créé. Vérifie les prix et les quantités.'); }} />`;
    if (etape === 'modele') return html`<${ChoisirModele} entreprise=${entreprise} donnees=${donnees} choisir=${partir} fermer=${fermer} retour=${retour} />`;
    if (etape === 'copie') return html`<${ChoisirDocument} titre="Copier un devis" documents=${[...donnees.devis].sort((a, b) => (a.date < b.date ? 1 : -1))} donnees=${donnees} fermer=${fermer} retour=${retour} vide="Aucun devis ne correspond." choisir=${d => partir({ ...D.dupliquerDevis(d, entreprise), clientId: '', client: null, chantier: null })} />`;
    return html`<${Fenetre} titre="Nouveau devis" leger fermer=${fermer}><div class="choix">
      ${claude && html`<button type="button" class="vedette" id="depart-photo" onClick=${() => setEtape('lire')}><${Icone} nom="photo" /><strong>Photo ou description</strong><small>Un devis à la main ou quelques phrases, mis au propre par Claude</small></button>`}
      <button type="button" id="depart-modele" onClick=${() => setEtape('modele')}><${Icone} nom="modele" /><strong>Partir d\u2019un modèle</strong><small>Étanchéité, salle de bain, peinture, dépannage…</small></button>
      ${donnees.devis.length > 0 && html`<button type="button" id="depart-copie" onClick=${() => setEtape('copie')}><${Icone} nom="copier" /><strong>Copier un ancien devis</strong><small>Mêmes lignes et mêmes prix, nouveau client</small></button>`}
      <button type="button" id="depart-vide" onClick=${() => partir(D.nouveauDevis(entreprise))}><${Icone} nom="page" /><strong>Page blanche</strong><small>Tu écris tout toi-même</small></button>
    </div><//>`;
  }

  function NouvelleFacture({ entreprise, donnees, fermer }) {
    const [etape, setEtape] = useState('');
    const partir = d => { fermer(); A.ouvrirNouveau(d); };
    const afacturer = donnees.devis.filter(d => d.etat === 'signe' && !D.suiviDevis(d, donnees.factures).complet).sort((a, b) => ((a.signeLe || a.date) < (b.signeLe || b.date) ? 1 : -1));
    const copiables = donnees.factures.filter(f => f.type === 'facture').sort((a, b) => (a.date < b.date ? 1 : -1));
    if (etape === 'devis') return html`<${ChoisirDocument} titre="Quel devis ?" documents=${afacturer} donnees=${donnees} fermer=${fermer} retour=${() => setEtape('')} vide="Aucun devis signé à facturer." choisir=${d => { fermer(); A.aller('devis-' + d.id); }} />`;
    if (etape === 'copie') {
      return html`<${ChoisirDocument} titre="Copier une facture" documents=${copiables} donnees=${donnees} fermer=${fermer} retour=${() => setEtape('')} vide="Aucune facture ne correspond." choisir=${f => {
        const client = donnees.clients.find(c => c.id === f.clientId) || null;
        partir(D.dupliquerFacture(f, entreprise, { client }));
      }} />`;
    }
    return html`<${Fenetre} titre="Nouvelle facture" leger fermer=${fermer}><div class="choix">
      <button type="button" id="depart-devis" disabled=${!afacturer.length} onClick=${() => setEtape('devis')}><${Icone} nom="devis" /><strong>D\u2019après un devis signé</strong><small>${afacturer.length ? 'Acompte, situation, solde ou facture complète' : 'Aucun devis signé en attente'}</small></button>
      ${copiables.length > 0 && html`<button type="button" id="depart-copie-facture" onClick=${() => setEtape('copie')}><${Icone} nom="copier" /><strong>Copier une facture</strong><small>Même client, mêmes lignes</small></button>`}
      <button type="button" id="depart-facture" onClick=${() => partir(D.nouvelleFacture(entreprise))}><${Icone} nom="page" /><strong>Sans devis</strong><small>Une facture directe, pour un dépannage par exemple</small></button>
    </div><//>`;
  }

  Object.assign(E, { LectureClaude, NouveauDevis, NouvelleFacture });
})(typeof globalThis !== 'undefined' ? globalThis : this);
