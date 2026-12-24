import {
  countsAsRunMileage,
  getAthleteActivities,
  hasAthleteActivityData,
  makeAthleteSession,
} from '../../components/training/sessionUtils.js';

const METERS_PER_MILE = 1609.344;
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const RUN_SPORTS = new Set(['run', 'trailrun', 'virtualrun']);
const BIKE_SPORTS = new Set([
  'ride',
  'virtualride',
  'ebikeride',
  'emountainbikeride',
  'gravelride',
  'mountainbikeride',
  'handcycle',
  'velomobile',
]);
const SWIM_SPORTS = new Set(['swim']);
const ELLIPTICAL_SPORTS = new Set(['elliptical']);
const SKI_SPORTS = new Set(['nordicski', 'backcountryski', 'alpineski', 'rollerski']);
const LIFT_SPORTS = new Set(['weighttraining']);

const XTRAIN_OTHER_SPORT_LABELS = {
  rowing: 'Rowing',
  virtualrow: 'Rowing',
  stairstepper: 'Stair Climber',
  hike: 'Hike',
  walk: 'Walk',
  kayaking: 'Kayaking',
  canoeing: 'Canoeing',
  standuppaddling: 'Paddleboard',
  rockclimbing: 'Climbing',
  workout: 'Conditioning',
  crossfit: 'CrossFit',
  hiit: 'HIIT',
  yoga: 'Yoga',
  pilates: 'Pilates',
  iceskate: 'Skating',
  inlineskate: 'Inline Skating',
  snowshoe: 'Snowshoe',
  surfing: 'Surfing',
  soccer: 'Soccer',
};

const pad2 = (n) => String(n).padStart(2, '0');

const formatUtcDate = (dateObj) => (
  `${dateObj.getUTCFullYear()}-${pad2(dateObj.getUTCMonth() + 1)}-${pad2(dateObj.getUTCDate())}`
);

/**
 * Parse Strava's `start_date_local` without timezone shifting.
 * Strava formats local wall-clock time with a trailing "Z" (e.g. "2026-12-23T08:14:22Z").
 */
export const parseStravaLocalStart = (activity = {}) => {
  const raw = String(activity.start_date_local || activity.start_date || '').trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})/);

  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const date = `${match[1]}-${match[2]}-${match[3]}`;

  const utcDay = new Date(Date.UTC(year, month - 1, day));
  if (Number.isNaN(utcDay.getTime())) {
    return null;
  }

  const dowIndex = utcDay.getUTCDay(); // 0 = Sun .. 6 = Sat
  const dayOfWeek = WEEKDAY_NAMES[dowIndex];
  const daysSinceMonday = (dowIndex + 6) % 7;
  const mondayUtc = new Date(Date.UTC(year, month - 1, day - daysSinceMonday));
  const weekStartDate = formatUtcDate(mondayUtc);

  return {
    date,
    hour,
    slot: hour < 12 ? 'am' : 'pm',
    dayOfWeek,
    weekStartDate,
    raw,
  };
};

export const mapStravaSportToLog = (activity = {}) => {
  const rawSport = String(activity.sport_type || activity.type || '').trim();
  const normalized = rawSport.toLowerCase().replace(/[\s_-]+/g, '');

  if (!normalized) {
    return null;
  }

  if (RUN_SPORTS.has(normalized)) {
    const workoutCode = Number(activity.workout_type);
    let sessionType = 'Easy Run';
    if (workoutCode === 1) {
      sessionType = 'Race';
    } else if (workoutCode === 2) {
      sessionType = 'Long Run > Regular LR';
    }

    return {
      target: 'session',
      session_type: sessionType,
      xtrain_other: '',
      countsMileage: true,
      rawSport,
    };
  }

  if (BIKE_SPORTS.has(normalized)) {
    return {
      target: 'session',
      session_type: 'X-Train > Bike',
      xtrain_other: '',
      countsMileage: true,
      rawSport,
    };
  }

  if (SWIM_SPORTS.has(normalized)) {
    return {
      target: 'session',
      session_type: 'X-Train > Swim',
      xtrain_other: '',
      countsMileage: false,
      rawSport,
    };
  }

  if (ELLIPTICAL_SPORTS.has(normalized)) {
    return {
      target: 'session',
      session_type: 'X-Train > Elliptical',
      xtrain_other: '',
      countsMileage: false,
      rawSport,
    };
  }

  if (SKI_SPORTS.has(normalized)) {
    return {
      target: 'session',
      session_type: 'X-Train > Ski',
      xtrain_other: '',
      countsMileage: false,
      rawSport,
    };
  }

  if (LIFT_SPORTS.has(normalized)) {
    return {
      target: 'lift',
      lift_type: 'Weight Training',
      rawSport,
    };
  }

  if (XTRAIN_OTHER_SPORT_LABELS[normalized]) {
    return {
      target: 'session',
      session_type: 'X-Train > Other',
      xtrain_other: XTRAIN_OTHER_SPORT_LABELS[normalized],
      countsMileage: false,
      rawSport,
    };
  }

  return null;
};

export const metersToMiles = (meters) => {
  const numeric = Number(meters) || 0;
  if (numeric <= 0) return 0;
  return Math.round((numeric / METERS_PER_MILE) * 100) / 100;
};

export const secondsToMinutes = (seconds) => {
  const numeric = Number(seconds) || 0;
  if (numeric <= 0) return 0;
  return Math.max(1, Math.round(numeric / 60));
};

export const mapStravaActivity = (activity = {}) => {
  if (!activity || activity.id === undefined || activity.id === null) {
    return null;
  }

  const parsedStart = parseStravaLocalStart(activity);
  if (!parsedStart) {
    return null;
  }

  const sportMapping = mapStravaSportToLog(activity);
  if (!sportMapping) {
    return null;
  }

  const durationSeconds = Number(activity.moving_time) || Number(activity.elapsed_time) || 0;
  const durationMinutes = secondsToMinutes(durationSeconds);
  const mileage = sportMapping.countsMileage ? metersToMiles(activity.distance) : 0;

  if (durationMinutes <= 0 && mileage <= 0) {
    return null;
  }

  const externalActivityId = String(activity.id);
  const externalSource = {
    provider: 'strava',
    activity_id: externalActivityId,
  };

  if (sportMapping.target === 'lift') {
    return {
      kind: 'lift',
      externalActivityId,
      date: parsedStart.date,
      weekStartDate: parsedStart.weekStartDate,
      dayOfWeek: parsedStart.dayOfWeek,
      slot: 'lift',
      sportType: sportMapping.rawSport,
      startDateLocal: parsedStart.raw,
      durationMinutes,
      mileage: 0,
      liftEntry: {
        duration_minutes: durationMinutes,
        lift_type: sportMapping.lift_type,
        external_source: externalSource,
      },
    };
  }

  return {
    kind: 'session',
    externalActivityId,
    date: parsedStart.date,
    weekStartDate: parsedStart.weekStartDate,
    dayOfWeek: parsedStart.dayOfWeek,
    slot: parsedStart.slot,
    sportType: sportMapping.rawSport,
    startDateLocal: parsedStart.raw,
    durationMinutes,
    mileage,
    activityEntry: {
      session_type: sportMapping.session_type,
      xtrain_other: sportMapping.xtrain_other,
      duration_minutes: durationMinutes,
      mileage,
      shoes: [],
      shoe_mileage: {},
      strides: false,
      rpe: null,
      comments: '',
      external_source: externalSource,
    },
  };
};

export const isStravaActivityEnrichedByAthlete = (entry = {}) => (
  Boolean(entry?.external_source?.user_edited) ||
  Boolean(entry?.shoes?.length) ||
  Boolean(entry?.strides) ||
  (entry?.rpe !== null && entry?.rpe !== undefined) ||
  Boolean(String(entry?.comments || '').trim())
);

const matchesExternalActivity = (entry, externalActivityId) => (
  entry?.external_source?.provider === 'strava' &&
  String(entry?.external_source?.activity_id) === String(externalActivityId)
);

const isLikelyManualDuplicate = (existingActivity = {}, incoming = {}) => {
  if (existingActivity?.external_source?.activity_id) {
    return false;
  }

  const existingIsRun = countsAsRunMileage(existingActivity.session_type);
  const incomingIsRun = countsAsRunMileage(incoming.session_type);

  if (existingIsRun !== incomingIsRun) {
    return false;
  }

  if (!existingIsRun && existingActivity.session_type !== incoming.session_type) {
    return false;
  }

  const existingMiles = Number(existingActivity.mileage) || 0;
  const incomingMiles = Number(incoming.mileage) || 0;

  if (existingMiles > 0 && incomingMiles > 0) {
    return Math.abs(existingMiles - incomingMiles) <= 0.35;
  }

  const existingMinutes = Number(existingActivity.duration_minutes) || 0;
  const incomingMinutes = Number(incoming.duration_minutes) || 0;
  if (existingMinutes > 0 && incomingMinutes > 0) {
    return Math.abs(existingMinutes - incomingMinutes) <= 5;
  }

  return false;
};

/**
 * Merge a mapped Strava activity into an existing day_plans row without overwriting athlete edits.
 * Returns { action: 'imported' | 'updated' | 'preserved_user_edits' | 'skipped_duplicate_manual', patch }.
 */
export const mergeStravaIntoDayPlan = (dayPlan = {}, mapped) => {
  if (!mapped) {
    return { action: 'skipped_unsupported', patch: null };
  }

  const externalId = mapped.externalActivityId;

  if (mapped.kind === 'lift') {
    const currentLift = dayPlan?.lift || {};
    const hasCurrentLift = Number(currentLift.duration_minutes) > 0 || Boolean(String(currentLift.lift_type || '').trim());

    if (matchesExternalActivity(currentLift, externalId)) {
      if (currentLift.external_source?.user_edited) {
        return { action: 'preserved_user_edits', patch: null };
      }

      return {
        action: 'updated',
        patch: {
          lift: {
            ...currentLift,
            duration_minutes: mapped.durationMinutes,
            lift_type: currentLift.lift_type || mapped.liftEntry.lift_type,
            external_source: {
              ...currentLift.external_source,
              provider: 'strava',
              activity_id: externalId,
            },
          },
        },
      };
    }

    if (hasCurrentLift) {
      return { action: 'skipped_duplicate_manual', patch: null };
    }

    return {
      action: 'imported',
      patch: {
        lift: mapped.liftEntry,
      },
    };
  }

  const amActivities = getAthleteActivities(dayPlan?.am_session).filter(hasAthleteActivityData);
  const pmActivities = getAthleteActivities(dayPlan?.pm_session).filter(hasAthleteActivityData);

  const amMatchIndex = amActivities.findIndex((item) => matchesExternalActivity(item, externalId));
  const pmMatchIndex = pmActivities.findIndex((item) => matchesExternalActivity(item, externalId));

  if (amMatchIndex >= 0 || pmMatchIndex >= 0) {
    const currentSlot = amMatchIndex >= 0 ? 'am' : 'pm';
    const currentList = currentSlot === 'am' ? [...amActivities] : [...pmActivities];
    const matchIndex = currentSlot === 'am' ? amMatchIndex : pmMatchIndex;
    const existingEntry = currentList[matchIndex];

    if (isStravaActivityEnrichedByAthlete(existingEntry)) {
      return { action: 'preserved_user_edits', patch: null };
    }

    const updatedEntry = {
      ...existingEntry,
      session_type: mapped.activityEntry.session_type,
      xtrain_other: mapped.activityEntry.xtrain_other,
      duration_minutes: mapped.activityEntry.duration_minutes,
      mileage: mapped.activityEntry.mileage,
      external_source: {
        ...existingEntry.external_source,
        provider: 'strava',
        activity_id: externalId,
      },
    };

    if (currentSlot === mapped.slot) {
      currentList[matchIndex] = updatedEntry;
      const column = mapped.slot === 'am' ? 'am_session' : 'pm_session';
      return {
        action: 'updated',
        patch: {
          [column]: makeAthleteSession(currentList),
        },
      };
    }

    // Start time shifted across noon — move between AM and PM
    const strippedSource = currentList.filter((_, idx) => idx !== matchIndex);
    const targetList = (mapped.slot === 'am' ? [...amActivities] : [...pmActivities]);
    targetList.push(updatedEntry);

    return {
      action: 'updated',
      patch: {
        [currentSlot === 'am' ? 'am_session' : 'pm_session']: makeAthleteSession(strippedSource),
        [mapped.slot === 'am' ? 'am_session' : 'pm_session']: makeAthleteSession(targetList),
      },
    };
  }

  const targetActivities = mapped.slot === 'am' ? [...amActivities] : [...pmActivities];
  if (targetActivities.some((existing) => isLikelyManualDuplicate(existing, mapped.activityEntry))) {
    return { action: 'skipped_duplicate_manual', patch: null };
  }

  targetActivities.push(mapped.activityEntry);
  const targetColumn = mapped.slot === 'am' ? 'am_session' : 'pm_session';

  return {
    action: 'imported',
    patch: {
      [targetColumn]: makeAthleteSession(targetActivities),
    },
  };
};

/**
 * Remove an untouched Strava-imported activity when deleted on Strava.
 * Never deletes an activity that the athlete has edited or attached shoes/RPE/comments to.
 */
export const removeStravaFromDayPlan = (dayPlan = {}, externalActivityId) => {
  const externalId = String(externalActivityId || '');
  if (!externalId) {
    return { action: 'noop', patch: null };
  }

  const patch = {};
  let removed = false;
  let preserved = false;

  if (matchesExternalActivity(dayPlan?.lift, externalId)) {
    if (dayPlan.lift.external_source?.user_edited) {
      preserved = true;
    } else {
      patch.lift = {};
      removed = true;
    }
  }

  for (const [column, session] of [
    ['am_session', dayPlan?.am_session],
    ['pm_session', dayPlan?.pm_session],
  ]) {
    const activities = getAthleteActivities(session).filter(hasAthleteActivityData);
    const matchIndex = activities.findIndex((item) => matchesExternalActivity(item, externalId));
    if (matchIndex < 0) continue;

    if (isStravaActivityEnrichedByAthlete(activities[matchIndex])) {
      preserved = true;
      continue;
    }

    const remaining = activities.filter((_, idx) => idx !== matchIndex);
    patch[column] = makeAthleteSession(remaining);
    removed = true;
  }

  if (removed) {
    return { action: 'deleted', patch };
  }

  if (preserved) {
    return { action: 'preserved_user_edits', patch: null };
  }

  return { action: 'noop', patch: null };
};
