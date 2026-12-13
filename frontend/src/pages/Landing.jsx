import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { EyeOff, Handshake, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/Shell";
import { Hero } from "@/components/landing/Hero";
import { StockCarousel } from "@/components/landing/StockCarousel";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { FlowDiagram } from "@/components/landing/FlowDiagram";
import { BatteryTiles } from "@/components/landing/BatteryTiles";
import { Reveal, img } from "@/components/landing/motion";
import { api } from "@/lib/api";
import { actionFor, homeFor, useAuth } from "@/lib/auth";

const WHY = [
  [ShieldCheck, "Verified businesses", "Every supplier and buyer is checked by the R9 team before they can trade."],
  [Handshake, "R9 handles the deal in between", "Suppliers deal with R9. Buyers deal with R9. You do not have to chase the other side."],
  [EyeOff, "Your details stay private", "Buyers never see a supplier's name, address, phone or price. Suppliers never see buyers."],
];
const ANCHORS = [["#live-stock", "Live stock"], ["#how-it-works", "How it works"], ["#why-r9", "Why R9"], ["#batteries", "Batteries"]];

const Title = ({ children, sub }) => (
  <Reveal>
    <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{children}</h2>
    {sub && <p className="mt-1 text-base text-slate-600">{sub}</p>}
  </Reveal>
);

export default function Landing() {
  const { user } = useAuth();
  const [stock, setStock] = useState(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    api.get("/public/stock", { params: { limit: 60 } }).then((r) => setStock(r.data)).catch(() => setStock({ items: [] }));
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="min-h-screen pb-20 md:pb-0" data-testid="landing-page">
      <header className={`sticky top-0 z-40 border-b border-slate-200 bg-white transition-shadow duration-200 ${scrolled ? "shadow-md" : ""}`} data-testid="landing-header" data-condensed={scrolled}>
        <div className={`mx-auto flex max-w-6xl items-center justify-between px-4 transition-[height] duration-200 sm:px-6 ${scrolled ? "h-14" : "h-16"}`}>
          <Logo />
          <nav className="hidden items-center gap-1 md:flex" aria-label="Page sections">
            {ANCHORS.map(([href, label]) => <a key={href} href={href} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100" data-testid={`landing-nav-${href.slice(1)}`}>{label}</a>)}
          </nav>
          {user
            ? <Link to={homeFor(user)} className="r9-btn r9-btn-outline min-h-[44px] px-4 text-sm" data-testid="landing-go-to-account-button">My account</Link>
            : <Link to="/signin" className="r9-btn r9-btn-outline min-h-[44px] px-4 text-sm" data-testid="landing-signin-button">Sign in</Link>}
        </div>
      </header>

      <Hero hasStock={!!stock?.items?.length} sellTo={actionFor(user, "sell")} buyTo={actionFor(user, "buy")} />

      <section id="live-stock" className="mx-auto max-w-6xl scroll-mt-16 px-4 py-8 sm:px-6 sm:py-12" data-testid="landing-live-stock">
        <Title sub="Battery lots on R9 right now, all in Delhi NCR. Swipe, pick a type, or tap a lot to see its details.">Live stock</Title>
        <div className="mt-5"><StockCarousel items={stock?.items} /></div>
      </section>

      <section id="how-it-works" className="scroll-mt-16 border-y border-slate-200 bg-[#EBEFE8]">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
          <Title sub="Every deal goes through R9.">How the mandi works</Title>
          <div className="mt-5"><FlowDiagram /></div>
          <div className="mt-8"><HowItWorks sellTo={actionFor(user, "sell")} buyTo={actionFor(user, "buy")} /></div>
        </div>
      </section>

      <section id="why-r9" className="mx-auto max-w-6xl scroll-mt-16 px-4 py-8 sm:px-6 sm:py-12" data-testid="landing-why">
        <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-2 md:gap-10">
          <Reveal as="figure" className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-200">
            <img src={img("why-sorted", 960)} srcSet={`${img("why-sorted", 640)} 640w, ${img("why-sorted", 960)} 960w`} sizes="(min-width: 768px) 50vw, 100vw" width="960" height="644" loading="lazy" decoding="async"
              alt="Recycled lead ingots on a pallet beside racks of sorted battery cells" className="aspect-[3/2] w-full object-cover" data-testid="landing-why-photo" />
          </Reveal>
          <div>
            <Title>Why deal through R9</Title>
            <ul className="mt-5 space-y-5">
              {WHY.map(([Icon, head, text], i) => (
                <Reveal as="li" key={head} delay={i * 100} className="flex gap-4">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700"><Icon className="h-6 w-6" /></span>
                  <div><p className="text-lg font-bold text-slate-900">{head}</p><p className="mt-0.5 text-base text-slate-600">{text}</p></div>
                </Reveal>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section id="batteries" className="scroll-mt-16 border-t border-slate-200 bg-white" data-testid="landing-battery-types">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
          <Title sub="Tap a photo to see what we take and what a recycler recovers from it.">Batteries we take</Title>
          <div className="mt-5"><BatteryTiles /></div>
          <Reveal className="mt-8 rounded-xl border-2 border-emerald-700 bg-emerald-50 p-5 sm:flex sm:items-center sm:justify-between sm:gap-6">
            <div><p className="text-lg font-bold text-slate-900">Already registered?</p><p className="text-base text-slate-700">Sign in with your email. We send you a 6-digit code. No password.</p></div>
            <Link to="/signin" className="r9-btn r9-btn-primary mt-4 w-full sm:mt-0 sm:w-auto" data-testid="landing-bottom-signin-button">Sign in</Link>
          </Reveal>
        </div>
      </section>

      <footer className="border-t border-slate-200 px-4 py-6 text-center text-sm text-slate-500">
        <p>R9 · Battery recycling mandi · Now serving Delhi NCR</p>
        <p className="mt-1" data-testid="landing-photo-note">Photos on this page are illustrative. They are not pictures of R9 sites or people.</p>
      </footer>

      {(
        <div className={`fixed inset-x-0 bottom-0 z-40 grid grid-cols-2 gap-2 border-t border-slate-200 bg-white p-2 transition-transform duration-300 md:hidden ${scrolled ? "translate-y-0" : "translate-y-full"}`} data-testid="landing-bottom-bar" aria-hidden={!scrolled}>
          <Link to={actionFor(user, "sell")} tabIndex={scrolled ? 0 : -1} className="r9-btn r9-btn-primary px-3" data-testid="bottom-bar-sell">Sell batteries</Link>
          <Link to={actionFor(user, "buy")} tabIndex={scrolled ? 0 : -1} className="r9-btn r9-btn-dark px-3" data-testid="bottom-bar-buy">Buy batteries</Link>
        </div>
      )}
    </div>
  );
}
