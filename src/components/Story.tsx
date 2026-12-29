import type { ReactNode } from "react";
import { cn } from "../utils/cn";
import Icon from "./Icon";
import { PLACE, PRODUCTS, type ProductId } from "../data/content";
import { downloadIcs, googleCalendarUrl, type NextMarket } from "../lib/schedule";

/** Un chapitre : la scène reste fixe derrière, le panneau s'accroche pendant qu'elle avance. */
function Chapter({ id, height, children, className }: { id: string; height: string; children: ReactNode; className?: string }) {
  return (
    <section id={id} data-chapter style={{ height }} className="pointer-events-none relative">
      <div className={cn("sticky top-0 flex h-svh w-full px-4 pb-4 pt-20 sm:px-8 sm:pb-8 lg:px-14", className)}>{children}</div>
    </section>
  );
}

/** Titre en bandes empilées, comme sur l'affiche. */
function Bands({ lines, tone, size }: { lines: string[]; tone: string; size: string }) {
  return (
    <h2 className="relative z-10 flex flex-col items-start">
      {lines.map((l, i) => (
        <span key={i} className={cn("band notch-sm max-w-full px-4 pb-2.5 pt-2", i > 0 && "-mt-1.5 ml-4", tone, size)}>
          {l}
        </span>
      ))}
    </h2>
  );
}

function Panel({ title, children, tone = "bg-teal text-white" }: { title: string[]; children: ReactNode; tone?: string }) {
  return (
    <div className="pointer-events-auto relative w-full max-w-md lg:w-[27rem]">
      <div className="-mb-3 ml-3">
        <Bands lines={title} tone={tone} size="text-[clamp(1.35rem,1.05rem+1.3vw,2rem)]" />
      </div>
      <div className="notch bg-snow px-6 pb-7 pt-8 text-[1.05rem] leading-relaxed sm:px-8">{children}</div>
    </div>
  );
}

const SIDE = "items-end justify-center lg:items-center lg:justify-start";

interface Props {
  next: NextMarket;
  product: number;
  list: ProductId[];
  onToggle: (id: ProductId) => void;
  onProduct: (i: number) => void;
  onExplore: () => void;
  can3d: boolean;
}

export default function Story({ next, product, list, onToggle, onProduct, onExplore, can3d }: Props) {
  const p = PRODUCTS[product];
  const inList = list.includes(p.id);
  return (
    <>
      <Chapter id="accueil" height="190svh" className="items-end">
        <h1 className="sr-only">Marché du Canigou, à Saint-Estève</h1>
        <div className="flex w-full flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="pointer-events-auto flex flex-col items-start">
            <p className="band notch-sm bg-teal px-4 pb-3 pt-2.5 text-[clamp(1.4rem,1rem+2.1vw,2.6rem)] text-white">
              Tous les mercredis
            </p>
            <p className="band notch-sm -mt-1 ml-5 bg-teal px-4 pb-3 pt-2.5 text-[clamp(1.4rem,1rem+2.1vw,2.6rem)] text-white">
              de 8 h à 13 h
            </p>
            <p className="notch-sm mt-2 bg-snow px-4 py-2 text-base font-semibold sm:text-lg">
              {PLACE.name}, <span className="whitespace-nowrap">à Saint-Estève</span>
            </p>
          </div>
          <div className="pointer-events-auto flex flex-col gap-3 sm:items-start lg:items-end">
            <p className="notch-sm bg-night px-4 py-2.5 text-base text-snow" aria-live="off">
              {next.open ? "Le marché est ouvert, " : "Prochain marché "}
              {!next.open && <strong className="font-bold text-ember">{next.label}</strong>}
              {next.open ? <strong className="font-bold text-ember">{next.delay}</strong> : <>, {next.delay}</>}
            </p>
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={downloadIcs} className="block-btn notch-sm grow bg-ember text-ink hover:bg-[#ffd68a] sm:grow-0">
                <Icon name="calendar" /> Ajouter à mon agenda
              </button>
              {can3d && (
              <button type="button" onClick={onExplore} className="block-btn notch-sm grow bg-snow text-ink hover:bg-white sm:grow-0">
                <Icon name="cube" /> Explorer en 3D
              </button>
              )}
            </div>
          </div>
        </div>
      </Chapter>

      <Chapter id="deballage" height="230svh" className={SIDE}>
        <Panel title={["Avant 8 h, on déballe"]}>
          <p>
            Les barnums se montent, les guirlandes s’allument, et la place du centre commercial change de visage. C’est le
            rendez-vous qui manquait au quartier du Canigou : un marché de plein air, chaque mercredi matin.
          </p>
        </Panel>
      </Chapter>

      <Chapter id="etals" height="900svh" className={SIDE}>
        <Panel title={[p.name]}>
          <p key={p.id} className="rise lg:min-h-[7.2rem]">
            {p.text}
          </p>
          <div className="mt-5 flex items-center gap-2">
            <button
              type="button"
              onClick={() => onToggle(p.id)}
              aria-pressed={inList}
              className={cn("block-btn notch-sm grow", inList ? "bg-frost text-ink" : "bg-ember text-ink hover:bg-[#ffd68a]")}
            >
              <Icon name={inList ? "check" : "plus"} size={15} />
              {inList ? "Dans ma liste" : "Ajouter à ma liste"}
            </button>
            <button
              type="button"
              aria-label="Étal précédent"
              disabled={product === 0}
              onClick={() => onProduct(product - 1)}
              className="block-btn notch-sm w-12 bg-frost px-0 text-ink hover:bg-[#c9deeb] disabled:cursor-default disabled:opacity-40"
            >
              <Icon name="left" />
            </button>
            <button
              type="button"
              aria-label="Étal suivant"
              disabled={product === PRODUCTS.length - 1}
              onClick={() => onProduct(product + 1)}
              className="block-btn notch-sm w-12 bg-frost px-0 text-ink hover:bg-[#c9deeb] disabled:cursor-default disabled:opacity-40"
            >
              <Icon name="right" />
            </button>
          </div>
        </Panel>
      </Chapter>

      <Chapter id="sapin" height="260svh" className={SIDE}>
        <Panel title={["Le grand sapin"]} tone="bg-coral text-white">
          <p>
            Le 28 novembre, le centre commercial a invité les enfants à décorer son grand sapin avec leurs propres
            créations, puis à glisser leur lettre dans la boîte du Père Noël.
          </p>
          <p className="mt-3">Une collecte de jouets était organisée le même jour avec les Restaurants du Cœur.</p>
        </Panel>
      </Chapter>

      <Chapter id="inauguration" height="260svh" className={SIDE}>
        <Panel title={["Le 18 novembre", "à 11 h"]}>
          <blockquote className="text-lg font-semibold leading-snug">
            « Cela a été un réel plaisir d’organiser ce marché, de contacter les commerçants et d’échanger avec eux, c’est un
            beau succès ! »
          </blockquote>
          <p className="mt-3 text-base text-ink-soft">
            Estelle Wanono, conseillère municipale déléguée au marché de plein air, dans L’Indépendant.
          </p>
          <p className="mt-4">
            Tout part d’une étude menée en 2024 avec la Chambre de commerce et d’industrie. Pour la première, visiteurs et
            commerçants étaient au rendez-vous.
          </p>
        </Panel>
      </Chapter>

      <Chapter id="canigou" height="250svh" className="items-end">
        <div className="pointer-events-auto flex w-full flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <Bands lines={["Il porte le nom", "d’une montagne"]} tone="bg-teal text-white" size="text-[clamp(1.5rem,1rem+2.6vw,3rem)]" />
            <p className="notch mt-1 max-w-xl bg-snow px-6 py-5 text-[1.05rem] leading-relaxed sm:px-7">
              Le Canigou, 2 784 mètres, symbole des Catalans. L’hiver, la neige reste là-haut ; ici, elle ne tombe que pour la
              fête.
            </p>
          </div>
          <dl className="notch grid grid-cols-2 gap-x-8 bg-night px-6 py-5 text-snow sm:px-8">
            <div className="flex flex-col-reverse justify-end">
              <dt className="text-base leading-snug text-frost">commerçants retenus pour la première</dt>
              <dd className="font-display whitespace-nowrap text-3xl leading-tight text-ember sm:text-4xl">32</dd>
            </div>
            <div className="flex flex-col-reverse justify-end">
              <dt className="text-base leading-snug text-frost">propose de l’alimentaire</dt>
              <dd className="font-display whitespace-nowrap text-3xl leading-tight text-ember sm:text-4xl">1 sur 2</dd>
            </div>
          </dl>
        </div>
      </Chapter>

      <Chapter id="venir" height="210svh" className={SIDE}>
        <Panel title={["On se voit", "mercredi ?"]}>
          <dl className="space-y-3">
            <div>
              <dt className="text-base text-ink-soft">Quand</dt>
              <dd className="font-semibold">Chaque mercredi, de 8 h à 13 h. Entrée libre.</dd>
            </div>
            <div>
              <dt className="text-base text-ink-soft">Où</dt>
              <dd className="font-semibold">
                {PLACE.name}, {PLACE.street}, <span className="whitespace-nowrap">{PLACE.city}</span>
              </dd>
            </div>
            <div>
              <dt className="text-base text-ink-soft">Se garer</dt>
              <dd className="font-semibold">Nombreuses places sur place, et les parkings de la ville sont gratuits.</dd>
            </div>
          </dl>
          <div className="mt-5 flex flex-wrap gap-3">
            <a href={PLACE.maps} target="_blank" rel="noreferrer" className="block-btn notch-sm grow bg-ember text-ink hover:bg-[#ffd68a]">
              <Icon name="pin" /> Itinéraire
            </a>
            <button type="button" onClick={downloadIcs} className="block-btn notch-sm grow bg-frost text-ink hover:bg-[#c9deeb]">
              <Icon name="calendar" /> Agenda
            </button>
          </div>
          <a
            href={googleCalendarUrl()}
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-block py-1.5 text-base font-semibold text-teal underline decoration-2 underline-offset-4 hover:text-deep"
          >
            Ouvrir dans Google Agenda
          </a>
        </Panel>
      </Chapter>
    </>
  );
}
