/*
 * Enregistrement des données.
 *
 * Dans Claude, tout va dans la base de l'artefact : les mêmes données sur le téléphone
 * et l'ordinateur. Hors de Claude (fichier ouvert dans un navigateur), tout reste dans ce
 * navigateur, et l'application le dit. Le reste du code ne voit que la classe Magasin.
 */
(function (racine) {
  'use strict';

  const O = racine.DF.outils;
  const N = racine.DF.numerotation;
  const COLLECTIONS = racine.DF.exports.COLLECTIONS;
  const LIMITE = 250 * 1024;

  const copie = x => JSON.parse(JSON.stringify(x));
  const attendre = ms => new Promise(r => setTimeout(r, ms));

  /** Erreur dont le texte peut être montré tel quel. */
  class Souci extends Error {
    constructor(message, code) { super(message); this.name = 'Souci'; this.code = code || ''; }
  }

  function traduire(e) {
    if (e instanceof Souci) return e;
    const code = (e && e.code) || '';
    const textes = {
      quota_exceeded: 'La mémoire de l\u2019application est pleine. Fais une sauvegarde, puis supprime d\u2019anciens brouillons.',
      resource_exhausted: 'Trop d\u2019actions d\u2019un coup. Attends quelques secondes et réessaie.',
      revoked: 'L\u2019accès aux données a été coupé. Recharge la page.',
      not_granted: 'Cette fenêtre n\u2019a pas accès aux données. Ouvre l\u2019application depuis Claude.',
      invalid_argument: 'Tu n\u2019as pas le droit de modifier ces données, ou le document est trop lourd.'
    };
    return new Souci(textes[code] || 'L\u2019enregistrement n\u2019a pas marché. Vérifie ta connexion et réessaie.', code);
  }

  /* ---------- base de l'artefact ---------- */

  class DansClaude {
    constructor(db) { this.db = db; this.nom = 'claude'; this.moi = 'page-' + O.id(); this.file = Promise.resolve(); }

    ecouter(collection, surDonnees, surErreur) {
      return this.db.collection(collection).onSnapshot(
        s => surDonnees(s.docs.map(d => ({ ...d.data(), id: d.id })), !s.metadata.fromCache),
        surErreur
      );
    }

    async reessayer(action) {
      for (let essai = 0; ; essai++) {
        try { return await action(); } catch (e) {
          const passager = e && (e.code === 'unavailable' || e.code === 'resource_exhausted');
          if (!passager || essai >= 2) throw e;
          await attendre((e.code === 'unavailable' ? 500 : 1800) * (essai + 1) + Math.random() * 500);
        }
      }
    }

    async lister(collection) {
      const s = await this.reessayer(() => this.db.collection(collection).get());
      return s.docs.map(d => ({ ...d.data(), id: d.id }));
    }

    async lire(collection, id) {
      const s = await this.reessayer(() => this.db.doc(collection + '/' + id).get());
      return s.exists ? { ...s.data(), id } : null;
    }

    ecrire(collection, doc) { return this.reessayer(() => this.db.doc(collection + '/' + doc.id).set(doc)); }
    supprimer(collection, id) { return this.reessayer(() => this.db.doc(collection + '/' + id).delete()); }

    /**
     * Un seul appareil à la fois : sans cela, deux factures pourraient prendre le même numéro.
     * action reçoit une fonction à appeler juste avant d'écrire : elle prolonge le tour, ou
     * arrête tout si un autre appareil l'a pris entre-temps.
     */
    verrou(id, action) {
      // le tour est donné à la page entière : dans la page, les demandes passent l'une après l'autre
      const r = this.file.then(() => this.prendreTour(id, action));
      this.file = r.catch(() => {});
      return r;
    }

    async prendreTour(id, action) {
      const ref = this.db.doc('compteurs/' + id);
      const prendre = async () => (await this.reessayer(() => ref.acquire({ holder: this.moi, ttlMs: 12000 }))).acquired;
      const occupe = () => new Souci('Un autre appareil est en train de donner un numéro. Réessaie dans un instant.');
      for (let essai = 0; essai < 16; essai++) {
        if (await prendre()) return action(async () => { if (!(await prendre())) throw occupe(); });
        await attendre(900 + Math.random() * 600);
      }
      throw occupe();
    }
  }

  /* ---------- ce navigateur seulement ---------- */

  const PREFIXE = 'devis-factures/';

  class DansNavigateur {
    constructor() {
      this.nom = 'navigateur';
      this.ecoutes = new Map();
      this.memoire = new Map();
      this.durable = true;
      this.file = Promise.resolve();
      try {
        localStorage.setItem(PREFIXE + 'essai', '1');
        localStorage.removeItem(PREFIXE + 'essai');
        addEventListener('storage', e => {
          const m = e.key && e.key.startsWith(PREFIXE) && e.key.slice(PREFIXE.length).split('/')[0];
          if (m) this.prevenir(m);
        });
      } catch { this.durable = false; }
    }

    tout(collection) {
      const debut = PREFIXE + collection + '/';
      if (!this.durable) return [...this.memoire].filter(([k]) => k.startsWith(debut)).map(([, v]) => JSON.parse(v));
      const r = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k.startsWith(debut)) { try { r.push(JSON.parse(localStorage.getItem(k))); } catch { /* entrée illisible : ignorée */ } }
      }
      return r.sort((a, b) => (a.id < b.id ? -1 : 1));
    }

    prevenir(collection) { for (const f of this.ecoutes.get(collection) || []) f(this.tout(collection), true); }

    ecouter(collection, surDonnees) {
      if (!this.ecoutes.has(collection)) this.ecoutes.set(collection, new Set());
      this.ecoutes.get(collection).add(surDonnees);
      queueMicrotask(() => surDonnees(this.tout(collection), true));
      return () => this.ecoutes.get(collection).delete(surDonnees);
    }

    async lister(collection) { return this.tout(collection); }

    async lire(collection, id) {
      const k = PREFIXE + collection + '/' + id;
      const v = this.durable ? localStorage.getItem(k) : this.memoire.get(k);
      return v ? JSON.parse(v) : null;
    }

    async ecrire(collection, doc) {
      const k = PREFIXE + collection + '/' + doc.id;
      const v = JSON.stringify(doc);
      if (this.durable) {
        try { localStorage.setItem(k, v); } catch { throw new Souci('La mémoire de ce navigateur est pleine. Fais une sauvegarde, puis supprime d\u2019anciens documents.'); }
      } else this.memoire.set(k, v);
      this.prevenir(collection);
    }

    async supprimer(collection, id) {
      const k = PREFIXE + collection + '/' + id;
      if (this.durable) localStorage.removeItem(k); else this.memoire.delete(k);
      this.prevenir(collection);
    }

    verrou(id, action) {
      const seul = () => action(async () => {});
      if (racine.navigator && navigator.locks) return navigator.locks.request(PREFIXE + id, seul);
      const r = this.file.then(seul);
      this.file = r.catch(() => {});
      return r;
    }
  }

  /* ---------- magasin : les données en mémoire, à jour ---------- */

  /** Réunit deux compteurs en gardant, pour chaque suite, le plus grand rang. */
  function plusHaut(a, b) {
    const r = { ...a };
    for (const [serie, rang] of Object.entries(b || {})) r[serie] = Math.max(Number(r[serie]) || 0, Number(rang) || 0);
    return r;
  }

  class Magasin {
    constructor() {
      this.donnees = Object.fromEntries(COLLECTIONS.map(c => [c, []]));
      this.pret = false;
      this.lent = false;
      this.erreur = '';
      this.support = null;
      this.abonnes = new Set();
      this.recues = new Set();
      this.files = new Map();
      this.attentes = new Map();
      this.echecs = new Map();
      this.enCours = 0;
      this.sansBase = false;
      this.invite = false;
      this.sansAttendre = false;
      this.incertaines = new Set();
    }

    abonner(f) { this.abonnes.add(f); return () => this.abonnes.delete(f); }
    prevenir() { for (const f of this.abonnes) f(); }

    async demarrer() {
      const dansClaude = !!(racine.claude && racine.claude.use);
      let db = null;
      this.minuterie = setTimeout(() => { this.lent = true; this.prevenir(); }, 10000);
      try { db = dansClaude ? await racine.claude.use('db') : null; } catch { db = null; }
      if (dansClaude && !db) {
        // ne jamais faire croire que tout est vide : la personne choisit de continuer sans sa base
        clearTimeout(this.minuterie);
        this.sansBase = true;
        this.prevenir();
        return;
      }
      if (db) this.verifierDroit();
      this.brancher(db ? new DansClaude(db) : new DansNavigateur());
    }

    /** Une personne invitée en simple lecture ne voit pas les factures : autant le lui dire. */
    async verifierDroit() {
      try {
        const u = await racine.claude.use('user');
        if (u && (await u.canEdit()) === false) { this.invite = true; this.prevenir(); }
      } catch { /* sans réponse, on laisse faire : la base refusera d'elle-même */ }
    }

    continuerSansBase() { this.sansBase = false; this.brancher(new DansNavigateur()); }

    /** Vrai si une copie de la dernière visite est là, alors que la base n'a pas encore tout confirmé. */
    get copieGardee() { return this.donnees.entreprises.length > 0 && this.recues.size < COLLECTIONS.length; }

    /** Connexion trop lente : on travaille avec la copie, l'écran le signale. */
    ouvrirSansAttendre() { this.sansAttendre = true; this.pret = true; this.prevenir(); }

    brancher(support) {
      this.support = support;
      for (const c of COLLECTIONS) {
        this.support.ecouter(c, (liste, sur) => {
          // un cache vide ne prouve pas que rien n'est enregistré : on attend la réponse sûre
          if (!sur && !liste.length && !this.recues.has(c)) return;
          this.donnees = { ...this.donnees, [c]: this.fusionner(c, liste) };
          if (sur) { this.recues.add(c); this.incertaines.delete(c); } else this.incertaines.add(c);
          if (this.recues.size === COLLECTIONS.length && !this.pret) { this.pret = true; this.lent = false; clearTimeout(this.minuterie); }
          this.prevenir();
        }, e => {
          clearTimeout(this.minuterie);
          this.erreur = traduire(e).message;
          this.prevenir();
        });
      }
    }

    /** Garde la version locale d'un document tant que son enregistrement n'est pas fini. */
    fusionner(collection, liste) {
      const r = liste.slice();
      const locales = new Map(this.echecs);
      for (const [cle, f] of this.files) locales.set(cle, f.aSuivre ? f.suivant : f.actuel);
      for (const [cle, a] of this.attentes) locales.set(cle, a.doc);
      for (const [cle, doc] of locales) {
        const [c, id] = cle.split('/');
        if (c !== collection) continue;
        const i = r.findIndex(d => d.id === id);
        // numéroté entre-temps sur un autre appareil : une saisie restée ici ne le remplace pas
        if (i >= 0 && r[i].numero && doc && !doc.numero) { this.oublier(cle); continue; }
        if (doc === null) { if (i >= 0) r.splice(i, 1); } else if (i >= 0) r[i] = doc; else r.push(doc);
      }
      return r;
    }

    /** Abandonne ce qui n'était pas encore parti pour un document. */
    oublier(cle) {
      const a = this.attentes.get(cle);
      if (a) clearTimeout(a.minuterie);
      this.attentes.delete(cle);
      this.echecs.delete(cle);
    }

    trouver(collection, id) { return this.donnees[collection].find(d => d.id === id) || null; }

    appliquer(collection, id, doc) {
      const liste = this.donnees[collection].filter(d => d.id !== id);
      if (doc) liste.push(doc);
      this.donnees = { ...this.donnees, [collection]: liste };
      this.prevenir();
    }

    /** Une écriture à la fois par document ; si plusieurs arrivent, seule la dernière part. */
    ecrire(collection, doc) {
      const propre = copie({ ...doc, majLe: new Date().toISOString() });
      if (JSON.stringify(propre).length > LIMITE) return Promise.reject(new Souci('Ce document est trop lourd. Enlève des lignes ou réduis le logo.'));
      return this.empiler(collection, propre.id, propre);
    }

    supprimer(collection, id) { return this.empiler(collection, id, null); }

    /** Pendant la frappe : visible tout de suite, enregistré quand la main s'arrête. */
    differer(collection, doc) {
      const cle = collection + '/' + doc.id;
      const a = this.attentes.get(cle);
      if (a) clearTimeout(a.minuterie);
      this.attentes.set(cle, { doc, minuterie: setTimeout(() => this.partir(cle), 800) });
      this.appliquer(collection, doc.id, doc);
    }

    partir(cle) {
      const a = this.attentes.get(cle);
      if (!a) return Promise.resolve();
      clearTimeout(a.minuterie);
      this.attentes.delete(cle);
      return this.ecrire(cle.split('/')[0], a.doc).catch(() => {
        // refusé avant même de partir (trop lourd) : la saisie reste, et l'écran le signale
        if (!this.echecs.has(cle)) { this.echecs.set(cle, a.doc); this.prevenir(); }
      });
    }

    /** Fait partir tout de suite ce qui attendait. */
    vider() { return Promise.all([...this.attentes.keys()].map(cle => this.partir(cle))); }

    /** Refait les enregistrements qui n'ont pas abouti. */
    recommencer() {
      return Promise.all([...this.echecs].map(([cle, doc]) => {
        const [c, id] = cle.split('/');
        return this.empiler(c, id, doc, true).catch(() => {});
      }));
    }

    get occupe() { return this.enCours > 0 || this.attentes.size > 0; }

    /**
     * Après une coupure, un brouillon resté ici a pu recevoir son numéro sur un autre appareil :
     * on regarde avant d'écrire par-dessus. Rend le document déjà numéroté, ou null.
     */
    async numeroteAilleurs(collection, doc, apresEchec) {
      if (doc.numero || !['devis', 'factures'].includes(collection) || !(apresEchec || this.incertaines.has(collection))) return null;
      const la = await this.support.lire(collection, doc.id);
      return la && la.numero ? la : null;
    }

    empiler(collection, id, doc, apresEchec) {
      const cle = collection + '/' + id;
      this.oublier(cle);
      this.appliquer(collection, id, doc);
      let f = this.files.get(cle);
      if (f) { f.suivant = doc; f.aSuivre = true; return f.promesse; }
      f = { actuel: doc, suivant: undefined, aSuivre: false };
      this.files.set(cle, f);
      f.promesse = (async () => {
        this.enCours += 1;
        this.prevenir();
        try {
          for (;;) {
            const ailleurs = f.actuel && await this.numeroteAilleurs(collection, f.actuel, apresEchec);
            if (ailleurs) { this.appliquer(collection, id, ailleurs); break; }
            if (f.actuel === null) await this.support.supprimer(collection, id);
            else await this.support.ecrire(collection, f.actuel);
            if (!f.aSuivre) break;
            f.actuel = f.suivant; f.suivant = undefined; f.aSuivre = false;
          }
        } catch (e) {
          // rien n'est perdu : la version de l'écran reste, et on propose de recommencer
          this.echecs.set(cle, f.aSuivre ? f.suivant : f.actuel);
          throw traduire(e);
        } finally {
          this.files.delete(cle);
          this.enCours -= 1;
          this.prevenir();
        }
      })();
      return f.promesse;
    }

    /** Fait partir tout de suite la dernière version d'un document. Échoue si elle n'arrive pas. */
    async finir(collection, id) {
      const cle = collection + '/' + id;
      if (this.attentes.has(cle)) await this.ecrire(collection, this.attentes.get(cle).doc);
      else if (this.files.has(cle)) await this.files.get(cle).promesse;
      else if (this.echecs.has(cle)) await this.empiler(collection, id, this.echecs.get(cle), true);
    }

    /**
     * Donne son numéro définitif à un document et l'enregistre.
     * verifier(dateMin, documents) peut refuser au dernier moment en levant une erreur : il reçoit
     * les documents de l'entreprise relus à l'instant, pas ceux de l'écran.
     */
    async numeroter(collection, doc, entreprise, options) {
      const { verifier } = options || {};
      try {
        // la saisie part d'abord : si la connexion manque, elle reste ici et aucun numéro n'est pris
        await this.finir(collection, doc.id);
        return await this.support.verrou(entreprise.id, async confirmer => {
          const deja = await this.support.lire(collection, doc.id);
          if (deja && deja.numero) return deja;
          const genre = N.genreDe(doc);
          const annee = doc.date.slice(0, 4);
          // tous genres confondus : deux suites réglées sur la même lettre n'en font qu'une
          const freres = (await this.support.lister(collection)).filter(d => d.entrepriseId === entreprise.id);
          if (verifier) verifier(N.dateMinimale(entreprise, genre, annee, freres), freres);
          const compteur = (await this.support.lire('compteurs', entreprise.id)) || {};
          const series = compteur.series || {};
          const serie = N.prefixe(entreprise, genre) + '-' + annee;
          const { numero, rang } = N.prochain(entreprise, genre, annee, freres.map(d => d.numero), series[serie]);
          const fini = copie({ ...doc, numero, majLe: new Date().toISOString() });
          await confirmer();
          // le document d'abord : si la suite échoue, aucun numéro ne se perd
          await this.support.ecrire(collection, fini);
          this.appliquer(collection, fini.id, fini);
          await this.support.ecrire('compteurs', { id: entreprise.id, series: { ...series, [serie]: rang } }).catch(() => {});
          return fini;
        });
      } catch (e) { throw traduire(e); }
    }

    /**
     * Remet une sauvegarde : ajoute et remplace, ne supprime jamais ce qui existe déjà.
     * Une facture émise reste telle quelle, un numéro donné reste donné, un compteur ne recule pas.
     */
    async restaurer(donnees, surAvance) {
      const total = COLLECTIONS.reduce((s, c) => s + donnees[c].length, 0);
      let n = 0;
      for (const c of COLLECTIONS) {
        if (!donnees[c].length) continue;
        try {
          const presents = new Map((await this.support.lister(c)).map(d => [d.id, d]));
          for (const d of donnees[c]) {
            const la = presents.get(d.id);
            const intouchable = la && la.numero && (c === 'factures' || !d.numero);
            if (!intouchable) await this.support.ecrire(c, copie(c === 'compteurs' && la ? { ...d, series: plusHaut(la.series, d.series) } : d));
            n += 1;
            if (surAvance) surAvance(n, total);
          }
        } catch (e) { throw traduire(e); }
      }
      return n;
    }
  }

  /* ---------- petites préférences de cette fenêtre ---------- */

  const preferences = {
    lire(cle) { try { return localStorage.getItem('devis-factures-pref/' + cle); } catch { return null; } },
    ecrire(cle, valeur) { try { localStorage.setItem('devis-factures-pref/' + cle, valeur); } catch { /* sans gravité */ } }
  };

  (racine.DF = racine.DF || {}).stockage = { Magasin, DansClaude, DansNavigateur, Souci, traduire, preferences };
})(typeof globalThis !== 'undefined' ? globalThis : this);
