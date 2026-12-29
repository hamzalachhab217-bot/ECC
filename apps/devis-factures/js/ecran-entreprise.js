/*
 * Fiche de l'entreprise qui émet les devis et les factures, et liste des entreprises.
 */
(function (racine) {
  'use strict';

  const { html, useState } = racine.htmPreact;
  const { outils: O, documents: D, mentions: L, numerotation: N, ui, actions: A, ecrans: E } = racine.DF;
  const { Icone, PionEntreprise, Texte, Zone, Nombre, Liste, Choix, Bascule, Pli, annoncer, confirmer, tenter, lireLogo } = ui;

  const COULEURS = [['#ff6a13', 'Orange'], ['#c8321f', 'Rouge'], ['#1f5fbf', 'Bleu'], ['#0b7285', 'Bleu canard'], ['#1d7a4a', 'Vert'], ['#6d3fb0', 'Violet'], ['#8a5a14', 'Ocre'], ['#33302c', 'Noir']];

  function BlocLogo({ e, poser }) {
    const choisir = ev => {
      const f = ev.target.files[0];
      ev.target.value = '';
      if (f) tenter(async () => { const logo = await lireLogo(f); if (logo) poser({ logo }); });
    };
    const libre = !COULEURS.some(c => c[0] === e.couleur);
    return html`<section class="bloc" id="bloc-logo"><h2>Logo et couleur</h2>
      ${e.logo && html`<div class="logo-vu"><img src=${e.logo.source} alt="Ton logo" /></div>`}
      <div class="boutons"><label class="b fichier"><${Icone} nom="photo" />${e.logo ? 'Changer le logo' : 'Ajouter un logo'}<input id="ent-logo" type="file" accept="image/*" onChange=${choisir} /></label>
        ${e.logo && html`<button type="button" class="b nu danger" onClick=${() => poser({ logo: null })}>Retirer</button>`}</div>
      <fieldset class="champ"><legend>Couleur des documents</legend><div class="couleurs">
        ${COULEURS.map(([c, nom]) => html`<label key=${c} for=${'couleur-' + c.slice(1)} style=${'background:' + c}><input id=${'couleur-' + c.slice(1)} type="radio" name="couleur" checked=${e.couleur === c} onChange=${() => poser({ couleur: c })} /><span class="masque">${nom}</span></label>`)}
        ${libre && html`<label for="couleur-libre" style=${'background:' + e.couleur}><input id="couleur-libre" type="radio" name="couleur" checked /><span class="masque">Couleur choisie</span></label>`}
      </div></fieldset>
      <div class="lit"><div class="papier"><${E.ApercuEntete} entreprise=${e} /></div></div>
    </section>`;
  }

  const HAUT = 288;

  /** Haut d'un devis inventé, pour voir l'effet du logo et de la couleur. */
  function ApercuEntete({ entreprise }) {
    const [doc] = useState(() => ({
      ...D.nouveauDevis(entreprise, { client: { id: 'x', type: 'particulier', nom: 'Nom du client', adresse: 'Son adresse', codePostal: '', ville: 'Sa ville' } }),
      objet: 'Travaux', lignes: [D.nouvelleLigne({ designation: 'Une ligne de travaux', quantite: 10, unite: 'm²', prix: 45, tva: entreprise.regimeTva === 'franchise' ? 0 : 10 })]
    }));
    const { pages } = racine.DF.miseEnPage.composer({ ...doc, modeTva: D.modeTvaPour(entreprise) }, entreprise);
    const cadrage = '0 0 ' + pages[0].l + ' ' + HAUT;
    const dessiner = svg => { if (svg) { racine.DF.renduSvg.dessiner(svg, pages[0]); svg.setAttribute('viewBox', cadrage); } };
    return html`<svg ref=${dessiner} role="img" aria-label="Aperçu du haut d\u2019un devis" viewBox=${cadrage}></svg>`;
  }

  function BlocNumeros({ e, poser }) {
    const an = O.aujourdhui().slice(0, 4);
    const compteur = A.magasin.trouver('compteurs', e.id);
    const documents = [...A.magasin.donnees.devis, ...A.magasin.donnees.factures].filter(d => d.entrepriseId === e.id && d.numero);
    const suite = genre => {
      const siens = documents.map(d => d.numero);
      const serie = N.prefixe(e, genre) + '-' + an;
      const depart = ((e.numerotation.depart || {})[genre] || {});
      return { ...N.prochain(e, genre, an, siens, compteur && compteur.series && compteur.series[serie]), entame: siens.some(n => N.rang(n, N.prefixe(e, genre), an)), depart: String(depart.annee) === an ? depart.rang : null };
    };
    const n = champs => poser({ numerotation: { ...e.numerotation, ...champs } });
    const noms = { devis: 'devis', facture: 'facture', avoir: 'avoir' };
    return html`<${Pli} id="pli-numeros" nom="Numéros" resume=${'Prochaine facture : ' + suite('facture').numero}>
      <p class="petit">Les numéros se suivent tout seuls et repartent à 001 chaque année. Si tu as déjà facturé en ${an} avec un autre outil, écris où reprendre.</p>
      ${Object.keys(noms).map(genre => {
        const s = suite(genre);
        return html`<div class="deux" key=${genre}>
          <${Texte} id=${'num-' + genre} nom=${'Lettre pour ' + (genre === 'devis' ? 'les devis' : genre === 'facture' ? 'les factures' : 'les avoirs')} valeur=${e.numerotation[genre]} changer=${v => n({ [genre]: v.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 8) })} aide=${'Prochain : ' + s.numero} autocomplete="off" autocapitalize="characters" />
          <${Nombre} id=${'depart-' + genre} nom=${'Reprendre au numéro'} option max=${0} valeur=${s.depart} changer=${v => n({ depart: { ...e.numerotation.depart, [genre]: v && v > 0 ? { annee: an, rang: Math.round(v) } : undefined } })} disabled=${s.entame} />
        </div>`;
      })}
    <//>`;
  }

  function FicheEntreprise({ entreprise: e, plusieurs }) {
    const poser = champs => { const v = A.magasin.trouver('entreprises', e.id) || e; A.magasin.differer('entreprises', { ...v, ...champs }); };
    const sous = (cle, champs) => { const v = A.magasin.trouver('entreprises', e.id) || e; poser({ [cle]: { ...(v[cle] || {}), ...champs } }); };
    const c = e.conditions || {};
    const a = e.assurance || {};
    const m = e.mediateur || {};
    const d = e.dechets || {};
    const forme = L.FORMES[e.forme] || L.FORMES.autre;
    const siretFaux = e.siret && !(O.siretValide(e.siret) || O.sirenValide(e.siret));
    const ibanFaux = e.iban && !O.ibanValide(e.iban);
    const mode = (nom, oui) => sous('conditions', { modes: oui ? D.MODES_PAIEMENT.filter(x => x === nom || (c.modes || []).includes(x)) : (c.modes || []).filter(x => x !== nom) });
    const emises = A.magasin.donnees.factures.filter(f => f.entrepriseId === e.id && f.etat === 'emise').length;
    const libre = !['bce10', 'legal3'].includes(e.penalites);

    const changerRegime = regimeTva => {
      A.magasin.vider();
      A.enregistrerEntreprise({ ...e, regimeTva, tvaIntra: regimeTva === 'reel' && !e.tvaIntra ? O.tvaDepuisSiren(e.siret) : e.tvaIntra });
      annoncer('Tes brouillons suivent. Les documents déjà validés ne changent pas.');
    };
    const supprimer = async () => {
      if (emises && !e.exemple) { annoncer('Impossible : cette entreprise a des factures émises, à garder 10 ans.', { duree: 7000 }); return; }
      if (!await confirmer({ titre: 'Supprimer cette entreprise ?', texte: 'Ses clients, ses devis, son catalogue et ses modèles seront effacés avec elle. C\u2019est définitif.', oui: 'Tout supprimer' })) return;
      await tenter(() => A.supprimerEntreprise(e.id));
      A.aller('accueil');
    };

    return html`<div class="page-in etroit">
      <p class="petit chapeau">Tout s\u2019enregistre au fur et à mesure. Les factures déjà émises gardent les anciennes informations.</p>

      <section class="bloc"><h2>Identité</h2>
        <${Liste} id="e-forme" nom="Statut" valeur=${e.forme} changer=${x => poser({ forme: x })} options=${Object.entries(L.FORMES).map(([k, f]) => [k, f.nom || 'Autre'])} />
        <${Texte} id="e-nom" nom=${forme.ei ? 'Nom et prénom' : 'Nom de la société'} valeur=${e.nom} changer=${nom => poser({ nom })} faute=${!e.nom.trim() && 'Ce nom est obligatoire.'} aide=${forme.ei && e.nom.trim() ? 'Imprimé « ' + L.nomLegal(e) + ' » : la mention EI est obligatoire.' : ''} autocomplete="off" />
        <${Texte} id="e-commercial" nom="Nom commercial" option valeur=${e.nomCommercial} changer=${nomCommercial => poser({ nomCommercial })} autocomplete="off" />
        <${Zone} id="e-adresse" nom="Adresse" une valeur=${e.adresse} changer=${adresse => poser({ adresse })} faute=${!e.adresse && 'L\u2019adresse est obligatoire sur une facture.'} />
        <div class="ville">
          <${Texte} id="e-cp" nom="Code postal" valeur=${e.codePostal} changer=${codePostal => poser({ codePostal })} inputmode="numeric" autocomplete="off" />
          <${Texte} id="e-ville" nom="Ville" valeur=${e.ville} changer=${ville => poser({ ville })} autocomplete="off" />
        </div>
        <${Texte} id="e-siret" nom="SIRET" valeur=${e.siret} changer=${siret => poser({ siret })} inputmode="numeric" faute=${siretFaux && 'Ce numéro ne semble pas valable : 14 chiffres.'} aide=${!e.siret && 'Pas encore reçu : les documents portent « SIRET en cours d\u2019attribution ».'} autocomplete="off" />
        <${Texte} id="e-ape" nom="Code APE" option valeur=${e.codeApe} changer=${codeApe => poser({ codeApe })} indice="4339Z" autocomplete="off" />
        <${Texte} id="e-tel" nom="Téléphone" type="tel" valeur=${e.telephone} changer=${telephone => poser({ telephone })} autocomplete="off" />
        <${Texte} id="e-email" nom="Courriel" type="email" valeur=${e.email} changer=${email => poser({ email })} faute=${e.email && !O.emailValide(e.email) && 'Cette adresse semble incomplète.'} autocomplete="off" autocapitalize="none" />
        <${Texte} id="e-site" nom="Site internet" option valeur=${e.site} changer=${site => poser({ site })} autocomplete="off" autocapitalize="none" />
        ${forme.capital && html`<${Texte} id="e-capital" nom="Capital social" valeur=${e.capital} changer=${capital => poser({ capital })} indice="1 000" aide="Obligatoire sur les documents d\u2019une société." autocomplete="off" />`}
        <${Texte} id="e-rcs" nom="Immatriculation" option=${forme.capital ? '' : true} valeur=${e.rcs} changer=${rcs => poser({ rcs })} indice="RCS Pontoise 123 456 789" autocomplete="off" />
      </section>

      <${BlocLogo} e=${e} poser=${poser} />

      <section class="bloc" id="bloc-tva"><h2>TVA et activité</h2>
        <${Choix} id="e-regime" nom="TVA" piles valeur=${e.regimeTva} changer=${changerRegime} options=${[
          ['franchise', 'Je ne facture pas la TVA', 'Franchise en base. Mention imprimée : ' + L.franchise(O.aujourdhui())],
          ['reel', 'Je facture la TVA', 'Le taux se choisit ligne par ligne']]} />
        ${e.regimeTva === 'reel' && html`
          <${Texte} id="e-tva" nom="Numéro de TVA" valeur=${e.tvaIntra} changer=${tvaIntra => poser({ tvaIntra })} indice=${O.tvaDepuisSiren(e.siret)} aide=${!e.tvaIntra && O.tvaDepuisSiren(e.siret) ? 'D\u2019après ton SIRET : ' + O.formatTva(O.tvaDepuisSiren(e.siret)) : ''} autocomplete="off" />
          <${Liste} id="e-taux" nom="Taux le plus courant" valeur=${e.tauxDefaut} changer=${tauxDefaut => poser({ tauxDefaut })} options=${D.TAUX_TVA.map(t => [t, O.nombre(t) + ' %'])} />
          <${Bascule} id="e-debits" valeur=${e.tvaDebits} changer=${tvaDebits => poser({ tvaDebits })} detail="Seulement si tu as choisi cette option auprès des impôts">Je paie la TVA à la facturation (option « débits »)<//>`}
        <${Choix} id="e-activite" nom="Activité" valeur=${e.activite} changer=${activite => poser({ activite })} options=${[['services', 'Services'], ['vente', 'Vente'], ['mixte', 'Les deux']]} aide="Des travaux avec leurs fournitures comptent souvent dans les deux. Demande à ton comptable en cas de doute." />
        <${Bascule} id="e-travaux" valeur=${e.travaux !== false} changer=${travaux => poser({ travaux })} detail="Tes devis portent alors les mentions du bâtiment">Je fais des travaux<//>
      </section>

      <section class="bloc"><h2>Paiement</h2>
        <${Texte} id="e-iban" nom="IBAN" valeur=${e.iban} changer=${iban => poser({ iban })} faute=${ibanFaux && 'Cet IBAN ne semble pas valable. Vérifie les chiffres.'} aide="Imprimé sur tes factures pour les virements." autocomplete="off" autocapitalize="characters" spellcheck="false" />
        <div class="deux">
          <${Texte} id="e-bic" nom="BIC" option valeur=${e.bic} changer=${bic => poser({ bic })} autocomplete="off" autocapitalize="characters" />
          <${Texte} id="e-titulaire" nom="Titulaire" valeur=${e.titulaire} changer=${titulaire => poser({ titulaire })} indice=${e.nom} autocomplete="off" />
        </div>
        <fieldset class="champ"><legend>Moyens de paiement acceptés</legend>
          ${D.MODES_PAIEMENT.filter(x => x !== 'Autre').map(x => html`<${Bascule} key=${x} id=${'mode-' + O.cle(x).replace(/ /g, '-')} valeur=${(c.modes || []).includes(x)} changer=${oui => mode(x, oui)}>${x}<//>`)}
        </fieldset>
        <div class="deux">
          <${Nombre} id="e-delai-pro" nom="Délai, professionnels" unite="j" max=${0} valeur=${c.delaiPaiement} changer=${v => sous('conditions', { delaiPaiement: Math.max(0, v || 0) })} aide=${c.delaiPaiement > 60 ? 'La loi limite à 60 jours.' : ''} />
          <${Nombre} id="e-delai-part" nom="Délai, particuliers" unite="j" max=${0} valeur=${c.delaiParticulier === undefined ? Math.min(15, c.delaiPaiement || 0) : c.delaiParticulier} changer=${v => sous('conditions', { delaiParticulier: Math.max(0, v || 0) })} />
        </div>
        <${Bascule} id="e-fin-mois" valeur=${c.finDeMois} changer=${finDeMois => sous('conditions', { finDeMois })} detail="Pour les professionnels">Délai compté jusqu\u2019à la fin du mois<//>
        <${Liste} id="e-penalites" nom="Pénalités de retard" valeur=${libre ? 'libre' : e.penalites} changer=${p => poser({ penalites: p === 'libre' ? '12' : p })} options=${[['bce10', 'Taux de la Banque centrale européenne + 10 points'], ['legal3', 'Trois fois le taux d\u2019intérêt légal'], ['libre', 'Un taux fixe']]} aide="Mention obligatoire entre professionnels." />
        ${libre && html`<${Texte} id="e-penalites-taux" nom="Taux par an, en %" valeur=${e.penalites} changer=${penalites => poser({ penalites })} inputmode="decimal" autocomplete="off" />`}
      </section>

      <section class="bloc"><h2>Tes devis</h2>
        <div class="deux">
          <${Nombre} id="e-validite" nom="Valables" unite="j" max=${0} valeur=${c.validiteJours} changer=${v => sous('conditions', { validiteJours: Math.max(1, v || 30) })} />
          <${Nombre} id="e-acompte" nom="Acompte habituel" unite="%" max=${0} valeur=${c.acompte} changer=${v => sous('conditions', { acompte: Math.max(0, Math.min(100, v || 0)) })} />
        </div>
        <${Zone} id="e-exclusions" nom="Toujours « non compris »" option valeur=${c.exclusions} changer=${exclusions => sous('conditions', { exclusions })} indice="Évacuation des meubles, réfection des peintures après travaux…" />
        <${Zone} id="e-mentions" nom="Phrase en bas des factures" option valeur=${e.mentionsFacture} changer=${mentionsFacture => poser({ mentionsFacture })} />
        <div class="plis">
        ${e.travaux !== false && html`
          <${Pli} id="pli-assurance" nom="Assurance décennale ou professionnelle" resume=${a.assureur ? [a.assureur, a.contrat].filter(Boolean).join(', ') : 'À remplir : obligatoire pour un artisan'}>
            <${Texte} id="e-assureur" nom="Assureur et son adresse" valeur=${a.assureur} changer=${assureur => sous('assurance', { assureur })} autocomplete="off" />
            <${Texte} id="e-contrat" nom="Numéro de contrat" valeur=${a.contrat} changer=${contrat => sous('assurance', { contrat })} autocomplete="off" />
            <${Texte} id="e-zone" nom="Zone couverte" valeur=${a.zone} changer=${zone => sous('assurance', { zone })} autocomplete="off" />
          <//>
          <${Pli} id="pli-collecte" nom="Déchets de chantier" resume=${d.point || 'À remplir : obligatoire sur un devis de travaux'}>
            <${Texte} id="e-point" nom="Point de collecte habituel" valeur=${d.point} changer=${point => sous('dechets', { point })} indice="Déchèterie professionnelle de…" autocomplete="off" />
            <${Texte} id="e-point-adresse" nom="Son adresse" valeur=${d.adresse} changer=${adresse => sous('dechets', { adresse })} autocomplete="off" />
            <${Texte} id="e-point-type" nom="Déchets acceptés" valeur=${d.type} changer=${type => sous('dechets', { type })} indice="gravats, bois, métaux" autocomplete="off" />
            <${Texte} id="e-tri" nom="Tri et enlèvement" valeur=${d.tri} changer=${tri => sous('dechets', { tri })} indice="tri sur place, enlèvement par nos soins" autocomplete="off" />
          <//>`}
          <${Pli} id="pli-mediateur" nom="Médiateur de la consommation" resume=${m.nom || 'À remplir si tu travailles pour des particuliers'}>
            <p class="petit">Tout professionnel qui vend à des particuliers doit adhérer à un médiateur et donner ses coordonnées.</p>
            <${Texte} id="e-mediateur" nom="Nom" valeur=${m.nom} changer=${nom => sous('mediateur', { nom })} autocomplete="off" />
            <${Texte} id="e-mediateur-adresse" nom="Adresse" valeur=${m.adresse} changer=${adresse => sous('mediateur', { adresse })} autocomplete="off" />
            <${Texte} id="e-mediateur-site" nom="Site internet" valeur=${m.site} changer=${site => sous('mediateur', { site })} autocomplete="off" autocapitalize="none" />
          <//>
          <${BlocNumeros} e=${e} poser=${poser} />
        </div>
      </section>

      <div class="boutons fin-saisie">
        ${!plusieurs && html`<a class="b" href="#nouvelle-entreprise"><${Icone} nom="ajouter" />Une autre entreprise</a>`}
        <button type="button" class="b nu danger" id="e-supprimer" onClick=${supprimer}><${Icone} nom="poubelle" />Supprimer cette entreprise</button>
      </div>
    </div>`;
  }

  function ListeEntreprises({ entreprise, liste }) {
    return html`<div class="page-in etroit">
      <p class="petit chapeau">Chaque entreprise a ses clients, son catalogue, ses numéros et ses couleurs. Rien ne se mélange.</p>
      <ul class="liste">${liste.map(e => html`<li key=${e.id}><button type="button" class="rang orne" onClick=${() => { A.choisirEntreprise(e.id); A.aller('accueil'); }}><${PionEntreprise} entreprise=${e} />
        <strong>${e.nomCommercial || e.nom || 'Sans nom'}</strong><span class="droite">${e.id === entreprise.id && html`<span class="statut vert">En cours</span>`}</span>
        <span class="sous">${[e.exemple && 'Exemple inventé', e.nomCommercial && e.nom, e.ville].filter(Boolean).join(', ')}</span>
      </button></li>`)}</ul>
      <a class="b principal suite" href="#nouvelle-entreprise" id="entreprise-ajouter"><${Icone} nom="ajouter" />Ajouter une entreprise</a>
    </div>`;
  }

  Object.assign(E, { FicheEntreprise, ListeEntreprises, ApercuEntete });
})(typeof globalThis !== 'undefined' ? globalThis : this);
