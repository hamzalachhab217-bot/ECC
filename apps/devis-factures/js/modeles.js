/*
 * Modèles de départ, par métier. Aucun prix n'est proposé : chacun met les siens.
 * Une ligne : [désignation, unité, description]. Un texte seul ouvre une partie.
 */
(function (racine) {
  'use strict';

  const noeud = typeof module !== 'undefined' && module.exports;
  const D = noeud ? require('./documents.js') : racine.DF.documents;

  const EXCLUSIONS = 'Support sain, accessible et sans amiante. Accès, électricité et point d\u2019eau fournis par le client. '
    + 'Tout travail en plus est chiffré et signé avant exécution.';

  const MODELES = [
    {
      id: 'etancheite', nom: 'Étanchéité de toiture-terrasse', objet: 'Fourniture et pose de l\u2019étanchéité de la toiture-terrasse', travaux: true, tva: 10,
      exclusions: 'Support conforme et sain, accessible, sans amiante. Accès, énergie et point d\u2019eau fournis par le client. Non compris : maçonnerie, charpente, électricité et reprise d\u2019un support dégradé. Travaux par temps sec, sous réserve de la météo. Tout travail en plus est chiffré et signé par avenant avant exécution.',
      lignes: [
        'Fourniture',
        ['Pare-vapeur', 'm²'], ['Isolant', 'm²', 'Nature et épaisseur à préciser'], ['Revêtement d\u2019étanchéité', 'm²', 'Marque et référence à préciser'],
        ['Relevés, équerres et bandes de renfort', 'ml'], ['Accessoires', 'ens.', 'Platines, entrées d\u2019eau, trop-pleins, colles, primaire'],
        'Pose',
        ['Préparation du support', 'm²', 'Nettoyage, dépose de l\u2019existant si prévue'], ['Pose du pare-vapeur et de l\u2019isolant', 'm²'], ['Pose du revêtement d\u2019étanchéité', 'm²'],
        ['Traitement des relevés et points singuliers', 'ml'], ['Mise en œuvre de la protection', 'm²'],
        'Prestations annexes',
        ['Installation de chantier, levage et protections collectives', 'forfait'], ['Évacuation et traitement des déchets', 'forfait'],
        ['Dossier des ouvrages exécutés et notice d\u2019entretien', 'forfait'], ['Essai d\u2019étanchéité', 'forfait']
      ]
    },
    {
      id: 'salle-de-bain', nom: 'Rénovation de salle de bain', objet: 'Rénovation complète de la salle de bain', travaux: true, tva: 10, exclusions: EXCLUSIONS,
      lignes: [
        'Dépose et préparation',
        ['Dépose des sanitaires et du carrelage', 'forfait'], ['Protection et évacuation des gravats', 'forfait'], ['Reprise des supports', 'm²'],
        'Plomberie',
        ['Adaptation des arrivées et évacuations', 'forfait'], ['Receveur ou baignoire, fourniture et pose', 'u'], ['Paroi de douche', 'u'], ['Meuble vasque et robinetterie', 'u'], ['WC suspendu avec bâti-support', 'u'],
        'Électricité',
        ['Mise aux normes des volumes', 'forfait'], ['Points lumineux et prises', 'u'], ['Sèche-serviettes', 'u'],
        'Finitions',
        ['Étanchéité sous carrelage', 'm²'], ['Carrelage au sol', 'm²'], ['Faïence murale', 'm²'], ['Peinture plafond et murs', 'm²']
      ]
    },
    {
      id: 'peinture', nom: 'Peinture intérieure', objet: 'Travaux de peinture intérieure', travaux: true, tva: 10, exclusions: EXCLUSIONS,
      lignes: [
        'Préparation',
        ['Protection des sols et des meubles', 'forfait'], ['Lessivage, rebouchage et ponçage', 'm²'], ['Pose de toile ou d\u2019enduit de lissage', 'm²'],
        'Peinture',
        ['Plafonds, deux couches', 'm²'], ['Murs, sous-couche et deux couches', 'm²'], ['Portes et huisseries', 'u'], ['Plinthes', 'ml'],
        'Fin de chantier', ['Nettoyage et évacuation des déchets', 'forfait']
      ]
    },
    {
      id: 'electricite', nom: 'Électricité', objet: 'Rénovation de l\u2019installation électrique', travaux: true, tva: 10, exclusions: EXCLUSIONS,
      lignes: [
        'Tableau et sécurité',
        ['Dépose de l\u2019ancienne installation', 'forfait'], ['Tableau électrique équipé et repéré', 'u'], ['Mise à la terre et liaison équipotentielle', 'forfait'],
        'Appareillage',
        ['Prise de courant 16 A', 'u'], ['Circuit spécialisé', 'u', 'Four, plaque, lave-linge…'], ['Point lumineux avec interrupteur', 'u'], ['Prise réseau RJ45', 'u'],
        'Fin de chantier', ['Essais et attestation de conformité', 'forfait'], ['Évacuation des déchets', 'forfait']
      ]
    },
    {
      id: 'plomberie', nom: 'Plomberie et chauffage', objet: 'Travaux de plomberie', travaux: true, tva: 10, exclusions: EXCLUSIONS,
      lignes: [['Déplacement et diagnostic', 'forfait'], ['Main-d\u2019œuvre', 'h'], ['Remplacement du chauffe-eau', 'u', 'Capacité et marque à préciser'], ['Alimentation en multicouche ou cuivre', 'ml'], ['Robinetterie, fourniture et pose', 'u'], ['Mise en service et essais', 'forfait'], ['Évacuation de l\u2019ancien matériel', 'forfait']]
    },
    {
      id: 'maconnerie', nom: 'Maçonnerie', objet: 'Travaux de maçonnerie', travaux: true, tva: 10, exclusions: EXCLUSIONS,
      lignes: [
        'Préparation', ['Installation de chantier et protections', 'forfait'], ['Démolition et évacuation des gravats', 'm³'], ['Terrassement', 'm³'],
        'Gros œuvre', ['Fondations en béton armé', 'm³'], ['Mur en parpaings ou briques', 'm²'], ['Dalle en béton armé', 'm²'], ['Ouverture dans un mur porteur, linteau compris', 'u'],
        'Finitions', ['Enduit de façade', 'm²'], ['Nettoyage de fin de chantier', 'forfait']
      ]
    },
    {
      id: 'depannage', nom: 'Dépannage', objet: 'Intervention de dépannage', travaux: true, tva: 10, exclusions: '',
      lignes: [['Déplacement', 'forfait'], ['Main-d\u2019œuvre', 'h'], ['Pièces et fournitures', 'ens.']]
    },
    {
      id: 'service', nom: 'Prestation de service', objet: '', travaux: false, tva: 20, exclusions: '',
      lignes: [['Prestation', 'forfait', 'Décris ici ce qui est compris'], ['Heure supplémentaire', 'h'], ['Frais de déplacement', 'km']]
    }
  ];

  /** Transforme un modèle de départ en champs de devis. */
  function appliquer(modele, entreprise) {
    const tva = entreprise.regimeTva === 'franchise' ? 0 : modele.tva;
    return {
      objet: modele.objet, travaux: modele.travaux,
      lignes: modele.lignes.map(l => (typeof l === 'string' ? D.nouveauTitre(l) : D.nouvelleLigne({ designation: l[0], unite: l[1], description: l[2] || '', tva }))),
      exclusions: modele.exclusions
    };
  }

  const modeles = { MODELES, appliquer };

  if (noeud) module.exports = modeles;
  else (racine.DF = racine.DF || {}).modeles = modeles;
})(typeof globalThis !== 'undefined' ? globalThis : this);
