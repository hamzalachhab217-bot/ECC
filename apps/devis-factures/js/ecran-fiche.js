/*
 * Fiche d'un devis validé ou d'une facture émise : où il en est, quoi faire ensuite, aperçu.
 */
(function (racine) {
  'use strict';

  const { html, useState, useEffect, useMemo } = racine.htmPreact;
  const { outils: O, calcul: C, documents: D, ui, actions: A, ecrans: E } = racine.DF;
  const { Icone, Pion, Somme, Regle, Tuile, Statut, Fenetre, Feuilles, Texte, annoncer, confirmer, preparerPdf } = ui;

  const Infos = ({ lignes }) => html`<dl class="infos">${lignes.filter(l => l[1]).map(([k, v]) => html`<div key=${k}><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>`;

  const tuile = (icone, texte, clic, id) => html`<${Tuile} icone=${icone} id=${id} clic=${clic}>${texte}<//>`;

  /** La page elle-même : son haut sur un téléphone, entière sur un grand écran ; en grand d'un geste. */
  function Page({ doc, entreprise }) {
    const [grand, setGrand] = useState(false);
    const ouvrir = () => setGrand(true);
    const toucher = () => { if (racine.matchMedia('(max-width: 1079px)').matches) ouvrir(); };
    return html`<div class="lit">
      <div class="toucher" onClick=${toucher}><${Feuilles} doc=${doc} entreprise=${entreprise} /></div>
      <button type="button" class="b petit-b" id="doc-grand" onClick=${ouvrir}><${Icone} nom="oeil" />Voir en grand</button>
      ${grand && html`<${E.Apercu} doc=${doc} entreprise=${entreprise} fermer=${() => setGrand(false)} />`}
    </div>`;
  }

  /** Où en est-on entre deux dates : l'aiguille est sur aujourd'hui, le retard se voit au-delà de la limite. */
  function Delai({ debut, fin, avant, apres }) {
    const jour = O.aujourdhui();
    if (!O.dateValide(debut) || !O.dateValide(fin)) return null;
    const passe = Math.max(0, O.ecartJours(debut, jour));
    const permis = Math.max(0, O.ecartJours(debut, fin));
    const retard = O.ecartJours(fin, jour);
    const tout = Math.max(passe, permis, 1);
    return html`<div class="delai"><${Regle} part=${(passe / tout) * 100} limite=${retard > 0 ? (permis / tout) * 100 : undefined} nom=${retard > 0 ? apres(retard) : avant(-retard)} />
      <p class="bouts"><span>${O.dateCourte(debut)}</span><strong class=${retard > 0 ? 'depasse' : ''}>${retard > 0 ? apres(retard) : avant(-retard)}</strong><span>${retard > 0 ? 'aujourd\u2019hui' : O.dateCourte(fin)}</span></p></div>`;
  }

  /** Le haut d'une fiche : à qui, combien, où ça en est, et quoi faire. */
  function Tete({ doc, donnees, statut, montant, signe, sous, boutons, children }) {
    const nom = (doc.client && doc.client.nom) || 'Sans client';
    const connu = donnees.clients.some(c => c.id === doc.clientId);
    return html`<div class="fiche-tete">
      <div class="haut"><${Pion} nom=${doc.client && doc.client.nom} /><h2>${connu ? html`<a href=${'#client-' + doc.clientId}>${nom}</a>` : nom}</h2>${doc.objet && html`<p class="petit">${doc.objet}</p>`}</div>
      <div class="prix"><${Statut} s=${statut} /><${Somme} centimes=${montant} signe=${signe} />${sous && html`<p class="petit">${sous}</p>`}</div>
      ${children}
      <div class="boutons egaux">${boutons}</div>
    </div>`;
  }

  /** Prépare la fabrique de PDF pendant que la personne lit : le bouton répond alors tout de suite. */
  function usePdfPret(id) {
    useEffect(() => { const t = setTimeout(() => preparerPdf().catch(() => {}), 1200); return () => clearTimeout(t); }, [id]);
  }

  function Liees({ titre, documents, donnees }) {
    return documents.length > 0 && html`<section><h2>${titre}</h2><ul class="liste">${documents.map(d => html`<${E.RangDocument} key=${d.id} doc=${d} donnees=${donnees} parType />`)}</ul></section>`;
  }

  function NommerModele({ entreprise, devis, fermer }) {
    const [nom, setNom] = useState(devis.objet || '');
    return html`<${Fenetre} titre="En faire un modèle" fermer=${fermer} pied=${html`<button type="button" class="b principal" id="modele-garder" disabled=${!nom.trim()} onClick=${() => { A.garderModele(entreprise, devis, nom.trim()); fermer(); }}>Enregistrer</button>`}>
      <p>Les lignes, les prix et les conditions serviront de départ à tes prochains devis. Le client n\u2019est pas gardé.</p>
      <${Texte} id="modele-nom" nom="Nom du modèle" valeur=${nom} changer=${setNom} autocomplete="off" />
    <//>`;
  }

  /* ---------- devis ---------- */

  function FicheDevis({ doc, entreprise, donnees }) {
    const [fenetre, setFenetre] = useState('');
    usePdfPret(doc.id);
    const suivi = useMemo(() => D.suiviDevis(doc, donnees.factures), [doc, donnees.factures]);
    const calcul = useMemo(() => C.calculer(doc), [doc]);
    const s = D.statutDevis(doc, suivi);
    const signe = doc.etat === 'signe';
    const refuse = doc.etat === 'refuse';
    const fermer = () => setFenetre('');
    const lies = [...suivi.liees, ...donnees.factures.filter(f => f.type === 'avoir' && f.devis && f.devis.id === doc.id)].sort((a, b) => (a.date + a.numero < b.date + b.numero ? -1 : 1));
    const avenants = donnees.devis.filter(d => d.avenantDe && d.avenantDe.id === doc.id);

    const modifier = async () => {
      if (doc.etat !== 'valide' && !await confirmer({ titre: 'Modifier ce devis ?', texte: 'Il garde son numéro et repasse en brouillon. Tu devras le renvoyer au client.', oui: 'Modifier' })) return;
      A.reprendreDevis(doc);
    };
    const refuser = async () => {
      if (await confirmer({ titre: 'Devis refusé ?', texte: 'Il ne sera plus compté dans les devis en attente. Tu pourras le rouvrir.', oui: 'Noter le refus' })) A.refuserDevis(doc);
    };
    const annuler = async () => {
      if (!signe || await confirmer({ titre: 'Annuler la signature ?', texte: 'Le devis redevient « envoyé » et la signature tracée est effacée.', oui: 'Annuler la signature', non: 'Garder' })) A.annulerReponse(doc);
    };
    const supprimer = async () => {
      if (await confirmer({ titre: 'Supprimer ce devis ?', texte: 'Le devis ' + doc.numero + ' sera effacé. Son numéro ne sera pas réutilisé.', oui: 'Supprimer' })) A.supprimerDocument(doc);
    };

    const suivant = s.code === 'signe' || s.code === 'encours'
      ? html`<button type="button" class="b principal" id="devis-facturer" onClick=${() => setFenetre('facturer')}><${Icone} nom="facture" />Facturer</button><button type="button" class="b" id="devis-envoyer" onClick=${() => setFenetre('envoyer')}><${Icone} nom="envoyer" />Envoyer</button>`
      : s.code === 'facture' ? html`<button type="button" class="b" id="devis-envoyer" onClick=${() => setFenetre('envoyer')}><${Icone} nom="envoyer" />Envoyer</button>`
        : refuse ? html`<button type="button" class="b principal" onClick=${annuler}>Rouvrir ce devis</button>`
          : html`<button type="button" class=${'b' + (s.code === 'valide' ? ' principal' : '')} id="devis-envoyer" onClick=${() => setFenetre('envoyer')}><${Icone} nom="envoyer" />${s.code === 'valide' ? 'Envoyer' : 'Relancer'}</button>
            <button type="button" class=${'b' + (s.code === 'valide' ? '' : ' principal')} id="devis-signer" onClick=${() => setFenetre('signer')}><${Icone} nom="stylo" />Faire signer</button>`;

    const part = suivi.totaux.ttc ? Math.min(100, (suivi.factureTtc / suivi.totaux.ttc) * 100) : 0;
    return html`<div class="page-in"><div class="fiche cote">
      <${Tete} doc=${doc} donnees=${donnees} statut=${s} montant=${calcul.ttc} sous=${doc.modeTva === 'normale' && O.euros(calcul.ht) + ' HT'} boutons=${suivant}>
        ${(s.code === 'valide' || s.code === 'envoye') && html`<${Delai} debut=${doc.date} fin=${doc.validite} avant=${j => (j ? 'valable encore ' + O.pluriel(j, 'jour') : 'dernier jour')} apres=${j => 'expiré depuis ' + O.pluriel(j, 'jour')} />`}
        ${suivi.commence && html`<div class="delai"><${Regle} part=${part} nom=${O.nombre(part, 0) + ' % du devis facturé'} /><p class="bouts"><span><strong class="montant">${O.euros(suivi.factureTtc)}</strong> facturés</span><span>${suivi.complet ? 'tout est facturé' : 'reste ' + O.euros(Math.max(0, suivi.resteTtc))}</span></p></div>`}
        ${s.code === 'expire' && html`<p class="note jaune">Ce devis n\u2019est plus valable depuis le ${O.dateFr(doc.validite)}. <button type="button" class="lien" onClick=${() => { A.prolongerDevis(doc, 30); annoncer('Devis valable 30 jours de plus.'); }}>Prolonger de 30 jours</button></p>`}
      <//>
      <${Page} doc=${doc} entreprise=${entreprise} />
      <div class="fiche reste">
        <div class="actions">
          <${E.BoutonPdf} doc=${doc} entreprise=${entreprise} tuile />
          ${!signe && !refuse && tuile('papier', 'Signé sur papier', () => setFenetre('accepte'), 'devis-accepte')}
          ${!signe && !refuse && tuile('crayon', 'Modifier', modifier, 'devis-modifier')}
          ${tuile('copier', 'Dupliquer', () => A.ouvrirNouveau(D.dupliquerDevis(doc, entreprise, A.clientActuel(doc))), 'devis-dupliquer')}
          ${signe && tuile('ajouter', 'Avenant', () => A.ouvrirNouveau(D.avenant(doc, entreprise, A.clientActuel(doc))), 'devis-avenant')}
          ${tuile('modele', 'En faire un modèle', () => setFenetre('modele'), 'devis-modele')}
          ${!signe && !refuse && tuile('fermer', 'Refusé', refuser)}
          ${signe && !suivi.liees.length && tuile('avoir', 'Annuler la signature', annuler)}
        </div>
        <${Infos} lignes=${[
          ['Date', O.dateLongue(doc.date)], ['Valable jusqu\u2019au', !signe && O.dateLongue(doc.validite)], ['Envoyé le', doc.envoyeLe && O.dateLongue(doc.envoyeLe)], ['Relancé le', !signe && doc.relanceLe && O.dateLongue(doc.relanceLe)],
          ['Signé le', signe && doc.signeLe && O.dateLongue(doc.signeLe) + (doc.signature ? ', par ' + doc.signature.nom : '')], ['Refusé le', refuse && O.dateLongue(doc.refuseLe)],
          ['Avenant au devis', doc.avenantDe && html`<a href=${'#devis-' + doc.avenantDe.id}>${doc.avenantDe.numero}</a>`]]} />
        <${Liees} titre="Factures de ce devis" documents=${lies} donnees=${donnees} />
        <${Liees} titre="Avenants" documents=${avenants} donnees=${donnees} />
        ${!signe && !suivi.liees.length && html`<div><button type="button" class="b nu danger" id="devis-supprimer" onClick=${supprimer}><${Icone} nom="poubelle" />Supprimer ce devis</button></div>`}
      </div>
    </div></div>
    ${fenetre === 'envoyer' && html`<${E.Envoyer} doc=${doc} entreprise=${entreprise} donnees=${donnees} suivi=${suivi} fermer=${fermer} />`}
    ${fenetre === 'signer' && html`<${E.Signer} devis=${doc} calcul=${calcul} fermer=${fermer} />`}
    ${fenetre === 'accepte' && html`<${E.SigneAilleurs} devis=${doc} fermer=${fermer} />`}
    ${fenetre === 'facturer' && html`<${E.Facturer} devis=${doc} entreprise=${entreprise} donnees=${donnees} suivi=${suivi} fermer=${fermer} />`}
    ${fenetre === 'modele' && html`<${NommerModele} entreprise=${entreprise} devis=${doc} fermer=${fermer} />`}`;
  }

  /* ---------- facture et avoir ---------- */

  function FicheFacture({ doc, entreprise, donnees }) {
    const [fenetre, setFenetre] = useState('');
    usePdfPret(doc.id);
    const fermer = () => setFenetre('');
    const avoir = doc.type === 'avoir';
    const s = D.statutFacture(doc, donnees.factures);
    const m = D.solde(doc, donnees.factures);
    const avoirs = D.avoirsDe(doc, donnees.factures);
    const paiements = [...(doc.paiements || [])].sort((a, b) => (a.date < b.date ? 1 : -1));
    const du = !avoir && m.reste > 0;
    const retard = s.code === 'retard';
    const enAttente = du || m.tropPercu > 0;
    const manques = racine.DF.facturx.manques(doc, doc.emetteur || entreprise);
    // l'action la plus utile est en noir plein : rembourser, sinon envoyer ou relancer, sinon encaisser
    const envoyerDabord = !m.tropPercu && (retard || !doc.envoyeLe);
    const phrase = avoir ? '' : m.tropPercu ? O.euros(m.tropPercu) + ' à rembourser'
      : s.code === 'retenue' ? 'il reste ' + O.euros(m.reste) + ' de retenue de garantie à réclamer'
      : du ? (m.paye || m.avoirs || m.retenueBloquee ? 'reste ' + O.euros(m.reste) + ', ' : '') + (!doc.echeance || doc.echeance === doc.date ? 'à payer dès réception' : 'à payer avant le ' + O.dateFr(doc.echeance))
        : m.retenueBloquee ? 'réglée, sauf la retenue de garantie' : s.code === 'annulee' ? 'annulée par un avoir' : 'réglée';

    const boutons = html`
      ${enAttente && html`<button type="button" class=${'b' + (envoyerDabord ? '' : ' principal')} id="facture-payer" onClick=${() => setFenetre('payer')}><${Icone} nom="euro" />${m.tropPercu ? 'Rembourser' : 'Paiement reçu'}</button>`}
      <button type="button" class=${'b' + (envoyerDabord ? ' principal' : '')} id="facture-envoyer" onClick=${() => setFenetre('envoyer')}><${Icone} nom=${retard ? 'cloche' : 'envoyer'} />${retard ? 'Relancer' : 'Envoyer'}</button>`;

    return html`<div class="page-in"><div class="fiche cote">
      <${Tete} doc=${doc} donnees=${donnees} statut=${s} montant=${m.ttc} signe=${avoir ? '\u2212' : ''} sous=${phrase && phrase[0].toUpperCase() + phrase.slice(1)} boutons=${boutons}>
        ${du && s.code !== 'retenue' && doc.echeance && html`<${Delai} debut=${doc.date} fin=${doc.echeance} avant=${j => (j ? 'encore ' + O.pluriel(j, 'jour') : 'dernier jour')} apres=${j => O.pluriel(j, 'jour') + ' de retard'} />`}
      <//>
      <${Page} doc=${doc} entreprise=${entreprise} />
      <div class="fiche reste">
        ${doc.retenue && m.retenue > 0 && (m.retenueBloquee > 0 || m.retenueExigible) && html`<div class="carte"><strong>Retenue de garantie : ${O.euros(m.retenueBloquee || m.retenue)}</strong><br />${m.retenueExigible ? 'Libérée : tu peux la réclamer.' : doc.retenue.liberation ? 'À réclamer à partir du ' + O.dateFr(doc.retenue.liberation) + '.' : 'Note la date de réception des travaux pour savoir quand la réclamer.'}${!m.retenueExigible && html` <button type="button" class="lien" id="facture-reception" onClick=${() => setFenetre('reception')}>${doc.retenue.liberation ? 'Changer la date' : 'Noter la réception'}</button>`}</div>`}
        <div class="actions">
          <${E.BoutonPdf} doc=${doc} entreprise=${entreprise} tuile />
          ${!avoir && s.code !== 'annulee' && D.resteAvoirable(doc, donnees.factures) > 0 && tuile('avoir', 'Corriger par un avoir', () => setFenetre('avoir'), 'facture-avoir')}
          ${doc.type === 'facture' && !doc.devis && tuile('copier', 'Dupliquer', () => A.ouvrirNouveau(D.dupliquerFacture(doc, entreprise, { client: donnees.clients.find(c => c.id === doc.clientId) || null })), 'facture-dupliquer')}
        </div>
        <${Infos} lignes=${[
          ['Date', O.dateLongue(doc.date)], ['Échéance', !avoir && O.dateLongue(doc.echeance)], ['Envoyée le', doc.envoyeLe && O.dateLongue(doc.envoyeLe)],
          ['Relances', (doc.relances || []).length > 0 && doc.relances.map(r => O.dateCourte(r.date)).join(', ')],
          ['Devis', doc.devis && html`<a href=${'#devis-' + doc.devis.id}>${doc.devis.numero || 'voir le devis'}</a>`],
          ['Facture d\u2019origine', doc.origine && html`<a href=${'#facture-' + doc.origine.id}>${doc.origine.numero}</a>`]]} />
        ${paiements.length > 0 && html`<section><h2>Paiements</h2><ul class="liste">${paiements.map(p => html`<li key=${p.id} class="paiement"><span>${O.dateLongue(p.date)}<br /><span class="petit">${[p.montant < 0 && 'remboursement', p.mode, p.note].filter(Boolean).join(', ')}</span></span><strong class="montant">${O.euros(p.montant)}</strong><button type="button" class="rond" aria-label="Retirer ce paiement" onClick=${() => A.retirerPaiement(doc, p.id)}><${Icone} nom="poubelle" /></button></li>`)}</ul></section>`}
        <${Liees} titre="Avoirs" documents=${avoirs} donnees=${donnees} />
        <p class="petit fin-fiche">${manques.length ? 'PDF simple. Pour y joindre les données Factur-X, il manque : ' + manques.join(', ') + '.' : 'Le PDF contient les données au format Factur-X.'}</p>
      </div>
    </div></div>
    ${fenetre === 'envoyer' && html`<${E.Envoyer} doc=${doc} entreprise=${entreprise} donnees=${donnees} fermer=${fermer} />`}
    ${fenetre === 'payer' && html`<${E.Paiement} facture=${doc} entreprise=${entreprise} solde=${m} fermer=${fermer} />`}
    ${fenetre === 'avoir' && html`<${E.FaireAvoir} facture=${doc} entreprise=${entreprise} donnees=${donnees} fermer=${fermer} />`}
    ${fenetre === 'reception' && html`<${E.Reception} facture=${doc} fermer=${fermer} />`}`;
  }

  Object.assign(E, { FicheDevis, FicheFacture });
})(typeof globalThis !== 'undefined' ? globalThis : this);
