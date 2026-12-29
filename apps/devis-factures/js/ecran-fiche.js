/*
 * Fiche d'un devis validé ou d'une facture émise : où il en est, quoi faire ensuite, aperçu.
 */
(function (racine) {
  'use strict';

  const { html, useState, useEffect, useMemo } = racine.htmPreact;
  const { outils: O, calcul: C, documents: D, ui, actions: A, ecrans: E } = racine.DF;
  const { Icone, Statut, Fenetre, Feuilles, Texte, annoncer, confirmer, preparerPdf } = ui;

  const Infos = ({ lignes }) => html`<dl class="infos">${lignes.filter(l => l[1]).map(([k, v]) => html`<div key=${k}><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>`;

  const petit = (icone, texte, clic, options = {}) => html`<button type="button" id=${options.id} class=${'b petit-b' + (options.danger ? ' danger' : '')} onClick=${clic}><${Icone} nom=${icone} />${texte}</button>`;

  function Page({ doc, entreprise }) {
    const [grand, setGrand] = useState(false);
    return html`<div class="lit"><button type="button" class="b petit-b" style="margin-bottom:12px" onClick=${() => setGrand(!grand)}><${Icone} nom="oeil" />${grand ? 'Voir la page entière' : 'Agrandir'}</button><${Feuilles} doc=${doc} entreprise=${entreprise} grand=${grand} /></div>`;
  }

  /** Prépare la fabrique de PDF pendant que la personne lit : le bouton répond alors tout de suite. */
  function usePdfPret(id) {
    useEffect(() => { const t = setTimeout(() => preparerPdf().catch(() => {}), 1200); return () => clearTimeout(t); }, [id]);
  }

  function Liees({ titre, documents, donnees }) {
    return documents.length > 0 && html`<section><h2 style="margin-bottom:10px">${titre}</h2><ul class="liste">${documents.map(d => html`<${E.RangDocument} key=${d.id} doc=${d} donnees=${donnees} parType />`)}</ul></section>`;
  }

  function NommerModele({ entreprise, devis, fermer }) {
    const [nom, setNom] = useState(devis.objet || '');
    return html`<${Fenetre} titre="Garder comme modèle" fermer=${fermer} pied=${html`<button type="button" class="b principal" id="modele-garder" disabled=${!nom.trim()} onClick=${() => { A.garderModele(entreprise, devis, nom.trim()); fermer(); }}>Enregistrer</button>`}>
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
      <div class="fiche">
        <div class="fiche-tete">
          <div class="haut"><h2>${(doc.client && doc.client.nom) || 'Sans client'}</h2><${Statut} s=${s} /></div>
          <p class="somme montant">${O.euros(calcul.ttc)}</p>
          <p class="petit">${doc.modeTva === 'normale' ? O.euros(calcul.ht) + ' HT. ' : ''}${doc.objet || ''}</p>
        </div>
        ${doc.exemple && html`<p class="note jaune">Exemple inventé.</p>`}
        ${s.code === 'expire' && html`<p class="note jaune">Ce devis n\u2019est plus valable depuis le ${O.dateFr(doc.validite)}. <button type="button" class="lien" onClick=${() => { A.prolongerDevis(doc, 30); annoncer('Devis valable 30 jours de plus.'); }}>Prolonger de 30 jours</button></p>`}
        <div class="boutons egaux">${suivant}</div>
        ${suivi.commence && html`<div class="jauge"><div style="display:flex;justify-content:space-between;gap:12px"><span>${O.euros(suivi.factureTtc)} facturés</span><span class="petit">${suivi.complet ? 'tout est facturé' : 'reste ' + O.euros(Math.max(0, suivi.resteTtc))}</span></div><div class="piste" role="img" aria-label=${O.nombre(part, 0) + ' % du devis facturé'}><i style=${'width:' + part + '%'}></i></div></div>`}
        <${Infos} lignes=${[
          ['Date', O.dateLongue(doc.date)], ['Valable jusqu\u2019au', !signe && O.dateLongue(doc.validite)], ['Envoyé le', doc.envoyeLe && O.dateLongue(doc.envoyeLe)], ['Relancé le', !signe && doc.relanceLe && O.dateLongue(doc.relanceLe)],
          ['Signé le', signe && doc.signeLe && O.dateLongue(doc.signeLe) + (doc.signature ? ', par ' + doc.signature.nom : '')], ['Refusé le', refuse && O.dateLongue(doc.refuseLe)],
          ['Avenant au devis', doc.avenantDe && html`<a href=${'#devis-' + doc.avenantDe.id}>${doc.avenantDe.numero}</a>`]]} />
        <${Liees} titre="Factures de ce devis" documents=${lies} donnees=${donnees} />
        <${Liees} titre="Avenants" documents=${avenants} donnees=${donnees} />
        <section><h2 style="margin-bottom:12px">Autres actions</h2><div class="boutons">
          <${E.BoutonPdf} doc=${doc} entreprise=${entreprise} genre="petit-b" />
          ${!signe && !refuse && petit('ok', 'Signé sur papier', () => setFenetre('accepte'), { id: 'devis-accepte' })}
          ${!signe && !refuse && petit('fermer', 'Refusé', refuser)}
          ${!signe && !refuse && petit('crayon', 'Modifier', modifier, { id: 'devis-modifier' })}
          ${petit('copier', 'Dupliquer', () => A.ouvrirNouveau(D.dupliquerDevis(doc, entreprise, A.clientActuel(doc))), { id: 'devis-dupliquer' })}
          ${signe && petit('ajouter', 'Avenant', () => A.ouvrirNouveau(D.avenant(doc, entreprise, A.clientActuel(doc))), { id: 'devis-avenant' })}
          ${petit('modele', 'Garder comme modèle', () => setFenetre('modele'), { id: 'devis-modele' })}
          ${signe && !suivi.liees.length && petit('retour', 'Annuler la signature', annuler)}
          ${!signe && !suivi.liees.length && petit('poubelle', 'Supprimer', supprimer, { danger: true })}
        </div></section>
      </div>
      <${Page} doc=${doc} entreprise=${entreprise} />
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
    // l'action la plus utile est en orange : rembourser, sinon envoyer ou relancer, sinon encaisser
    const envoyerDabord = !m.tropPercu && (retard || !doc.envoyeLe);
    const phrase = avoir ? '' : m.tropPercu ? O.euros(m.tropPercu) + ' à rembourser'
      : s.code === 'retenue' ? 'il reste ' + O.euros(m.reste) + ' de retenue de garantie à réclamer'
      : du ? (m.paye || m.avoirs || m.retenueBloquee ? 'reste ' + O.euros(m.reste) + ', ' : '') + (!doc.echeance || doc.echeance === doc.date ? 'à payer dès réception' : 'à payer avant le ' + O.dateFr(doc.echeance))
        : m.retenueBloquee ? 'réglée, sauf la retenue de garantie' : s.code === 'annulee' ? 'annulée par un avoir' : 'réglée';

    return html`<div class="page-in"><div class="fiche cote">
      <div class="fiche">
        <div class="fiche-tete">
          <div class="haut"><h2>${(doc.client && doc.client.nom) || 'Sans client'}</h2><${Statut} s=${s} /></div>
          <p class="somme montant">${avoir ? '\u2212' : ''}${O.euros(m.ttc)}</p>
          <p class="petit">${[phrase && phrase[0].toUpperCase() + phrase.slice(1), doc.objet].filter(Boolean).join('. ')}</p>
        </div>
        ${doc.exemple && html`<p class="note jaune">Exemple inventé : ce n\u2019est pas une vraie facture.</p>`}
        <div class="boutons egaux">
          ${enAttente && html`<button type="button" class=${'b' + (envoyerDabord ? '' : ' principal')} id="facture-payer" onClick=${() => setFenetre('payer')}><${Icone} nom="euro" />${m.tropPercu ? 'Rembourser' : 'Paiement reçu'}</button>`}
          <button type="button" class=${'b' + (envoyerDabord ? ' principal' : '')} id="facture-envoyer" onClick=${() => setFenetre('envoyer')}><${Icone} nom=${retard ? 'cloche' : 'envoyer'} />${retard ? 'Relancer' : 'Envoyer'}</button>
        </div>
        ${doc.retenue && m.retenue > 0 && (m.retenueBloquee > 0 || m.retenueExigible) && html`<div class="note"><strong>Retenue de garantie : ${O.euros(m.retenueBloquee || m.retenue)}</strong><br />${m.retenueExigible ? 'Libérée : tu peux la réclamer.' : doc.retenue.liberation ? 'À réclamer à partir du ' + O.dateFr(doc.retenue.liberation) + '.' : 'Note la date de réception des travaux pour savoir quand la réclamer.'}${!m.retenueExigible && html` <button type="button" class="lien" id="facture-reception" onClick=${() => setFenetre('reception')}>${doc.retenue.liberation ? 'Changer la date' : 'Noter la réception'}</button>`}</div>`}
        <${Infos} lignes=${[
          ['Date', O.dateLongue(doc.date)], ['Échéance', !avoir && O.dateLongue(doc.echeance)], ['Envoyée le', doc.envoyeLe && O.dateLongue(doc.envoyeLe)],
          ['Relances', (doc.relances || []).length > 0 && doc.relances.map(r => O.dateCourte(r.date)).join(', ')],
          ['Devis', doc.devis && html`<a href=${'#devis-' + doc.devis.id}>${doc.devis.numero || 'voir le devis'}</a>`],
          ['Facture d\u2019origine', doc.origine && html`<a href=${'#facture-' + doc.origine.id}>${doc.origine.numero}</a>`]]} />
        ${paiements.length > 0 && html`<section><h2 style="margin-bottom:10px">Paiements</h2><ul class="liste">${paiements.map(p => html`<li key=${p.id} style="display:grid;grid-template-columns:minmax(0,1fr) auto 44px;gap:10px;align-items:center;padding:6px 0"><span>${O.dateLongue(p.date)}<br /><span class="petit">${[p.montant < 0 && 'remboursement', p.mode, p.note].filter(Boolean).join(', ')}</span></span><strong class="montant">${O.euros(p.montant)}</strong><button type="button" class="rond" aria-label="Retirer ce paiement" onClick=${() => A.retirerPaiement(doc, p.id)}><${Icone} nom="poubelle" /></button></li>`)}</ul></section>`}
        <${Liees} titre="Avoirs" documents=${avoirs} donnees=${donnees} />
        <section><h2 style="margin-bottom:12px">Autres actions</h2><div class="boutons">
          <${E.BoutonPdf} doc=${doc} entreprise=${entreprise} genre="petit-b" />
          ${!avoir && s.code !== 'annulee' && D.resteAvoirable(doc, donnees.factures) > 0 && petit('avoir', 'Corriger par un avoir', () => setFenetre('avoir'), { id: 'facture-avoir' })}
          ${doc.type === 'facture' && !doc.devis && petit('copier', 'Dupliquer', () => A.ouvrirNouveau(D.dupliquerFacture(doc, entreprise, { client: donnees.clients.find(c => c.id === doc.clientId) || null })), { id: 'facture-dupliquer' })}
        </div>
        <p class="petit" style="margin-top:14px">${manques.length ? 'PDF simple. Pour y joindre les données Factur-X, il manque : ' + manques.join(', ') + '.' : 'Le PDF contient les données au format Factur-X.'}</p></section>
      </div>
      <${Page} doc=${doc} entreprise=${entreprise} />
    </div></div>
    ${fenetre === 'envoyer' && html`<${E.Envoyer} doc=${doc} entreprise=${entreprise} donnees=${donnees} fermer=${fermer} />`}
    ${fenetre === 'payer' && html`<${E.Paiement} facture=${doc} entreprise=${entreprise} solde=${m} fermer=${fermer} />`}
    ${fenetre === 'avoir' && html`<${E.FaireAvoir} facture=${doc} entreprise=${entreprise} donnees=${donnees} fermer=${fermer} />`}
    ${fenetre === 'reception' && html`<${E.Reception} facture=${doc} fermer=${fermer} />`}`;
  }

  Object.assign(E, { FicheDevis, FicheFacture });
})(typeof globalThis !== 'undefined' ? globalThis : this);
