export const CHECKLIST = [
  { key: 'front_slope', group: 'Slopes', label: 'Front slope — shingles seated, no lifted tabs' },
  { key: 'rear_slope', group: 'Slopes', label: 'Rear slope — shingles seated, no lifted tabs' },
  { key: 'side_slopes', group: 'Slopes', label: 'Side slopes — even wear, firm underfoot' },
  { key: 'ridge_caps', group: 'Ridge & hip', label: 'Ridge caps — fastened, sealed, and aligned' },
  { key: 'hip_caps', group: 'Ridge & hip', label: 'Hip caps — fastened, sealed, and aligned' },
  { key: 'pipe_boots', group: 'Penetrations', label: 'Pipe boots — neoprene intact, no cracks' },
  { key: 'pipe_boot_seals', group: 'Penetrations', label: 'Pipe boot seals — collar tight to the pipe' },
  { key: 'exposed_nails_field', group: 'Fasteners', label: 'Field nails — none backing out of the shingle' },
  { key: 'exposed_nails_ridge', group: 'Fasteners', label: 'Ridge and hip nails — heads sealed' },
  { key: 'step_flashing', group: 'Flashing', label: 'Step flashing — lapped into the wall, no gaps' },
  { key: 'chimney_flashing', group: 'Flashing', label: 'Chimney or headwall flashing — counterflashing sound' },
  { key: 'valleys', group: 'Drainage', label: 'Valleys — metal or closed-cut, no open seams' },
  { key: 'valley_debris', group: 'Drainage', label: 'Valleys — clear of leaves and granule piles' },
  { key: 'gutters', group: 'Drainage', label: 'Gutters — secured, pitched, no standing sag' },
  { key: 'gutter_debris', group: 'Drainage', label: 'Gutters and downspouts — flowing, not packed' },
  { key: 'moss_algae', group: 'Surface', label: 'Moss or algae — no thick growth holding water' },
  { key: 'granule_loss', group: 'Surface', label: 'Granule loss — no bald spots in the mat' },
  { key: 'overhanging_limbs', group: 'Site', label: 'Overhanging limbs — clear of the roof plane' },
  { key: 'deck_soft_spots', group: 'Structure', label: 'Decking — firm along the walk path' },
  { key: 'roof_age_documented', group: 'Documentation', label: 'Roof age — permit, invoice, or written estimate on file' },
];

export const RATING_POINTS = { good: 5, fair: 3, poor: 1, na: 5 };

export const GRADE_THRESHOLDS = { A: 90, B: 75, C: 55 };

const WEAR_KEYS = ['front_slope', 'rear_slope', 'side_slopes', 'granule_loss'];

const QUOTE_WEAR_KEYS = new Set([
  'front_slope',
  'rear_slope',
  'side_slopes',
  'granule_loss',
  'pipe_boots',
  'ridge_caps',
  'hip_caps',
  'valleys',
]);

export const FLAG_RULES = [
  {
    key: 'overhanging_limbs',
    code: 'overhanging_limbs',
    title: 'Overhanging limbs',
    detail: 'Limbs are in the roof plane and should be trimmed back before an aerial review.',
  },
  {
    key: 'moss_algae',
    code: 'moss_algae',
    title: 'Moss or algae staining',
    detail: 'Staining is heavy enough to hold water. Wash or treat it before an aerial review.',
  },
  {
    key: 'gutter_debris',
    code: 'gutter_debris',
    title: 'Gutter debris',
    detail: 'Gutters or downspouts are packed and need to be cleared so water leaves the eaves.',
  },
  {
    key: 'pipe_boots',
    code: 'worn_pipe_boots',
    title: 'Worn pipe boots',
    detail: 'Neoprene pipe boots are cracked or loose and should be replaced at the tune-up.',
  },
  {
    key: 'roof_age_documented',
    code: 'missing_roof_age_proof',
    title: 'Missing roof-age proof',
    detail: 'The file still needs a permit, invoice, or written install estimate for the roof age.',
  },
];

export function checklistWith(overrides = {}) {
  return CHECKLIST.map((item) => ({
    key: item.key,
    rating: overrides[item.key] || 'good',
  }));
}

export function groupChecklist(items = CHECKLIST) {
  const groups = [];
  for (const item of items) {
    let group = groups.find((entry) => entry.name === item.group);
    if (!group) {
      group = { name: item.group, items: [] };
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}

export function conditionScore(checklist) {
  if (!Array.isArray(checklist) || checklist.length !== CHECKLIST.length) {
    throw new Error('Checklist must include all 20 inspection points');
  }
  const seen = new Set();
  const byKey = new Map();
  for (const item of checklist) {
    if (!item || seen.has(item.key)) {
      throw new Error('Checklist must include each inspection point once');
    }
    seen.add(item.key);
    byKey.set(item.key, item.rating);
  }
  let total = 0;
  for (const definition of CHECKLIST) {
    const rating = byKey.get(definition.key);
    if (!Object.prototype.hasOwnProperty.call(RATING_POINTS, rating)) {
      throw new Error(`Missing or invalid rating for ${definition.key}`);
    }
    total += RATING_POINTS[rating];
  }
  return total;
}

export function agePenalty(roofAgeYears, material) {
  const age = Number(roofAgeYears);
  if (!Number.isFinite(age) || age < 0 || age > 80) {
    throw new Error('Roof age must be a number from 0 to 80');
  }
  let penalty = 0;
  if (age >= 20) penalty += 30;
  else if (age >= 16) penalty += 20;
  else if (age >= 13) penalty += 10;
  else if (age >= 9) penalty += 5;
  if (material === '3-tab' && age >= 15) penalty += 10;
  if ((material === 'metal' || material === 'tile') && penalty > 0) {
    penalty = Math.max(0, penalty - 5);
  }
  return penalty;
}

export function calculateGrade({ checklist, roofAgeYears, material }) {
  const allowed = new Set(['architectural', '3-tab', 'metal', 'tile', 'unknown']);
  if (!allowed.has(material)) throw new Error('Unknown roof material');
  const condition = conditionScore(checklist);
  const penalty = agePenalty(roofAgeYears, material);
  const adjusted = Math.max(0, Math.min(100, condition - penalty));
  let grade = 'D';
  if (adjusted >= GRADE_THRESHOLDS.A) grade = 'A';
  else if (adjusted >= GRADE_THRESHOLDS.B) grade = 'B';
  else if (adjusted >= GRADE_THRESHOLDS.C) grade = 'C';
  const wearPoor = checklist.some((item) => WEAR_KEYS.includes(item.key) && item.rating === 'poor');
  if (material === '3-tab' && Number(roofAgeYears) >= 18) {
    if (wearPoor || adjusted < 70) grade = 'D';
    else if (grade === 'A' || grade === 'B') grade = 'C';
  }
  return {
    grade,
    conditionScore: condition,
    agePenalty: penalty,
    adjustedScore: adjusted,
  };
}

export function wearFound(checklist) {
  return checklist.some(
    (item) => item.rating === 'poor' || (item.rating === 'fair' && QUOTE_WEAR_KEYS.has(item.key)),
  );
}
