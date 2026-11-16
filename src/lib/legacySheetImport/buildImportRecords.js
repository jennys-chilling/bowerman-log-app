import { startOfWeek, format, parseISO } from 'date-fns';
import {
  makeAthleteSession,
  makeCoachSession,
  sanitizeCoachLift,
  hasCoachSessionData,
  hasCoachLiftData,
  hasAthleteSessionData,
  hasAthleteActivityData,
} from '@/components/training/sessionUtils';
import { sanitizeTrainingFactors, hasTrainingFactors } from '@/components/training/trainingFactors';
import { mapLegacyWorkoutTypes } from './workoutTypeMap';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const text = (value) => {
  if (value === null || value === undefined) return '';
  return String(value).trim();
};

const parseLift = (raw) => {
  const value = text(raw);
  if (!value) return {};

  const minutesMatch = value.match(/(\d+(?:\.\d+)?)\s*(?:min|mins|minutes|m)\b/i);
  const duration = minutesMatch ? Math.round(Number(minutesMatch[1])) : 0;
  const liftType = value.replace(/~?\s*\d+(?:\.\d+)?\s*(?:min|mins|minutes|m)\b/ig, '').trim() || 'Lift';

  return {
    duration_minutes: duration,
    lift_type: liftType.slice(0, 120),
  };
};

const pickPrimaryCoachType = (types = []) => {
  if (!types.length) return '';
  // Prefer workout/long run over easy run when multiple
  const ranked = [...types].sort((a, b) => {
    const score = (type) => {
      if (type.startsWith('Workout')) return 0;
      if (type.startsWith('Long Run')) return 1;
      if (type === 'Boost' || type === 'Race') return 2;
      if (type.startsWith('X-Train')) return 3;
      if (type === 'Easy Run') return 4;
      return 5;
    };
    return score(a) - score(b);
  });
  return ranked[0];
};

const buildCoachSession = (day, mapped) => {
  const prescription = text(day.workoutDetails);
  const coachNotes = text(day.coachNotes);
  const type = pickPrimaryCoachType(mapped.types);
  const unknownNote = mapped.unknown.length
    ? `Legacy types: ${mapped.tokens.join(', ')}`
    : '';

  const activity = {
    workout_type: type || (prescription || coachNotes || day.workoutDifficulty != null ? 'Easy Run' : ''),
    xtrain_other: '',
    planned_difficulty: day.workoutDifficulty == null ? null : Number(day.workoutDifficulty),
    strides: Boolean(mapped.strides),
    prescription,
    coach_notes: [coachNotes, unknownNote].filter(Boolean).join('\n'),
  };

  // Multi-type: store as comma-joined in workout_type via array? App supports multi via parseWorkoutTypes - check format
  // sessionUtils parseWorkoutTypes accepts array or string with OR / comma
  if (mapped.types.length > 1) {
    activity.workout_type = mapped.types;
  }

  return makeCoachSession([activity]);
};

const buildAthleteActivities = (day, mapped, shoeIdByName) => {
  const activities = [];
  const comments = text(day.log);
  const rpe = day.rateDifficulty == null ? null : Number(day.rateDifficulty);
  const miles = Number(day.totalMiles) || 0;
  const runMinutes = Number(day.totalRunMinutes) || 0;
  const xtrainMinutes = Number(day.xtrainMinutes) || 0;

  const shoeEntries = [];
  [
    [day.primaryShoe, day.primaryShoeMileage],
    [day.secondaryShoe, day.secondaryShoeMileage],
    [day.thirdShoe, day.thirdShoeMileage],
  ].forEach(([name, mileage]) => {
    const nick = text(name);
    if (!nick) return;
    const id = shoeIdByName.get(nick.toLowerCase());
    if (!id) return;
    shoeEntries.push({ id, mileage: Number(mileage) || 0 });
  });

  const shoes = shoeEntries.map((entry) => entry.id);
  const shoeMileage = Object.fromEntries(
    shoeEntries
      .filter((entry) => entry.mileage > 0)
      .map((entry) => [entry.id, entry.mileage])
  );

  const runTypes = mapped.types.filter((type) => !String(type).startsWith('X-Train') && type !== 'Off');
  const xtrainTypes = mapped.types.filter((type) => String(type).startsWith('X-Train'));
  const hasRunSignal = miles > 0 || runMinutes > 0 || runTypes.length > 0 || Boolean(comments && !xtrainMinutes);
  const hasXtrainSignal = xtrainMinutes > 0 || xtrainTypes.length > 0;

  if (hasRunSignal || (!hasXtrainSignal && (rpe != null || comments || mapped.types.length))) {
    const sessionType = runTypes[0]
      || (mapped.types.find((type) => type !== 'Off' && !String(type).startsWith('X-Train')))
      || (miles > 0 || runMinutes > 0 ? 'Easy Run' : (comments ? 'Easy Run' : ''));

    if (sessionType || comments || rpe != null || miles > 0 || runMinutes > 0) {
      activities.push({
        session_type: sessionType || 'Easy Run',
        xtrain_other: '',
        duration_minutes: runMinutes,
        mileage: miles,
        shoes,
        shoe_mileage: shoeMileage,
        strides: Boolean(mapped.strides),
        rpe,
        comments,
      });
    }
  }

  if (hasXtrainSignal) {
    activities.push({
      session_type: xtrainTypes[0] || 'X-Train > Other',
      xtrain_other: '',
      duration_minutes: xtrainMinutes,
      mileage: 0,
      shoes: [],
      shoe_mileage: {},
      strides: false,
      rpe: activities.length ? null : rpe,
      comments: activities.length ? '' : comments,
    });
  }

  return activities.filter(hasAthleteActivityData);
};

const meaningfulFactorValue = (value) => {
  const raw = text(value);
  if (!raw) return '';
  // Legacy sheets often store 0 for unused numeric factors — don't treat as real data.
  if (/^0(?:\.0+)?$/.test(raw)) return '';
  return raw;
};

const buildTrainingFactors = (day) => sanitizeTrainingFactors({
  sleep_hours: meaningfulFactorValue(day.sleepHours),
  location: text(day.location),
  vert: meaningfulFactorValue(day.vert),
  weight: meaningfulFactorValue(day.weight),
});

export const weekStartForDate = (isoDate) => (
  format(startOfWeek(parseISO(isoDate), { weekStartsOn: 1 }), 'yyyy-MM-dd')
);

export const dayOfWeekForDate = (isoDate) => DAYS[parseISO(isoDate).getUTCDay() === 0 ? 6 : parseISO(isoDate).getUTCDay() - 1];

// getUTCDay: Sun=0... Fix: parseISO gives local? date-fns parseISO is local midnight for yyyy-MM-dd
export const getDayOfWeekLabel = (isoDate) => {
  const date = parseISO(isoDate);
  const index = (date.getDay() + 6) % 7; // Mon=0
  return DAYS[index];
};

export const buildDayPlanPayload = (day, shoeIdByName = new Map()) => {
  const mapped = mapLegacyWorkoutTypes(day.workoutType);
  const amCoach = buildCoachSession(day, mapped);
  const activities = buildAthleteActivities(day, mapped, shoeIdByName);
  const amSession = makeAthleteSession(activities);
  const lift = parseLift(day.lift);
  const trainingFactors = buildTrainingFactors(day);

  // Coach lift if workout type was only Lift-ish and no athlete lift? Prefer athlete lift field.
  let liftCoach = {};
  const tokens = mapped.tokens.map((token) => token.toLowerCase());
  if (tokens.includes('lift') && !text(day.lift) && (text(day.workoutDetails) || text(day.coachNotes))) {
    liftCoach = sanitizeCoachLift({
      lift_type: 'Lift',
      duration_minutes: 0,
      prescription: text(day.workoutDetails),
      coach_notes: text(day.coachNotes),
    });
  }

  return {
    date: day.date,
    day_of_week: getDayOfWeekLabel(day.date),
    week_start_date: weekStartForDate(day.date),
    am_coach: amCoach,
    pm_coach: {},
    lift_coach: liftCoach,
    am_session: amSession,
    pm_session: {},
    lift,
    training_factors: trainingFactors,
    meta: {
      unmappedTypes: mapped.unknown,
      hasCoach: hasCoachSessionData(amCoach) || hasCoachLiftData(liftCoach),
      hasAthlete: hasAthleteSessionData(amSession) || Boolean(lift.lift_type) || hasTrainingFactors(trainingFactors),
    },
  };
};

export const buildImportRecords = ({ days, shoes, weekGoals }, shoeIdByName = new Map()) => {
  const dayPlans = days.map((day) => buildDayPlanPayload(day, shoeIdByName));
  const weeks = new Map();

  dayPlans.forEach((dayPlan) => {
    if (!weeks.has(dayPlan.week_start_date)) {
      weeks.set(dayPlan.week_start_date, {
        week_start_date: dayPlan.week_start_date,
        goal_mileage_min: null,
        goal_mileage_max: null,
        coach_feedback: '',
        athlete_reflection: '',
      });
    }
  });

  weekGoals.forEach((goal) => {
    const week = weeks.get(goal.weekStart) || {
      week_start_date: goal.weekStart,
      goal_mileage_min: null,
      goal_mileage_max: null,
      coach_feedback: '',
      athlete_reflection: '',
    };
    week.goal_mileage_min = goal.goalMileageMin;
    week.goal_mileage_max = goal.goalMileageMax;
    week.coach_feedback = goal.coachFeedback || '';
    week.athlete_reflection = goal.athleteReflection || '';
    weeks.set(goal.weekStart, week);
  });

  return {
    shoes,
    weeks: [...weeks.values()].sort((a, b) => a.week_start_date.localeCompare(b.week_start_date)),
    dayPlans,
  };
};

export const dayPlanHasExistingContent = (dayPlan = {}) => (
  hasCoachSessionData(dayPlan.am_coach) ||
  hasCoachSessionData(dayPlan.pm_coach) ||
  hasCoachLiftData(dayPlan.lift_coach) ||
  hasAthleteSessionData(dayPlan.am_session) ||
  hasAthleteSessionData(dayPlan.pm_session) ||
  Boolean(dayPlan.lift?.lift_type?.trim()) ||
  Number(dayPlan.lift?.duration_minutes) > 0 ||
  hasTrainingFactors(dayPlan.training_factors)
);
