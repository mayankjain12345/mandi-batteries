import { useState } from "react";
import { EyeOff, Factory, Recycle, Store } from "lucide-react";
import { Reveal } from "@/components/landing/motion";

const NODES = [
  { id: "supplier", Icon: Store, name: "Supplier", line: "Scrap dealer, collector, aggregator or OEM",
    points: ["Registers with GST and PAN.", "Lists battery stock with photos by chatting with the R9 assistant.", "Deals only with R9. Never sees who the buyer is."] },
  { id: "r9", Icon: Recycle, name: "R9", line: "Sits in the middle of every deal",
    points: ["Verify: checks every supplier and buyer before they can trade.", "Approve: reviews each lot before it goes live.", "Match: takes the buyer's request and arranges stock, combining lots if needed.", "Track: follows each lot and request from listing to sale."] },
  { id: "buyer", Icon: Factory, name: "Buyer", line: "Recycling factory or agent",
    points: ["Registers with GST and PAN.", "Sees live lots with photos, quantity, condition and an approximate distance.", "Asks R9 for a lot. Never sees the supplier's name, address, phone or price."] },
];

const Line = () => (
  <div className="flex items-center justify-center md:flex-1" aria-hidden="true">
    <div className="h-6 w-[3px] rounded bg-emerald-700/60 md:h-[3px] md:w-full" />
  </div>
);

export const FlowDiagram = () => {
  const [open, setOpen] = useState("r9");
  const node = NODES.find((n) => n.id === open);
  return (
    <div data-testid="landing-flow">
      <div className="flex flex-col items-stretch gap-2 md:flex-row md:items-center md:gap-3">
        {NODES.map((n, i) => (
          <div key={n.id} className="contents">
            {i > 0 && <Line />}
            <Reveal delay={i * 180} className="md:w-[26%]">
              <button onClick={() => setOpen(n.id)} aria-pressed={open === n.id} aria-controls="flow-panel" data-testid={`flow-node-${n.id}`}
                className={`r9-lift flex w-full items-center gap-3 rounded-xl border-2 p-4 text-left ${open === n.id ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-300 bg-white text-slate-900"}`}>
                <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-lg ${open === n.id ? "bg-white/15" : "bg-emerald-50 text-emerald-700"}`}><n.Icon className="h-6 w-6" /></span>
                <span className="min-w-0"><span className="block text-lg font-bold">{n.name}</span><span className={`block text-sm ${open === n.id ? "text-white/85" : "text-slate-600"}`}>{n.line}</span></span>
              </button>
            </Reveal>
          </div>
        ))}
      </div>
      <p className="mt-2 text-sm text-slate-500">Tap a box to see what happens there.</p>
      <div id="flow-panel" key={open} className="r9-rise mt-3 rounded-xl border border-slate-200 bg-white p-5" aria-live="polite" data-testid="flow-panel">
        <p className="text-lg font-bold text-slate-900">{node.name}</p>
        <ul className="mt-2 space-y-2 text-base text-slate-700">
          {node.points.map((p) => <li key={p} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-700" />{p}</li>)}
        </ul>
      </div>
      <Reveal className="mt-4 flex items-start gap-3 rounded-xl border-2 border-emerald-700 bg-emerald-50 p-4" data-testid="flow-privacy">
        <EyeOff className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700" />
        <p className="text-base text-slate-800"><span className="font-bold">Your details stay private.</span> Supplier and buyer never see each other. Only the R9 team knows both sides.</p>
      </Reveal>
    </div>
  );
};
