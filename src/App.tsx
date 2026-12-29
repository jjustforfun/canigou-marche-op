import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "./utils/cn";
import Icon from "./components/Icon";
import Story from "./components/Story";
import Epilogue from "./components/Epilogue";
import Explorer, { PickCard } from "./components/Explorer";
import { CHAPTERS, PRODUCTS, type PickId, type ProductId } from "./data/content";
import { World, type SnowLevel } from "./three/World";
import { MusicBox } from "./lib/music";
import { clock, nextMarket, save } from "./lib/schedule";

const STORE = "marche-canigou-liste";
/** Part de chaque chapitre jouée pendant que son panneau est accroché */
const HOLD = [0.72, 0.84, 0.985, 0.86, 0.86, 0.8, 0.86];

function readList(): ProductId[] {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) ?? "[]");
    return Array.isArray(v) ? v.filter((i) => PRODUCTS.some((p) => p.id === i)) : [];
  } catch {
    return [];
  }
}

const sections = () => [...document.querySelectorAll<HTMLElement>("[data-chapter]")];

function scrollToU() {
  const vh = window.innerHeight;
  const y = window.scrollY;
  const list = sections();
  for (let i = list.length - 1; i >= 0; i--) {
    const el = list[i];
    if (y >= el.offsetTop - 1 || i === 0) {
      const span = Math.max(1, el.offsetHeight - vh);
      const p = Math.max(0, (y - el.offsetTop) / span);
      return i + (p <= 1 ? p * HOLD[i] : Math.min(1, HOLD[i] + (1 - HOLD[i]) * ((y - el.offsetTop - span) / vh)));
    }
  }
  return 0;
}

export default function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const world = useRef<World | null>(null);
  const music = useRef<MusicBox | null>(null);
  const clockRefs = useRef<(HTMLElement | null)[]>([]);
  const lastClock = useRef("");
  const onScenePick = useRef<(id: PickId) => void>(() => {});

  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [chapter, setChapter] = useState(0);
  const [product, setProduct] = useState(0);
  const [explore, setExplore] = useState(false);
  const [picked, setPicked] = useState<PickId | null>(null);
  const [snow, setSnow] = useState<SnowLevel>(1);
  const [sound, setSound] = useState(false);
  const [list, setList] = useState<ProductId[]>(readList);
  const [listOpen, setListOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [next, setNext] = useState(nextMarket);
  const [past, setPast] = useState(false);

  /* Scène ----------------------------------------------------------- */
  useEffect(() => {
    let w: World | null = null;
    const t = setTimeout(() => {
      try {
        w = new World(canvas.current!);
        world.current = w;
        w.onPick = (id) => onScenePick.current(id);
        w.onFrame = (h) => {
          const label = clock(Math.round(h * 12) / 12);
          if (label !== lastClock.current) {
            lastClock.current = label;
            clockRefs.current.forEach((el) => el && (el.textContent = label));
          }
        };
        w.setScroll(scrollToU());
        w.snap();
        w.start();
        setStatus("ready");
      } catch (e) {
        console.error(e);
        setStatus("failed");
      }
    }, 60);
    return () => {
      clearTimeout(t);
      w?.dispose();
      world.current = null;
    };
  }, []);

  /* Défilement ------------------------------------------------------- */
  useEffect(() => {
    let u0 = 0;
    const read = () => {
      const u = scrollToU();
      world.current?.setScroll(u);
      setChapter(Math.min(CHAPTERS.length - 1, Math.floor(u + 0.06)));
      if (u >= 1.9 && u < 3.1) setProduct(Math.min(9, Math.max(0, Math.floor((u - 2) * 10))));
      if (Math.abs(u - u0) > 0.12) {
        u0 = u;
        setPicked(null);
      }
      const last = sections().at(-1);
      if (last) setPast(window.scrollY > last.offsetTop + last.offsetHeight - 90);
    };
    read();
    window.addEventListener("scroll", read, { passive: true });
    window.addEventListener("resize", read);
    return () => {
      window.removeEventListener("scroll", read);
      window.removeEventListener("resize", read);
    };
  }, []);

  // La scène se décale pour laisser la place aux panneaux
  useEffect(() => {
    const apply = () => {
      const w = world.current;
      if (!w) return;
      const wide = window.innerWidth >= 1024;
      if (explore) w.setShift(picked && wide ? -0.1 : 0, picked && !wide ? 0.15 : 0.03);
      else if (chapter === 0) w.setShift(0, window.innerWidth / window.innerHeight < 0.8 ? 0.12 : 0);
      else if (chapter === 5) w.setShift(0, wide ? 0.05 : 0.14);
      else w.setShift(wide ? 0.15 : 0, wide ? 0 : 0.17);
    };
    apply();
    window.addEventListener("resize", apply);
    return () => window.removeEventListener("resize", apply);
  }, [chapter, explore, picked, status]);

  useEffect(() => {
    if (status === "ready" && !explore) world.current?.snap();
    // au premier affichage seulement
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  /* Exploration ------------------------------------------------------ */
  useEffect(() => {
    const w = world.current;
    if (!w) return;
    w.setExplore(explore);
    document.documentElement.style.overflow = explore ? "hidden" : "";
    return () => {
      document.documentElement.style.overflow = "";
    };
  }, [explore, status]);

  useEffect(() => {
    if (picked && explore) world.current?.focus(picked);
  }, [picked, explore]);

  useEffect(() => world.current?.setSnow(snow), [snow, status]);

  const leave = useCallback(() => {
    setExplore(false);
    setPicked(null);
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (listOpen) setListOpen(false);
      else if (picked) setPicked(null);
      else if (explore) leave();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [listOpen, picked, explore, leave]);

  /* Petits états ----------------------------------------------------- */
  useEffect(() => {
    const t = setInterval(() => setNext(nextMarket()), 15000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(STORE, JSON.stringify(list));
    } catch {
      /* navigation privée */
    }
  }, [list]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2800);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => () => music.current?.stop(), []);

  const toggle = (id: ProductId) => {
    const adding = !list.includes(id);
    setList(adding ? [...list, id] : list.filter((x) => x !== id));
    if (adding) world.current?.cheer(id);
  };

  const toggleSound = () => {
    music.current ??= new MusicBox();
    if (sound) music.current.stop();
    else music.current.start();
    setSound(!sound);
  };

  const smooth = (): ScrollBehavior => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

  const goChapter = (i: number) => {
    const el = sections()[i];
    if (!el) return;
    const span = el.offsetHeight - window.innerHeight;
    window.scrollTo({ top: i === 0 ? 0 : el.offsetTop + span * (i === 2 ? 0.05 : 0.45), behavior: smooth() });
  };
  const goProduct = (i: number) => {
    const el = sections()[2];
    const span = el.offsetHeight - window.innerHeight;
    window.scrollTo({ top: el.offsetTop + (((i + 0.5) / 10) / HOLD[2]) * span, behavior: smooth() });
  };

  // Pendant la visite des étals, cliquer un étal y conduit ; ailleurs, sa fiche s'ouvre.
  onScenePick.current = (id) => {
    const i = PRODUCTS.findIndex((p) => p.id === id);
    if (!explore && chapter === 2 && i >= 0) goProduct(i);
    else if (explore || !(chapter === 3 && id === "sapin")) setPicked(id);
  };

  const listText = () =>
    `Ma liste pour le Marché du Canigou (${next.label}, 8 h à 13 h)\n` +
    list.map((id) => `• ${PRODUCTS.find((p) => p.id === id)!.item}`).join("\n");

  const shareList = async () => {
    const text = listText();
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ title: "Marché du Canigou", text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setToast("Liste copiée");
    } catch (e) {
      if ((e as Error).name !== "AbortError") setToast("La copie est bloquée par le navigateur");
    }
  };

  const postcard = async () => {
    const w = world.current;
    if (!w) return;
    const shot = w.capture();
    const W = 1800;
    const H = 1260;
    const pad = 54;
    const foot = 190;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d")!;
    g.fillStyle = "#f5fafd";
    g.fillRect(0, 0, W, H);
    const bw = W - pad * 2;
    const bh = H - pad - foot;
    const k = Math.max(bw / shot.width, bh / shot.height);
    const sw = bw / k;
    const sh = bh / k;
    g.drawImage(shot, (shot.width - sw) / 2, (shot.height - sh) / 2, sw, sh, pad, pad, bw, bh);
    await document.fonts.load('64px "Dela Gothic One"');
    g.save();
    g.translate(pad + 30, H - foot + 8);
    g.rotate(-0.026);
    g.font = '66px "Dela Gothic One"';
    const title = "Bons baisers du Marché du Canigou";
    g.fillStyle = "#0c7c76";
    g.fillRect(-26, -72, g.measureText(title).width + 52, 104);
    g.fillStyle = "#ffffff";
    g.fillText(title, 0, 2);
    g.restore();
    g.fillStyle = "#0b2a3f";
    g.font = '600 36px "Figtree"';
    g.fillText("Saint-Estève, chaque mercredi de 8 h à 13 h", pad + 6, H - 52);
    c.toBlob((b) => {
      if (!b) return;
      save(b, "carte-postale-marche-du-canigou.png");
      setToast("Carte postale enregistrée");
    }, "image/png");
  };

  const hud = "notch-sm on-dark grid size-12 cursor-pointer place-items-center bg-night text-snow hover:bg-teal";

  return (
    <>
      <canvas
        ref={canvas}
        className="fixed inset-0 h-lvh w-full select-none"
        role="img"
        aria-label="Maquette en voxels du Marché du Canigou sous la neige : étals, grand sapin, clocher et massif du Canigou"
      />

      {status !== "ready" && (
        <div className="fixed inset-0 z-0 grid place-items-center bg-gradient-to-b from-night to-deep px-6 text-center text-snow">
          {status === "loading" ? (
            <div className="loader flex flex-col items-center gap-8" role="status">
              <div className="flex gap-4" aria-hidden="true">
                {[0, 0.45, 0.2, 0.7, 0.35].map((d, i) => (
                  <i key={i} style={{ animationDelay: `${d}s` }} />
                ))}
              </div>
              <p className="font-display text-2xl">La place s’enneige…</p>
            </div>
          ) : (
            <div className={cn("max-w-xl pb-52", chapter > 0 && "invisible")}>
              <p className="font-display text-[clamp(2.4rem,9vw,5rem)] leading-none">Marché du Canigou</p>
              <p className="mt-5 text-lg text-frost">
                La scène 3D ne peut pas s’afficher sur cet appareil. Toutes les informations restent disponibles en faisant
                défiler la page.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Barre du haut */}
      <header className={cn("pointer-events-none fixed inset-x-0 top-0 z-30 flex items-start justify-between p-4 sm:px-8 sm:py-6 lg:px-14", past && !explore && "hidden")}>
        <button
          type="button"
          onClick={() => goChapter(0)}
          tabIndex={chapter > 0 && !explore ? 0 : -1}
          className={cn(
            "notch-sm h-12 cursor-pointer bg-snow px-4 font-display text-base transition-opacity duration-300 hover:bg-white sm:text-lg",
            chapter > 0 && !explore ? "pointer-events-auto opacity-100" : "opacity-0",
          )}
        >
          <span className="sm:hidden" ref={(el) => void (clockRefs.current[0] = el)}>
            6 h 30
          </span>
          <span className="hidden sm:inline">Marché du Canigou</span>
        </button>
        <div className="pointer-events-auto flex gap-2">
          <button type="button" className={hud} onClick={toggleSound} aria-pressed={sound} aria-label={sound ? "Couper la musique" : "Jouer la boîte à musique"}>
            <Icon name={sound ? "sound" : "mute"} size={20} />
          </button>
          <button type="button" className={cn(hud, "relative")} onClick={() => setListOpen(!listOpen)} aria-expanded={listOpen} aria-label={`Ma liste, ${list.length} article${list.length > 1 ? "s" : ""}`}>
            <Icon name="bag" size={20} />
            {list.length > 0 && (
              <span className="absolute right-1 top-1 grid h-5 min-w-5 place-items-center bg-ember px-1 text-[0.8rem] font-extrabold leading-none text-ink">{list.length}</span>
            )}
          </button>
          {!explore && chapter > 0 && status !== "failed" && (
            <button type="button" className="block-btn notch-sm rise on-dark bg-ember px-3.5 text-ink hover:bg-[#ffd68a] sm:px-4" onClick={() => world.current && setExplore(true)} aria-label="Explorer en 3D">
              <Icon name="cube" size={20} /> <span className="hidden sm:inline">Explorer en 3D</span>
            </button>
          )}
        </div>
      </header>

      {listOpen && !(past && !explore) && (
        <section className="rise fixed right-4 top-20 z-40 w-[min(22rem,calc(100vw-2rem))] sm:right-8 sm:top-24 lg:right-14" aria-label="Ma liste de courses">
          <div className="notch bg-snow p-6">
            <h2 className="font-display text-xl">Ma liste du mercredi</h2>
            {list.length === 0 ? (
              <p className="mt-3 text-base leading-relaxed text-ink-soft">Elle est vide. Passez devant les étals et ajoutez ce qui vous tente.</p>
            ) : (
              <>
                <ul className="mt-3">
                  {list.map((id) => (
                    <li key={id} className="flex items-center justify-between border-b-2 border-frost py-0.5 text-[1.05rem] font-medium">
                      {PRODUCTS.find((p) => p.id === id)!.item}
                      <button type="button" onClick={() => toggle(id)} aria-label={`Retirer ${PRODUCTS.find((p) => p.id === id)!.item}`} className="grid size-11 cursor-pointer place-items-center text-ink-soft hover:text-coral">
                        <Icon name="close" size={12} />
                      </button>
                    </li>
                  ))}
                </ul>
                <button type="button" onClick={shareList} className="block-btn notch-sm mt-5 w-full bg-ember text-ink hover:bg-[#ffd68a]">
                  {matchMedia("(pointer: coarse)").matches ? "Partager la liste" : "Copier la liste"}
                </button>
              </>
            )}
          </div>
        </section>
      )}

      {/* Le fil de la matinée */}
      {!explore && !past && (
        <nav aria-label="Chapitres" className="fixed right-14 top-1/2 z-20 hidden -translate-y-1/2 lg:block">
          <ol className="flex flex-col items-end">
            {CHAPTERS.map((c, i) => (
              <li key={c.id}>
                <button type="button" onClick={() => goChapter(i)} aria-current={chapter === i ? "step" : undefined} className="group flex h-11 cursor-pointer items-center gap-3">
                  <span
                    className={cn(
                      "notch-sm px-3 py-1 text-[0.95rem] font-bold transition-opacity duration-200",
                      chapter === i ? "bg-snow text-ink" : "bg-night text-snow opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100",
                    )}
                  >
                    {chapter === i ? <span ref={(el) => void (clockRefs.current[1] = el)}>{lastClock.current || "6 h 30"}</span> : c.label}
                  </span>
                  <span className={cn("block transition-[width,height,background-color] duration-200", chapter === i ? "size-5 bg-ember" : "size-3 bg-snow group-hover:bg-ember")} style={{ boxShadow: "0 0 0 3px var(--color-night)" }} />
                </button>
              </li>
            ))}
          </ol>
        </nav>
      )}

      <main className={cn("relative z-10", explore ? "invisible" : "pointer-events-none")} inert={explore}>
        <Story next={next} product={product} list={list} onToggle={toggle} onProduct={goProduct} onExplore={() => world.current && setExplore(true)} can3d={status !== "failed"} />
        <div className="pointer-events-auto">
          <Epilogue />
        </div>
      </main>

      {explore && world.current && (
        <Explorer
          world={world.current}
          picked={picked}
          onPick={(id) => {
            setPicked(id);
            if (id) world.current?.cheer(id);
          }}
          list={list}
          onToggle={toggle}
          snow={snow}
          onSnow={setSnow}
          onPostcard={postcard}
          onExit={leave}
        />
      )}

      {!explore && picked && !past && (
        <div className="pointer-events-none fixed inset-x-4 bottom-4 z-30 flex justify-center sm:inset-x-8 lg:right-32 lg:bottom-8 lg:justify-end">
          <PickCard id={picked} list={list} onToggle={toggle} onClose={() => setPicked(null)} />
        </div>
      )}

      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-24 z-50 flex justify-center px-4">
        {toast && <p className="rise notch-sm bg-night px-5 py-3 text-base font-semibold text-snow">{toast}</p>}
      </div>
    </>
  );
}
