import { formatDate, labelOf, useOptions } from "@/lib/api";

const Row = ({ label, value, mono, testId }) => (
  <div className="py-3">
    <dt className="r9-label">{label}</dt>
    <dd className={`mt-1 break-words text-base text-slate-900 ${mono ? "font-mono" : ""}`} data-testid={testId}>{value || "-"}</dd>
  </div>
);

export const OrgDetails = ({ org, admin = false }) => {
  const options = useOptions();
  if (!options) return null;
  const supplier = org.kind === "supplier";
  const types = supplier ? options.supplier_types : options.buyer_types;
  return (
    <dl className="grid gap-x-8 divide-y divide-slate-100 sm:grid-cols-2 sm:divide-y-0" data-testid="org-details">
      <Row label={supplier ? "Business name" : "Company name"} value={org.name} testId="detail-name" />
      <Row label={supplier ? "Supplier type" : "Buyer type"} value={labelOf(types, org.org_type)} testId="detail-type" />
      <Row label="Contact person" value={org.contact_person} testId="detail-contact-person" />
      <Row label="Mobile number" value={org.mobile} mono testId="detail-mobile" />
      <Row label="Email" value={org.email} testId="detail-email" />
      <Row label={supplier ? "Address" : "Plant or delivery location"} value={org.address} testId="detail-address" />
      <Row label="City" value={org.city} testId="detail-city" />
      <Row label="State" value={org.state} testId="detail-state" />
      <Row label="Pincode" value={org.pincode} mono testId="detail-pincode" />
      <Row label="GST number" value={org.gstin} mono testId="detail-gstin" />
      <Row label="PAN" value={org.pan} mono testId="detail-pan" />
      <Row label={supplier ? "Batteries dealt in" : "Batteries bought"} value={org.materials.map((m) => labelOf(options.battery_types, m)).join(", ")} testId="detail-materials" />
      {org.monthly_volume && <Row label="Approximate monthly volume" value={`${org.monthly_volume.value} ${org.monthly_volume.unit}`} testId="detail-volume" />}
      {admin && <Row label="Location lookup" value={org.geo_precision === "pincode" ? "Matched to exact pincode" : "Matched to pincode area (first 3 digits)"} testId="detail-geo" />}
      {admin && <Row label="Registered on" value={formatDate(org.created_at)} testId="detail-created" />}
    </dl>
  );
};
