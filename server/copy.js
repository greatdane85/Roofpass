export const MATERIALS = [
  { value: 'architectural', label: 'Architectural shingle' },
  { value: '3-tab', label: '3-tab shingle' },
  { value: 'metal', label: 'Metal' },
  { value: 'tile', label: 'Tile' },
  { value: 'unknown', label: 'Unknown — not documented' },
];

export function materialLabel(value) {
  return MATERIALS.find((item) => item.value === value)?.label || 'Not documented yet';
}

export const GRADE_LABELS = {
  A: 'Sound — maintenance record supports the renewal file',
  B: 'Maintain — minor wear documented, tune-up on file',
  C: 'Action needed — clear aerial-risk items before renewal',
  D: 'Age and wear risk — underwriting non-renewal exposure',
};

export const GRADE_WORDS = {
  A: 'Sound',
  B: 'Maintain',
  C: 'Action needed',
  D: 'Age / wear risk',
};

export const TUNEUP_PRESETS = [
  'Sealed 6 exposed nails',
  'Replaced 2 cracked neoprene pipe boots',
  'Cleared rear valley debris',
  'Cleared gutter debris at the downspout',
  'Resealed pipe boot collars',
  'Reset a lifted ridge-cap shingle',
];

export const QUOTE_PRESETS = [
  { description: 'Seal exposed nails', quantity: 1, unitCents: 4500 },
  { description: 'Replace neoprene pipe boot', quantity: 1, unitCents: 8500 },
  { description: 'Architectural shingle replacement, per square', quantity: 1, unitCents: 42500 },
];

export const COMPLIANCE = {
  short:
    'RoofPass keeps a maintenance record. It does not file claims, appraise losses, or promise a discount a carrier has not already filed.',
  summary: 'Maintenance record only. No claims, no unfiled discounts.',
  value: [
    'Spot aerial non-renewal risks — limbs, staining, worn boots, missing age proof — before a vendor does.',
    'Put roof age, material, and condition in the agency file.',
    'Document homes that may qualify for a credit the carrier has already filed, such as roof age or IBHS FORTIFIED where that credit exists.',
    'Catch small opening points before they become interior water claims.',
  ],
  not: [
    'No claim filing, claim dispute, appraisal, or attorney routing.',
    'No storm-chaser solicitation. Tune-ups are service-tech maintenance.',
    'No promise of an unfiled premium discount.',
  ],
  quote:
    'Retail maintenance price only. This is not an insurance claim, and it is not a request that a carrier pay for the work.',
  certificate:
    'This certificate records roof age, material, and observed condition for the agency file. Where a carrier has already filed a roof-age or IBHS FORTIFIED credit, this is the kind of documentation those credits ask for. RoofPass does not apply a discount, file a claim, appraise a loss, or decide coverage.',
  service:
    'Service-tech maintenance visit. Not a storm solicitation.',
};

export const AGENCY = {
  name: 'Bayou Heritage Insurance',
  area: 'Ascension Parish, LA',
  phone: '(225) 555-0148',
  email: 'desk@bayouheritage.example',
};

export const PARTNER = {
  name: 'Cypress Roofing Service Division',
  area: 'Gonzales / Baton Rouge, LA',
  phone: '(225) 555-0196',
  email: 'service@cypressroofing.example',
  note: 'Annual tune-ups and retail repairs. This desk does not canvass after storms.',
};
