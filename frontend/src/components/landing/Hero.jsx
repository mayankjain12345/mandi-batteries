import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, MapPin } from "lucide-react";
import { img, reducedMotion } from "@/components/landing/motion";

const PHOTOS = [
  ["hero-warehouse", "Used batteries stacked on pallets in neat rows in a clean warehouse"],
  ["hero-plant", "Floor of a battery recycling plant with a conveyor line and pallets of used batteries"],
];

export const Hero = ({ hasStock, sellTo = "/signin?intent=supplier", buyTo = "/signin?intent=buyer" }) => {
  const [active, setActive] = useState(0);
  const [loadRest, setLoadRest] = useState(false);

  useEffect(() => {
    if (reducedMotion()) return undefined;
    const warm = setTimeout(() => setLoadRest(true), 2500);
    const timer = setInterval(() => setActive((a) => (a + 1) % PHOTOS.length), 6500);
    return () => { clearTimeout(warm); clearInterval(timer); };
  }, []);

  return (
    <section className="relative isolate overflow-hidden bg-[#0e1f15]" data-testid="landing-hero">
      <div className="absolute inset-0 -z-10" aria-hidden={false}>
        {PHOTOS.map(([name, alt], i) => (i === 0 || loadRest) && (
          <img key={name} src={img(name, 1280)} srcSet={`${img(name, 640)} 640w, ${img(name, 1280)} 1280w`} sizes="100vw" alt={alt} width="1264" height="848"
            loading={i === 0 ? "eager" : "lazy"} fetchpriority={i === 0 ? "high" : "auto"} decoding="async"
            className={`r9-hero-photo absolute inset-0 h-full w-full object-cover ${i === active ? "is-on" : ""}`} data-testid={`hero-photo-${i}`} />
        ))}
        <div className="absolute inset-0 bg-[#0b1a11]/65 md:bg-transparent md:bg-gradient-to-r md:from-[#0b1a11]/90 md:via-[#0b1a11]/65 md:to-[#0b1a11]/20" />
      </div>
      <div className="mx-auto flex min-h-[500px] max-w-6xl flex-col justify-center px-4 py-8 sm:min-h-[600px] sm:px-6 lg:min-h-[640px]">
        <p className="r9-rise inline-flex w-fit items-center gap-2 rounded-md bg-white px-3 py-1.5 text-sm font-bold text-emerald-900" data-testid="landing-region-line">
          <span className="relative flex h-2.5 w-2.5"><span className="r9-ping absolute inset-0 rounded-full bg-emerald-500" /><span className="relative h-2.5 w-2.5 rounded-full bg-emerald-600" /></span>
          <MapPin className="h-4 w-4" /> Now serving Delhi NCR
        </p>
        <h1 className="r9-rise mt-4 max-w-3xl text-4xl font-bold leading-[1.1] tracking-tight text-white sm:text-5xl lg:text-6xl" style={{ animationDelay: "120ms" }}>A mandi for used and scrap batteries.</h1>
        <p className="r9-rise mt-4 max-w-2xl text-base text-white/90 md:text-lg" style={{ animationDelay: "240ms" }}>Suppliers list their battery stock. Recyclers ask R9 for the lots they want. The R9 team checks both sides and handles everything in between.</p>
        <div className="r9-rise mt-6 grid max-w-xl grid-cols-1 gap-3 sm:grid-cols-2" style={{ animationDelay: "360ms" }}>
          <Link to={sellTo} className="r9-btn min-h-[60px] bg-emerald-600 text-lg text-white hover:bg-emerald-500" data-testid="landing-sell-button">Sell batteries <ArrowRight className="h-5 w-5" /></Link>
          <Link to={buyTo} className="r9-btn min-h-[60px] bg-white text-lg text-slate-900 hover:bg-slate-100" data-testid="landing-buy-button">Buy batteries <ArrowRight className="h-5 w-5" /></Link>
        </div>
        {hasStock && (
          <a href="#live-stock" className="r9-rise mt-5 inline-flex min-h-[44px] w-fit items-center gap-2 text-base font-semibold text-white underline decoration-white/50 underline-offset-4" style={{ animationDelay: "480ms" }} data-testid="hero-live-stock-link">
            See live stock <ArrowRight className="h-4 w-4" />
          </a>
        )}
        <div className="mt-6 flex gap-2" role="tablist" aria-label="Hero photos">
          {PHOTOS.map(([name, alt], i) => (
            <button key={name} role="tab" aria-selected={i === active} aria-label={alt} onClick={() => { setLoadRest(true); setActive(i); }} data-testid={`hero-dot-${i}`}
              className="flex h-11 w-9 items-center justify-center"><span className={`h-1.5 w-full rounded-full transition-colors ${i === active ? "bg-white" : "bg-white/40"}`} /></button>
          ))}
        </div>
      </div>
    </section>
  );
};
