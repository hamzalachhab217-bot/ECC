/*
 * Tout le reste : catalogue de prix, modèles, comptabilité, sauvegarde, aide.
 */
(function (racine) {
  'use strict';

  const { html, useState, useMemo, useRef, useEffect } = racine.htmPreact;
  const { outils: O, calcul: C, documents: D, mentions: L, exports: X, assistant, ui, actions: A, ecrans: E } = racine.DF;
  const { Icone, PionEntreprise, Somme, Regle, Texte, Zone, Nombre, Liste, Choix, Pli, Fenetre, Bouton, Vide, annoncer, confirmer, tenter, enregistrerFichier, fabriquerPdf } = ui;

  /* ---------- menu ---------- */

  function Plus({ entreprise, donnees, nombre }) {
    const manque = E.aCompleter(entreprise);
    const entrees = [
      ['catalogue', 'catalogue', 'Catalogue de prix', donnees.articles.length ? O.pluriel(donnees.articles.length, 'article') : 'Tes prestations et tes prix, prêts à ajouter'],
      ['modeles', 'modele', 'Modèles de devis', donnees.modeles.length ? O.pluriel(donnees.modeles.length, 'modèle') : 'Garde un devis type pour le refaire vite'],
      ['compta', 'compta', 'Comptabilité', 'Recettes, ventes, TVA, fichiers pour ton comptable'],
      ['sauvegarde', 'sauvegarde', 'Sauvegarde', 'Garder une copie de tout, ou la remettre'],
      ['entreprises', 'clients', 'Entreprises', nombre > 1 ? nombre + ' entreprises, une seule en cours' : 'Facturer aussi pour une autre entreprise'],
      ['aide', 'aide', 'Aide', 'Acompte, avoir, facture électronique']
    ];
    return html`<div class="page-in etroit">
      <a class="carte profil" href="#entreprise" id="plus-entreprise"><${PionEntreprise} entreprise=${entreprise} grand /><strong>${entreprise.nomCommercial || entreprise.nom}</strong><small>${manque.length ? 'Il manque : ' + manque.join(', ') : 'Coordonnées, logo, TVA, paiement'}</small><${Icone} nom="suite" /></a>
      <nav class="choix" aria-label="Réglages et outils">${entrees.map(([route, icone, nom, detail]) => html`<a key=${route} href=${'#' + route} id=${'plus-' + route}><${Icone} nom=${icone} /><strong>${nom}</strong><small>${detail}</small></a>`)}</nav></div>`;
  }

  /* ---------- catalogue ---------- */

  function FormulaireArticle({ article, nouveau, entreprise, fermer }) {
    const [a, setA] = useState(article);
    const poser = champs => setA(v => ({ ...v, ...champs }));
    const reel = entreprise.regimeTva === 'reel';
    const enregistrer = () => { A.garder('articles', { ...a, designation: a.designation.trim() }); fermer(); };
    const supprimer = () => {
      A.magasin.supprimer('articles', a.id).catch(() => {});
      fermer();
      annoncer('Article supprimé.', { action: () => A.garder('articles', article) });
    };
    return html`<${Fenetre} titre=${nouveau ? 'Nouvel article' : 'Modifier l\u2019article'} fermer=${fermer} pied=${html`${!nouveau && html`<button type="button" class="b danger" onClick=${supprimer}>Supprimer</button>`}<button type="button" class="b principal" id="article-enregistrer" disabled=${!a.designation.trim()} onClick=${enregistrer}>Enregistrer</button>`}>
      <${Zone} id="article-nom" nom="Désignation" une valeur=${a.designation} changer=${designation => poser({ designation })} />
      <${Zone} id="article-detail" nom="Détail" option valeur=${a.description} changer=${description => poser({ description })} />
      <div class="deux">
        <${Nombre} id="article-prix" nom=${reel ? 'Prix HT' : 'Prix'} unite="€" min=${2} valeur=${a.prix} changer=${prix => poser({ prix })} />
        <${Liste} id="article-unite" nom="Unité" valeur=${a.unite} changer=${unite => poser({ unite })} options=${D.UNITES.map(u => [u, u])} />
      </div>
      ${reel && html`<${Liste} id="article-tva" nom="TVA" valeur=${a.tva === null || a.tva === undefined ? entreprise.tauxDefaut : a.tva} changer=${tva => poser({ tva })} options=${D.TAUX_TVA.map(t => [t, O.nombre(t) + ' %'])} />`}
    <//>`;
  }

  /** Copier-coller depuis Excel, pour ne pas ressaisir une liste de prix. */
  function CollerPrix({ entreprise, donnees, fermer }) {
    const [texte, setTexte] = useState('');
    const lus = useMemo(() => assistant.lireTableau(texte), [texte]);
    const ajouter = async () => {
      const deja = new Map(donnees.articles.map(a => [O.cle(a.designation), a]));
      for (const l of lus) {
        const ancien = deja.get(O.cle(l.designation));
        await A.magasin.ecrire('articles', { description: '', tva: entreprise.regimeTva === 'reel' ? entreprise.tauxDefaut : null, creeLe: D.maintenant(), ...ancien, id: ancien ? ancien.id : O.id(), entrepriseId: entreprise.id, designation: l.designation, unite: l.unite, prix: l.prix });
      }
      fermer();
      annoncer(O.pluriel(lus.length, 'article enregistré', 'articles enregistrés') + '.');
    };
    return html`<${Fenetre} titre="Coller depuis Excel" fermer=${fermer} pied=${html`<${Bouton} genre="principal" id="coller-ajouter" disabled=${!lus.length} action=${ajouter} patience="J\u2019enregistre…">${lus.length ? 'Ajouter ' + O.pluriel(lus.length, 'article') : 'Rien à ajouter'}<//>`}>
      <p>Dans ton tableau, sélectionne les colonnes désignation, unité et prix, copie-les, puis colle-les ici.</p>
      <${Zone} id="coller-texte" nom="Tes prix" valeur=${texte} changer=${setTexte} indice=${'Pose de carrelage\tm²\t45'} />
      ${lus.length > 0 && html`<ul class="liste">${lus.slice(0, 6).map((l, i) => html`<li key=${i} class="rang"><strong>${l.designation}</strong><span class="montant">${l.prix === null ? 'sans prix' : O.prix(l.prix)}</span><span class="sous">${E.parUnite(l.unite)}</span></li>`)}</ul>${lus.length > 6 && html`<p class="petit">Et ${lus.length - 6} de plus.</p>`}`}
    <//>`;
  }

  function Catalogue({ entreprise, donnees }) {
    const [q, setQ] = useState('');
    const [ouvre, setOuvre] = useState(null);
    const nouveau = () => setOuvre({ nouveau: true, article: { id: O.id(), entrepriseId: entreprise.id, designation: '', description: '', unite: 'u', prix: null, tva: entreprise.regimeTva === 'reel' ? entreprise.tauxDefaut : null, creeLe: D.maintenant() } });
    const vus = donnees.articles.filter(a => O.contient([a.designation, a.description], q)).sort((a, b) => (O.cle(a.designation) < O.cle(b.designation) ? -1 : 1));
    return html`<div class="page-in etroit">
      <div class="outils-liste">
        <div class="recherche"><${Icone} nom="chercher" /><input id="articles-recherche" type="search" aria-label="Chercher un article" placeholder="Chercher un article" value=${q} onInput=${e => setQ(e.target.value)} /></div>
        <button type="button" class="b vif flottant" id="article-nouveau" onClick=${nouveau}><${Icone} nom="ajouter" />Article</button>
      </div>
      <button type="button" class="b petit-b coller" id="article-coller" onClick=${() => setOuvre({ coller: true })}><${Icone} nom="copier" />Coller une liste depuis Excel</button>
      ${vus.length ? html`<ul class="liste">${vus.map(a => html`<li key=${a.id}><button type="button" class="rang" onClick=${() => setOuvre({ article: a })}><strong>${a.designation}</strong><span class="montant">${a.prix === null || a.prix === undefined ? 'sans prix' : O.prix(a.prix)}</span><span class="sous large">${[E.parUnite(a.unite), a.description].filter(Boolean).join(', ')}</span></button></li>`)}</ul>`
        : html`<${Vide}>${q ? 'Rien ne correspond.' : 'Ajoute tes prestations ici, ou depuis un devis avec « Garder dans le catalogue ». Elles te seront proposées dès que tu commences à écrire une ligne.'}<//>`}
      ${ouvre && ouvre.article && html`<${FormulaireArticle} nouveau=${ouvre.nouveau} article=${ouvre.article} entreprise=${entreprise} fermer=${() => setOuvre(null)} />`}
      ${ouvre && ouvre.coller && html`<${CollerPrix} entreprise=${entreprise} donnees=${donnees} fermer=${() => setOuvre(null)} />`}
    </div>`;
  }

  /* ---------- modèles ---------- */

  function Modeles({ entreprise, donnees }) {
    const [ouvre, setOuvre] = useState(null);
    const [nom, setNom] = useState('');
    const supprimer = m => {
      A.magasin.supprimer('modeles', m.id).catch(() => {});
      setOuvre(null);
      annoncer('Modèle supprimé.', { action: () => A.garder('modeles', m) });
    };
    return html`<div class="page-in etroit">
      ${donnees.modeles.length ? html`<ul class="liste">${donnees.modeles.map(m => {
        const total = C.calculer({ ...m, lignes: D.lignesPour(m.lignes, entreprise), modeTva: D.modeTvaPour(entreprise) });
        return html`<li key=${m.id}><button type="button" class="rang" onClick=${() => { setNom(m.nom); setOuvre(m); }}><strong>${m.nom}</strong><span class="montant">${total.ttc ? O.euros(total.ttc) : ''}</span><span class="sous">${O.pluriel(m.lignes.filter(C.estLigne).length, 'ligne')}</span></button></li>`;
      })}</ul>` : html`<${Vide} action=${html`<a class="b" href="#devis">Voir les devis</a>`}>Ouvre un devis que tu refais souvent, puis touche « En faire un modèle ». Il t\u2019attendra ici, avec ses lignes et ses prix.<//>`}
      <p class="petit fin-fiche suite">Des modèles de départ (salle de bain, peinture, étanchéité…) sont aussi proposés quand tu crées un devis.</p>
      ${ouvre && html`<${Fenetre} titre="Modèle" fermer=${() => setOuvre(null)} pied=${html`<button type="button" class="b danger" onClick=${() => supprimer(ouvre)}>Supprimer</button><button type="button" class="b principal" id="modele-utiliser" onClick=${() => A.ouvrirNouveau(A.devisDepuisModele(entreprise, ouvre))}>Faire un devis</button>`}>
        <${Texte} id="modele-renommer" nom="Nom" valeur=${nom} changer=${setNom} onBlur=${() => { if (nom.trim() && nom.trim() !== ouvre.nom) A.garder('modeles', { ...ouvre, nom: nom.trim() }); }} autocomplete="off" />
        <ul class="liste">${ouvre.lignes.map(l => (l.type === 'titre' ? html`<li key=${l.id} class="rang"><h3>${l.designation}</h3></li>` : html`<li key=${l.id} class="rang"><strong class="entier">${l.designation}</strong><span class="montant">${C.aUnPrix(l) ? O.prix(l.prix) : ''}</span>${C.aUnPrix(l) && html`<span class="sous">${E.parUnite(l.unite)}</span>`}</li>`))}</ul>
        <p class="petit">Pour changer les lignes : fais un devis avec, corrige-le, et garde-le comme nouveau modèle.</p>
      <//>`}
    </div>`;
  }

  /* ---------- comptabilité ---------- */

  const nomFichier = (entreprise, quoi, p) => O.nomFichier([quoi, p.code, entreprise.nomCommercial || entreprise.nom].join('-'));

  function Archive({ entreprise, factures, p }) {
    const [etat, setEtat] = useState({ fait: 0, octets: null, actif: false });
    const stop = useRef(false);
    useEffect(() => { setEtat({ fait: 0, octets: null, actif: false }); return () => { stop.current = true; }; }, [p.code]);
    const preparer = async () => {
      stop.current = false;
      const fichiers = [];
      setEtat({ fait: 0, octets: null, actif: true });
      try {
        for (const f of factures) {
          if (stop.current) return;
          const r = await fabriquerPdf(f, entreprise);
          fichiers.push({ nom: r.nom, octets: r.octets });
          if (!stop.current) setEtat({ fait: fichiers.length, octets: null, actif: true });
          await new Promise(ok => setTimeout(ok));
        }
        if (!stop.current) setEtat({ fait: fichiers.length, octets: X.zip(fichiers), actif: false });
      } catch (e) { setEtat({ fait: 0, octets: null, actif: false }); throw e; }
    };
    if (!factures.length) return null;
    if (etat.octets) return html`<${Bouton} id="compta-zip-ok" genre="principal large" icone="telecharger" action=${() => enregistrerFichier(nomFichier(entreprise, 'Factures', p) + '.zip', etat.octets, 'application/zip')}>Enregistrer les ${etat.fait} PDF<//>`;
    return html`<${Bouton} id="compta-zip" genre="large" icone="facture" action=${preparer} patience=${'PDF ' + Math.min(factures.length, etat.fait + 1) + ' sur ' + factures.length + '…'}>${factures.length === 1 ? 'La facture en PDF' : 'Les ' + factures.length + ' factures en PDF, dans un zip'}<//>`;
  }

  function Compta({ entreprise, donnees }) {
    const [genre, setGenre] = useState('mois');
    const [reference, setReference] = useState(O.aujourdhui());
    const p = X.periode(genre, reference);
    const jour = O.aujourdhui();
    const ventes = useMemo(() => X.journalVentes(donnees.factures, p, jour), [donnees, p.code]);
    const recettes = useMemo(() => X.livreRecettes(donnees.factures, p), [donnees, p.code]);
    const tva = useMemo(() => X.tvaPeriode(donnees.factures, p), [donnees, p.code]);
    const annee = p.debut.slice(0, 4);
    const seuils = useMemo(() => X.plafonds(entreprise, donnees.factures, annee), [donnees, entreprise, annee]);
    const reel = entreprise.regimeTva === 'reel';
    const sauver = (quoi, lignes) => enregistrerFichier(nomFichier(entreprise, quoi, p) + '.csv', new TextEncoder().encode(X.csv(lignes)), 'text/csv');
    const suivante = X.periode(genre, X.decaler(genre, reference, 1));
    const total = (nom, montant, fort) => html`<div class=${fort ? 'net' : ''}><span>${nom}</span><span class="montant">${O.euros(montant)}</span></div>`;
    const tableTva = (titre, lignes) => html`<h3>${titre}</h3>${lignes.length ? html`<table class="chiffres"><thead><tr><th>Taux</th><th>Base HT</th><th>TVA</th></tr></thead><tbody>${lignes.map(t => html`<tr key=${t.taux}><td>${O.nombre(t.taux)} %</td><td class="montant">${O.euros(t.base)}</td><td class="montant">${O.euros(t.montant)}</td></tr>`)}</tbody></table>` : html`<p class="petit">Rien sur cette période.</p>`}`;

    return html`<div class="page-in etroit">
      <${Choix} id="compta-genre" nom="Période" masquerNom valeur=${genre} changer=${setGenre} options=${[['mois', 'Mois'], ['trimestre', 'Trimestre'], ['annee', 'Année']]} />
      <div class="periode">
        <button type="button" class="rond" aria-label="Période précédente" onClick=${() => setReference(X.decaler(genre, reference, -1))}><${Icone} nom="retour" /></button>
        <h2 aria-live="polite">${p.nom}</h2>
        <button type="button" class="rond" aria-label="Période suivante" disabled=${suivante.debut > jour} onClick=${() => setReference(X.decaler(genre, reference, 1))}><${Icone} nom="suite" /></button>
      </div>

      <section class="bloc"><h2>Encaissé</h2>
        <p class="gros"><${Somme} centimes=${recettes.total} /></p>
        ${Object.keys(recettes.parNature).length > 1 && html`<div class="totaux">${Object.entries(recettes.parNature).map(([n, m]) => total(L.NATURES[n] || n, m))}</div>`}
        ${entreprise.forme === 'micro' && html`<p class="petit">C\u2019est le chiffre d\u2019affaires à déclarer à l\u2019Urssaf pour la période : l\u2019argent reçu, pas les factures envoyées.</p>`}
        ${recettes.recus.length > 0 && html`<${Bouton} id="compta-recettes" genre="large" icone="telecharger" action=${() => sauver('Livre-des-recettes', recettes.lignes)}>Livre des recettes, pour Excel<//>`}
      </section>

      <section class="bloc"><h2>Facturé</h2>
        <p class="gros"><${Somme} centimes=${ventes.ttc} /></p>
        ${reel && html`<div class="totaux">${total('Total HT', ventes.ht)}${total('TVA', ventes.tva)}${total('Total TTC', ventes.ttc, true)}</div>`}
        <p class="petit">${ventes.factures.length ? O.pluriel(ventes.factures.length, 'document émis', 'documents émis') + ', avoirs déduits.' : 'Aucune facture émise sur cette période.'}</p>
        ${ventes.factures.length > 0 && html`<${Bouton} id="compta-ventes" genre="large" icone="telecharger" action=${() => sauver('Journal-des-ventes', ventes.lignes)}>Journal des ventes, pour Excel<//>`}
        <${Archive} entreprise=${entreprise} factures=${ventes.factures} p=${p} />
      </section>

      ${reel && html`<section class="bloc"><h2>TVA</h2>
        ${entreprise.tvaDebits ? tableTva('D\u2019après les factures', tva.facturee) : html`${tableTva('Sur les paiements reçus (services, travaux)', tva.encaissee)}${tableTva('D\u2019après les factures (ventes)', tva.facturee)}`}
        <p class="petit">Une aide pour ta déclaration, à vérifier avec ton comptable.</p>
      </section>`}

      ${seuils.length > 0 && html`<section class="bloc"><h2>Plafonds ${annee}</h2>
        ${seuils.map(s => { const part = (s.valeur / s.plafond) * 100; return html`<div class="delai" key=${s.nom}>
          <${Regle} part=${part} limite=${part >= 100 ? 0 : undefined} nom=${s.nom + ' : ' + O.nombre(part, 0) + ' % du plafond'} />
          <p class="bouts"><span><strong>${s.nom}</strong></span><span class="montant">${O.eurosRonds(s.valeur)} sur ${O.eurosRonds(s.plafond)}</span></p>
          ${part >= 80 && html`<p class=${'note ' + (part >= 100 ? 'rouge' : 'jaune')}>${part >= 100 ? 'Plafond dépassé : appelle ton comptable ou les impôts sans attendre.' : 'Tu approches du plafond.'}</p>`}
        </div>`; })}
        <p class="petit">Plafonds valables de 2026 à 2028, comptés sur l\u2019argent encaissé. L\u2019année de création, ils se réduisent selon le nombre de jours d\u2019activité.</p>
      </section>`}
    </div>`;
  }

  /* ---------- sauvegarde ---------- */

  function Sauvegarde() {
    const [avance, setAvance] = useState('');
    const m = A.magasin;
    const claude = m.support && m.support.nom === 'claude';
    const compter = d => [[d.entreprises, 'entreprise'], [d.clients, 'client'], [d.devis, 'devis', 'devis'], [d.factures, 'facture']].filter(x => x[0].length).map(([l, un, des]) => O.pluriel(l.length, un, des)).join(', ');
    const garder = async () => {
      await m.vider();
      const fait = await enregistrerFichier('Sauvegarde-devis-factures-' + O.aujourdhui() + '.json', new TextEncoder().encode(X.sauvegarde(m.donnees)), 'application/json');
      if (fait) { A.preferences.ecrire('sauvegarde', O.aujourdhui()); annoncer('Sauvegarde prête. Range-la en lieu sûr.'); }
    };
    const remettre = async e => {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      await tenter(async () => {
        let s;
        try { s = X.lireSauvegarde(await f.text()); } catch (x) { throw new racine.DF.stockage.Souci(x.message); }
        if (!s.total) throw new racine.DF.stockage.Souci('Cette sauvegarde est vide.');
        if (!await confirmer({ titre: 'Remettre cette sauvegarde ?', texte: 'Elle date du ' + O.dateFr(String(s.date).slice(0, 10)) + ' et contient ' + compter(s.donnees) + '. Les fiches déjà présentes reprennent leur contenu de ce jour-là, sauf les factures émises, qui ne bougent pas. Ce que tu as créé depuis reste.', oui: 'Remettre' })) return;
        setAvance('Je commence…');
        try { await m.restaurer(s.donnees, (n, total) => setAvance(n + ' sur ' + total)); annoncer('Sauvegarde remise en place.'); } finally { setAvance(''); }
      });
    };
    const derniere = A.preferences.lire('sauvegarde');
    return html`<div class="page-in etroit"><div class="champs">
      <p class="chapeau">${claude ? 'Tes données sont enregistrées avec cette application, dans Claude. Tu les retrouves sur ton téléphone et sur ton ordinateur.' : 'Dans cette fenêtre, tes données restent sur cet appareil, dans ce navigateur. Si tu l\u2019effaces, elles partent avec : fais des sauvegardes.'}</p>
      <${Bouton} id="sauvegarde-faire" genre="principal large" icone="telecharger" action=${garder}>Enregistrer une sauvegarde<//>
      <p class="petit">${derniere ? 'Dernière sauvegarde depuis cet appareil : ' + O.dateLongue(derniere) + '. ' : ''}Fais-en une par mois. Les factures se gardent 10 ans : télécharge aussi leurs PDF depuis la comptabilité.</p>
      <section class="bloc"><h2>Remettre une sauvegarde</h2>
        <p>Choisis un fichier enregistré ici auparavant. Rien n\u2019est supprimé.</p>
        ${avance ? html`<p role="status"><strong>${avance}</strong></p>` : html`<div><label class="b fichier"><${Icone} nom="sauvegarde" />Choisir le fichier<input id="sauvegarde-fichier" type="file" accept="application/json,.json" onChange=${remettre} /></label></div>`}
      </section>
    </div></div>`;
  }

  /* ---------- aide ---------- */

  const AIDE = [
    ['Acompte, situation ou solde ?', [
      'L\u2019acompte se demande avant de commencer, à la signature du devis.',
      'La situation facture ce qui est fait à une date donnée, en pourcentage de chaque ligne. Elle sert aux chantiers longs.',
      'Le solde termine le chantier : l\u2019application déduit toute seule ce qui a déjà été facturé.',
      'Tout part du devis signé, avec le bouton « Facturer ».']],
    ['Je me suis trompé sur une facture', [
      'Une facture émise ne se modifie pas et ne se supprime pas : c\u2019est la loi. Fais un avoir depuis sa fiche, puis refais une facture juste.',
      'Un devis, lui, se modifie tant qu\u2019il n\u2019est pas signé. Après la signature, ajoute un avenant.']],
    ['D\u2019où viennent les numéros ?', [
      'Devis, factures et avoirs ont chacun leur suite, sans trou, qui repart à 001 en janvier. Le numéro est donné quand tu valides, jamais avant.',
      'Tu as déjà facturé cette année ailleurs ? Règle le numéro de départ dans la fiche de ton entreprise.']],
    ['Et la facture électronique ?', [
      'Depuis le 1er septembre 2026, toute entreprise doit pouvoir recevoir des factures électroniques. Les petites entreprises devront aussi en envoyer à partir du 1er septembre 2027, par une plateforme agréée par l\u2019État.',
      'Cette application n\u2019est pas une plateforme agréée. Elle prépare des factures au format Factur-X, accepté par la réforme : tu pourras les déposer sur la plateforme de ton choix, si elle le permet.',
      'Si tu n\u2019as pas encore choisi de plateforme pour recevoir, c\u2019est à faire maintenant.']],
    ['TVA : que dois-je choisir ?', [
      'En franchise, tu ne factures pas la TVA et la mention légale s\u2019imprime toute seule. Elle change au 1er janvier 2027 : l\u2019application suit la date de la facture.',
      'Avec TVA, choisis le taux ligne par ligne. Pour 10 % ou 5,5 %, le client atteste que son logement remplit les conditions : le texte est ajouté au devis.',
      'En sous-traitance du bâtiment, l\u2019autoliquidation se règle dans le devis, partie « TVA ».']],
    ['La retenue de garantie', [
      'Le client peut garder 5 % au plus pendant un an après la réception des travaux. Coche-la dans le devis, dans « Acompte et paiement ».',
      'Note ensuite la date de réception sur la facture : l\u2019accueil te rappellera de réclamer la somme.']],
    ['Mettre au propre un devis écrit à la main', [
      'Touche « Devis », puis « Photo ou description ». Claude lit les lignes, tu vérifies, et le devis est créé.',
      'Si les prix de la feuille sont TTC, un bouton les passe en HT avant de créer le devis.',
      'Ça marche aussi pour ajouter des lignes à un devis déjà commencé. Aucun prix n\u2019est inventé.']],
    ['Qui voit mes factures ?', [
      'Toi seul. Pour travailler à plusieurs, partage l\u2019application avec le droit de modifier. Une personne qui n\u2019a que le droit de regarder ne voit aucune donnée.']],
    ['Ce que l\u2019application ne fait pas', [
      'Elle n\u2019envoie pas les courriels à ta place et ne se connecte pas à ta banque.',
      'Ce n\u2019est pas un logiciel de caisse certifié. Elle ne remplace pas ton comptable : les textes de loi sont ceux de décembre 2026, fais relire tes premiers documents.']]
  ];

  const Aide = () => html`<div class="page-in etroit"><div class="liste liste-plis">${AIDE.map(([question, reponses], i) => html`<${Pli} key=${i} id=${'aide-' + i} nom=${question}>${reponses.map((r, j) => html`<p key=${j}>${r}</p>`)}<//>`)}</div></div>`;

  Object.assign(E, { Plus, Catalogue, Modeles, Compta, Sauvegarde, Aide });
})(typeof globalThis !== 'undefined' ? globalThis : this);
