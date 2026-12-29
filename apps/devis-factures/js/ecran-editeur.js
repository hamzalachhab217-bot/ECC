/*
 * Saisie d'un devis, d'une facture ou d'un avoir encore en brouillon.
 * Chaque frappe est enregistrée ; le numéro n'arrive qu'à la validation.
 */
(function (racine) {
  'use strict';

  const { html, useState, useEffect, useMemo } = racine.htmPreact;
  const { outils: O, calcul: C, documents: D, mentions: L, ui, actions: A, ecrans: E } = racine.DF;
  const { Icone, Pion, Texte, Zone, Nombre, DateChamp, Liste, Choix, Bascule, Pli, Fenetre, Bouton, Feuilles, FeuillesSouples, annoncer, confirmer, useCapacite } = ui;

  /* ---------- client ---------- */

  function BlocClient({ doc, changer, entreprise, donnees }) {
    const [q, setQ] = useState('');
    const [formulaire, setFormulaire] = useState(null);
    const fige = doc.type === 'avoir';
    const choisir = client => {
      changer(d => ({ clientId: client.id, client: D.instantaneClient(client), ...(d.type === 'facture' || d.type === 'solde' || d.type === 'situation' ? { echeance: D.echeanceDe(entreprise, d.date, client) } : {}) }));
      setQ('');
    };
    const c = doc.client;
    const fiche = donnees.clients.find(x => x.id === doc.clientId);
    const vus = (q ? donnees.clients.filter(x => O.contient([x.nom, x.contact, x.ville], q)) : donnees.clients).slice(0, 5);
    const fenetre = formulaire && html`<${E.FormulaireClient} nouveau=${formulaire.nouveau} client=${formulaire.client} fermer=${() => setFormulaire(null)} fait=${x => { choisir(x); setFormulaire(null); }} />`;

    if (c && c.nom) {
      const lignes = O.adresseLignes(c);
      return html`<section class="bloc" id="bloc-client"><h2>Client</h2>
        <div class="carte-client"><${Pion} nom=${c.nom} />
          <div><strong>${c.nom}</strong><address>${lignes.length ? lignes.join(', ') : 'Adresse à compléter'}</address></div>
          ${fiche && !fige && html`<button type="button" class="rond" aria-label="Modifier le client" onClick=${() => setFormulaire({ client: fiche })}><${Icone} nom="crayon" /></button>`}
        </div>
        ${!fige && !doc.devis && html`<div><button type="button" class="lien" onClick=${() => changer({ clientId: '', client: null })}>Choisir un autre client</button></div>`}
        ${fenetre}
      </section>`;
    }
    const nouveau = () => setFormulaire({ nouveau: true, client: D.nouveauClient(entreprise.id, { nom: q.trim() }) });
    return html`<section class="bloc" id="bloc-client"><h2>Client</h2>
      <div>
        <div class="recherche"><${Icone} nom="chercher" /><input id="client-recherche" type="text" aria-label="Nom du client" placeholder="Nom du client" autocomplete="off" value=${q} onInput=${e => setQ(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter' && vus.length === 1) { e.preventDefault(); choisir(vus[0]); } }} /></div>
        <ul class="propositions">
          ${vus.map(x => html`<li key=${x.id}><button type="button" onClick=${() => choisir(x)}>${x.nom}${x.ville && html`<small>${x.ville}</small>`}</button></li>`)}
          <li><button type="button" id="client-creer" onClick=${nouveau}><strong>${q.trim() ? 'Créer « ' + q.trim() + ' »' : 'Nouveau client'}</strong></button></li>
        </ul>
      </div>
      ${fenetre}
    </section>`;
  }

  /* ---------- objet, dates, chantier ---------- */

  /** Nouvelle date, avec la validité ou l'échéance qui suivent. */
  function avecDate(d, date, entreprise) {
    if (!O.dateValide(date) || d.type === 'avoir') return { date };
    if (d.type === 'devis') {
      const jours = O.dateValide(d.date) && O.dateValide(d.validite) ? Math.max(0, O.ecartJours(d.date, d.validite)) : 30;
      return { date, validite: O.ajouterJours(date, jours) };
    }
    return { date, echeance: d.type === 'acompte' ? date : D.echeanceDe(entreprise, date, d.client) };
  }

  function BlocObjet({ doc, changer, entreprise }) {
    const devis = doc.type === 'devis';
    const chantier = doc.chantier || {};
    const poserChantier = champs => changer(d => {
      const n = { ...(d.chantier || {}), ...champs };
      return { chantier: Object.values(n).some(Boolean) ? n : null };
    });
    const poserDate = date => changer(d => avecDate(d, date, entreprise));
    const adresse = O.adresseLignes(chantier).join(', ');
    return html`<section class="bloc" id="bloc-date"><h2>${devis ? 'Devis' : doc.type === 'avoir' ? 'Avoir' : 'Facture'}</h2>
      <${Texte} id="doc-objet" nom="Objet" valeur=${doc.objet} changer=${objet => changer({ objet })} indice=${devis ? 'Rénovation de la salle de bain' : ''} autocomplete="off" />
      <div class="deux">
        <${DateChamp} id="doc-date" nom="Date" valeur=${doc.date} changer=${poserDate} />
        ${devis && html`<${DateChamp} id="doc-validite" nom="Valable jusqu\u2019au" valeur=${doc.validite} changer=${validite => changer({ validite })} />`}
        ${!devis && doc.type !== 'avoir' && html`<${DateChamp} id="doc-echeance" nom="À payer avant le" valeur=${doc.echeance} changer=${echeance => changer({ echeance })} />`}
      </div>
      ${doc.type !== 'avoir' && html`<div class="plis"><${Pli} id="pli-chantier" nom=${devis ? 'Adresse du chantier' : 'Chantier et date de la prestation'} resume=${[chantier.nom, adresse].filter(Boolean).join(', ') || 'La même que celle du client'} ouvert=${false}>
        <${Texte} id="chantier-nom" nom="Nom du chantier" option valeur=${chantier.nom} changer=${nom => poserChantier({ nom })} autocomplete="off" />
        <${Zone} id="chantier-adresse" nom="Adresse" une valeur=${chantier.adresse} changer=${a => poserChantier({ adresse: a })} />
        <div class="ville">
          <${Texte} id="chantier-cp" nom="Code postal" valeur=${chantier.codePostal} changer=${codePostal => poserChantier({ codePostal })} inputmode="numeric" autocomplete="off" />
          <${Texte} id="chantier-ville" nom="Ville" valeur=${chantier.ville} changer=${ville => poserChantier({ ville })} autocomplete="off" />
        </div>
        ${!devis && html`<${DateChamp} id="doc-prestation" nom="Date de la prestation ou de la livraison" option valeur=${doc.prestation} changer=${prestation => changer({ prestation })} aide="À remplir si elle est différente de la date de la facture." />`}
      <//></div>`}
    </section>`;
  }

  /* ---------- totaux ---------- */

  function Totaux({ doc, calcul: c }) {
    const normale = doc.modeTva === 'normale';
    const ligne = (nom, montant, genre) => html`<div class=${genre || ''}><span>${nom}</span><span class="montant">${montant}</span></div>`;
    return html`<div class="totaux">
      ${c.remise > 0 && html`${ligne('Avant remise', O.euros(c.sousTotal), 'doux')}${ligne('Remise', '\u2212' + O.euros(c.remise), 'doux')}`}
      ${c.deductions.map(d => ligne('Acompte ' + d.numero + ' déduit', '\u2212' + O.euros(d.ht), 'doux'))}
      ${normale && html`${ligne('Total HT', O.euros(c.ht))}${c.tva.map(t => ligne('TVA ' + O.nombre(t.taux) + ' %', O.euros(t.montant), 'doux'))}`}
      ${ligne(normale ? 'Total TTC' : 'Total', O.euros(c.ttc), 'grand')}
      ${c.retenue > 0 && html`${ligne('Retenue de garantie', '\u2212' + O.euros(c.retenue), 'doux')}${ligne('À payer maintenant', O.euros(c.net), 'net')}`}
      ${c.acompte > 0 && ligne('Acompte à la commande', O.euros(c.acompte), 'net')}
      ${c.optionsHt > 0 && ligne('Options, hors total', O.euros(c.optionsHt) + (normale ? ' HT' : ''), 'doux')}
    </div>`;
  }

  function BlocTotaux({ doc, calcul, changer }) {
    const type = (doc.remise && doc.remise.type) || '';
    const modifiable = !doc.avancement && doc.type !== 'avoir' && doc.type !== 'acompte';
    return html`<section class="bloc" id="bloc-totaux"><h2>Total</h2>
      ${modifiable && html`<${Choix} id="remise-type" nom="Remise" valeur=${type} changer=${t => changer({ remise: t ? { type: t, valeur: (doc.remise && doc.remise.valeur) || 0 } : null })} options=${[['', 'Aucune'], ['pct', 'En %'], ['montant', 'En €']]} />
        ${type && html`<${Nombre} id="remise-valeur" nom=${type === 'pct' ? 'Remise en %' : 'Remise en €, hors taxes'} unite=${type === 'pct' ? '%' : '€'} max=${2} valeur=${doc.remise.valeur || null} changer=${v => changer({ remise: { type, valeur: Math.max(0, type === 'pct' ? Math.min(100, v || 0) : v || 0) } })} />`}`}
      <${Totaux} doc=${doc} calcul=${calcul} />
    </section>`;
  }

  /* ---------- conditions d'un devis ---------- */

  function PliTva({ doc, changer, entreprise }) {
    if (entreprise.regimeTva === 'franchise') return null;
    const reduits = L.tauxReduits(doc);
    const auto = doc.modeTva === 'autoliquidation';
    return html`<${Pli} id="pli-tva" nom="TVA" resume=${auto ? 'Autoliquidation : le client paie la TVA' : doc.modeTva === 'franchise' ? 'Non facturée' : reduits.length ? 'Taux réduit, attestation du client' : 'Facturée au client'}>
      <${Choix} id="tva-mode" nom="Qui paie la TVA" piles valeur=${doc.modeTva} changer=${modeTva => changer(d => ({ modeTva, lignes: D.lignesPour(d.lignes, entreprise, d.modeTva) }))} options=${[
        ['normale', 'Tu la factures au client', 'Le cas habituel'],
        ['autoliquidation', 'Le client la paie lui-même', 'Sous-traitance de travaux pour une autre entreprise du bâtiment']]} />
      ${reduits.length > 0 && html`<${Zone} id="tva-attestation" nom="Attestation du client pour la TVA réduite" valeur=${doc.attestation || L.attestationReduite(reduits)} changer=${attestation => changer({ attestation })} aide="Le client la signe avec le devis. Ce n\u2019est pas le modèle officiel mot pour mot : fais relire ce texte par ton comptable." />`}
    <//>`;
  }

  function ConditionsDevis({ doc, changer, entreprise, calcul }) {
    const c = doc.conditions || {};
    const poser = champs => changer(d => ({ conditions: { ...(d.conditions || {}), ...champs } }));
    const d = doc.dechets || {};
    const poserDechets = champs => changer(x => ({ dechets: { ...(x.dechets || {}), ...champs } }));
    const a = doc.acompte || {};
    const typeAcompte = a.valeur > 0 || a.saisie ? a.type : '';
    const particulier = !L.estPro(doc.client);
    return html`<section class="bloc" id="bloc-conditions"><h2>Conditions</h2><div class="plis">
      <${Pli} id="pli-paiement" nom="Acompte et paiement" resume=${L.paiementDevis(doc, entreprise)}>
        <${Choix} id="acompte-type" nom="Acompte à la commande" valeur=${typeAcompte} changer=${t => changer({ acompte: t ? { type: t, valeur: a.type === t && a.valeur ? a.valeur : t === 'pct' ? 30 : 0, saisie: true } : { type: 'pct', valeur: 0 } })} options=${[['', 'Aucun'], ['pct', 'En %'], ['montant', 'En €']]} />
        ${typeAcompte && html`<${Nombre} id="acompte-valeur" nom=${typeAcompte === 'pct' ? 'Acompte en %' : 'Acompte en €'} unite=${typeAcompte === 'pct' ? '%' : '€'} max=${2} valeur=${a.valeur || null} changer=${v => changer({ acompte: { type: typeAcompte, valeur: Math.max(0, typeAcompte === 'pct' ? Math.min(100, v || 0) : v || 0), saisie: true } })} aide=${calcul.acompte ? 'Soit ' + O.euros(calcul.acompte) + '.' : ''} />`}
        <${Zone} id="cond-paiement" nom="Texte imprimé" option="rempli tout seul" valeur=${c.paiement} changer=${paiement => poser({ paiement })} indice=${L.paiementDevis({ ...doc, conditions: { ...c, paiement: '' } }, entreprise)} />
        ${doc.travaux !== false && html`<${Bascule} id="retenue-devis" valeur=${doc.retenueTaux > 0} changer=${v => changer({ retenueTaux: v ? 5 : 0 })} detail="Le client garde 5 % de chaque facture pendant un an après la réception. À cocher seulement s\u2019il la demande.">Retenue de garantie de 5 %<//>`}
      <//>
      <${Pli} id="pli-delais" nom="Délais" resume=${[c.debut && 'début : ' + c.debut, c.duree && 'durée : ' + c.duree].filter(Boolean).join(', ') || 'Début et durée des travaux'}>
        <${Texte} id="cond-debut" nom="Début" valeur=${c.debut} changer=${debut => poser({ debut })} indice="trois semaines après la commande" autocomplete="off" />
        <${Texte} id="cond-duree" nom="Durée" valeur=${c.duree} changer=${duree => poser({ duree })} indice="environ 10 jours" autocomplete="off" />
      <//>
      ${doc.travaux !== false && html`<${Pli} id="pli-dechets" nom="Déchets du chantier" resume=${L.dechets(doc) || 'Obligatoire sur un devis de travaux'}>
        <div class="deux">
          <${Texte} id="dechets-quantite" nom="Quantité estimée" valeur=${d.quantite} changer=${quantite => poserDechets({ quantite })} indice="2 m³ de gravats" autocomplete="off" />
          <${Texte} id="dechets-cout" nom="Coût" valeur=${d.cout} changer=${cout => poserDechets({ cout })} indice="compris dans le devis" autocomplete="off" />
        </div>
        <${Texte} id="dechets-tri" nom="Tri et enlèvement" valeur=${d.tri} changer=${tri => poserDechets({ tri })} indice="tri sur place, enlèvement par nos soins" autocomplete="off" />
        <${Texte} id="dechets-point" nom="Point de collecte" valeur=${d.point} changer=${point => poserDechets({ point })} indice="Déchèterie professionnelle de…" autocomplete="off" />
        <div class="deux">
          <${Texte} id="dechets-adresse" nom="Son adresse" valeur=${d.adresse} changer=${adresse => poserDechets({ adresse })} autocomplete="off" />
          <${Texte} id="dechets-type" nom="Déchets acceptés" valeur=${d.type} changer=${type => poserDechets({ type })} indice="gravats, bois" autocomplete="off" />
        </div>
        <p class="petit">Le tri, le point de collecte et son adresse se règlent une fois pour toutes dans la fiche de ton entreprise.</p>
      <//>`}
      <${Pli} id="pli-exclusions" nom="Non compris et remarques" resume=${c.exclusions || c.notes || 'Ce que le prix ne couvre pas'}>
        <${Zone} id="cond-exclusions" nom="Non compris et hypothèses" valeur=${c.exclusions} changer=${exclusions => poser({ exclusions })} />
        <${Zone} id="cond-notes" nom="Autre remarque" option valeur=${c.notes} changer=${notes => poser({ notes })} />
      <//>
      <${PliTva} doc=${doc} changer=${changer} entreprise=${entreprise} />
      <${Pli} id="pli-cadre" nom="Travaux et signature" resume=${(doc.travaux === false ? 'Prestation sans travaux' : 'Devis de travaux') + (doc.horsEtablissement ? ', signé chez le client' : '')}>
        <${Bascule} id="doc-travaux" valeur=${doc.travaux !== false} changer=${travaux => changer({ travaux })} detail="Ajoute les mentions du bâtiment : déchets, réception, retenue">C\u2019est un devis de travaux<//>
        ${particulier && html`<${Bascule} id="doc-hors" valeur=${doc.horsEtablissement} changer=${horsEtablissement => changer({ horsEtablissement })} detail="Le client a alors 14 jours pour changer d\u2019avis, et rien ne peut être encaissé avant 7 jours. Le formulaire de rétractation est ajouté au devis.">Signé chez le client ou à distance<//>`}
      <//>
    </div></section>`;
  }

  /* ---------- conditions d'une facture ---------- */

  function ConditionsFacture({ doc, changer, entreprise }) {
    const r = doc.retenue;
    const avoir = doc.type === 'avoir';
    const notes = (doc.conditions && doc.conditions.notes) || '';
    return html`<section class="bloc" id="bloc-conditions"><h2>Mentions</h2><div class="plis">
      ${!avoir && doc.type !== 'acompte' && html`<${Pli} id="pli-retenue" nom="Retenue de garantie" resume=${r ? O.nombre(r.taux) + ' % gardés par le client pendant un an' : 'Aucune'}>
        <${Bascule} id="retenue-facture" valeur=${!!r} changer=${v => changer({ retenue: v ? { taux: 5, liberation: '', libereeLe: '' } : null })}>Le client garde une retenue de garantie<//>
        ${r && html`<${Nombre} id="retenue-taux" nom="Taux" unite="%" max=${2} valeur=${r.taux} changer=${v => changer({ retenue: { ...r, taux: v || 0 } })} aide="5 % au maximum." />`}
      <//>`}
      <${PliTva} doc=${doc} changer=${changer} entreprise=${entreprise} />
      ${entreprise.activite === 'mixte' && html`<${Pli} id="pli-nature" nom="Nature" resume=${L.NATURES[doc.nature]}>
        <${Liste} id="doc-nature" nom="Ce que tu factures" valeur=${doc.nature} changer=${nature => changer({ nature })} options=${Object.entries(L.NATURES)} aide="Sert au livre des recettes et à ta déclaration." />
      <//>`}
      <${Pli} id="pli-notes" nom="Remarque" resume=${notes || 'Une phrase en bas de page'}>
        <${Zone} id="doc-notes" nom="Remarque imprimée" valeur=${notes} changer=${v => changer(d => ({ conditions: { ...(d.conditions || {}), notes: v } }))} />
      <//>
    </div></section>`;
  }

  /* ---------- validation ---------- */

  function Validation({ doc, entreprise, donnees, changer, fermer }) {
    const devis = doc.type === 'devis';
    const avoir = doc.type === 'avoir';
    const controles = L.controler(doc, entreprise, { dateMin: devis ? '' : A.dateMinimale(doc) });
    const depassee = devis ? '' : D.depassee(doc, doc.devis && donnees.devis.find(d => d.id === doc.devis.id), donnees.factures);
    if (depassee) controles.unshift({ bloque: true, champ: '', texte: depassee });
    const bloques = controles.filter(c => c.bloque);
    const conseils = controles.filter(c => !c.bloque);
    const aller = champ => {
      fermer();
      if (champ === 'entreprise') { A.aller('entreprise'); return; }
      const cible = { client: 'bloc-client', lignes: 'bloc-lignes', date: 'bloc-date', validite: 'bloc-date', echeance: 'bloc-date', dechets: 'pli-dechets', tva: 'pli-tva', acompte: 'pli-paiement', retenue: 'pli-retenue' }[champ];
      const e = cible && document.getElementById(cible);
      if (!e) return;
      setTimeout(() => { if (e.matches('details') && !e.open) e.querySelector('summary').click(); e.scrollIntoView({ block: 'start' }); }, 30);
    };
    const valider = async () => {
      const fini = devis ? await A.validerDevis(doc.id) : await A.emettre(doc.id);
      fermer();
      annoncer((devis ? 'Devis ' : avoir ? 'Avoir ' : 'Facture ') + fini.numero + (devis ? ' prêt à envoyer.' : avoir ? ' émis.' : ' émise.'));
    };
    const liste = (l, genre, icone) => l.length > 0 && html`<ul class="controles">${l.map((c, i) => html`<li key=${i} class=${genre}><${Icone} nom=${icone} /><div>${c.texte}${c.champ && html`<br /><button type="button" class="lien" onClick=${() => aller(c.champ)}>Compléter</button>`}</div></li>`)}</ul>`;
    const nom = devis ? 'Valider le devis' : avoir ? 'Émettre l\u2019avoir' : 'Émettre la facture';
    const jour = O.aujourdhui();
    const ancienne = O.dateValide(doc.date) && doc.date < jour;
    return html`<${Fenetre} titre=${nom} fermer=${fermer} pied=${html`<button type="button" class="b" onClick=${fermer}>Continuer la saisie</button><${Bouton} id="valider-oui" genre="principal" disabled=${bloques.length > 0} action=${valider} patience="Un instant…">${nom}<//>`}>
      ${bloques.length > 0 && html`<p>Il manque quelque chose :</p>${liste(bloques, 'bloque', 'alerte')}`}
      ${!bloques.length && html`<p>${devis
        ? 'Le devis reçoit son numéro. Tant que le client n\u2019a pas signé, tu pourras encore le modifier.'
        : (avoir ? 'L\u2019avoir' : 'La facture') + ' reçoit son numéro définitif et ne pourra plus être modifié' + (avoir ? '' : 'e') + ' ni supprimé' + (avoir ? '.' : 'e. Pour corriger une erreur, tu feras un avoir.')}</p>`}
      ${ancienne && html`<p class="note">${devis || avoir ? 'Il est daté' : 'Elle est datée'} du ${O.dateFr(doc.date)}. <button type="button" class="lien" id="valider-dater" onClick=${() => changer(d => avecDate(d, jour, entreprise))}>Mettre la date d\u2019aujourd\u2019hui</button></p>`}
      ${conseils.length > 0 && html`<h3>${bloques.length ? 'À vérifier aussi' : 'À vérifier avant'}</h3>${liste(conseils, 'conseil', 'info')}`}
    <//>`;
  }

  /* ---------- écran ---------- */

  function Apercu({ doc, entreprise, fermer }) {
    const [grand, setGrand] = useState(false);
    return html`<${Fenetre} titre="Aperçu" genre="plein" fermer=${fermer} pied=${html`<button type="button" class="b" onClick=${() => setGrand(!grand)}>${grand ? 'Voir la page entière' : 'Agrandir'}</button><button type="button" class="b principal" onClick=${fermer}>Fermer</button>`}>
      <div class="defile"><${Feuilles} doc=${doc} entreprise=${entreprise} grand=${grand} /></div>
    <//>`;
  }

  function Editeur({ doc, entreprise, donnees }) {
    const [fenetre, setFenetre] = useState('');
    const claude = useCapacite('sample');
    const changer = champs => A.modifier(doc, champs);
    const calcul = useMemo(() => C.calculer(doc), [doc]);
    const devis = doc.type === 'devis';
    const avoir = doc.type === 'avoir';
    useEffect(() => () => A.oublierSiVide(doc), []);

    const supprimer = async () => {
      if (doc.numero && !await confirmer({ titre: 'Supprimer ce devis ?', texte: 'Le devis ' + doc.numero + ' sera effacé. Son numéro ne sera pas réutilisé.', oui: 'Supprimer' })) return;
      A.supprimerDocument(doc);
    };

    return html`
      <div class="atelier">
        <div class="saisie">
          ${doc.origine && html`<p class="note">Avoir sur la facture ${doc.origine.numero} du ${O.dateFr(doc.origine.date)}.</p>`}
          ${doc.devis && !avoir && html`<p class="note">D\u2019après le devis ${doc.devis.numero || 'sans numéro'} du ${O.dateFr(doc.devis.date)}.</p>`}
          ${doc.avenantDe && html`<p class="note">Avenant au devis ${doc.avenantDe.numero} du ${O.dateFr(doc.avenantDe.date)} : écris seulement les travaux en plus.</p>`}
          ${doc.avancement && html`<${E.BlocAvancement} doc=${doc} calcul=${calcul} changer=${changer} />`}
          <${BlocClient} doc=${doc} changer=${changer} entreprise=${entreprise} donnees=${donnees} />
          <${BlocObjet} doc=${doc} changer=${changer} entreprise=${entreprise} />
          ${!doc.avancement && html`<${E.BlocLignes} doc=${doc} calcul=${calcul} changer=${changer} entreprise=${entreprise} donnees=${donnees} lirePhoto=${claude && !avoir && (() => setFenetre('lire'))} />`}
          <${BlocTotaux} doc=${doc} calcul=${calcul} changer=${changer} />
          ${devis ? html`<${ConditionsDevis} doc=${doc} changer=${changer} entreprise=${entreprise} calcul=${calcul} />` : html`<${ConditionsFacture} doc=${doc} changer=${changer} entreprise=${entreprise} />`}
          <div><button type="button" class="b nu danger" id="doc-supprimer" onClick=${supprimer}><${Icone} nom="poubelle" />Supprimer ${devis ? 'ce devis' : 'ce brouillon'}</button></div>
        </div>
        <div class="vue"><${FeuillesSouples} doc=${doc} entreprise=${entreprise} /></div>
      </div>
      <div class="barre-actions">
        <div class="total"><strong class="montant">${O.euros(calcul.net)}</strong><span>${calcul.retenue ? 'à payer' : doc.modeTva === 'normale' ? 'TTC' : 'total'}</span></div>
        <button type="button" class="b apercevoir" id="doc-apercu" onClick=${() => setFenetre('apercu')}><${Icone} nom="oeil" />Aperçu</button>
        <button type="button" class="b vif" id="doc-valider" onClick=${() => setFenetre('valider')}>${devis ? 'Valider' : 'Émettre'}</button>
      </div>
      ${fenetre === 'apercu' && html`<${Apercu} doc=${doc} entreprise=${entreprise} fermer=${() => setFenetre('')} />`}
      ${fenetre === 'valider' && html`<${Validation} doc=${doc} entreprise=${entreprise} donnees=${donnees} changer=${changer} fermer=${() => setFenetre('')} />`}
      ${fenetre === 'lire' && html`<${E.LectureClaude} entreprise=${entreprise} donnees=${donnees} fermer=${() => setFenetre('')} fait=${(lu, lignes) => { changer(d => ({ lignes: [...d.lignes, ...lignes], objet: d.objet || lu.objet })); setFenetre(''); annoncer(O.pluriel(lignes.length, 'ligne ajoutée', 'lignes ajoutées') + '. Vérifie les prix.'); }} />`}`;
  }

  Object.assign(E, { Editeur, Totaux, Apercu });
})(typeof globalThis !== 'undefined' ? globalThis : this);
