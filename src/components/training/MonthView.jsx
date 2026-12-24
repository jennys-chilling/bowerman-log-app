import React from 'react';
import { useDragScroll } from '@/hooks/useDragScroll';
import { addDays, format, isToday, parseISO, startOfWeek } from 'date-fns';
import { cn } from '@/lib/utils';
import { ChevronDown, ChevronLeft, ChevronRight, Lock, MessageSquare, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { usePersistentBoolean } from '@/hooks/usePersistentBoolean';
import { getRpeColorClasses } from './rpeColors';
import { getTrainingFactorEntries } from './trainingFactors';
import {
  allowsActivityMileage,
  countsAsRunMileage,
  getAthleteActivities,
  getCoachActivities,
  getSessionMileage,
  hasAthleteActivityData,
  hasAthleteSessionData,
  hasCoachSessionData,
  isXTrainType,
  XTRAIN_OTHER_TYPE,
} from './sessionUtils';

const MONTH_GRID_TEMPLATE = 'var(--btc-month-grid-template)';
const MONTH_GRID_MIN_WIDTH = 'var(--btc-month-grid-min-width)';
const FEEDBACK_AUTOSAVE_DELAY_MS = 1800;

const COMPACT_SESSION_TYPES = {
  'Easy Run': 'Easy',
  'Long Run': 'Long',
  'Long Run > Specific LR': 'Specific LR',
  'Long Run > Structured LR': 'Structured LR',
  'Long Run > Regular LR': 'Regular LR',
  'Workout > Hills': 'Hills',
  'Workout > Tempo': 'Tempo',
  'Workout > Tempo Repeats': 'Tempo Reps',
  'Workout > Intervals': 'Intervals',
  'Workout > Fartlek': 'Fartlek',
  'Workout > Track Fartlek': 'Track Fartlek',
  'X-Train': 'XT',
  'X-Train > Elliptical': 'Elliptical',
  'X-Train > Swim': 'Swim',
  'X-Train > Bike': 'Bike',
  'X-Train > Ski': 'Ski',
  [XTRAIN_OTHER_TYPE]: 'Other',
};

const hasLift = (lift = {}) => (
  Number(lift.duration_minutes) > 0 ||
  Boolean(lift.lift_type?.trim())
);

const formatNumber = (value) => {
  const number = Number(value) || 0;
  return Number.isInteger(number) ? String(number) : number.toFixed(1).replace(/\.0$/, '');
};

const formatMinutes = (minutes) => {
  const normalizedMinutes = Number(minutes) || 0;
  if (normalizedMinutes <= 0) return '0m';
  const hours = Math.floor(normalizedMinutes / 60);
  const remainingMinutes = normalizedMinutes % 60;
  if (hours === 0) return `${remainingMinutes}m`;
  if (remainingMinutes === 0) return `${hours}h`;
  return `${hours}h ${remainingMinutes}m`;
};

const compactSessionType = (sessionType = 'Session', xtrainOther = '') => {
  const customXTrainType = String(xtrainOther || '').trim();

  return sessionType
    .split(/\s+OR\s+/i)
    .map((type) => (type === XTRAIN_OTHER_TYPE && customXTrainType
      ? customXTrainType
      : COMPACT_SESSION_TYPES[type] || type))
    .join(' / ');
};

const getWeekStats = (days, allDayPlans) => {
  let mileage = 0;
  let runMinutes = 0;
  let xTrainMinutes = 0;
  let liftCount = 0;
  let rpeSum = 0;
  let rpeCount = 0;

  days.forEach((day) => {
    const dateStr = format(day, 'yyyy-MM-dd');
    const plan = allDayPlans[dateStr];
    if (!plan) return;

    mileage += getSessionMileage(plan.am_session) + getSessionMileage(plan.pm_session);

    [plan.am_session, plan.pm_session].forEach((session) => {
      getAthleteActivities(session).forEach((activity) => {
        if (isXTrainType(activity.session_type)) {
          xTrainMinutes += Number(activity.duration_minutes) || 0;
        } else if (countsAsRunMileage(activity.session_type)) {
          runMinutes += Number(activity.duration_minutes) || 0;
        }
        if (activity.rpe !== null && activity.rpe !== undefined) {
          rpeSum += Number(activity.rpe) || 0;
          rpeCount += 1;
        }
      });
    });

    if (hasLift(plan.lift)) {
      liftCount += 1;
    }
  });

  return {
    mileage,
    runMinutes,
    xTrainMinutes,
    liftCount,
    avgRpe: rpeCount > 0 ? rpeSum / rpeCount : null,
  };
};

const formatGoalRange = (trainingWeek) => {
  const min = trainingWeek?.goal_mileage_min;
  const max = trainingWeek?.goal_mileage_max;
  const hasMin = min !== null && min !== undefined && Number.isFinite(Number(min));
  const hasMax = max !== null && max !== undefined && Number.isFinite(Number(max));

  if (!hasMin && !hasMax) return null;

  const formatValue = (value) => {
    const number = Number(value);
    return Number.isInteger(number) ? String(number) : number.toFixed(1).replace(/\.0$/, '');
  };

  if (hasMin && hasMax) {
    if (Number(min) === Number(max)) return `${formatValue(min)} mi`;
    return `${formatValue(min)}-${formatValue(max)} mi`;
  }

  return `${formatValue(hasMin ? min : max)} mi`;
};

function MonthRoleSection({ role, children }) {
  const isCoach = role === 'coach';

  return (
    <div className={cn(
      'btc-month-role-section space-y-1 rounded-md px-1.5 py-1',
      isCoach ? 'btc-month-role-section-coach' : 'btc-month-role-section-athlete'
    )}>
      <div className={cn(
        'text-[9px] font-extrabold uppercase tracking-wide',
        isCoach ? 'text-red-700 dark:text-red-300' : 'text-slate-700 dark:text-slate-200'
      )}>
        {isCoach ? 'Coach plan' : 'Athlete log'}
      </div>
      <div className="space-y-1">
        {children}
      </div>
    </div>
  );
}

function AthleteActivitySummary({ label, activity, index, total }) {
  const mileage = Number(activity.mileage) || 0;
  const minutes = Number(activity.duration_minutes) || 0;
  const sessionType = activity.session_type || 'Session';
  const metricItems = [];
  const rpeColors = getRpeColorClasses(activity.rpe);

  if (allowsActivityMileage(sessionType) && mileage > 0) {
    metricItems.push(`${formatNumber(mileage)} mi`);
  }

  if (sessionType !== 'Off' && minutes > 0) {
    metricItems.push(formatMinutes(minutes));
  }

  return (
    <div className={cn(
      "btc-month-entry btc-month-entry-athlete space-y-0.5 rounded-md py-1.5 pl-2 pr-2",
      activity.rpe != null ? rpeColors.surface : "bg-transparent"
    )}>
      <div className="btc-month-entry-header flex min-w-0 items-baseline justify-between gap-1.5">
        <span className="min-w-0 truncate text-[11px] font-semibold" title={sessionType}>
          <span className="mr-1 text-[9px] font-bold uppercase tracking-wide opacity-75">
            {label}{total > 1 ? index + 1 : ''}
          </span>
          {compactSessionType(sessionType, activity.xtrain_other || '')}
        </span>
        {activity.rpe !== null && activity.rpe !== undefined && (
          <span className={cn("shrink-0 rounded border px-1 py-0.5 text-[9px] font-bold leading-none", rpeColors.badge)}>
            RPE {activity.rpe}
          </span>
        )}
      </div>

      {(metricItems.length > 0 || activity.strides || activity.external_source?.provider === 'strava') && (
        <div className="btc-month-entry-text text-[10px] leading-tight opacity-90">
          {[
            ...metricItems,
            activity.strides ? 'Strides' : null,
            activity.external_source?.provider === 'strava' ? 'Strava' : null,
          ].filter(Boolean).join(' · ')}
        </div>
      )}

      {activity.comments?.trim() && (
        <div className="btc-month-entry-text hidden whitespace-pre-wrap text-[9px] italic opacity-80 sm:block">
          {activity.comments.trim()}
        </div>
      )}
    </div>
  );
}

function AthleteSessionSummary({ label, session }) {
  const activities = getAthleteActivities(session).filter(hasAthleteActivityData);

  return activities.map((activity, index) => (
    <AthleteActivitySummary
      key={`${label}-${index}`}
      label={label}
      activity={activity}
      index={index}
      total={activities.length}
    />
  ));
}

function TrainingFactorSummary({ factors }) {
  const entries = getTrainingFactorEntries(factors);

  if (entries.length === 0) {
    return null;
  }

  return (
    <div className="text-[9px] leading-snug text-slate-500 dark:text-slate-400">
      {entries.map((entry) => `${entry.shortLabel}: ${entry.value}`).join(' · ')}
    </div>
  );
}

function CoachActivitySummary({ label, activity, index, total }) {
  const rpeColors = getRpeColorClasses(activity.planned_difficulty);
  const workoutType = activity.workout_type || 'Plan';

  return (
    <div className={cn(
      "btc-month-entry btc-month-entry-coach space-y-0.5 rounded-md py-1.5 pl-2 pr-2",
      activity.planned_difficulty != null ? rpeColors.surface : "bg-transparent"
    )}>
      <div className="btc-month-entry-header flex min-w-0 items-baseline justify-between gap-1.5">
        <span className="min-w-0 truncate text-[11px] font-medium" title={workoutType}>
          <span className="mr-1 text-[9px] font-bold uppercase tracking-wide opacity-75">
            {label}{total > 1 ? index + 1 : ''}
          </span>
          {compactSessionType(workoutType, activity.xtrain_other || '')}
        </span>
        {activity.planned_difficulty !== null && activity.planned_difficulty !== undefined && (
          <span className={cn("shrink-0 rounded border px-1 py-0.5 text-[9px] font-bold leading-none", rpeColors.badge)}>
            RPE {activity.planned_difficulty}
          </span>
        )}
      </div>
      {activity.strides && (
        <div className="text-[10px] opacity-85">Strides</div>
      )}
      {activity.prescription?.trim() && (
        <div className="btc-month-entry-text whitespace-pre-wrap text-[10px] leading-snug opacity-90">
          {activity.prescription.trim()}
        </div>
      )}
      {activity.coach_notes?.trim() && (
        <div className="btc-month-entry-text whitespace-pre-wrap text-[9px] leading-snug opacity-80">
          {activity.coach_notes.trim()}
        </div>
      )}
    </div>
  );
}

function CoachSessionSummary({ label, session }) {
  const activities = getCoachActivities(session);

  return activities.map((activity, index) => (
    <CoachActivitySummary
      key={`${label}-${index}`}
      label={label}
      activity={activity}
      index={index}
      total={activities.length}
    />
  ));
}

function FeedbackPanel({
  label,
  value,
  tone,
  storageKey,
  defaultOpen = true,
  editable = false,
  placeholder,
  subtitle,
  icon: Icon = MessageSquare,
  onSave,
}) {
  const text = String(value || '').trim();
  const [isOpen, setIsOpen] = usePersistentBoolean(storageKey, defaultOpen);
  const [draft, setDraft] = React.useState(value || '');
  const [hasEdited, setHasEdited] = React.useState(false);
  const hasEditedRef = React.useRef(false);
  const editVersionRef = React.useRef(0);
  const loadedValueRef = React.useRef(value || '');
  const saveTimer = React.useRef(null);

  React.useEffect(() => {
    if (hasEditedRef.current) {
      return;
    }

    const nextValue = value || '';
    setDraft(nextValue);
    loadedValueRef.current = nextValue;
  }, [value]);

  React.useEffect(() => {
    if (!editable || !hasEdited || !onSave) {
      return undefined;
    }

    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      const versionAtSave = editVersionRef.current;
      Promise.resolve(onSave(draft))
        .then(() => {
          if (editVersionRef.current === versionAtSave) {
            hasEditedRef.current = false;
            setHasEdited(false);
            loadedValueRef.current = draft;
          }
        })
        .catch(() => {});
    }, FEEDBACK_AUTOSAVE_DELAY_MS);

    return () => window.clearTimeout(saveTimer.current);
  }, [draft, editable, hasEdited, onSave]);

  if (!editable && !text) {
    return null;
  }

  const toneClasses = {
    athlete: 'btc-feedback-card btc-feedback-card-athlete',
    coach: 'btc-feedback-card btc-feedback-card-coach',
    private: 'btc-feedback-card btc-feedback-card-coach',
  };

  return (
    <Collapsible
      open={isOpen}
      onOpenChange={setIsOpen}
      className={cn('overflow-hidden rounded-lg', toneClasses[tone])}
    >
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left"
          aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${label}`}
        >
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide opacity-80">
              <Icon className="h-3 w-3 shrink-0" />
              {label}
            </span>
            {subtitle ? (
              <span className="mt-0.5 block text-[9px] font-medium normal-case tracking-normal opacity-70">
                {subtitle}
              </span>
            ) : null}
          </span>
          <ChevronDown className={cn(
            'h-3.5 w-3.5 shrink-0 opacity-70 transition-transform',
            isOpen && 'rotate-180'
          )} />
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        {editable ? (
          <div className="px-3 pb-2" onClick={(event) => event.stopPropagation()}>
            <Textarea
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                editVersionRef.current += 1;
                hasEditedRef.current = true;
                setHasEdited(true);
              }}
              placeholder={placeholder}
              rows={4}
              className="max-h-36 min-h-[5.5rem] resize-y overflow-y-auto border-slate-200/80 bg-white/80 text-[11px] leading-snug dark:border-slate-700 dark:bg-slate-950/60 sm:text-xs"
            />
          </div>
        ) : (
          <div className="max-h-36 overflow-y-auto whitespace-pre-wrap px-3 pb-2 text-[11px] leading-snug sm:text-xs">
            {text}
          </div>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}

function WeekFeedbackColumn({
  trainingWeek,
  weekStart,
  isCoach = false,
  privateNote = null,
  onSaveCoachFeedback,
  onSavePrivateNotes,
}) {
  const athleteReflection = String(trainingWeek?.athlete_reflection || '');
  const coachFeedback = String(trainingWeek?.coach_feedback || '');
  const privateNotes = String(privateNote?.notes || '');
  const weekKey = format(weekStart, 'yyyy-MM-dd');
  const hasReadableFeedback = Boolean(coachFeedback.trim() || athleteReflection.trim());

  const handleSaveCoachFeedback = React.useCallback((notes) => (
    onSaveCoachFeedback?.({ weekStart, trainingWeek, notes })
  ), [onSaveCoachFeedback, trainingWeek, weekStart]);

  const handleSavePrivateNotes = React.useCallback((notes) => (
    onSavePrivateNotes?.({ weekStart, trainingWeek, privateNote, notes })
  ), [onSavePrivateNotes, privateNote, trainingWeek, weekStart]);

  return (
    <div className="btc-month-feedback-cell min-h-[220px] min-w-0 border-l border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-950 sm:min-h-[260px]">
      <div className="mb-2 text-[10px] font-bold uppercase tracking-wide text-slate-400 dark:text-slate-500">
        Feedback
      </div>

      {isCoach || hasReadableFeedback ? (
        <div className="flex flex-col gap-2">
          <FeedbackPanel
            label="Coach"
            value={coachFeedback}
            tone="coach"
            storageKey={`btc.monthFeedback.coach.${weekKey}`}
            editable={isCoach}
            placeholder="Coach's notes and feedback for the week..."
            onSave={isCoach ? handleSaveCoachFeedback : undefined}
          />
          <FeedbackPanel
            label="Athlete"
            value={athleteReflection}
            tone="athlete"
            storageKey={`btc.monthFeedback.athlete.${weekKey}`}
          />
          {isCoach ? (
            <FeedbackPanel
              label="Private notes"
              value={privateNotes}
              tone="private"
              icon={Lock}
              subtitle="Coach-only — not shared with the athlete"
              storageKey={`btc.monthFeedback.private.${weekKey}`}
              defaultOpen={false}
              editable
              placeholder="Private notes for this week (athlete cannot see these)..."
              onSave={handleSavePrivateNotes}
            />
          ) : null}
        </div>
      ) : (
        <div className="text-[11px] text-slate-400 dark:text-slate-500">No feedback</div>
      )}
    </div>
  );
}

function WeekRow({
  weekStart,
  trainingWeek,
  allDayPlans,
  onWeekClick,
  onDayClick,
  selectedDate,
  showMonthContext,
  isCoach,
  privateNote,
  onSaveCoachFeedback,
  onSavePrivateNotes,
}) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const weekStats = getWeekStats(days, allDayPlans);
  const goalRange = formatGoalRange(trainingWeek);
  const avgRpeColors = getRpeColorClasses(weekStats.avgRpe ? Math.round(weekStats.avgRpe) : null);
  const selectedDateStr = selectedDate ? format(selectedDate, 'yyyy-MM-dd') : null;
  const weekLabel = days.some((day) => format(day, 'MMM') !== format(weekStart, 'MMM'))
    ? `${format(weekStart, 'MMM')} / ${format(days[6], 'MMM yyyy')}`
    : format(weekStart, 'MMM yyyy');

  return (
    <div
      className="group grid border-b border-slate-200 last:border-b-0 dark:border-slate-800"
      style={{ gridTemplateColumns: MONTH_GRID_TEMPLATE, minWidth: MONTH_GRID_MIN_WIDTH }}
    >
      {days.map((day, dayIndex) => {
        const dateStr = format(day, 'yyyy-MM-dd');
        const plan = allDayPlans[dateStr];
        const today = isToday(day);
        const selected = selectedDateStr === dateStr;
        const dayOfMonth = format(day, 'd');
        const showCellMonth = showMonthContext || dayOfMonth === '1' || dayIndex === 0;
        const coachSessions = [
          ['AM', plan?.am_coach],
          ['PM', plan?.pm_coach],
        ].filter(([, session]) => hasCoachSessionData(session));
        const athleteSessions = [
          ['AM', plan?.am_session],
          ['PM', plan?.pm_session],
        ].filter(([, session]) => hasAthleteSessionData(session));
        const trainingFactorEntries = getTrainingFactorEntries(plan?.training_factors);
        const lift = plan?.lift;

        return (
          <div
            key={dateStr}
            role={onDayClick ? 'gridcell' : undefined}
            tabIndex={onDayClick ? 0 : undefined}
            data-drag-scroll-surface=""
            onClick={() => onDayClick?.({ date: day, dayPlan: plan })}
            onKeyDown={(event) => {
              if (!onDayClick || !['Enter', ' '].includes(event.key)) return;
              event.preventDefault();
              onDayClick({ date: day, dayPlan: plan });
            }}
            className={cn(
              'btc-month-day-cell min-h-[220px] border-r border-slate-200 bg-white p-2 outline-none dark:border-slate-800 dark:bg-slate-950 sm:min-h-[260px] sm:p-2.5',
              onDayClick && 'cursor-pointer transition-colors hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-inset dark:hover:bg-slate-900',
              today && 'btc-today-cell',
              selected && 'bg-red-50/70 ring-1 ring-inset ring-red-700 dark:bg-red-950/20 dark:ring-red-400',
            )}
          >
            <div className="mb-2 flex items-start justify-between gap-2">
              <div className="min-w-0">
                {showCellMonth && (
                  <div className={cn(
                    'mb-0.5 truncate text-[9px] font-extrabold uppercase tracking-wide',
                    today ? 'btc-today-text' : 'text-red-700 dark:text-red-300'
                  )}>
                    {format(day, dayIndex === 0 ? 'MMM yyyy' : 'MMM')}
                  </div>
                )}
                <div className={cn(
                  'text-sm font-bold',
                  today ? 'btc-today-text' : 'text-slate-600 dark:text-slate-300'
                )}>
                  {dayOfMonth}
                </div>
              </div>
              {today && (
                <span className="btc-today-pill rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide">
                  Today
                </span>
              )}
              {onDayClick && (
                <button
                  type="button"
                  data-no-drag-scroll
                  aria-label={`Edit ${format(day, 'EEEE, MMMM d')}`}
                  className={cn(
                    'rounded p-0.5 text-slate-400 opacity-0 transition-opacity hover:text-red-700 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 group-hover:opacity-100 dark:text-slate-500 dark:hover:text-red-300',
                    selected && 'text-red-700 opacity-100 dark:text-red-300',
                  )}
                  onClick={(event) => {
                    event.stopPropagation();
                    onDayClick({ date: day, dayPlan: plan });
                  }}
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="space-y-2">
              {coachSessions.length > 0 && (
                <MonthRoleSection role="coach">
                  {coachSessions.map(([label, session]) => (
                    <CoachSessionSummary key={label} label={label} session={session} />
                  ))}
                </MonthRoleSection>
              )}

              {(athleteSessions.length > 0 || trainingFactorEntries.length > 0 || hasLift(lift)) && (
                <MonthRoleSection role="athlete">
                  {trainingFactorEntries.length > 0 && (
                    <TrainingFactorSummary factors={plan?.training_factors} />
                  )}
                  {athleteSessions.map(([label, session]) => (
                    <AthleteSessionSummary key={label} label={label} session={session} />
                  ))}
                  {hasLift(lift) && (
                    <div className="btc-month-entry btc-month-entry-athlete rounded-md py-1.5 pl-2 pr-2 text-[11px] leading-tight text-slate-600 dark:text-slate-300">
                      <div className="flex items-baseline justify-between gap-1 font-semibold text-slate-800 dark:text-slate-100">
                        <span>Lift</span>
                        {lift.external_source?.provider === 'strava' && (
                          <span className="text-[9px] font-normal text-slate-400 dark:text-slate-500">Strava</span>
                        )}
                      </div>
                      <div className="btc-month-entry-text text-[10px]">
                        {Number(lift.duration_minutes) > 0 && <span>{formatMinutes(lift.duration_minutes)}</span>}
                        {lift.lift_type?.trim() && (
                          <span>
                            {Number(lift.duration_minutes) > 0 ? ' · ' : ''}
                            {lift.lift_type.trim()}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </MonthRoleSection>
              )}
            </div>
          </div>
        );
      })}

      <div
        className="btc-month-total-cell flex min-h-[220px] cursor-pointer flex-col items-center justify-center gap-1 border-l border-slate-200 bg-white p-2 text-center transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:hover:bg-slate-900 sm:min-h-[260px]"
        data-drag-scroll-surface=""
        onClick={() => onWeekClick(weekStart)}
        title="Open this week"
      >
        <div className="btc-month-total-label mb-1 w-full text-[10px] font-extrabold uppercase tracking-wide text-red-700 dark:text-red-300">
          {weekLabel}
        </div>
        {goalRange && (
          <div className="w-full text-[10px] font-semibold leading-tight text-slate-600 dark:text-slate-300">
            <div className="text-[9px] font-bold uppercase tracking-wide text-slate-400 dark:text-slate-500">Goal</div>
            {goalRange}
          </div>
        )}
        {weekStats.mileage > 0 && (
          <div className="text-base font-extrabold leading-tight text-slate-900 dark:text-slate-100">
            {weekStats.mileage.toFixed(1)}
            <span className="block text-xs font-bold">mi logged</span>
          </div>
        )}
        {weekStats.mileage === 0 && goalRange && (
          <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">0 mi logged</div>
        )}
        {weekStats.avgRpe !== null && (
          <div className={cn("text-[10px] font-bold", avgRpeColors.labelText)}>
            RPE {weekStats.avgRpe.toFixed(1)}
          </div>
        )}
        {weekStats.runMinutes > 0 && (
          <div className="text-[10px] font-medium text-slate-600 dark:text-slate-300">
            Run {formatMinutes(weekStats.runMinutes)}
          </div>
        )}
        {weekStats.xTrainMinutes > 0 && (
          <div className="text-[10px] font-medium text-slate-600 dark:text-slate-300">
            XT {formatMinutes(weekStats.xTrainMinutes)}
          </div>
        )}
        {weekStats.liftCount > 0 && (
          <div className="text-[10px] font-medium text-slate-600 dark:text-slate-300">
            {weekStats.liftCount} {weekStats.liftCount === 1 ? 'Lift' : 'Lifts'}
          </div>
        )}
        {weekStats.mileage === 0 && weekStats.runMinutes === 0 && weekStats.avgRpe === null && weekStats.xTrainMinutes === 0 && weekStats.liftCount === 0 && !goalRange && (
          <div className="text-[10px] text-slate-400 dark:text-slate-500">No log</div>
        )}
        <div className="mt-1 text-[10px] text-red-600 opacity-0 transition-opacity group-hover:opacity-100 dark:text-red-300">
          Open
        </div>
      </div>
      <WeekFeedbackColumn
        trainingWeek={trainingWeek}
        weekStart={weekStart}
        isCoach={isCoach}
        privateNote={privateNote}
        onSaveCoachFeedback={onSaveCoachFeedback}
        onSavePrivateNotes={onSavePrivateNotes}
      />
    </div>
  );
}

export default function MonthView({
  rangeStart,
  rangeWeeks,
  onRangeStartChange,
  onRangeWeeksChange,
  allDayPlans,
  trainingWeeksByStart = {},
  privateNotesByWeekId = {},
  isCoach = false,
  onSaveCoachFeedback,
  onSavePrivateNotes,
  onWeekClick,
  onDayClick,
  selectedDate,
  inlineEditor,
  zoom = 1,
  onZoomChange,
  zoomMin = 0.35,
  zoomMax = 1.2,
}) {
  const scrollRef = React.useRef(null);
  useDragScroll({ enabled: true, scrollRef, verticalScrollTarget: 'window' });
  const zoomRef = React.useRef(zoom);
  const pinchStateRef = React.useRef(null);
  const [rangeWeeksDraft, setRangeWeeksDraft] = React.useState(String(rangeWeeks));
  const weeks = Array.from({ length: rangeWeeks }, (_, i) => addDays(rangeStart, i * 7));
  const dayHeaders = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const rangeEnd = addDays(rangeStart, (rangeWeeks * 7) - 1);
  const showMonthContext = rangeWeeks >= 8;
  const selectedWeekKey = selectedDate ? format(startOfWeek(selectedDate, { weekStartsOn: 1 }), 'yyyy-MM-dd') : null;

  React.useEffect(() => {
    setRangeWeeksDraft(String(rangeWeeks));
  }, [rangeWeeks]);

  React.useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  React.useEffect(() => {
    const scrollElement = scrollRef.current;
    if (!scrollElement || !onZoomChange) return undefined;

    const clampZoom = (nextZoom) => Math.min(zoomMax, Math.max(zoomMin, Number(nextZoom.toFixed(2))));
    const getTouchDistance = (touches) => Math.hypot(
      touches[0].clientX - touches[1].clientX,
      touches[0].clientY - touches[1].clientY
    );
    const getTouchMidpoint = (touches) => ({
      x: (touches[0].clientX + touches[1].clientX) / 2,
      y: (touches[0].clientY + touches[1].clientY) / 2,
    });

    const handleTouchStart = (event) => {
      if (event.touches.length !== 2) return;

      event.preventDefault();
      const rect = scrollElement.getBoundingClientRect();
      const midpoint = getTouchMidpoint(event.touches);

      pinchStateRef.current = {
        startDistance: getTouchDistance(event.touches),
        startZoom: zoomRef.current,
        focusXRatio: (scrollElement.scrollLeft + midpoint.x - rect.left) / Math.max(scrollElement.scrollWidth, 1),
        focusYRatio: (scrollElement.scrollTop + midpoint.y - rect.top) / Math.max(scrollElement.scrollHeight, 1),
        localX: midpoint.x - rect.left,
        localY: midpoint.y - rect.top,
      };
    };

    const handleTouchMove = (event) => {
      const pinchState = pinchStateRef.current;
      if (!pinchState || event.touches.length !== 2) return;

      event.preventDefault();
      const distance = getTouchDistance(event.touches);
      if (pinchState.startDistance <= 0) return;

      const nextZoom = clampZoom(pinchState.startZoom * (distance / pinchState.startDistance));
      onZoomChange(nextZoom);

      window.requestAnimationFrame(() => {
        scrollElement.scrollLeft = (scrollElement.scrollWidth * pinchState.focusXRatio) - pinchState.localX;
        scrollElement.scrollTop = (scrollElement.scrollHeight * pinchState.focusYRatio) - pinchState.localY;
      });
    };

    const handleTouchEnd = (event) => {
      if (event.touches.length < 2) {
        pinchStateRef.current = null;
      }
    };

    scrollElement.addEventListener('touchstart', handleTouchStart, { passive: false });
    scrollElement.addEventListener('touchmove', handleTouchMove, { passive: false });
    scrollElement.addEventListener('touchend', handleTouchEnd);
    scrollElement.addEventListener('touchcancel', handleTouchEnd);

    return () => {
      scrollElement.removeEventListener('touchstart', handleTouchStart);
      scrollElement.removeEventListener('touchmove', handleTouchMove);
      scrollElement.removeEventListener('touchend', handleTouchEnd);
      scrollElement.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [onZoomChange, zoomMax, zoomMin]);

  const commitRangeWeeksDraft = () => {
    const parsed = parseInt(rangeWeeksDraft, 10);

    if (!Number.isFinite(parsed)) {
      setRangeWeeksDraft(String(rangeWeeks));
      return;
    }

    const nextRangeWeeks = Math.max(1, Math.min(16, parsed));
    setRangeWeeksDraft(String(nextRangeWeeks));
    onRangeWeeksChange(nextRangeWeeks);
  };

  const goToPrev = () => {
    onRangeStartChange(addDays(rangeStart, rangeWeeks * -7));
  };

  const goToNext = () => {
    onRangeStartChange(addDays(rangeStart, rangeWeeks * 7));
  };

  return (
    <div className="btc-panel btc-month-view overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-50 px-3 py-3 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between sm:px-4">
        <div className="order-1 grid gap-3 sm:order-2 sm:flex sm:items-end">
          <div className="space-y-1">
            <Label htmlFor="range-start" className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-300">Start Week</Label>
            <Input
              id="range-start"
              type="date"
              value={format(rangeStart, 'yyyy-MM-dd')}
              onChange={(event) => {
                const parsed = parseISO(event.target.value);
                onRangeStartChange(startOfWeek(parsed, { weekStartsOn: 1 }));
              }}
              className="h-9 min-w-0 text-sm font-semibold sm:h-8 sm:w-40"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="range-weeks" className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-300">Weeks</Label>
            <Input
              id="range-weeks"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={rangeWeeksDraft}
              onChange={(event) => setRangeWeeksDraft(event.target.value.replace(/\D/g, ''))}
              onBlur={commitRangeWeeksDraft}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.currentTarget.blur();
              }}
              className="h-9 text-sm font-semibold sm:h-8 sm:w-24"
            />
          </div>
          <div className="pb-1 text-xs font-medium text-slate-600 dark:text-slate-200">
            {format(rangeStart, 'MMM d')} - {format(rangeEnd, 'MMM d, yyyy')}
          </div>
        </div>

        <div className="order-2 grid grid-cols-2 gap-2 sm:contents">
          <Button variant="ghost" size="sm" className="justify-center sm:order-1" onClick={goToPrev}>
            <ChevronLeft className="mr-1 h-4 w-4" /> Prev
          </Button>

          <Button variant="ghost" size="sm" className="justify-center sm:order-3" onClick={goToNext}>
            Next <ChevronRight className="ml-1 h-4 w-4" />
          </Button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="btc-zoomable-table-scroll btc-table-drag-scroll overflow-x-auto"
        data-training-table-scroll
      >
        <div className="btc-zoomable-table" style={{ zoom }}>
          <div
            className="grid border-b border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900"
            style={{ gridTemplateColumns: MONTH_GRID_TEMPLATE, minWidth: MONTH_GRID_MIN_WIDTH }}
          >
            {dayHeaders.map((dayHeader) => (
              <div key={dayHeader} className="border-r border-slate-200 py-2.5 text-center text-xs font-bold uppercase tracking-wide text-slate-600 dark:border-slate-800 dark:text-slate-300">
                {dayHeader}
              </div>
            ))}
            <div className="border-l border-slate-200 py-2.5 text-center text-xs font-bold uppercase tracking-wide text-slate-700 dark:border-slate-800 dark:text-slate-200">
              Total
            </div>
            <div className="border-l border-slate-200 py-2.5 text-center text-xs font-bold uppercase tracking-wide text-slate-700 dark:border-slate-800 dark:text-slate-200">
              Feedback
            </div>
          </div>

          {weeks.map((weekStart) => {
            const weekKey = format(weekStart, 'yyyy-MM-dd');
            const showInlineEditor = inlineEditor && selectedWeekKey === weekKey;
            const trainingWeek = trainingWeeksByStart[weekKey];

            return (
              <React.Fragment key={weekKey}>
                {showInlineEditor && (
                  <div
                    className="border-b border-slate-200 bg-slate-50/90 dark:border-slate-800 dark:bg-slate-900/75"
                    style={{ minWidth: MONTH_GRID_MIN_WIDTH }}
                  >
                    <div className="sticky left-0 mx-auto w-[min(calc(100vw-2rem),82rem)] max-w-full p-3 sm:p-4">
                      {inlineEditor}
                    </div>
                  </div>
                )}
                <WeekRow
                  weekStart={weekStart}
                  trainingWeek={trainingWeek}
                  allDayPlans={allDayPlans}
                  onWeekClick={onWeekClick}
                  onDayClick={onDayClick}
                  selectedDate={selectedDate}
                  showMonthContext={showMonthContext}
                  isCoach={isCoach}
                  privateNote={trainingWeek?.id ? privateNotesByWeekId[trainingWeek.id] : null}
                  onSaveCoachFeedback={onSaveCoachFeedback}
                  onSavePrivateNotes={onSavePrivateNotes}
                />
              </React.Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
}
