export type ProductId =
  | "fromage"
  | "miel"
  | "charcuterie"
  | "olives"
  | "paella"
  | "oeufs"
  | "legumes"
  | "choucroute"
  | "bijoux"
  | "vetements";

export interface Product {
  id: ProductId;
  name: string;
  /** Libellé dans la liste de courses */
  item: string;
  text: string;
  /** Couleur de lambrequin de l'étal */
  accent: number;
}

/** Dans l'ordre de la visite : gauche, droite, droite, gauche… */
export const PRODUCTS: Product[] = [
  {
    id: "fromage",
    name: "Le fromage",
    item: "Du fromage",
    text: "De quoi composer un plateau de réveillon, et garder un morceau pour le lendemain.",
    accent: 0xe2a32b,
  },
  {
    id: "miel",
    name: "Le miel",
    item: "Un pot de miel",
    text: "À glisser dans une infusion, un pain d’épices ou sous le sapin. Un cadeau qui ne se démode pas.",
    accent: 0xd97a1e,
  },
  {
    id: "charcuterie",
    name: "La charcuterie",
    item: "Un fuet",
    text: "Le fuet, saucisson sec et fin, est un classique des tables catalanes. Il se tranche en biais, à l’apéritif.",
    accent: 0xb8323c,
  },
  {
    id: "olives",
    name: "Les olives",
    item: "Des olives",
    text: "Vertes, noires ou violettes. Prenez-en un peu plus que prévu : elles arrivent rarement entières à la maison.",
    accent: 0x6d8b2f,
  },
  {
    id: "paella",
    name: "La paëlla",
    item: "Une part de paëlla",
    text: "Un plat chaud à emporter, et le déjeuner du mercredi est réglé avant 13 h.",
    accent: 0xe5593a,
  },
  {
    id: "oeufs",
    name: "Les œufs",
    item: "Une douzaine d’œufs",
    text: "Les Cocottes Catalanes ont annoncé leur venue dès la première édition, affiche à l’appui.",
    accent: 0xf0b429,
  },
  {
    id: "legumes",
    name: "Les fruits et légumes",
    item: "Des légumes de saison",
    text: "Courges, choux, agrumes : l’hiver a ses couleurs, et elles remplissent un panier.",
    accent: 0x2f9e55,
  },
  {
    id: "choucroute",
    name: "La choucroute",
    item: "De la choucroute",
    text: "Le plat chaud qu’on n’attendait pas en Roussillon, et qui tombe bien quand il fait froid.",
    accent: 0x0e8a84,
  },
  {
    id: "bijoux",
    name: "Les bijoux",
    item: "Un bijou",
    text: "Côté non alimentaire, la moitié des étals propose textile et accessoires. Les bijoux en font partie.",
    accent: 0x7d5ba6,
  },
  {
    id: "vetements",
    name: "Les vêtements",
    item: "Un pull bien chaud",
    text: "Du textile pour toute la famille, et même de la lingerie pour homme : c’est ICI Roussillon qui le précise.",
    accent: 0x2f6fb5,
  },
];

export type SpotId = "sapin" | "lettres" | "clocher" | "auvent" | "bonhomme" | "canigou";

export interface Spot {
  id: SpotId;
  name: string;
  text: string;
}

export const SPOTS: Spot[] = [
  {
    id: "sapin",
    name: "Le grand sapin",
    text: "Le 28 novembre, les enfants étaient invités à fabriquer une décoration pour le grand sapin du centre commercial.",
  },
  {
    id: "lettres",
    name: "La boîte du Père Noël",
    text: "Une boîte aux lettres attendait les courriers des enfants au centre commercial, dès le 28 novembre.",
  },
  {
    id: "clocher",
    name: "Le clocher de l’affiche",
    text: "La tour de brique et son campanile viennent de l’affiche officielle. Son horloge suit l’heure de la scène.",
  },
  {
    id: "auvent",
    name: "L’auvent rond",
    text: "Le centre commercial s’organise autour d’une place couverte par un grand auvent sur poteaux. Quelques étals s’installent à l’intérieur.",
  },
  {
    id: "bonhomme",
    name: "Le bonhomme de neige",
    text: "Lui n’est au programme d’aucun marché. Visez bien : cliquez dans le décor pour lancer une boule de neige.",
  },
  {
    id: "canigou",
    name: "Le Canigou",
    text: "2 784 mètres, montagne symbole des Catalans. C’est elle qui donne son nom au quartier et au marché.",
  },
];

export type PickId = ProductId | SpotId;

export const PLACE = {
  name: "Centre commercial Le Canigou",
  street: "Boulevard du Canigou",
  city: "66240 Saint-Estève",
  maps: "https://www.google.com/maps/dir/?api=1&destination=42.7169637%2C2.8400937",
};

export const PRESS = [
  {
    source: "L’Indépendant",
    date: "21 novembre 2026",
    title: "Belle affluence pour la première édition du marché du Canigou",
    note: "Article et photo de l’inauguration",
    url: "https://www.lindependant.fr/2026/11/21/belle-affluence-pour-la-premiere-edition-du-marche-du-canigou-a-saint-esteve-13663593.php",
  },
  {
    source: "ICI Roussillon",
    date: "13 novembre 2026",
    title: "Saint-Estève propose un tout nouveau marché de proximité le mercredi",
    note: "La liste des étals, en détail",
    url: "https://www.ici.fr/occitanie/pyrenees-orientales-66/saint-esteve/saint-esteve-propose-un-tout-nouveau-marche-de-proximite-le-mercredi-1723894",
  },
  {
    source: "L’Indépendant",
    date: "11 novembre 2026",
    title: "Le nouveau marché du Canigou inauguré mercredi 18 novembre",
    note: "Les coulisses du projet, avec Estelle Wanono",
    url: "https://www.lindependant.fr/2026/11/11/saint-esteve-le-nouveau-marche-du-canigou-inaugure-mercredi-prochain-13647256.php",
  },
  {
    source: "Ouillade",
    date: "6 novembre 2026",
    title: "Le nouveau Marché du Canigou ouvre ses portes",
    note: "L’annonce du lancement",
    url: "https://ouillade.eu/agenda/saint-esteve-a-partir-du-mercredi-18-novembre-de-8h-a-13h-le-nouveau-marche-du-canigou-ouvre-ses-portes/445239",
  },
  {
    source: "Ville de Saint-Estève",
    date: "3 novembre 2026",
    title: "Venez découvrir le nouveau Marché du Canigou",
    note: "L’annonce officielle",
    url: "https://www.st-esteve.com/actualites/inscriptions-marche-de-noel-2026-2/",
  },
];

export const LINKS = {
  facebook:
    "https://www.facebook.com/events/centre-commercial-le-canigou-%C3%A0-saint-est%C3%A8ve/march%C3%A9-du-canigou/4760740034156796/",
  instagram: "https://www.instagram.com/villedesaintesteve/",
  agenda:
    "https://www.lepetitagenda.com/evenements/le-petit-agenda/marche-du-canigou-6b16e8d5d1c4242045c637c2/",
  ville: "https://www.st-esteve.com/",
};

/** Repères horaires de la visite : u = chapitre + progression dans le chapitre */
export const CHAPTERS = [
  { id: "accueil", label: "Avant l’aube" },
  { id: "deballage", label: "Le déballage" },
  { id: "etals", label: "Les étals" },
  { id: "sapin", label: "Le sapin" },
  { id: "inauguration", label: "La première" },
  { id: "canigou", label: "Le Canigou" },
  { id: "venir", label: "Venir" },
] as const;
