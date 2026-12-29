import { useEffect, useRef, useState } from "react";
import { cn } from "../utils/cn";
import Icon from "./Icon";
import { PRODUCTS, SPOTS, type PickId, type ProductId } from "../data/content";
import type { PinState, SnowLevel, World } from "../three/World";
import { clock } from "../lib/schedule";

const SHORT: Record<string, string> = Object.fromEntries([
  ...PRODUCTS.map((p) => [p.id, p.name.replace(/^(Le|La|Les) /, "").replace(/^./, (c) => c.toUpperCase())]),
  ...SPOTS.map((s) => [s.id, s.name.replace(/^(Le|La|Les) /, "").replace(/^L’/, "").replace(/^./, (c) => c.toUpperCase())]),
]);
const ALL: PickId[] = [...PRODUCTS.map((p) => p.id), ...SPOTS.map((s) => s.id)];
const isProduct = (id: PickId): id is ProductId => PRODUCTS.some((p) => p.id === id);

/** Étiquettes accrochées à la scène ; celles qui se chevauchent s'effacent. */
function Pins({ world, picked, onPick }: { world: World; picked: PickId | null; onPick: (id: PickId) => void }) {
  const refs = useRef(new Map<PickId, HTMLButtonElement>());
  const sel = useRef(picked);
  sel.current = picked;
  useEffect(() => {
    const sizes = new Map<PickId, number>();
    world.onPins = (pins: PinState[]) => {
      const placed: { x: number; y: number; w: number }[] = [];
      pins
        .sort((a, b) => (a.id === sel.current ? -1 : b.id === sel.current ? 1 : a.depth - b.depth))
        .forEach((p) => {
          const el = refs.current.get(p.id);
          if (!el) return;
          let w = sizes.get(p.id);
          if (!w) {
            w = el.offsetWidth;
            sizes.set(p.id, w);
          }
          const clash = placed.some((q) => Math.abs(q.x - p.x) < (q.w + w!) / 2 + 6 && Math.abs(q.y - p.y) < 46);
          const show = p.visible && !clash && p.id !== sel.current && p.y > 76;
          if (show) placed.push({ x: p.x, y: p.y, w });
          el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
          el.style.visibility = show ? "visible" : "hidden";
        });
    };
    return () => {
      world.onPins = null;
    };
  }, [world]);
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {ALL.map((id) => (
        <button
          key={id}
          type="button"
          ref={(el) => {
            if (el) refs.current.set(id, el);
            else refs.current.delete(id);
          }}
          onClick={() => onPick(id)}
          className={cn(
            "notch-sm pointer-events-auto absolute left-0 top-0 min-h-10 cursor-pointer whitespace-nowrap px-3.5 text-[0.95rem] font-bold",
            isProduct(id) ? "bg-snow text-ink hover:bg-ember" : "bg-night text-snow hover:bg-teal",
          )}
          style={{ visibility: "hidden" }}
        >
          {SHORT[id]}
        </button>
      ))}
    </div>
  );
}

export function PickCard({
  id,
  list,
  onToggle,
  onClose,
}: {
  id: PickId;
  list: ProductId[];
  onToggle: (id: ProductId) => void;
  onClose: () => void;
}) {
  const it = isProduct(id) ? PRODUCTS.find((p) => p.id === id)! : SPOTS.find((s) => s.id === id)!;
  const inList = isProduct(id) && list.includes(id);
  return (
    <div key={id} className="rise pointer-events-auto relative w-full max-w-md lg:w-96" role="region" aria-label={it.name}>
      <h2 className="band notch-sm relative z-10 -mb-3 ml-3 max-w-[calc(100%-4.5rem)] bg-teal px-4 pb-2.5 pt-2 text-2xl text-white">{it.name}</h2>
      <div className="notch bg-snow px-6 pb-6 pt-7 text-[1.05rem] leading-relaxed">
        <p>{it.text}</p>
        {isProduct(id) && (
          <button
            type="button"
            aria-pressed={inList}
            onClick={() => onToggle(id)}
            className={cn("block-btn notch-sm mt-4 w-full", inList ? "bg-frost text-ink" : "bg-ember text-ink hover:bg-[#ffd68a]")}
          >
            <Icon name={inList ? "check" : "plus"} size={15} />
            {inList ? "Dans ma liste" : "Ajouter à ma liste"}
          </button>
        )}
      </div>
      <button
        type="button"
        aria-label="Fermer"
        onClick={onClose}
        className="notch-sm absolute -top-1 right-0 z-20 grid size-11 cursor-pointer place-items-center bg-night text-snow hover:bg-teal"
      >
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}

const SNOW: { v: SnowLevel; label: string }[] = [
  { v: 0, label: "Flocons" },
  { v: 1, label: "Averse" },
  { v: 2, label: "Tempête" },
];

interface Props {
  world: World;
  picked: PickId | null;
  onPick: (id: PickId | null) => void;
  list: ProductId[];
  onToggle: (id: ProductId) => void;
  snow: SnowLevel;
  onSnow: (l: SnowLevel) => void;
  onPostcard: () => void;
  onExit: () => void;
}

export default function Explorer({ world, picked, onPick, list, onToggle, snow, onSnow, onPostcard, onExit }: Props) {
  const [hours, setHours] = useState(() => Math.min(13, Math.max(7.8, world.getHours())));
  const [hint, setHint] = useState(true);
  const coarse = matchMedia("(pointer: coarse)").matches;

  // L'exploration démarre au plus tôt à l'aube, quand la place s'anime
  useEffect(() => {
    world.setHours(hours);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === "INPUT" && e.key !== "Escape") return;
      if (e.key === "ArrowLeft") world.nudge(-0.09, 1);
      else if (e.key === "ArrowRight") world.nudge(0.09, 1);
      else if (e.key === "ArrowUp") world.nudge(0, 0.92);
      else if (e.key === "ArrowDown") world.nudge(0, 1.08);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    const t = setTimeout(() => setHint(false), 9000);
    return () => {
      window.removeEventListener("keydown", key);
      clearTimeout(t);
    };
  }, [world]);

  return (
    <div className="pointer-events-none fixed inset-0 z-20">
      <Pins world={world} picked={picked} onPick={onPick} />

      <button type="button" onClick={onExit} className="block-btn notch-sm pointer-events-auto absolute left-4 top-4 bg-snow text-ink hover:bg-white sm:left-8 sm:top-6 lg:left-14">
        <Icon name="left" size={15} /> Reprendre la visite
      </button>

      <div className="absolute inset-x-4 bottom-4 flex flex-col items-center gap-3 sm:inset-x-8 sm:bottom-6 lg:inset-x-14">
        {picked ? (
          <div className="flex w-full justify-center lg:justify-end">
            <PickCard id={picked} list={list} onToggle={onToggle} onClose={() => onPick(null)} />
          </div>
        ) : (
          hint && (
            <p className="rise notch-sm bg-night px-4 py-2.5 text-center text-base text-snow">
              {coarse
                ? "Glissez pour tourner, pincez pour zoomer, touchez le décor pour lancer une boule de neige."
                : "Glissez pour tourner, molette pour zoomer, cliquez dans le décor pour lancer une boule de neige."}
            </p>
          )
        )}

        <div className="notch pointer-events-auto flex w-full max-w-4xl flex-col gap-x-8 gap-y-2 bg-snow px-5 py-3 sm:px-7 md:flex-row md:items-center">
          <label className="flex grow items-center gap-4">
            <span className="w-[5.2rem] shrink-0 font-display text-xl tabular-nums">{clock(hours)}</span>
            <input
              type="range"
              className="range"
              min={6.5}
              max={13}
              step={0.05}
              value={hours}
              aria-label="Heure de la scène"
              aria-valuetext={clock(hours)}
              onChange={(e) => {
                const h = Number(e.target.value);
                setHours(h);
                world.setHours(h);
              }}
            />
          </label>
          <div className="flex items-center justify-between gap-3">
            <div className="flex" role="group" aria-label="Chute de neige">
              {SNOW.map((s) => (
                <button
                  key={s.v}
                  type="button"
                  aria-pressed={snow === s.v}
                  onClick={() => onSnow(s.v)}
                  className={cn(
                    "min-h-11 cursor-pointer px-3 text-base font-bold focus-visible:relative focus-visible:-outline-offset-3 focus-visible:outline-ink sm:px-4",
                    snow === s.v ? "bg-teal text-white" : "bg-frost text-ink hover:bg-[#c9deeb]",
                  )}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <button type="button" onClick={onPostcard} className="block-btn notch-sm bg-ember px-4 text-ink hover:bg-[#ffd68a]" aria-label="Enregistrer une carte postale">
              <Icon name="camera" /> <span className="hidden sm:inline">Carte postale</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
