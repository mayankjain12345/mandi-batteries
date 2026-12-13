BATTERY_TYPES = [
    {"id": "lead_acid_automotive", "label": "Lead-acid: automotive"},
    {"id": "lead_acid_inverter", "label": "Lead-acid: inverter"},
    {"id": "lead_acid_ups", "label": "Lead-acid: UPS"},
    {"id": "li_ion_laptop", "label": "Lithium-ion: laptop"},
    {"id": "li_ion_phone", "label": "Lithium-ion: phone"},
    {"id": "li_ion_ev", "label": "Lithium-ion: EV"},
    {"id": "li_ion_power_tool", "label": "Lithium-ion: power tool"},
    {"id": "nickel_based", "label": "Nickel-based"},
    {"id": "other", "label": "Other"},
]

SUPPLIER_TYPES = [
    {"id": "scrap_dealer", "label": "Scrap dealer"},
    {"id": "collector", "label": "Collector"},
    {"id": "aggregator", "label": "Aggregator"},
    {"id": "oem", "label": "OEM"},
]

BUYER_TYPES = [
    {"id": "factory", "label": "Factory"},
    {"id": "agent", "label": "Agent"},
]

VOLUME_UNITS = [{"id": "tons", "label": "Tons"}, {"id": "units", "label": "Units"}]

STATES = [
    "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana",
    "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur",
    "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana",
    "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
    "Andaman and Nicobar Islands", "Chandigarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi",
    "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
]

OPTIONS = {
    "battery_types": BATTERY_TYPES,
    "supplier_types": SUPPLIER_TYPES,
    "buyer_types": BUYER_TYPES,
    "volume_units": VOLUME_UNITS,
    "states": STATES,
}
