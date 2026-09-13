import { addDays, format } from 'date-fns';
import { appClient } from '@/api/client';
import {
  getCoachActivities,
  hasCoachLiftData,
  hasCoachSessionData,
  makeCoachSession,
  sanitizeCoachLift,
} from '@/components/training/sessionUtils';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const normalizeCoachSession = (session = {}) => makeCoachSession(getCoachActivities(session));

/**
 * Apply a coach week plan (7 days of am/pm/lift coach fields) to multiple athletes.
 * Matches Week Templates Apply / Copy Week merge semantics.
 */
export async function applyCoachWeekToAthletes({
  athleteIds,
  weekStartDate,
  sourceDays = [],
  goalMileageMin = null,
  goalMileageMax = null,
  coachFeedback = '',
  overwriteExisting = false,
}) {
  if (!Array.isArray(athleteIds) || athleteIds.length === 0) {
    throw new Error('Select at least one athlete.');
  }
  if (!weekStartDate) {
    throw new Error('Week start date is required.');
  }

  const weekStart = new Date(`${weekStartDate}T00:00:00`);
  const templateGoal = {
    goal_mileage_min: goalMileageMin ?? null,
    goal_mileage_max: goalMileageMax ?? null,
  };
  const templateCoachFeedback = String(coachFeedback || '').trim();
  const hasGoal = templateGoal.goal_mileage_min !== null || templateGoal.goal_mileage_max !== null;
  const hasCoachFeedback = Boolean(templateCoachFeedback);

  const normalizedDays = DAYS.map((day, index) => {
    const source = Array.isArray(sourceDays)
      ? sourceDays.find((item) => item?.day_of_week === day) || sourceDays[index] || {}
      : {};

    return {
      day_of_week: day,
      am_coach: normalizeCoachSession(source.am_coach),
      pm_coach: normalizeCoachSession(source.pm_coach),
      lift_coach: sanitizeCoachLift(source.lift_coach),
    };
  });

  let updatedDays = 0;
  let updatedWeeks = 0;

  const ensureTargetWeek = async (athleteId) => {
    const existingWeeks = await appClient.entities.TrainingWeek.filter({
      athlete_id: athleteId,
      week_start_date: weekStartDate,
    });

    const week = existingWeeks[0] || await appClient.entities.TrainingWeek.create({
      athlete_id: athleteId,
      week_start_date: weekStartDate,
      ...templateGoal,
      ...(hasCoachFeedback ? { coach_feedback: templateCoachFeedback } : {}),
    });

    if (existingWeeks[0]) {
      const weekUpdates = {};

      if (
        hasGoal &&
        (
          overwriteExisting ||
          (
            (week.goal_mileage_min === null || week.goal_mileage_min === undefined) &&
            (week.goal_mileage_max === null || week.goal_mileage_max === undefined)
          )
        )
      ) {
        Object.assign(weekUpdates, templateGoal);
      }

      if (
        hasCoachFeedback &&
        (overwriteExisting || !week.coach_feedback?.trim())
      ) {
        weekUpdates.coach_feedback = templateCoachFeedback;
      }

      if (Object.keys(weekUpdates).length > 0) {
        await appClient.entities.TrainingWeek.update(week.id, weekUpdates);
        updatedWeeks += 1;
      }
    } else if (hasGoal || hasCoachFeedback) {
      updatedWeeks += 1;
    }

    const existingDayPlans = await appClient.entities.DayPlan.filter({ training_week_id: week.id });
    const existingByDate = new Map(existingDayPlans.map((dayPlan) => [dayPlan.date, dayPlan]));
    const missingDayPlans = DAYS
      .map((day, index) => ({
        training_week_id: week.id,
        date: format(addDays(weekStart, index), 'yyyy-MM-dd'),
        day_of_week: day,
      }))
      .filter((dayPlan) => !existingByDate.has(dayPlan.date));

    const createdDayPlans = missingDayPlans.length
      ? await appClient.entities.DayPlan.bulkCreate(missingDayPlans)
      : [];

    return new Map(
      [...existingDayPlans, ...createdDayPlans].map((dayPlan) => [dayPlan.date, dayPlan])
    );
  };

  for (const athleteId of athleteIds) {
    const targetByDate = await ensureTargetWeek(athleteId);

    for (const dayIndex of DAYS.keys()) {
      const date = format(addDays(weekStart, dayIndex), 'yyyy-MM-dd');
      const targetDayPlan = targetByDate.get(date);
      const sourceDay = normalizedDays[dayIndex];

      if (!targetDayPlan || !sourceDay) continue;

      const data = {};
      if (overwriteExisting) {
        data.am_coach = sourceDay.am_coach || {};
        data.pm_coach = sourceDay.pm_coach || {};
        data.lift_coach = sourceDay.lift_coach || {};
      } else {
        if (hasCoachSessionData(sourceDay.am_coach) && !hasCoachSessionData(targetDayPlan.am_coach)) {
          data.am_coach = sourceDay.am_coach;
        }
        if (hasCoachSessionData(sourceDay.pm_coach) && !hasCoachSessionData(targetDayPlan.pm_coach)) {
          data.pm_coach = sourceDay.pm_coach;
        }
        if (hasCoachLiftData(sourceDay.lift_coach) && !hasCoachLiftData(targetDayPlan.lift_coach)) {
          data.lift_coach = sourceDay.lift_coach;
        }
      }

      if (Object.keys(data).length > 0) {
        await appClient.entities.DayPlan.update(targetDayPlan.id, data);
        updatedDays += 1;
      }
    }
  }

  return {
    athleteCount: athleteIds.length,
    updatedDays,
    updatedWeeks,
  };
}

export { DAYS as COACH_WEEK_DAYS };
