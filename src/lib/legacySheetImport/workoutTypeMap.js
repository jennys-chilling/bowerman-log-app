/** Map legacy Bowerman sheet workout tokens to app workout_type / session_type values. */

const TOKEN_MAP = {
  off: 'Off',
  'run or off': 'Easy Run',
  'run or x-train': 'Easy Run',
  'x-train or off': 'X-Train > Other',
  run: 'Easy Run',
  recovery: 'Easy Run',
  'easy run': 'Easy Run',
  boost: 'Boost',
  race: 'Race',
  strides: 'Easy Run', // strides often paired; solo strides → easy + strides flag
  intervals: 'Workout > Intervals',
  'tempo repeats': 'Workout > Tempo Repeats',
  tempo: 'Workout > Tempo',
  hills: 'Workout > Hills',
  fartlek: 'Workout > Fartlek',
  'track fartlek': 'Workout > Track Fartlek',
  'regular lr': 'Long Run > Regular LR',
  'structured lr': 'Long Run > Structured LR',
  'specific lr': 'Long Run > Specific LR',
  'long run': 'Long Run > Regular LR',
  'x-train': 'X-Train > Other',
  xtrain: 'X-Train > Other',
  elliptical: 'X-Train > Elliptical',
  bike: 'X-Train > Bike',
  swim: 'X-Train > Swim',
  ski: 'X-Train > Ski',
  lift: 'Off',
  tbd: 'Easy Run',
  travel: 'Off',
  'mile time trial': 'Workout > Intervals',
  'moderate run': 'Easy Run',
  'intervals or lr': 'Workout > Intervals',
};

const STRIDE_TOKENS = new Set(['strides']);

export const mapLegacyShoeType = (raw = '') => {
  const value = String(raw || '').trim().toLowerCase();
  if (!value) return 'Trainer';
  if (value.includes('spike')) return 'Spike';
  if (value.includes('trail')) return 'Trail';
  if (value.includes('race') || value.includes('flat')) return 'Racing Flat';
  if (value.includes('workout') || value.includes('tempo') || value.includes('super')) return 'Workout';
  if (value.includes('trainer') || value.includes('daily') || value.includes('easy')) return 'Trainer';
  return 'Trainer';
};

export const splitLegacyWorkoutTokens = (raw = '') => (
  String(raw || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
);

export const mapLegacyWorkoutToken = (token = '') => {
  const normalized = String(token || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!normalized) {
    return { type: null, strides: false, unknown: false };
  }

  const mapped = TOKEN_MAP[normalized];
  if (mapped) {
    return {
      type: mapped,
      strides: STRIDE_TOKENS.has(normalized),
      unknown: false,
    };
  }

  // Fuzzy contains checks
  if (normalized.includes('tempo repeat')) return { type: 'Workout > Tempo Repeats', strides: false, unknown: false };
  if (normalized.includes('interval')) return { type: 'Workout > Intervals', strides: false, unknown: false };
  if (normalized.includes('structured lr')) return { type: 'Long Run > Structured LR', strides: false, unknown: false };
  if (normalized.includes('specific lr')) return { type: 'Long Run > Specific LR', strides: false, unknown: false };
  if (normalized.includes('regular lr') || normalized.includes('long run')) {
    return { type: 'Long Run > Regular LR', strides: false, unknown: false };
  }
  if (normalized.includes('x-train') || normalized.includes('xtrain')) {
    return { type: 'X-Train > Other', strides: false, unknown: false };
  }
  if (normalized.includes('hill')) return { type: 'Workout > Hills', strides: false, unknown: false };
  if (normalized === 'run' || normalized.includes('run')) {
    return { type: 'Easy Run', strides: false, unknown: false };
  }

  return { type: null, strides: false, unknown: true, raw: token };
};

export const mapLegacyWorkoutTypes = (raw = '') => {
  const tokens = splitLegacyWorkoutTokens(raw);
  const types = [];
  let strides = false;
  const unknown = [];

  tokens.forEach((token) => {
    const mapped = mapLegacyWorkoutToken(token);
    if (mapped.strides) strides = true;
    if (mapped.unknown) unknown.push(token);
    if (mapped.type && !types.includes(mapped.type)) {
      types.push(mapped.type);
    }
  });

  // "Strides" alone → Easy Run + strides
  if (types.length === 0 && strides) {
    types.push('Easy Run');
  }

  return { types, strides, unknown, tokens };
};

export const parseMileageTarget = (raw = '') => {
  const text = String(raw || '').trim();
  if (!text) return { min: null, max: null };

  const range = text.match(/(\d+(?:\.\d+)?)\s*[-–—to]+\s*(\d+(?:\.\d+)?)/i);
  if (range) {
    return { min: Number(range[1]), max: Number(range[2]) };
  }

  const single = text.match(/(\d+(?:\.\d+)?)/);
  if (single) {
    const value = Number(single[1]);
    return { min: value, max: value };
  }

  return { min: null, max: null };
};
