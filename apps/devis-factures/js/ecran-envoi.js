/*
 * Fenêtres ouvertes depuis un devis ou une facture : envoyer, signer, facturer,
 * noter un paiement, faire un avoir, suivre la retenue de garantie.
 */
(function (racine) {
  'use strict';

  const { html, useState, useEffect, useLayoutEffect, useRef, useMemo } = racine.htmPreact;
  const { outils: O, calcul: C, documents: D, mentions: L, messages: M, ui, actions: A, ecrans: E } = racine.DF;
  const { Icone, Texte, Zone, Nombre, DateChamp, Liste, Choix, Bascule, Fenetre, Bouton, annoncer, enregistrerFichier, fabriquerPdf, preparerPdf, copierTexte } = ui;

  /** Fabrique le PDF et le propose ; dit ce qui manque pour la version Factur-X. */
  async function sortirPdf(doc, entreprise) {
    const p = await fabriquerPdf(doc, entreprise);
    const fait = await enregistrerFichier(p.nom, p.octets, 'application/pdf');
    if (fait && p.manques.length) annoncer('PDF simple, sans données Factur-X : il manque ' + p.manques.join(', ') + '.', { duree: 8000 });
    return fait;
  }

  const BoutonPdf = ({ doc, entreprise, genre = '', tuile, children }) => html`<${Bouton} id="doc-pdf" genre=${genre} tuile=${tuile} icone="telecharger" action=${() => sortirPdf(doc, entreprise)} patience="Je prépare le PDF…">${children || 'PDF'}<//>`;

  /* ---------- envoyer ---------- */

  function Envoyer({ doc, entreprise, donnees, suivi, fermer }) {
    const e = doc.emetteur || entreprise;
    const liste = useMemo(() => M.pour(doc, e, { factures: donnees.factures, suivi }), []);
    const [code, setCode] = useState(liste[0].code);
    const [ecrits, setEcrits] = useState({});
    useEffect(() => { preparerPdf().catch(() => {}); }, []);
    const message = liste.find(m => m.code === code);
    const v = { objet: message.objet, texte: message.texte, ...ecrits[code] };
    const poser = champs => setEcrits(t => ({ ...t, [code]: { ...t[code], ...champs } }));
    const client = doc.client || {};
    const marquer = () => {
      A.marquerEnvoye(doc, message);
      fermer();
      annoncer('Noté comme envoyé aujourd\u2019hui.');
    };
    return html`<${Fenetre} titre=${'Envoyer ' + (doc.type === 'devis' ? 'le devis' : doc.type === 'avoir' ? 'l\u2019avoir' : 'la facture')} fermer=${fermer}
      pied=${html`<button type="button" class="b" onClick=${fermer}>Fermer</button><button type="button" class="b principal" id="envoi-fait" onClick=${marquer}>C\u2019est envoyé</button>`}>
      <${BoutonPdf} doc=${doc} entreprise=${entreprise} genre="large contour">Enregistrer ou partager le PDF<//>
      ${liste.length > 1 && html`<${Liste} id="envoi-modele" nom="Message" valeur=${code} changer=${setCode} options=${liste.map(m => [m.code, m.nom])} />`}
      <${Texte} id="envoi-objet" nom="Objet du courriel" valeur=${v.objet} changer=${objet => poser({ objet })} autocomplete="off" />
      <${Zone} id="envoi-texte" nom="Texte" valeur=${v.texte} changer=${texte => poser({ texte })} />
      <div class="boutons egaux">
        <button type="button" class="b" onClick=${() => copierTexte(v.texte)}><${Icone} nom="copier" />Copier</button>
        <a class="b" href=${M.lienWhatsApp(client.telephone, v.texte)} target="_blank" rel="noopener">WhatsApp</a>
        <a class="b" href=${M.lienCourriel(client.email, v.objet, v.texte)}>Courriel</a>
      </div>
      <p class="petit">${[client.email && 'Courriel : ' + client.email, client.telephone && 'téléphone : ' + O.formatTelephone(client.telephone)].filter(Boolean).join(', ')}${client.email || client.telephone ? '. ' : ''}Le PDF ne se joint pas tout seul : ajoute-le à ton message.</p>
    <//>`;
  }

  /* ---------- signer à l'écran ---------- */

  /** Garde seulement la zone écrite, pour une signature bien cadrée. */
  function recadrer(traits) {
    const xs = traits.flatMap(t => t.filter((_, i) => i % 2 === 0));
    const ys = traits.flatMap(t => t.filter((_, i) => i % 2 === 1));
    const [x0, y0] = [Math.min(...xs) - 8, Math.min(...ys) - 8];
    return {
      largeur: Math.max(120, Math.round(Math.max(...xs) - x0 + 8)), hauteur: Math.max(50, Math.round(Math.max(...ys) - y0 + 8)),
      traits: traits.map(t => t.map((v, i) => Math.round((v - (i % 2 ? y0 : x0)) * 10) / 10))
    };
  }

  function ZoneSignature({ traits, version, changer }) {
    const ref = useRef(null);
    const enCours = useRef(null);
    const dessiner = () => {
      const c = ref.current;
      if (!c) return;
      const r = c.getBoundingClientRect();
      const k = racine.devicePixelRatio || 1;
      c.width = Math.round(r.width * k);
      c.height = Math.round(r.height * k);
      const x = c.getContext('2d');
      x.scale(k, k);
      x.lineWidth = 2.4;
      x.lineCap = x.lineJoin = 'round';
      x.strokeStyle = '#1b1a18';
      for (const t of enCours.current ? [...traits.current, enCours.current] : traits.current) {
        x.beginPath();
        x.moveTo(t[0], t[1]);
        if (t.length === 2) x.lineTo(t[0] + 0.1, t[1]);
        for (let i = 2; i < t.length; i += 2) x.lineTo(t[i], t[i + 1]);
        x.stroke();
      }
    };
    useEffect(() => {
      const o = new ResizeObserver(dessiner);
      o.observe(ref.current);
      return () => o.disconnect();
    }, []);
    useLayoutEffect(dessiner, [version]);
    const point = e => { const r = ref.current.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    return html`<canvas ref=${ref} class="tableau-noir" id="signature-zone" role="img" aria-label="Zone pour signer avec le doigt ou la souris"
      onPointerDown=${e => { e.preventDefault(); ref.current.setPointerCapture(e.pointerId); enCours.current = point(e); dessiner(); }}
      onPointerMove=${e => {
        if (!enCours.current) return;
        const t = enCours.current;
        for (const p of e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e]) {
          const [x, y] = point(p);
          if (Math.hypot(x - t[t.length - 2], y - t[t.length - 1]) >= 1.6) t.push(x, y);
        }
        dessiner();
      }}
      onPointerUp=${() => { if (enCours.current) { traits.current = [...traits.current, enCours.current]; enCours.current = null; changer(); } }}
      onPointerCancel=${() => { enCours.current = null; dessiner(); }}></canvas>`;
  }

  function Signer({ devis, calcul, fermer }) {
    const client = devis.client || {};
    const pro = L.estPro(client);
    const traits = useRef([]);
    const [version, setVersion] = useState(0);
    const [nom, setNom] = useState(pro ? client.contact || '' : client.nom || '');
    const [qualite, setQualite] = useState('');
    const [lieu, setLieu] = useState((devis.chantier && devis.chantier.ville) || client.ville || '');
    const [lu, setLu] = useState(false);
    const pret = version > 0 && traits.current.length > 0 && nom.trim() && lu;
    const signer = async () => {
      const n = new Date();
      const heure = String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0');
      await A.signerDevis(devis, { nom: nom.trim(), qualite: qualite.trim(), lieu: lieu.trim(), date: O.aujourdhui(), heure, ...recadrer(traits.current) });
      fermer();
      annoncer('Devis signé. Tu peux le facturer.');
    };
    return html`<${Fenetre} titre="Signature du client" fermer=${fermer} pied=${html`<button type="button" class="b" onClick=${() => { traits.current = []; setVersion(v => v + 1); }}>Effacer</button><${Bouton} id="signature-valider" genre="principal" disabled=${!pret} action=${signer}>Signer<//>`}>
      <p>Passe le téléphone au client. Devis ${devis.numero}, <strong class="montant">${O.euros(calcul.ttc)}</strong>${devis.modeTva === 'normale' ? ' TTC' : ''}.</p>
      <${ZoneSignature} traits=${traits} version=${version} changer=${() => setVersion(v => v + 1)} />
      <${Texte} id="signature-nom" nom="Nom du signataire" valeur=${nom} changer=${setNom} autocomplete="off" />
      <div class="deux">
        ${pro && html`<${Texte} id="signature-qualite" nom="Qualité" valeur=${qualite} changer=${setQualite} indice="Gérant" autocomplete="off" />`}
        <${Texte} id="signature-lieu" nom="Fait à" valeur=${lieu} changer=${setLieu} autocomplete="off" />
      </div>
      <${Bascule} id="signature-lu" valeur=${lu} changer=${setLu}>Bon pour accord : le client a lu le devis et l\u2019accepte<//>
      <p class="petit">C\u2019est une signature simple, tracée à l\u2019écran. Pour un gros chantier, demande plutôt un devis papier signé ou une signature électronique certifiée.</p>
    <//>`;
  }

  /** Le client a signé sur papier ou a répondu par écrit. */
  function SigneAilleurs({ devis, fermer }) {
    const [date, setDate] = useState(O.aujourdhui());
    return html`<${Fenetre} titre="Devis accepté" fermer=${fermer} pied=${html`<button type="button" class="b" onClick=${fermer}>Annuler</button><button type="button" class="b principal" id="accepte-oui" disabled=${!O.dateValide(date) || date > O.aujourdhui()} onClick=${() => { A.garder('devis', { ...devis, etat: 'signe', signeLe: date, signature: null, envoyeLe: devis.envoyeLe || date }); fermer(); annoncer('Devis noté comme signé.'); }}>C\u2019est signé</button>`}>
      <p>Garde bien l\u2019exemplaire signé, ou le message du client qui accepte.</p>
      <${DateChamp} id="accepte-date" nom="Signé le" valeur=${date} changer=${setDate} max=${O.aujourdhui()} />
    <//>`;
  }

  /* ---------- facturer un devis ---------- */

  function Facturer({ devis, entreprise, donnees, suivi, fermer }) {
    const a = devis.acompte || {};
    const [genre, setGenre] = useState(!suivi.commence && a.valeur > 0 ? 'acompte' : suivi.situations.length ? 'situation' : 'solde');
    const [type, setType] = useState(a.valeur > 0 ? a.type : 'pct');
    const [valeur, setValeur] = useState(a.valeur > 0 ? a.valeur : 30);
    const [avance, setAvance] = useState(null);
    const jour = O.aujourdhui();
    const ouvertureAcompte = devis.horsEtablissement && !L.estPro(devis.client) && devis.signeLe ? O.ajouterJours(devis.signeLe, 7) : '';
    const creer = () => {
      const source = { ...devis, ...A.clientActuel(devis) };
      const f = genre === 'acompte' ? D.factureAcompte(source, entreprise, { type, valeur }, { date: jour })
        : genre === 'situation' ? D.factureSituation(source, entreprise, donnees.factures, Object.fromEntries(devis.lignes.map(l => [l.id, Math.max(suivi.avancement[l.id] || 0, avance || 0)])), { date: jour })
          : D.factureSolde(source, entreprise, donnees.factures, { date: jour });
      fermer();
      A.ouvrirNouveau(f);
    };
    const choix = [
      !suivi.situations.length && ['acompte', suivi.acomptes.length ? 'Un autre acompte' : 'Un acompte', 'Avant de commencer'],
      ['situation', suivi.situations.length ? 'Situation n° ' + suivi.prochaineSituation : 'Une situation', 'Ce qui est fait à ce jour, en pourcentage'],
      ['solde', suivi.commence ? 'Le solde' : 'La totalité', suivi.commence ? 'Travaux finis, avec déduction de ce qui est déjà facturé' : 'Une seule facture pour tout le devis']
    ].filter(Boolean);
    const pasAcompte = genre === 'acompte' && !(valeur > 0);
    // montant exact annoncé avant de créer : la TVA arrondie peut décaler la somme demandée d'un centime
    const essai = genre === 'acompte' && !pasAcompte ? D.factureAcompte(devis, entreprise, { type, valeur }, { date: jour }) : null;
    const montantAcompte = essai ? C.resume(essai).ttc : 0;
    const trop = essai ? D.depassee(essai, devis, donnees.factures) : '';
    return html`<${Fenetre} titre="Facturer ce devis" fermer=${fermer} pied=${html`<button type="button" class="b" onClick=${fermer}>Annuler</button><button type="button" class="b principal" id="facturer-creer" disabled=${pasAcompte || !!trop} onClick=${creer}>Continuer</button>`}>
      ${suivi.brouillons.length > 0 && html`<p class="note jaune">Un brouillon de facture existe déjà pour ce devis. <a href=${'#facture-' + suivi.brouillons[0].id} onClick=${fermer}>Ouvrir le brouillon</a></p>`}
      <${Choix} id="facturer-genre" nom="Que veux-tu facturer ?" piles valeur=${genre} changer=${setGenre} options=${choix} />
      ${genre === 'acompte' && html`
        <${Choix} id="facturer-type" nom="Montant de l\u2019acompte" valeur=${type} changer=${t => { setType(t); setValeur(t === 'pct' ? 30 : null); }} options=${[['pct', 'En pourcentage'], ['montant', 'En euros']]} />
        <${Nombre} id="facturer-valeur" nom=${type === 'pct' ? 'Pourcentage du devis' : devis.modeTva === 'normale' ? 'Somme TTC' : 'Somme'} unite=${type === 'pct' ? '%' : '€'} max=${2} valeur=${valeur} changer=${v => setValeur(v === null ? null : Math.max(0, type === 'pct' ? Math.min(100, v) : v))} />
        ${trop ? html`<p class="note rouge" role="alert">${trop}</p>` : montantAcompte > 0 && html`<p class="petit" id="facturer-montant" role="status">Facture d\u2019acompte de ${O.euros(montantAcompte)}${devis.modeTva === 'normale' ? ' TTC' : ''}.</p>`}`}
      ${genre === 'situation' && html`<${Nombre} id="facturer-avance" nom="Avancement global du chantier" option unite="%" max=${2} valeur=${avance} changer=${v => setAvance(v === null ? null : Math.max(0, Math.min(100, v)))} aide="Tu pourras ajuster ligne par ligne juste après." />`}
      ${genre === 'acompte' && ouvertureAcompte > jour && html`<p class="note rouge">Devis signé chez le client le ${O.dateFr(devis.signeLe)} : tu ne peux rien encaisser avant le ${O.dateFr(ouvertureAcompte)}.</p>`}
      <div class="totaux"><div><span>Devis</span><span class="montant">${O.euros(suivi.totaux.ttc)}</span></div><div class="doux"><span>Déjà facturé</span><span class="montant">${O.euros(suivi.factureTtc)}</span></div><div class="net"><span>Reste</span><span class="montant">${O.euros(suivi.resteTtc)}</span></div></div>
    <//>`;
  }

  /* ---------- argent ---------- */

  function Paiement({ facture, entreprise, solde, fermer }) {
    const rembourser = solde.tropPercu > 0;
    const modes = [...new Set([...((entreprise.conditions || {}).modes || []), ...D.MODES_PAIEMENT])];
    const [montant, setMontant] = useState((rembourser ? solde.tropPercu : solde.reste || solde.total) / 100);
    const [date, setDate] = useState(O.aujourdhui());
    const [mode, setMode] = useState(modes[0]);
    const [note, setNote] = useState('');
    const cents = montant === null ? 0 : Math.round(montant * 100);
    const attendu = rembourser ? solde.tropPercu : solde.total;
    const noter = () => {
      A.ajouterPaiement(facture, { date, montant: rembourser ? -cents : cents, mode, note: note.trim() });
      fermer();
      annoncer(rembourser ? 'Remboursement noté.' : cents >= solde.reste ? 'Paiement noté. Facture réglée.' : 'Paiement noté.');
    };
    return html`<${Fenetre} titre=${rembourser ? 'Noter un remboursement' : 'Noter un paiement'} fermer=${fermer} pied=${html`<button type="button" class="b" onClick=${fermer}>Annuler</button><button type="button" class="b principal" id="paiement-noter" disabled=${cents <= 0 || !O.dateValide(date) || date > O.aujourdhui()} onClick=${noter}>${rembourser ? 'Noter le remboursement' : 'Noter le paiement'}</button>`}>
      <${Nombre} id="paiement-montant" nom=${rembourser ? 'Somme remboursée' : 'Somme reçue'} unite="€" max=${2} min=${2} valeur=${montant} changer=${setMontant} aide=${cents > attendu ? 'C\u2019est plus que les ' + O.euros(attendu) + ' attendus : la différence sera à rembourser.' : cents > 0 && cents < attendu ? 'Il restera ' + O.euros(attendu - cents) + '.' : ''} />
      <div class="deux">
        <${DateChamp} id="paiement-date" nom=${rembourser ? 'Remboursé le' : 'Reçu le'} valeur=${date} changer=${setDate} max=${O.aujourdhui()} />
        <${Liste} id="paiement-mode" nom="Moyen" valeur=${mode} changer=${setMode} options=${modes.map(m => [m, m])} />
      </div>
      <${Texte} id="paiement-note" nom="Note" option valeur=${note} changer=${setNote} indice="Numéro de chèque…" autocomplete="off" />
    <//>`;
  }

  /** Pourquoi cette facture ne peut pas encore être annulée, ou une chaîne vide. */
  function obstacleAvoir(facture, factures) {
    const vivantes = factures.filter(f => f.etat === 'emise' && f.type !== 'avoir' && f.id !== facture.id && !D.estAnnulee(f, factures));
    const deduite = vivantes.find(f => (f.deductions || []).some(d => d.id === facture.id));
    if (deduite) return 'Cet acompte est déjà déduit de la facture ' + deduite.numero + '. Fais d\u2019abord un avoir sur celle-ci.';
    const suivante = facture.avancement && vivantes.find(f => f.avancement && f.devis && facture.devis && f.devis.id === facture.devis.id && f.situation > facture.situation);
    if (suivante) return 'La situation ' + suivante.numero + ' s\u2019appuie sur celle-ci. Fais d\u2019abord un avoir sur la plus récente.';
    return '';
  }

  function FaireAvoir({ facture, entreprise, donnees, fermer }) {
    const [genre, setGenre] = useState('total');
    const reste = D.resteAvoirable(facture, donnees.factures);
    const obstacle = obstacleAvoir(facture, donnees.factures);
    const creer = () => {
      const o = { factures: donnees.factures };
      fermer();
      A.ouvrirNouveau(genre === 'total' ? D.avoirTotal(facture, entreprise, o) : D.avoirPartiel(facture, entreprise, o));
    };
    return html`<${Fenetre} titre="Faire un avoir" fermer=${fermer} pied=${html`<button type="button" class="b" onClick=${fermer}>Annuler</button><button type="button" class="b principal" id="avoir-creer" disabled=${!!obstacle && genre === 'total'} onClick=${creer}>Continuer</button>`}>
      <p>Une facture émise ne se modifie pas. L\u2019avoir l\u2019annule, en tout ou en partie, puis tu peux en refaire une.</p>
      <${Choix} id="avoir-genre" nom="Combien annuler ?" piles valeur=${genre} changer=${setGenre} options=${[['total', 'Toute la facture', O.euros(reste)], ['partiel', 'Une partie', 'Tu écris la raison et le montant']]} />
      ${obstacle && genre === 'total' && html`<p class="note rouge">${obstacle}</p>`}
    <//>`;
  }

  /** Date de réception des travaux : la retenue se libère un an plus tard. */
  function Reception({ facture, fermer }) {
    const r = facture.retenue;
    const [reception, setReception] = useState(r.reception || O.aujourdhui());
    const liberation = O.ajouterMois(reception, 12);
    return html`<${Fenetre} titre="Retenue de garantie" fermer=${fermer} pied=${html`<button type="button" class="b" onClick=${() => { A.garder('factures', { ...facture, retenue: { ...r, libereeLe: O.aujourdhui() } }); fermer(); annoncer('Retenue libérée : elle est à encaisser.'); }}>Déjà libérée</button><button type="button" class="b principal" id="reception-oui" disabled=${!O.dateValide(reception)} onClick=${() => { A.garder('factures', { ...facture, retenue: { ...r, reception, liberation, libereeLe: '' } }); fermer(); annoncer(liberation <= O.aujourdhui() ? 'Tu peux la réclamer dès maintenant.' : 'Je te rappellerai de la réclamer le ' + O.dateFr(liberation) + '.'); }}>Enregistrer</button>`}>
      <p>Le client doit te la rendre un an après la réception des travaux, sauf réserves non levées. S\u2019il a accepté une caution bancaire, elle est libérée tout de suite.</p>
      <${DateChamp} id="reception-date" nom="Réception des travaux" valeur=${reception} changer=${setReception} aide=${O.dateValide(reception) ? 'À réclamer à partir du ' + O.dateFr(liberation) + '.' : ''} />
    <//>`;
  }

  Object.assign(E, { Envoyer, Signer, SigneAilleurs, Facturer, Paiement, FaireAvoir, Reception, BoutonPdf, sortirPdf });
})(typeof globalThis !== 'undefined' ? globalThis : this);
