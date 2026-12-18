import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addDaysISO, todayISO, weekdayShort } from '../server/dates.js';
import { buildSeed } from '../server/fixtures.js';
import {
  checklistWith,
  calculateGrade,
  conditionScore,
} from '../server/grade.js';
import { certificatePdf } from '../server/pdf.js';
import { bookingWindows } from '../server/windows.js';

function graded(name) {
  const home = buildSeed().find((item) => item.homeownerName === name);
  assert.ok(home, name);
  return calculateGrade({
    checklist: home.inspection.checklist,
    roofAgeYears: home.roofAgeYears,
    material: home.material,
  });
}

describe('roof health grade', () => {
  it('scores the seeded Louisiana homes A through D, with the invite left ungraded', () => {
    assert.equal(graded('Marlene Boudreaux').grade, 'A');
    assert.equal(graded('Marlene Boudreaux').adjustedScore, 100);
    assert.equal(graded('James and Anita Landry').grade, 'B');
    assert.equal(graded('Claire Hebert').grade, 'C');
    assert.equal(graded('Robert "Bobby" Thibodeaux').grade, 'D');
    const invite = buildSeed().find((item) => item.homeownerName === 'Elise Navarro');
    assert.equal(invite.inspection, null);
    assert.equal(invite.renewalDate, addDaysISO(todayISO(), 75));
  });

  it('uses the published point values and grade bands', () => {
    const fiveFair = checklistWith({
      pipe_boots: 'fair',
      moss_algae: 'fair',
      gutters: 'fair',
      valleys: 'fair',
      granule_loss: 'fair',
    });
    assert.equal(conditionScore(fiveFair), 90);
    assert.equal(calculateGrade({ checklist: fiveFair, roofAgeYears: 5, material: 'architectural' }).grade, 'A');

    const threeFair = checklistWith({
      pipe_boots: 'fair',
      moss_algae: 'fair',
      gutters: 'fair',
    });
    const justUnderA = calculateGrade({ checklist: threeFair, roofAgeYears: 11, material: 'architectural' });
    assert.equal(justUnderA.adjustedScore, 89);
    assert.equal(justUnderA.grade, 'B');

    const tenFair = checklistWith(Object.fromEntries(
      ['front_slope', 'rear_slope', 'side_slopes', 'ridge_caps', 'hip_caps', 'pipe_boots', 'valleys', 'gutters', 'moss_algae', 'granule_loss']
        .map((key) => [key, 'fair']),
    ));
    const lowB = calculateGrade({ checklist: tenFair, roofAgeYears: 11, material: 'architectural' });
    assert.equal(lowB.adjustedScore, 75);
    assert.equal(lowB.grade, 'B');

    const eightFair = checklistWith(Object.fromEntries(
      ['front_slope', 'rear_slope', 'ridge_caps', 'pipe_boots', 'valleys', 'gutters', 'moss_algae', 'granule_loss']
        .map((key) => [key, 'fair']),
    ));
    const highC = calculateGrade({ checklist: eightFair, roofAgeYears: 14, material: 'architectural' });
    assert.equal(highC.adjustedScore, 74);
    assert.equal(highC.grade, 'C');

    const fairAll = calculateGrade({
      checklist: checklistWith({
        front_slope: 'fair', rear_slope: 'fair', side_slopes: 'fair', ridge_caps: 'fair', hip_caps: 'fair',
        pipe_boots: 'fair', pipe_boot_seals: 'fair', exposed_nails_field: 'fair', exposed_nails_ridge: 'fair',
        step_flashing: 'fair', chimney_flashing: 'fair', valleys: 'fair', valley_debris: 'fair', gutters: 'fair',
        gutter_debris: 'fair', moss_algae: 'fair', granule_loss: 'fair', overhanging_limbs: 'fair',
        deck_soft_spots: 'fair', roof_age_documented: 'fair',
      }),
      roofAgeYears: 11,
      material: 'architectural',
    });
    assert.equal(fairAll.adjustedScore, 55);
    assert.equal(fairAll.grade, 'C');

    const eighteenFair = checklistWith({
      front_slope: 'fair', rear_slope: 'fair', side_slopes: 'fair', ridge_caps: 'fair', hip_caps: 'fair',
      pipe_boots: 'fair', pipe_boot_seals: 'fair', exposed_nails_field: 'fair', exposed_nails_ridge: 'fair',
      step_flashing: 'fair', chimney_flashing: 'fair', valleys: 'fair', valley_debris: 'fair', gutters: 'fair',
      gutter_debris: 'fair', moss_algae: 'fair', granule_loss: 'fair', overhanging_limbs: 'fair',
    });
    const highD = calculateGrade({ checklist: eighteenFair, roofAgeYears: 14, material: 'architectural' });
    assert.equal(highD.adjustedScore, 54);
    assert.equal(highD.grade, 'D');
  });

  it('will not call a 19-year 3-tab roof renewal-ready', () => {
    const sound = calculateGrade({
      checklist: checklistWith({}),
      roofAgeYears: 19,
      material: '3-tab',
    });
    assert.equal(sound.agePenalty, 30);
    assert.equal(sound.adjustedScore, 70);
    assert.equal(sound.grade, 'C');

    const worn = calculateGrade({
      checklist: checklistWith({ granule_loss: 'poor', front_slope: 'poor' }),
      roofAgeYears: 19,
      material: '3-tab',
    });
    assert.equal(worn.grade, 'D');

    const metal = calculateGrade({
      checklist: checklistWith({}),
      roofAgeYears: 20,
      material: 'metal',
    });
    assert.equal(metal.agePenalty, 25);
    assert.equal(metal.grade, 'B');
  });

  it('treats not-applicable items as full points and rejects a bad checklist', () => {
    const withNa = calculateGrade({
      checklist: checklistWith({ chimney_flashing: 'na' }),
      roofAgeYears: 4,
      material: 'architectural',
    });
    assert.equal(withNa.conditionScore, 100);
    assert.throws(() => conditionScore([{ key: 'front_slope', rating: 'good' }]), /20 inspection points/);
    assert.throws(
      () => calculateGrade({ checklist: checklistWith({ front_slope: 'great' }), roofAgeYears: 4, material: 'architectural' }),
      /invalid rating/,
    );
    assert.throws(
      () => calculateGrade({ checklist: checklistWith({}), roofAgeYears: 81, material: 'architectural' }),
      /Roof age/,
    );
    assert.throws(
      () => calculateGrade({ checklist: checklistWith({}), roofAgeYears: 8, material: 'slate' }),
      /material/,
    );
  });
});

describe('booking windows', () => {
  it('starts tomorrow and skips Sunday', () => {
    const windows = bookingWindows(new Date('2026-12-18T15:00:00Z'), 6);
    assert.equal(windows[0].date, '2026-12-19');
    assert.equal(windows[0].slot, 'am');
    assert.equal(windows[1].slot, 'pm');
    assert.equal(windows[2].date, '2026-12-21');
    assert.ok(windows.every((window) => weekdayShort(window.date) !== 'Sun'));
    assert.match(windows[0].label, /Morning 8–12/);
  });
});

describe('certificate pdf', () => {
  it('builds a one-page PDF whose xref offsets point at the objects', () => {
    const pdf = certificatePdf({
      number: 'RP-2026-00007',
      issuedLabel: 'December 18, 2026, 9:00 AM CST',
      agencyName: 'Bayou Heritage Insurance',
      agencyArea: 'Ascension Parish, LA',
      partnerName: 'Cypress Roofing Service Division',
      partnerArea: 'Gonzales / Baton Rouge, LA',
      homeownerName: 'Marlene Boudreaux',
      address: '1842 N Ashland Dr',
      city: 'Gonzales',
      state: 'LA',
      zip: '70737',
      parish: 'Ascension',
      roofLine: 'Architectural shingle · 6 years · installed 2020',
      grade: 'A',
      gradeLabel: 'Sound — maintenance record supports the renewal file',
      scoreLine: 'Condition 100/100, age adjustment -0, adjusted 100.',
      tasks: ['Sealed 4 ridge-cap nails'],
      openFlags: [],
      disclaimer: 'This certificate records roof age. RoofPass does not apply a discount, file a claim, or decide coverage.',
      service: 'Service-tech maintenance visit. Not a storm solicitation.',
    }).toString('latin1');

    assert.ok(pdf.startsWith('%PDF-1.4\n'));
    assert.ok(pdf.includes('RP-2026-00007'));
    assert.ok(pdf.includes('Marlene Boudreaux'));
    assert.ok(pdf.trimEnd().endsWith('%%EOF'));
    const xrefPos = Number(pdf.split('startxref\n')[1].match(/\d+/)[0]);
    assert.equal(pdf.slice(xrefPos, xrefPos + 4), 'xref');
    const lines = pdf.slice(xrefPos).split('\n');
    for (let index = 0; index < 7; index += 1) {
      const offset = Number(lines[index + 3].slice(0, 10));
      assert.ok(pdf.slice(offset).startsWith(`${index + 1} 0 obj`), `object ${index + 1}`);
    }
  });
});
