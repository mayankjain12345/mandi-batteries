import { useState } from "react";
import { Reveal, img } from "@/components/landing/motion";

const TILES = [
  ["type-lead-acid-automotive", "Car and truck batteries", "Lead-acid starter batteries from cars, trucks, tractors and two-wheelers.", "Lead, plastic case"],
  ["type-lead-acid-inverter", "Inverter batteries", "Flat-plate and tubular inverter batteries from homes and shops.", "Lead, plastic case"],
  ["type-lead-acid-ups", "UPS batteries", "Sealed lead-acid batteries from UPS units, telecom and battery banks.", "Lead, plastic case"],
  ["type-erickshaw", "E-rickshaw batteries", "Lead-acid and lithium battery sets from e-rickshaws.", "Lead, or lithium black mass"],
  ["type-li-ion-laptop", "Laptop batteries", "Lithium-ion laptop packs, any brand.", "Cobalt, nickel, lithium, copper"],
  ["type-li-ion-phone", "Phone batteries", "Lithium-ion mobile phone and power bank cells.", "Cobalt, lithium, copper"],
  ["type-li-ion-ev", "EV battery packs", "Lithium-ion packs from electric scooters, cars and e-rickshaws.", "Lithium, nickel, cobalt, copper, aluminium"],
  ["type-li-ion-power-tool", "Power tool batteries", "Lithium-ion packs from drills and other cordless tools.", "Nickel, cobalt, lithium, copper"],
  ["type-nickel-based", "Nickel batteries", "Nickel-cadmium and nickel-metal hydride cells and packs.", "Nickel, cadmium, steel"],
];

export const BatteryTiles = () => {
  const [open, setOpen] = useState(null);
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4" data-testid="battery-tiles">
      {TILES.map(([file, name, take, recovered], i) => {
        const on = open === file;
        return (
          <Reveal key={file} delay={(i % 3) * 90}>
            <button onClick={() => setOpen(on ? null : file)} aria-expanded={on} data-testid={`battery-tile-${file}`}
              className="group relative block aspect-square w-full overflow-hidden rounded-xl bg-slate-800 text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-emerald-500">
              <img src={img(file, 480)} alt={`Used ${name.toLowerCase()}`} width="480" height="480" loading="lazy" decoding="async"
                className={`absolute inset-0 h-full w-full object-cover transition-transform duration-500 [@media(hover:hover)]:group-hover:scale-105 ${on ? "scale-105" : ""}`} />
              <span className={`absolute inset-x-0 bottom-0 bg-[#0b1a11]/80 px-3 py-2.5 text-base font-bold text-white transition-opacity duration-200 [@media(hover:hover)]:group-hover:opacity-0 ${on ? "opacity-0" : ""}`} data-testid={`battery-tile-name-${file}`}>{name}</span>
              <span className={`absolute inset-0 flex flex-col gap-1 overflow-y-auto bg-[#0b1a11]/90 p-3 text-white transition-opacity duration-300 [@media(hover:hover)]:group-hover:opacity-100 sm:p-4 ${on ? "opacity-100" : "opacity-0"}`} data-testid={`battery-tile-info-${file}`}>
                <span className="mt-auto text-sm font-bold sm:text-base">{name}</span>
                <span className="text-[13px] leading-snug text-white/90 sm:text-sm">{take}</span>
                <span className="mb-auto text-[13px] leading-snug sm:text-sm"><span className="font-bold text-emerald-300">Recovered: </span>{recovered}</span>
              </span>
            </button>
          </Reveal>
        );
      })}
    </div>
  );
};
