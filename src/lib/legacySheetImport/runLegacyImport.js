import { addDays, format, parseISO } from 'date-fns';
import { appClient } from '@/api/client';
import {
  buildImportRecords,
  dayPlanHasExistingContent,
  getDayOfWeekLabel,
} from './buildImportRecords';
import { summarizeParseForRange } from './parseLegacyWorkbook';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const ZERO_FACTOR_KEYS = new Set(['sleep_hours', 'vert', 'weight']);

const stripZeroTrainingFactors = (factors = {}) => {
  const next = {};
  Object.entries(factors || {}).forEach(([key, value]) => {
    const raw = String(value ?? '').trim();
    if (!raw) return;
    if (ZERO_FACTOR_KEYS.has(key) && /^0(?:\.0+)?$/.test(raw)) return;
    next[key] = raw;
  });
  return next;
};

const ensureTrainingWeek = async (athleteId, weekStartDate, weekMeta = {}) => {
  const existing = await appClient.entities.TrainingWeek.filter({
    athlete_id: athleteId,
    week_start_date: weekStartDate,
  });

  if (existing[0]) {
    const week = existing[0];
    const updates = {};

    if (
      weekMeta.goal_mileage_min != null &&
      (week.goal_mileage_min === null || week.goal_mileage_min === undefined) &&
      (week.goal_mileage_max === null || week.goal_mileage_max === undefined)
    ) {
      updates.goal_mileage_min = weekMeta.goal_mileage_min;
      updates.goal_mileage_max = weekMeta.goal_mileage_max ?? weekMeta.goal_mileage_min;
    }

    if (weekMeta.coach_feedback?.trim() && !week.coach_feedback?.trim()) {
      updates.coach_feedback = weekMeta.coach_feedback.trim();
    }

    if (weekMeta.athlete_reflection?.trim() && !week.athlete_reflection?.trim()) {
      updates.athlete_reflection = weekMeta.athlete_reflection.trim();
    }

    if (Object.keys(updates).length > 0) {
      return appClient.entities.TrainingWeek.update(week.id, updates);
    }

    return week;
  }

  return appClient.entities.TrainingWeek.create({
    athlete_id: athleteId,
    week_start_date: weekStartDate,
    goal_mileage_min: weekMeta.goal_mileage_min ?? null,
    goal_mileage_max: weekMeta.goal_mileage_max ?? null,
    coach_feedback: weekMeta.coach_feedback || '',
    athlete_reflection: weekMeta.athlete_reflection || '',
  });
};

const ensureWeekDayPlans = async (week) => {
  const existing = await appClient.entities.DayPlan.filter({ training_week_id: week.id });
  const byDate = new Map(existing.map((dayPlan) => [dayPlan.date, dayPlan]));
  const weekStart = parseISO(week.week_start_date);

  const missing = DAYS
    .map((day, index) => {
      const date = format(addDays(weekStart, index), 'yyyy-MM-dd');
      if (byDate.has(date)) return null;
      return {
        training_week_id: week.id,
        date,
        day_of_week: day,
      };
    })
    .filter(Boolean);

  if (missing.length) {
    const created = await appClient.entities.DayPlan.bulkCreate(missing);
    created.forEach((dayPlan) => byDate.set(dayPlan.date, dayPlan));
  }

  return byDate;
};

const upsertShoes = async (athleteId, shoes) => {
  const existing = await appClient.entities.Shoe.filter({ athlete_id: athleteId });
  const byName = new Map(
    existing.map((shoe) => [String(shoe.name || '').trim().toLowerCase(), shoe])
  );

  let created = 0;
  let updated = 0;

  for (const shoe of shoes) {
    const key = String(shoe.name || '').trim().toLowerCase();
    if (!key) continue;

    const payload = {
      name: shoe.name.trim(),
      model: (shoe.model || shoe.name).trim() || shoe.name.trim(),
      type: shoe.type || 'Trainer',
      status: shoe.status === 'Retired' ? 'Retired' : 'Active',
      current_mileage: Number(shoe.currentMileage) || 0,
      max_mileage: 500,
    };

    const current = byName.get(key);
    if (!current) {
      const createdShoe = await appClient.entities.Shoe.create({
        ...payload,
        athlete_id: athleteId,
      });
      byName.set(key, createdShoe);
      created += 1;
      continue;
    }

    const updates = {};
    if (!current.model && payload.model) updates.model = payload.model;
    if (payload.status === 'Retired' && current.status !== 'Retired') updates.status = 'Retired';
    if ((Number(current.current_mileage) || 0) === 0 && payload.current_mileage > 0) {
      updates.current_mileage = payload.current_mileage;
    }

    if (Object.keys(updates).length > 0) {
      const updatedShoe = await appClient.entities.Shoe.update(current.id, updates);
      byName.set(key, updatedShoe);
      updated += 1;
    }
  }

  return {
    shoeIdByName: new Map([...byName.entries()].map(([key, shoe]) => [key, shoe.id])),
    created,
    updated,
  };
};

export const runLegacyImport = async ({
  athleteId,
  parsed,
  startDate,
  endDate,
  onProgress,
}) => {
  if (!athleteId) throw new Error('Athlete is required for import.');
  if (!startDate || !endDate) throw new Error('Choose a start and end date for the import.');
  if (startDate > endDate) throw new Error('Start date must be on or before end date.');

  const ranged = summarizeParseForRange(parsed, startDate, endDate);
  if (!ranged.days.length && !ranged.shoes.length) {
    throw new Error('No days or shoes found in that date range.');
  }

  onProgress?.({ phase: 'shoes', message: 'Importing shoes…' });
  const { shoeIdByName, created: shoesCreated, updated: shoesUpdated } = await upsertShoes(
    athleteId,
    ranged.shoes
  );

  const records = buildImportRecords(ranged, shoeIdByName);
  const weekCache = new Map();
  let daysWritten = 0;
  let daysSkipped = 0;
  let weeksTouched = 0;

  onProgress?.({ phase: 'days', message: 'Importing training days…', total: records.dayPlans.length });

  // Ensure weeks referenced by goals even without days? only with days for now
  for (const [index, dayPlan] of records.dayPlans.entries()) {
    const weekMeta = records.weeks.find((week) => week.week_start_date === dayPlan.week_start_date) || {
      week_start_date: dayPlan.week_start_date,
    };

    let weekEntry = weekCache.get(dayPlan.week_start_date);
    if (!weekEntry) {
      const week = await ensureTrainingWeek(athleteId, dayPlan.week_start_date, weekMeta);
      const byDate = await ensureWeekDayPlans(week);
      weekEntry = { week, byDate };
      weekCache.set(dayPlan.week_start_date, weekEntry);
      weeksTouched += 1;
    }

    const existingDay = weekEntry.byDate.get(dayPlan.date);
    if (!existingDay) {
      // Should not happen after ensure, but create if needed
      const created = await appClient.entities.DayPlan.create({
        training_week_id: weekEntry.week.id,
        date: dayPlan.date,
        day_of_week: dayPlan.day_of_week || getDayOfWeekLabel(dayPlan.date),
      });
      weekEntry.byDate.set(dayPlan.date, created);
    }

    const target = weekEntry.byDate.get(dayPlan.date);
    if (dayPlanHasExistingContent(target)) {
      const cleanedFactors = stripZeroTrainingFactors(target.training_factors);
      const existingFactorKeys = Object.keys(target.training_factors || {});
      const cleanedFactorKeys = Object.keys(cleanedFactors);
      if (existingFactorKeys.length !== cleanedFactorKeys.length) {
        const updated = await appClient.entities.DayPlan.update(target.id, {
          training_factors: cleanedFactors,
        });
        weekEntry.byDate.set(dayPlan.date, updated);
      }

      daysSkipped += 1;
      onProgress?.({
        phase: 'days',
        current: index + 1,
        total: records.dayPlans.length,
        message: `Skipping ${dayPlan.date} (already has data)…`,
      });
      continue;
    }

    const payload = {
      am_coach: dayPlan.am_coach,
      pm_coach: dayPlan.pm_coach,
      lift_coach: dayPlan.lift_coach,
      am_session: dayPlan.am_session,
      pm_session: dayPlan.pm_session,
      lift: dayPlan.lift,
      training_factors: stripZeroTrainingFactors(dayPlan.training_factors),
    };

    const updated = await appClient.entities.DayPlan.update(target.id, payload);
    weekEntry.byDate.set(dayPlan.date, updated);
    daysWritten += 1;

    onProgress?.({
      phase: 'days',
      current: index + 1,
      total: records.dayPlans.length,
      message: `Imported ${dayPlan.date}…`,
    });
  }

  // Apply week goals for weeks that had goals but maybe already existed empty
  for (const weekMeta of records.weeks) {
    if (!weekCache.has(weekMeta.week_start_date)) {
      await ensureTrainingWeek(athleteId, weekMeta.week_start_date, weekMeta);
      weeksTouched += 1;
    }
  }

  onProgress?.({ phase: 'done', message: 'Import complete.' });

  return {
    daysWritten,
    daysSkipped,
    weeksTouched,
    shoesCreated,
    shoesUpdated,
    dayCount: records.dayPlans.length,
  };
};
