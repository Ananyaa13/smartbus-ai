import fs from 'node:fs';
import assert from 'node:assert/strict';

const core = JSON.parse(fs.readFileSync('public/data/bmtc-core.json', 'utf8'));
const shapes = JSON.parse(fs.readFileSync('public/data/bmtc-shapes.json', 'utf8'));

// 1. Metadata & Attribution check
assert.equal(core.meta.sourceRepo, 'https://github.com/ponraghuram/bmtc-gtfs');
assert.equal(core.meta.isUnofficial, true);
assert.ok(core.meta.routeCount >= 4000, 'Expected >= 4000 BMTC routes');
assert.ok(core.meta.stopCount >= 9000, 'Expected >= 9000 raw GTFS stops');
assert.ok(core.meta.tripCount >= 50000, 'Expected >= 50000 trips');

// 2. Bilingual English + Kannada stop lookup check
const silkBoardStops = new Set(
  core.stops
    .map((s, idx) => ({ s, idx }))
    .filter(({ s }) => s.n.toLowerCase().includes('central silk board'))
    .map(({ idx }) => idx)
);
const hebbalaStops = new Set(
  core.stops
    .map((s, idx) => ({ s, idx }))
    .filter(({ s }) => s.n.toLowerCase().includes('hebbala bridge'))
    .map(({ idx }) => idx)
);
assert.ok(silkBoardStops.size > 0, 'Central Silk Board stop missing');
assert.ok(hebbalaStops.size > 0, 'Hebbala Bridge stop missing');

const knMajestic = core.stops.filter((s) => s.kn && s.kn.includes('ಕೆಂಪೇಗೌಡ'));
const knKadugodi = core.stops.filter((s) => s.kn && s.kn.includes('ಕಾಡುಗೋಡಿ'));
assert.ok(knMajestic.length > 0, 'Kannada Kempegowda stop translation missing');
assert.ok(knKadugodi.length > 0, 'Kannada Kadugodi stop translation missing');

// 3. Route-trip-stop & shape relationship check (500-D & 335-E)
const pat500D = core.patterns.find(
  (p) =>
    p.busNumber === '500-D' &&
    p.stops.some(([idx]) => silkBoardStops.has(idx)) &&
    p.stops.some(([idx]) => hebbalaStops.has(idx))
);
assert.ok(pat500D, 'Expected 500-D pattern connecting Central Silk Board and Hebbala Bridge');
assert.ok(pat500D.departures.length > 50, 'Expected real departure timetable on 500-D');
assert.ok(shapes[pat500D.shapeId]?.length >= 5, 'Expected GTFS shape polyline for 500-D');

const knMajSet = new Set(core.stops.map((s, idx) => (s.kn && s.kn.includes('ಕೆಂಪೇಗೌಡ') ? idx : -1)).filter((x) => x >= 0));
const knKadSet = new Set(core.stops.map((s, idx) => (s.kn && s.kn.includes('ಕಾಡುಗೋಡಿ') ? idx : -1)).filter((x) => x >= 0));
const pat335E = core.patterns.find(
  (p) =>
    p.busNumber === '335-E' &&
    p.stops.some(([idx]) => knMajSet.has(idx)) &&
    p.stops.some(([idx]) => knKadSet.has(idx))
);
assert.ok(pat335E, 'Expected Kannada search to find 335-E between ಕೆಂಪೇಗೌಡ and ಕಾಡುಗೋಡಿ');

// 4. Verify zero orphan stop indices across all patterns
for (const pat of core.patterns) {
  for (const [stopIdx, offset] of pat.stops) {
    assert.ok(stopIdx >= 0 && stopIdx < core.stops.length, `Invalid stopIdx ${stopIdx} on ${pat.id}`);
    assert.ok(Number.isFinite(offset) && offset >= 0, `Invalid offset on ${pat.id}`);
  }
}

// 5. Verify zero paid Google Maps / Gemini API packages in package.json
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
assert.equal(pkg.dependencies['@google/genai'], undefined);
assert.equal(pkg.dependencies['@googlemaps/js-api-loader'], undefined);

console.log('ALL GTFS VERIFICATION CHECKS PASSED:');
console.log(`- Routes: ${core.meta.routeCount}, Patterns: ${core.meta.patternCount}, Stops: ${core.meta.stopCount}, Shapes: ${Object.keys(shapes).length}`);
console.log(`- Verified 500-D (${pat500D.departures.length} trips/day, ${shapes[pat500D.shapeId].length} shape pts) & Kannada 335-E (${pat335E.departures.length} trips/day)`);
