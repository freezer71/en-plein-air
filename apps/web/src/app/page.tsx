import Link from "next/link";

const FEATURES: [string, string][] = [
  [
    "Guidage sur le tracé",
    "Une flèche qui suit le sentier, jamais à vol d'oiseau — et une alerte si vous vous en écartez.",
  ],
  [
    "Météo d'altitude",
    "Prévisions Météo-France corrigées de l'altitude, au point exact du sentier, coucher du soleil compris.",
  ],
  [
    "Cotation honnête",
    "Distance, dénivelé filtré du bruit GPS et durée réaliste calculée selon la méthode des clubs alpins.",
  ],
];

export default function Home() {
  return (
    <main className="flex-1">
      <section className="bg-contours border-b border-contour">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-6 py-24 sm:py-32">
          <div className="rise-in rise-in-1 flex items-center gap-3 text-sm font-semibold uppercase tracking-[0.2em] text-blaze">
            <span className="gr-blaze" aria-hidden />
            Suivez le balisage
          </div>
          <h1 className="rise-in rise-in-2 max-w-3xl font-display text-5xl font-semibold leading-[1.05] tracking-tight sm:text-7xl">
            Les sentiers de France, balisés dans votre poche.
          </h1>
          <p className="rise-in rise-in-3 max-w-xl text-lg text-ink-soft">
            Randonnées et bivouacs : itinéraires détaillés, guidage GPS qui
            fonctionne sans réseau, météo de montagne fiable.
          </p>
          <div className="rise-in rise-in-4 flex flex-wrap items-center gap-4">
            <Link
              href="/sentiers"
              className="rounded-full bg-blaze px-7 py-3 font-semibold text-white shadow-md transition-transform hover:-translate-y-0.5">
              Découvrir les sentiers
            </Link>
            <Link
              href="/inscription"
              className="text-ink-soft underline underline-offset-4 hover:text-ink">
              Créer un compte
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl px-6 py-16">
        <div className="grid gap-6 sm:grid-cols-3">
          {FEATURES.map(([title, body], i) => (
            <article
              key={title}
              className={`rise-in rise-in-${i + 2} rounded-2xl border border-contour bg-paper-raised p-6`}>
              <h2 className="font-display text-xl font-semibold">{title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-ink-soft">{body}</p>
            </article>
          ))}
        </div>
        <p className="mt-10 text-xs text-ink-faint">
          Les informations fournies ne remplacent ni votre préparation ni votre
          jugement. En cas d&apos;urgence en montagne, composez le 112.
        </p>
      </section>
    </main>
  );
}
