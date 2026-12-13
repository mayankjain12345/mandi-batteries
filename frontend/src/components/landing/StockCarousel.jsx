import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Loader2 } from "lucide-react";
import { StockCard } from "@/components/Stock";
import { reducedMotion } from "@/components/landing/motion";

const CHIPS = [["all", "All"], ["lead_acid", "Lead-acid"], ["li_ion", "Lithium-ion"], ["nickel_based", "Nickel"], ["other", "Other"]];
const groupOf = (type) => CHIPS.slice(1).map((c) => c[0]).find((id) => (type || "").startsWith(id)) || "other";

// Phones: swipeable row that moves by itself until touched. Desktop: grid.
export const StockCarousel = ({ items }) => {
  const [chip, setChip] = useState("all");
  const rail = useRef(null);
  const paused = useRef(false);

  useEffect(() => {
    if (reducedMotion()) return undefined;
    const timer = setInterval(() => {
      const el = rail.current;
      if (!el || paused.current || el.scrollWidth <= el.clientWidth + 8) return;
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 8;
      el.scrollTo({ left: atEnd ? 0 : el.scrollLeft + el.clientWidth * 0.72, behavior: "smooth" });
    }, 3800);
    return () => clearInterval(timer);
  }, []);

  if (!items) return <Loader2 className="mx-auto my-10 h-7 w-7 animate-spin text-emerald-700" />;
  if (!items.length) return <p className="rounded-xl border border-slate-200 bg-white p-6 text-base text-slate-600" data-testid="stock-empty">No lots are live right now. New stock shows here as soon as it is approved.</p>;
  const shown = items.filter((l) => chip === "all" || groupOf(l.battery_type) === chip);
  const stop = () => { paused.current = true; };

  return (
    <div data-testid="stock-carousel">
      <div className="r9-noscroll -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="group" aria-label="Filter live stock by battery type">
        {CHIPS.map(([id, label]) => {
          return (
            <button key={id} onClick={() => { setChip(id); rail.current?.scrollTo({ left: 0 }); }} aria-pressed={chip === id} data-testid={`stock-chip-${id}`}
              className={`min-h-[44px] shrink-0 rounded-full border px-4 text-sm font-semibold transition-colors ${chip === id ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>
              {label}
            </button>
          );
        })}
      </div>
      {shown.length === 0
        ? <p className="mt-4 rounded-xl border border-slate-200 bg-white p-6 text-base text-slate-600" data-testid="stock-chip-empty">No lots of this type are live right now.</p>
        : (
          <div ref={rail} onTouchStart={stop} onPointerDown={stop} onMouseEnter={stop} onFocus={stop} data-testid="stock-grid"
            className="r9-noscroll -mx-4 mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0 md:grid md:grid-cols-4 md:gap-4 md:overflow-visible">
            {shown.slice(0, 12).map((lot, i) => (
              <div key={`${chip}-${lot.lot_id}`} className={`r9-rise w-[68%] shrink-0 snap-start sm:w-[44%] md:w-auto ${i >= 8 ? "md:hidden" : ""}`} style={{ animationDelay: `${Math.min(i, 7) * 50}ms` }}>
                <StockCard lot={lot} />
              </div>
            ))}
          </div>
        )}
      <Link to="/stock" className="r9-btn r9-btn-outline mt-5 w-full sm:w-auto" data-testid="landing-see-all-stock">See all stock <ArrowRight className="h-5 w-5" /></Link>
    </div>
  );
};
