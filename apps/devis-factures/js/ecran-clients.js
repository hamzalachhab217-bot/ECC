/*
 * Clients : liste, fiche avec l'historique, formulaire.
 */
(function (racine) {
  'use strict';

  const { html, useState, useMemo } = racine.htmPreact;
  const { outils: O, documents: D, calcul: C, ui, actions: A } = racine.DF;
  const { Icone, Pion, Tuile, Texte, Zone, Choix, Fenetre, Bouton, Statut, Vide, annoncer, confirmer } = ui;

  const TYPES = [['particulier', 'Particulier'], ['pro', 'Entreprise'], ['public', 'Public']];

  /** Formulaire dans une fenêtre. client : fiche existante ou nouvelle. */
  function FormulaireClient({ client, nouveau, fermer, fait }) {
    const [c, setC] = useState(client);
    const [essai, setEssai] = useState(false);
    const poser = champs => setC(v => ({ ...v, ...champs }));
    const pro = c.type !== 'particulier';
    const siretFaux = pro && c.siret && !(O.siretValide(c.siret) || O.sirenValide(c.siret));
    const courrielFaux = c.email && !O.emailValide(c.email);
    const enregistrer = async () => {
      setEssai(true);
      if (!c.nom.trim()) { document.getElementById('client-nom').focus(); return; }
      const propre = { ...c, nom: c.nom.trim(), tvaIntra: pro ? c.tvaIntra || (O.sirenValide(O.siren(c.siret)) ? O.tvaDepuisSiren(c.siret) : '') : '', siret: pro ? c.siret : '' };
      A.enregistrerClient(propre);
      fait(propre);
    };
    return html`<${Fenetre} titre=${nouveau ? 'Nouveau client' : 'Modifier le client'} fermer=${fermer} pied=${html`<${Bouton} genre="principal" id="client-enregistrer" action=${enregistrer}>Enregistrer<//>`}>
      <${Choix} id="client-type" nom="Type de client" masquerNom valeur=${c.type} changer=${type => poser({ type })} options=${TYPES} />
      <${Texte} id="client-nom" nom=${pro ? 'Nom de l\u2019entreprise ou de l\u2019organisme' : 'Nom'} valeur=${c.nom} changer=${nom => poser({ nom })} indice=${pro ? '' : 'Mme Claire Fontaine'} faute=${essai && !c.nom.trim() && 'Écris au moins un nom.'} autocomplete="off" />
      ${pro && html`<${Texte} id="client-contact" nom="Personne à contacter" option valeur=${c.contact} changer=${contact => poser({ contact })} autocomplete="off" />`}
      <${Zone} id="client-adresse" nom="Adresse" une valeur=${c.adresse} changer=${adresse => poser({ adresse })} aide="Obligatoire sur une facture." />
      <div class="ville">
        <${Texte} id="client-cp" nom="Code postal" valeur=${c.codePostal} changer=${codePostal => poser({ codePostal })} inputmode="numeric" maxlength="10" autocomplete="off" />
        <${Texte} id="client-ville" nom="Ville" valeur=${c.ville} changer=${ville => poser({ ville })} autocomplete="off" />
      </div>
      <${Texte} id="client-tel" nom="Téléphone" option type="tel" valeur=${c.telephone} changer=${telephone => poser({ telephone })} autocomplete="off" />
      <${Texte} id="client-email" nom="Courriel" option type="email" valeur=${c.email} changer=${email => poser({ email })} faute=${courrielFaux && 'Cette adresse semble incomplète.'} autocomplete="off" autocapitalize="none" />
      ${pro && html`
        <${Texte} id="client-siret" nom="SIRET ou SIREN" valeur=${c.siret} changer=${siret => poser({ siret })} inputmode="numeric" faute=${siretFaux && 'Ce numéro ne semble pas valable : 9 ou 14 chiffres.'} aide="Mention obligatoire entre professionnels." autocomplete="off" />
        <${Texte} id="client-tva" nom="Numéro de TVA" option valeur=${c.tvaIntra} changer=${tvaIntra => poser({ tvaIntra })} indice=${O.tvaDepuisSiren(c.siret)} autocomplete="off" />
        <${Texte} id="client-ref" nom="Référence à rappeler" option valeur=${c.reference} changer=${reference => poser({ reference })} aide="Numéro de commande, code service…" autocomplete="off" />`}
      <${Zone} id="client-notes" nom="Notes pour toi" option valeur=${c.notes} changer=${notes => poser({ notes })} aide="Jamais imprimées." />
    <//>`;
  }

  function resumes(donnees) {
    const m = new Map(donnees.clients.map(c => [c.id, { facture: 0, reste: 0, nb: 0 }]));
    for (const d of donnees.devis) if (m.has(d.clientId)) m.get(d.clientId).nb += 1;
    for (const f of donnees.factures) {
      const r = m.get(f.clientId);
      if (!r) continue;
      r.nb += 1;
      if (f.etat !== 'emise') continue;
      r.facture += (f.type === 'avoir' ? -1 : 1) * C.resume(f).ttc;
      if (f.type !== 'avoir') r.reste += D.solde(f, donnees.factures).reste;
    }
    return m;
  }

  function ListeClients({ entreprise, donnees }) {
    const [q, setQ] = useState('');
    const [ouvre, setOuvre] = useState(false);
    const totaux = useMemo(() => resumes(donnees), [donnees]);
    const vus = donnees.clients.filter(c => O.contient([c.nom, c.contact, c.ville, c.email, c.telephone, c.siret], q));
    return html`<div class="page-in etroit">
      <div class="outils-liste">
        <div class="recherche"><${Icone} nom="chercher" /><input id="clients-recherche" type="search" aria-label="Chercher un client" placeholder="Chercher un client" value=${q} onInput=${e => setQ(e.target.value)} /></div>
        <button class="b vif flottant" type="button" id="client-nouveau" onClick=${() => setOuvre(true)}><${Icone} nom="ajouter" />Client</button>
      </div>
      ${vus.length ? html`<ul class="liste apres">${vus.map(c => {
        const t = totaux.get(c.id);
        return html`<li key=${c.id}><a class="rang orne" href=${'#client-' + c.id}><${Pion} nom=${c.nom} />
          <strong>${c.nom}</strong><span class="montant">${t.reste ? O.euros(t.reste) : ''}</span>
          <span class="sous">${[c.ville, t.nb ? O.pluriel(t.nb, 'document') : 'aucun document'].filter(Boolean).join(', ')}</span>${t.reste ? html`<span class="sous droite">à encaisser</span>` : ''}
        </a></li>`;
      })}</ul>`
        : q ? html`<${Vide}>Aucun client ne correspond à « ${q} ».<//>`
          : html`<${Vide} action=${html`<button class="b principal" type="button" onClick=${() => setOuvre(true)}>Ajouter un client</button>`}>Tes clients s\u2019ajoutent ici, ou tout seuls quand tu fais un devis.<//>`}
      ${ouvre && html`<${FormulaireClient} nouveau client=${D.nouveauClient(entreprise.id)} fermer=${() => setOuvre(false)} fait=${c => { setOuvre(false); A.aller('client-' + c.id); }} />`}
    </div>`;
  }

  const dateDe = d => d.date + (d.creeLe || '');

  /**
   * Une ligne de liste, la même partout. sansClient : titrée par son objet (fiche d'un client) ;
   * parType : titrée par sa nature (factures d'un même devis).
   */
  function RangDocument({ doc, donnees, sansClient, parType }) {
    const devis = doc.type === 'devis';
    const s = devis ? D.statutDevis(doc, D.suiviDevis(doc, donnees.factures)) : D.statutFacture(doc, donnees.factures);
    const icone = devis ? 'devis' : doc.type === 'avoir' ? 'avoir' : 'facture';
    const total = (doc.totaux || C.resume(doc)).ttc;
    const genre = devis || doc.type === 'facture' ? '' : D.TYPES[doc.type].replace('Facture d\u2019', '').replace('Facture de ', '');
    const nature = genre && genre[0].toUpperCase() + genre.slice(1);
    if (parType) {
      return html`<li><a class="rang orne" href=${'#' + A.routeDe(doc)}><${Pion} icone=${icone} />
        <strong>${doc.type === 'situation' ? 'Situation n° ' + doc.situation : doc.type === 'devis' ? doc.objet || 'Avenant' : D.TYPES[doc.type]}</strong>
        <span class="montant">${doc.type === 'avoir' ? '\u2212' : ''}${O.euros(total)}</span>
        <span class="sous">${[doc.numero || 'brouillon', O.dateCourte(doc.date)].join(', ')}</span><span class="droite"><${Statut} s=${s} /></span>
      </a></li>`;
    }
    // dans une liste rangée par mois, le jour suffit ; chez un client, la nature du document
    const pion = sansClient ? html`<${Pion} icone=${icone} />` : html`<${Pion} texte=${O.dateValide(doc.date) ? String(+doc.date.slice(8)) : ''} icone=${icone} />`;
    const quoi = [doc.numero, nature, sansClient ? O.dateCourte(doc.date) : doc.objet].filter(Boolean).join(', ');
    return html`<li><a class="rang orne" href=${'#' + A.routeDe(doc)}>${pion}
      <strong>${sansClient ? doc.objet || D.TYPES[doc.type] : (doc.client && doc.client.nom) || 'Client à choisir'}</strong>
      <span class="montant">${doc.type === 'avoir' ? '\u2212' : ''}${O.euros(total)}</span>
      <span class="sous">${quoi || D.TYPES[doc.type]}</span>
      <span class="droite"><${Statut} s=${s} /></span>
    </a></li>`;
  }

  function FicheClient({ id, entreprise, donnees }) {
    const [ouvre, setOuvre] = useState(false);
    const client = donnees.clients.find(c => c.id === id);
    if (!client) return html`<${Vide} action=${html`<a class="b" href="#clients">Voir les clients</a>`}>Ce client n\u2019existe plus.<//>`;
    const t = resumes(donnees).get(id);
    const documents = [...donnees.factures, ...donnees.devis].filter(d => d.clientId === id).sort((a, b) => (dateDe(a) < dateDe(b) ? 1 : -1));
    const supprimer = async () => {
      if (!await confirmer({ titre: 'Supprimer ce client ?', texte: documents.length ? 'Ses devis et factures restent enregistrés, avec son nom et son adresse.' : 'Sa fiche sera effacée.', oui: 'Supprimer' })) return;
      A.magasin.supprimer('clients', id).catch(() => {});
      A.aller('clients');
      annoncer('Client supprimé.', { action: () => A.garder('clients', client) });
    };
    const tel = O.telephoneInternational(client.telephone);
    const infos = [
      ['Contact', client.contact], ['Adresse', O.adresseLignes(client).join(', ')],
      ['Téléphone', client.telephone && (tel ? html`<a href=${'tel:+' + tel}>${O.formatTelephone(client.telephone)}</a>` : client.telephone)],
      ['Courriel', client.email && html`<a href=${'mailto:' + client.email}>${client.email}</a>`],
      ['SIRET', client.siret && O.formatSiret(client.siret)], ['TVA', client.tvaIntra && O.formatTva(client.tvaIntra)], ['Référence', client.reference], ['Notes', client.notes]
    ].filter(l => l[1]);
    return html`<div class="page-in etroit"><div class="fiche">
      <div class="fiche-tete">
        <div class="haut grande"><${Pion} nom=${client.nom} /><h2>${client.nom}</h2>
          <p class="petit">${t.facture ? O.euros(t.facture) + ' facturés' : 'Rien de facturé pour l\u2019instant'}${t.reste ? ', dont ' + O.euros(t.reste) + ' à encaisser' : ''}</p></div>
        <div class="boutons egaux">
          <button class="b principal" type="button" onClick=${() => A.ouvrirNouveau(D.nouveauDevis(entreprise, { client }))}><${Icone} nom="ajouter" />Devis</button>
          <button class="b" type="button" onClick=${() => A.ouvrirNouveau(D.nouvelleFacture(entreprise, { client }))}><${Icone} nom="ajouter" />Facture</button>
        </div>
        <div class="actions">
          ${tel && html`<a class="tuile" href=${'tel:+' + tel}><${Icone} nom="telephone" />Appeler</a>`}
          ${O.emailValide(client.email) && html`<a class="tuile" href=${'mailto:' + client.email}><${Icone} nom="courriel" />Écrire</a>`}
          <${Tuile} icone="crayon" id="client-modifier" clic=${() => setOuvre(true)}>Modifier<//>
        </div>
      </div>
      ${infos.length > 0 && html`<dl class="infos">${infos.map(([k, v]) => html`<div key=${k}><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>`}
      <section><h2>Devis et factures</h2>
        ${documents.length ? html`<ul class="liste">${documents.map(d => html`<${RangDocument} key=${d.id} doc=${d} donnees=${donnees} sansClient />`)}</ul>` : html`<p class="carte">Aucun document pour ce client.</p>`}
      </section>
      <div><button type="button" class="b nu danger" id="client-supprimer" onClick=${supprimer}><${Icone} nom="poubelle" />Supprimer ce client</button></div>
      ${ouvre && html`<${FormulaireClient} client=${client} fermer=${() => setOuvre(false)} fait=${() => { setOuvre(false); annoncer('Client enregistré.'); }} />`}
    </div></div>`;
  }

  (racine.DF.ecrans = racine.DF.ecrans || {});
  Object.assign(racine.DF.ecrans, { FormulaireClient, ListeClients, FicheClient, RangDocument });
})(typeof globalThis !== 'undefined' ? globalThis : this);
