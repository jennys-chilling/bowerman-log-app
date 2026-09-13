import {
  getCoachActivities,
  hasCoachLiftData,
  hasCoachSessionData,
  makeCoachSession,
  sanitizeCoachLift,
} from '@/components/training/sessionUtils';

export const TEMPLATE_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const TEMPLATE_SHORT_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const createBlankTemplateDays = () => TEMPLATE_DAYS.map((day) => ({
  day_of_week: day,
  am_coach: {},
  pm_coach: {},
  lift_coach: {},
}));

export const createBlankTemplateDraft = () => ({
  name: '',
  description: '',
  goal_mileage_min: null,
  goal_mileage_max: null,
  days: createBlankTemplateDays(),
});

export const normalizeTemplateDays = (days = []) => TEMPLATE_DAYS.map((day, index) => {
  const source = Array.isArray(days)
    ? days.find((templateDay) => templateDay?.day_of_week === day) || days[index] || {}
    : {};

  return {
    day_of_week: day,
    am_coach: makeCoachSession(getCoachActivities(source.am_coach)),
    pm_coach: makeCoachSession(getCoachActivities(source.pm_coach)),
    lift_coach: sanitizeCoachLift(source.lift_coach),
  };
});

export const hasTemplateDayContent = (day = {}) => (
  hasCoachSessionData(day.am_coach) ||
  hasCoachSessionData(day.pm_coach) ||
  hasCoachLiftData(day.lift_coach)
);

export const hasTemplateDraftContent = (draft = {}) => (
  draft.goal_mileage_min !== null && draft.goal_mileage_min !== undefined ||
  draft.goal_mileage_max !== null && draft.goal_mileage_max !== undefined ||
  Boolean(String(draft.description || '').trim()) ||
  normalizeTemplateDays(draft.days).some(hasTemplateDayContent)
);

export const parseOptionalNumber = (value) => {
  if (value === '' || value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

export const formatOptionalNumber = (value) => {
  if (value === null || value === undefined || value === '') return '';
  const number = Number(value);
  if (!Number.isFinite(number)) return '';
  return Number.isInteger(number) ? String(number) : number.toFixed(1).replace(/\.0$/, '');
};
