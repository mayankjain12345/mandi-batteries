"""Built-in battery reference sheet: used in the assistant prompt and as a fallback for listing cards."""

_LEAD_SAFETY = [
    "Keep batteries upright and do not drain or pour out the acid.",
    "Leaking or cracked batteries go in an acid-proof, leak-proof tray or drum. The acid is corrosive and burns skin and eyes.",
    "Wear rubber gloves and eye protection. Soak up spilled acid with soda ash, lime or baking soda.",
    "Do not break open batteries. Lead dust is poisonous.",
    "Cover or separate terminals so they cannot short. Keep away from sparks and flames.",
]
_LEAD_RECOVER = [
    {"material": "Lead", "note": "About 55-65% of battery weight (grids and paste). A proper smelter recovers most of it."},
    {"material": "Plastic (polypropylene)", "note": "Case and lid, about 5-8% of weight. Washed and re-granulated."},
    {"material": "Sulphuric acid", "note": "Neutralised or converted by the recycler. Not for sale as scrap."},
]
_LEAD_RECYCLER = "Authorised lead-acid battery recycler / secondary lead smelter registered under the Battery Waste Management Rules."

_LI_SAFETY = [
    "Do not puncture, crush, open or charge scrap lithium-ion batteries.",
    "Swollen or damaged cells: keep them apart from other stock, do not stack or press them, and store in dry sand or vermiculite in a metal container with a loose lid.",
    "Tape over terminals and connectors to prevent short circuits.",
    "Store in a cool, dry, ventilated place away from sunlight and anything that burns.",
    "If a cell smokes or catches fire, move away from the fumes and use plenty of water or sand.",
]
_LI_RECYCLER = "Authorised lithium-ion battery recycler (shredding to black mass and hydrometallurgical refining)."

REFERENCE = {
    "lead_acid_automotive": {
        "chemistry": "Lead-acid, flooded or maintenance-free starter (SLI) battery",
        "typical": "12 V (6 cells). Cars 35-100 Ah, trucks and tractors up to 150-200 Ah. About 10-60 kg each.",
        "recoverable": _LEAD_RECOVER, "recycler": _LEAD_RECYCLER, "safety": _LEAD_SAFETY,
    },
    "lead_acid_inverter": {
        "chemistry": "Lead-acid, usually tall tubular deep-cycle",
        "typical": "12 V, 100-220 Ah. Heavy: about 30-70 kg each, so more lead per battery than car batteries.",
        "recoverable": _LEAD_RECOVER, "recycler": _LEAD_RECYCLER, "safety": _LEAD_SAFETY,
    },
    "lead_acid_ups": {
        "chemistry": "Sealed lead-acid (VRLA / SMF, AGM or gel)",
        "typical": "12 V blocks from 7 Ah (about 2-2.5 kg) to 200 Ah; large telecom or UPS banks use 2 V cells.",
        "recoverable": _LEAD_RECOVER, "recycler": _LEAD_RECYCLER,
        "safety": ["Sealed, but can still leak acid if cracked. Do not open the vents."] + _LEAD_SAFETY[1:],
    },
    "li_ion_laptop": {
        "chemistry": "Lithium-ion packs of 18650 or pouch cells (LCO / NMC)",
        "typical": "10.8-14.8 V packs, about 2-6 Ah (30-90 Wh).",
        "recoverable": [
            {"material": "Cobalt", "note": "Main value in LCO / NMC cells, recovered from black mass."},
            {"material": "Lithium", "note": "Recovered as lithium salt by hydrometallurgy."},
            {"material": "Nickel", "note": "Present in NMC cells."},
            {"material": "Copper and aluminium", "note": "Foils, tabs and wiring."},
            {"material": "Plastic and circuit board", "note": "Pack casing and protection board."},
        ],
        "recycler": _LI_RECYCLER, "safety": _LI_SAFETY,
    },
    "li_ion_phone": {
        "chemistry": "Lithium-ion polymer pouch cell (mostly LCO)",
        "typical": "Single cell 3.7-3.85 V, about 2-5 Ah.",
        "recoverable": [
            {"material": "Cobalt", "note": "Phone cells are cobalt-rich."},
            {"material": "Lithium", "note": "Recovered as lithium salt."},
            {"material": "Copper and aluminium", "note": "Foils and tabs."},
        ],
        "recycler": _LI_RECYCLER,
        "safety": ["Pouch cells swell and puncture easily. Never press or bend them."] + _LI_SAFETY,
    },
    "li_ion_ev": {
        "chemistry": "Lithium-ion traction pack, NMC or LFP",
        "typical": "Two- and three-wheelers 48-72 V; cars about 300-800 V. Modules of 20-100+ Ah.",
        "recoverable": [
            {"material": "Lithium", "note": "Recovered from both NMC and LFP."},
            {"material": "Nickel and cobalt", "note": "Only in NMC / NCA packs. LFP has none, so its value is lower."},
            {"material": "Copper and aluminium", "note": "Busbars, foils, cables and casing."},
            {"material": "Steel and electronics", "note": "Pack housing and battery management system."},
        ],
        "recycler": _LI_RECYCLER + " Must be equipped to discharge and dismantle high-voltage packs.",
        "safety": ["High voltage: packs can give a deadly shock. Only trained people should open or dismantle them."] + _LI_SAFETY,
    },
    "li_ion_power_tool": {
        "chemistry": "Lithium-ion packs of high-power 18650 / 21700 cells (NMC / NCA)",
        "typical": "10.8-20 V (some 36-40 V), about 1.5-6 Ah.",
        "recoverable": [
            {"material": "Nickel and cobalt", "note": "From NMC / NCA cells."},
            {"material": "Lithium", "note": "Recovered as lithium salt."},
            {"material": "Copper and aluminium", "note": "Foils and tabs."},
            {"material": "Plastic", "note": "Pack casing."},
        ],
        "recycler": _LI_RECYCLER, "safety": _LI_SAFETY,
    },
    "nickel_based": {
        "chemistry": "Nickel-cadmium (NiCd) or nickel-metal hydride (NiMH)",
        "typical": "1.2 V per cell. Packs for tools, emergency lights and industrial standby; hybrid car NiMH packs about 100-300 V.",
        "recoverable": [
            {"material": "Nickel", "note": "Main recoverable metal in both types."},
            {"material": "Cadmium", "note": "Only in NiCd. Toxic, must go to an authorised recycler."},
            {"material": "Cobalt and rare earths", "note": "Small amounts in NiMH."},
            {"material": "Steel", "note": "Cell cans and casing."},
        ],
        "recycler": "Authorised recycler that handles nickel-cadmium and nickel-metal hydride batteries.",
        "safety": [
            "The electrolyte is caustic potash (alkali) and burns skin and eyes. Wear gloves and eye protection.",
            "Cadmium in NiCd batteries is poisonous. Do not break, burn or grind the cells.",
            "Cover terminals to prevent short circuits and store in a dry place.",
        ],
    },
    "other": {
        "chemistry": "Unknown or mixed chemistry",
        "typical": "Ask the supplier what is printed on the label (chemistry, voltage, capacity).",
        "recoverable": [{"material": "To be confirmed", "note": "Depends on the chemistry. The R9 team will check."}],
        "recycler": "Authorised battery recycler for the confirmed chemistry.",
        "safety": [
            "Keep different battery types separate until the chemistry is known.",
            "Cover terminals, keep dry, and do not open, crush or burn the batteries.",
        ],
    },
}


def reference_text() -> str:
    out = []
    for key, r in REFERENCE.items():
        rec = "; ".join(f"{m['material']} ({m['note']})" for m in r["recoverable"])
        out.append(
            f"### {key}\nChemistry: {r['chemistry']}\nTypical: {r['typical']}\nRecoverable: {rec}\n"
            f"Suitable recycler: {r['recycler']}\nHandling and safety: " + " ".join(r["safety"])
        )
    return "\n\n".join(out)
