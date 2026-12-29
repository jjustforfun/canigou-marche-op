import affiche from "../assets/affiche.webp";
import visuel from "../assets/visuel.webp";
import cocottes from "../assets/cocottes.webp";
import noel from "../assets/noel.webp";
import { LINKS, PRESS } from "../data/content";

const VISUALS = [
  { src: affiche, w: 760, h: 975, alt: "Affiche officielle : Venez découvrir le Marché du Canigou, à partir du 18 novembre, tous les mercredis de 8 h à 13 h", cap: "L’affiche officielle", by: "Ville de Saint-Estève" },
  { src: visuel, w: 545, h: 455, alt: "Visuel bleu nuit du Marché du Canigou, tous les mercredis de 8 h à 13 h", cap: "Le visuel de la ville", by: "Ville de Saint-Estève" },
  { src: noel, w: 720, h: 600, alt: "Un écureuil en bonnet rouge accroche une boule à un sapin décoré", cap: "Le Noël du centre commercial", by: "Ville de Saint-Estève" },
  { src: cocottes, w: 600, h: 745, alt: "Affiche des Cocottes Catalanes : une poule au bandana sang et or et son panier d’œufs", cap: "Les Cocottes Catalanes annoncent leur venue", by: "Les Cocottes Catalanes, via ICI Roussillon" },
];

const link = "font-semibold text-ember underline decoration-2 underline-offset-4 hover:text-white";

export default function Epilogue() {
  return (
    <div className="relative z-10 bg-deep text-snow">
      {/* Congère en escalier entre la scène et la suite */}
      <svg className="absolute inset-x-0 bottom-full block h-10 w-full sm:h-14" viewBox="0 0 240 14" preserveAspectRatio="none" shapeRendering="crispEdges" aria-hidden="true">
        <path
          fill="var(--color-deep)"
          d="M0 14V8h14V5h12V3h20v3h10v4h16V7h12V4h18V2h16v4h12v5h20V8h10V5h22V3h12v5h14v3h12V7h14V4h6v10z"
        />
      </svg>

      <section className="mx-auto max-w-7xl px-4 pb-20 pt-16 sm:px-8 lg:px-14 lg:pt-20" aria-labelledby="visuels">
        <h2 id="visuels" className="font-display text-[clamp(1.8rem,1.2rem+2.6vw,3.2rem)] leading-tight">
          Vu sur les affiches
        </h2>
        <ul className="mt-9 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1.15fr] lg:grid-rows-[auto_auto]">
          {VISUALS.map((v, i) => (
            <li key={v.cap} className={i === 0 || i === 3 ? "lg:row-span-2" : ""} style={{ order: [1, 2, 4, 3][i] }}>
              <figure>
                <img src={v.src} width={v.w} height={v.h} alt={v.alt} loading="lazy" className="notch h-auto w-full" />
                <figcaption className="mt-3 text-base">
                  <span className="block font-semibold">{v.cap}</span>
                  <span className="text-frost">{v.by}</span>
                </figcaption>
              </figure>
            </li>
          ))}
        </ul>
      </section>

      <section className="bg-night" aria-labelledby="presse">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-16 sm:px-8 lg:grid-cols-[1fr_2fr] lg:px-14 lg:py-20">
          <div>
            <h2 id="presse" className="font-display text-[clamp(1.8rem,1.2rem+2.6vw,3.2rem)] leading-tight">
              Lu dans la presse
            </h2>
            <p className="mt-4 max-w-sm text-lg leading-relaxed text-frost">
              Les photos de l’inauguration sont à voir dans les articles de L’Indépendant.
            </p>
          </div>
          <ul>
            {PRESS.map((a) => (
              <li key={a.url} className="border-t-4 border-deep last:border-b-4">
                <a href={a.url} target="_blank" rel="noreferrer" className="group grid gap-1 py-5 sm:grid-cols-[11rem_1fr] sm:gap-6">
                  <span className="text-base">
                    <span className="block font-semibold text-ember">{a.source}</span>
                    <span className="text-frost">{a.date}</span>
                  </span>
                  <span>
                    <span className="block text-lg font-semibold leading-snug decoration-2 underline-offset-4 group-hover:underline">{a.title}</span>
                    <span className="text-base text-frost">{a.note}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <footer className="bg-night pb-10">
        <div className="mx-auto grid max-w-7xl gap-8 border-t-4 border-deep px-4 pt-10 text-base leading-relaxed text-frost sm:px-8 md:grid-cols-2 lg:px-14">
          <p className="max-w-prose">
            Le marché du samedi matin continue, sur le parvis de la mairie. À suivre sur{" "}
            <a className={link} href={LINKS.facebook} target="_blank" rel="noreferrer">Facebook</a>,{" "}
            <a className={link} href={LINKS.instagram} target="_blank" rel="noreferrer">Instagram</a>,{" "}
            <a className={link} href={LINKS.ville} target="_blank" rel="noreferrer">st-esteve.com</a> et{" "}
            <a className={link} href={LINKS.agenda} target="_blank" rel="noreferrer">Le Petit Agenda</a>.
          </p>
          <p className="max-w-prose">
            Cette maquette est une interprétation : l’emplacement et l’allure des étals peuvent différer. Les faits viennent de
            la Ville, de L’Indépendant et d’ICI Roussillon. Vérifiez les horaires auprès de la mairie les semaines de fête.
          </p>
        </div>
      </footer>
    </div>
  );
}
