import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Camera, ClipboardCheck, Handshake, PackageSearch, Send } from "lucide-react";
import { Reveal } from "@/components/landing/motion";

const SIDES = {
  sell: {
    tab: "I sell batteries", cta: "Start selling", to: "/signin?intent=supplier",
    steps: [
      [ClipboardCheck, "Register your business", "Give your business details, GST and PAN. The R9 team checks them."],
      [Camera, "Add your stock", "Tell R9 what batteries you have, in English, Hindi or Hinglish, and add photos."],
      [Handshake, "R9 takes it from there", "The R9 team reviews your lot and puts it live. Buyers deal with R9, not with you directly."],
    ],
  },
  buy: {
    tab: "I buy batteries", cta: "Start buying", to: "/signin?intent=buyer",
    steps: [
      [ClipboardCheck, "Register your company", "Give your company details, GST and PAN. The R9 team checks them."],
      [PackageSearch, "See live stock", "Battery lots with photos, type, brand, quantity and condition, nearest to your plant first."],
      [Send, "Ask R9 for the lot", "Tell R9 which lot and how much you need. R9 handles the deal with the supplier."],
    ],
  },
};

export const HowItWorks = ({ sellTo, buyTo }) => {
  const [side, setSide] = useState("sell");
  const s = SIDES[side];
  return (
    <div data-testid="landing-how">
      <div className="inline-flex w-full rounded-xl border border-slate-300 bg-white p-1 sm:w-auto" role="tablist" aria-label="Choose seller or buyer">
        {Object.entries(SIDES).map(([id, v]) => (
          <button key={id} role="tab" aria-selected={side === id} onClick={() => setSide(id)} data-testid={`how-tab-${id}`}
            className={`min-h-[48px] flex-1 rounded-lg px-5 text-base font-bold transition-colors sm:flex-none ${side === id ? "bg-emerald-700 text-white" : "text-slate-700 hover:bg-slate-100"}`}>{v.tab}</button>
        ))}
      </div>
      <ol key={side} className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-3 md:gap-4" role="tabpanel" data-testid={`how-panel-${side}`}>
        {s.steps.map(([Icon, head, text], i) => (
          <Reveal as="li" key={head} delay={i * 120} data-testid={`how-step-${i + 1}`}>
            <div className="r9-rise h-full rounded-xl border border-slate-200 bg-white p-5" style={{ animationDelay: `${i * 80}ms` }}>
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-700 text-base font-bold text-white">{i + 1}</span>
              <Icon className="h-6 w-6 text-emerald-700" />
            </div>
            <p className="mt-3 text-lg font-bold text-slate-900">{head}</p>
            <p className="mt-1 text-base text-slate-600">{text}</p>
            </div>
          </Reveal>
        ))}
      </ol>
      <Link to={(side === "sell" ? sellTo : buyTo) || s.to} className="r9-btn r9-btn-primary mt-5 w-full sm:w-auto" data-testid="how-cta">{s.cta} <ArrowRight className="h-5 w-5" /></Link>
    </div>
  );
};
