import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { addDays, differenceInCalendarDays, format, isValid, parseISO, startOfWeek } from 'date-fns';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Dumbbell,
  FolderOpen,
  Layers,
  Loader2,
  LogOut,
  Moon,
  Pencil,
  Save,
  Sun,
  UserCircle,
  Users,
} from 'lucide-react';
import { appClient } from '@/api/client';
import { AppHeader, AppPage, PagePanel } from '@/components/AppChrome';
import CoachPlanEditor from '@/components/training/CoachPlanEditor';
import DayColumn from '@/components/training/DayColumn';
import WeekNavigation from '@/components/training/WeeklyNavigation';
import {
  displayWorkoutTypes,
  getCoachActivities,
  hasCoachLiftData,
  hasCoachSessionData,
} from '@/components/training/sessionUtils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/use-toast';
import { useAuth } from '@/lib/AuthContext';
import { createPageUrl } from '@/utils';
import { applyCoachWeekToAthletes, COACH_WEEK_DAYS } from '@/utils/applyCoachWeekToAthletes';
import {
  createBlankTemplateDraft,
  formatOptionalNumber,
  hasTemplateDayContent,
  hasTemplateDraftContent,
  normalizeTemplateDays,
  parseOptionalNumber,
  TEMPLATE_SHORT_DAYS,
} from '@/utils/weekTemplateDraft';

const ATHLETES_STORAGE_KEY = 'btc.groupWeek.selectedAthletes';
const DAYS = COACH_WEEK_DAYS;

const getDisplayName = (athlete = {}) => {
  const structuredName = `${athlete.first_name || ''} ${athlete.last_name || ''}`.trim();
  return structuredName || athlete.full_name || athlete.email || 'Athlete';
};

const getInitials = (athlete = {}) => {
  const initials = `${athlete.first_name?.[0] || ''}${athlete.last_name?.[0] || ''}`.trim();
  return (initials || athlete.full_name?.[0] || athlete.email?.[0] || 'A').toUpperCase();
};

const parseWeekParam = (value) => {
  if (!value) return startOfWeek(new Date(), { weekStartsOn: 1 });
  const parsed = parseISO(value);
  if (!isValid(parsed)) return startOfWeek(new Date(), { weekStartsOn: 1 });
  return startOfWeek(parsed, { weekStartsOn: 1 });
};

const readStoredAthleteIds = () => {
  try {
    const raw = window.localStorage.getItem(ATHLETES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
};

const writeStoredAthleteIds = (ids) => {
  try {
    window.localStorage.setItem(ATHLETES_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // ignore
  }
};

const parseAthletesParam = (value) => {
  if (!value) return null;
  return value.split(',').map((id) => id.trim()).filter(Boolean);
};

function CoachSessionSummary({ session, label, icon: Icon }) {
  if (!hasCoachSessionData(session)) return null;
  const activities = getCoachActivities(session);

  return activities.map((activity, index) => (
    <div key={`${label}-${index}`} className="space-y-0.5 rounded-md border border-red-200/70 bg-white/70 px-1.5 py-1 dark:border-red-900/50 dark:bg-slate-950/50">
      <div className="flex items-center gap-1 text-[10px] font-semibold text-red-800 dark:text-red-300">
        <Icon className="h-3 w-3" />
        {label}{activities.length > 1 ? ` #${index + 1}` : ''}
      </div>
      {displayWorkoutTypes(activity.workout_type) && (
        <div className="text-[10px] font-bold leading-tight text-slate-800 dark:text-slate-100">
          {displayWorkoutTypes(activity.workout_type)}
        </div>
      )}
      {activity.prescription?.trim() && (
        <div className="line-clamp-2 text-[9px] leading-snug text-slate-600 dark:text-slate-300">
          {activity.prescription.trim()}
        </div>
      )}
    </div>
  ));
}

function CoachLiftSummary({ lift }) {
  if (!hasCoachLiftData(lift)) return null;
  return (
    <div className="space-y-0.5 rounded-md border border-red-200/70 bg-white/70 px-1.5 py-1 dark:border-red-900/50 dark:bg-slate-950/50">
      <div className="flex items-center gap-1 text-[10px] font-semibold text-red-800 dark:text-red-300">
        <Dumbbell className="h-3 w-3" />
        Lift
      </div>
      {(lift.lift_type?.trim() || Number(lift.duration_minutes) > 0) && (
        <div className="text-[10px] font-bold text-slate-800 dark:text-slate-100">
          {[lift.lift_type?.trim(), Number(lift.duration_minutes) > 0 ? `${lift.duration_minutes}m` : null]
            .filter(Boolean)
            .join(' · ')}
        </div>
      )}
    </div>
  );
}

function TemplateDayCell({ day, shortDay, dateLabel, onEdit }) {
  const hasContent = hasTemplateDayContent(day);

  return (
    <button
      type="button"
      onClick={onEdit}
      className="flex min-h-[140px] min-w-[7.5rem] flex-1 flex-col border-r border-slate-300 bg-slate-50 text-left last:border-r-0 hover:bg-white dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-950 sm:min-w-[9rem]"
    >
      <div className="border-b border-slate-300 bg-white px-2 py-1.5 text-center dark:border-slate-700 dark:bg-slate-950">
        <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{shortDay}</div>
        <div className="text-xs font-bold text-slate-800 dark:text-slate-100">{dateLabel}</div>
      </div>
      <div className="flex flex-1 flex-col gap-1 p-1.5">
        <div className="mb-0.5 flex items-center justify-between">
          <span className="text-[9px] font-extrabold uppercase tracking-wide text-red-700 dark:text-red-300">
            Coach plan
          </span>
          <Pencil className="h-3 w-3 text-slate-400" />
        </div>
        {hasContent ? (
          <>
            <CoachSessionSummary session={day.am_coach} label="AM" icon={Sun} />
            <CoachSessionSummary session={day.pm_coach} label="PM" icon={Moon} />
            <CoachLiftSummary lift={day.lift_coach} />
          </>
        ) : (
          <div className="text-[10px] text-slate-400">Empty — click to edit</div>
        )}
      </div>
    </button>
  );
}

export default function GroupWeek() {
  const { user, isLoadingAuth, logout } = useAuth();
  const isCoach = user?.role === 'admin';
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const [currentWeekStart, setCurrentWeekStart] = useState(() => parseWeekParam(searchParams.get('week')));
  const [selectedAthleteIds, setSelectedAthleteIds] = useState(() => {
    const fromUrl = parseAthletesParam(searchParams.get('athletes'));
    if (fromUrl?.length) return fromUrl;
    const single = searchParams.get('athlete');
    if (single) return [single];
    return readStoredAthleteIds();
  });
  const [draft, setDraft] = useState(() => createBlankTemplateDraft());
  const [overwriteExisting, setOverwriteExisting] = useState(false);
  const [loadOpen, setLoadOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [templateEditorIndex, setTemplateEditorIndex] = useState(null);
  const [athleteEditor, setAthleteEditor] = useState({
    open: false,
    athleteId: null,
    dayPlan: null,
    date: null,
  });

  const weekStartDate = format(currentWeekStart, 'yyyy-MM-dd');
  const trainingLogUrl = `${createPageUrl('TrainingLog')}?week=${weekStartDate}`;
  const templatesUrl = createPageUrl('WeekTemplates');
  const accountUrl = createPageUrl('Account');

  useEffect(() => {
    const params = new URLSearchParams();
    params.set('week', weekStartDate);
    if (selectedAthleteIds.length > 0) {
      params.set('athletes', selectedAthleteIds.join(','));
    }
    const next = params.toString();
    if (searchParams.toString() !== next) {
      setSearchParams(params, { replace: true });
    }
    writeStoredAthleteIds(selectedAthleteIds);
  }, [selectedAthleteIds, weekStartDate, searchParams, setSearchParams]);

  const { data: athletes = [], isLoading: loadingAthletes } = useQuery({
    queryKey: ['athletes'],
    queryFn: () => appClient.entities.User.list(),
    enabled: Boolean(isCoach),
  });

  const athleteOptions = useMemo(
    () => athletes.filter((athlete) => athlete.role !== 'admin'),
    [athletes]
  );

  const selectedAthletes = useMemo(
    () => athleteOptions.filter((athlete) => selectedAthleteIds.includes(athlete.id)),
    [athleteOptions, selectedAthleteIds]
  );

  // Drop invalid IDs once athletes load
  useEffect(() => {
    if (!athleteOptions.length) return;
    const validIds = new Set(athleteOptions.map((athlete) => athlete.id));
    setSelectedAthleteIds((current) => {
      const next = current.filter((id) => validIds.has(id));
      return next.length === current.length ? current : next;
    });
  }, [athleteOptions]);

  const { data: templates = [], isLoading: loadingTemplates } = useQuery({
    queryKey: ['weekTemplates'],
    queryFn: () => appClient.entities.WeekTemplate.list('-updated_at'),
    enabled: Boolean(isCoach),
  });

  const { data: groupWeekData = {}, isLoading: loadingGroupData, refetch: refetchGroupData } = useQuery({
    queryKey: ['groupWeek', weekStartDate, selectedAthleteIds],
    queryFn: async () => {
      const result = {};
      await Promise.all(selectedAthleteIds.map(async (athleteId) => {
        const weeks = await appClient.entities.TrainingWeek.filter({
          athlete_id: athleteId,
          week_start_date: weekStartDate,
        });
        const week = weeks[0] || null;
        let dayPlans = [];
        if (week?.id) {
          dayPlans = await appClient.entities.DayPlan.filter({ training_week_id: week.id });
        }
        const dayPlansByDate = {};
        dayPlans.forEach((dayPlan) => {
          if (dayPlan.date) dayPlansByDate[dayPlan.date] = dayPlan;
        });
        result[athleteId] = { week, dayPlans, dayPlansByDate };
      }));
      return result;
    },
    enabled: Boolean(isCoach && selectedAthleteIds.length > 0),
  });

  const draftHasContent = hasTemplateDraftContent(draft);
  const allSelected = athleteOptions.length > 0 && selectedAthleteIds.length === athleteOptions.length;

  const toggleAthlete = (athleteId, checked) => {
    setSelectedAthleteIds((current) => {
      if (checked) {
        return current.includes(athleteId) ? current : [...current, athleteId];
      }
      return current.filter((id) => id !== athleteId);
    });
  };

  const toggleAll = (checked) => {
    setSelectedAthleteIds(checked ? athleteOptions.map((athlete) => athlete.id) : []);
  };

  const updateDraft = (updates) => {
    setDraft((current) => ({ ...current, ...updates }));
  };

  const updateDraftDay = (index, dayUpdates) => {
    setDraft((current) => ({
      ...current,
      days: current.days.map((day, dayIndex) => (
        dayIndex === index ? { ...day, ...dayUpdates } : day
      )),
    }));
  };

  const writeMutation = useMutation({
    mutationFn: () => applyCoachWeekToAthletes({
      athleteIds: selectedAthleteIds,
      weekStartDate,
      sourceDays: draft.days,
      goalMileageMin: draft.goal_mileage_min,
      goalMileageMax: draft.goal_mileage_max,
      coachFeedback: draft.description,
      overwriteExisting,
    }),
    onSuccess: ({ athleteCount, updatedDays, updatedWeeks }) => {
      queryClient.invalidateQueries({ queryKey: ['groupWeek'] });
      queryClient.invalidateQueries({ queryKey: ['trainingWeek'] });
      queryClient.invalidateQueries({ queryKey: ['dayPlans'] });
      queryClient.invalidateQueries({ queryKey: ['monthTrainingWeeks'] });
      queryClient.invalidateQueries({ queryKey: ['monthDayPlans'] });
      toast({
        title: 'Wrote template to athletes',
        description: `${athleteCount} athlete${athleteCount === 1 ? '' : 's'}, ${updatedDays} day${updatedDays === 1 ? '' : 's'} updated${updatedWeeks > 0 ? `, ${updatedWeeks} week detail update${updatedWeeks === 1 ? '' : 's'}` : ''}.`,
      });
    },
    onError: (error) => {
      toast({
        title: 'Write failed',
        description: error.message || 'Could not write the template to athletes.',
        variant: 'destructive',
      });
    },
  });

  const saveTemplateMutation = useMutation({
    mutationFn: async ({ name }) => {
      const payload = {
        name: name.trim(),
        description: draft.description || '',
        goal_mileage_min: draft.goal_mileage_min,
        goal_mileage_max: draft.goal_mileage_max,
        days: normalizeTemplateDays(draft.days),
        coach_id: user.id,
      };
      return appClient.entities.WeekTemplate.create(payload);
    },
    onSuccess: (template) => {
      queryClient.invalidateQueries({ queryKey: ['weekTemplates'] });
      setSaveOpen(false);
      setSaveName('');
      toast({ title: 'Template saved', description: `"${template.name}" is in your library.` });
    },
    onError: (error) => {
      toast({
        title: 'Save failed',
        description: error.message || 'Could not save this template.',
        variant: 'destructive',
      });
    },
  });

  const getOrCreateTrainingWeek = async (athleteId) => {
    const existingWeeks = await appClient.entities.TrainingWeek.filter({
      athlete_id: athleteId,
      week_start_date: weekStartDate,
    });
    if (existingWeeks[0]) return existingWeeks[0];
    return appClient.entities.TrainingWeek.create({
      athlete_id: athleteId,
      week_start_date: weekStartDate,
    });
  };

  const getOrCreateDayPlan = async (week, date) => {
    const dateStr = format(date, 'yyyy-MM-dd');
    const existingDayPlans = await appClient.entities.DayPlan.filter({ training_week_id: week.id });
    const existing = existingDayPlans.find((dayPlan) => dayPlan.date === dateStr);
    if (existing) return existing;

    const dayIndex = Math.max(0, Math.min(6, differenceInCalendarDays(date, currentWeekStart)));
    return appClient.entities.DayPlan.create({
      training_week_id: week.id,
      date: dateStr,
      day_of_week: DAYS[dayIndex],
    });
  };

  const handleEditAthleteDay = async (athleteId, dayPlan, date) => {
    try {
      let resolvedDayPlan = dayPlan;
      if (!resolvedDayPlan?.id) {
        const week = await getOrCreateTrainingWeek(athleteId);
        resolvedDayPlan = await getOrCreateDayPlan(week, date);
        await refetchGroupData();
      }
      setAthleteEditor({
        open: true,
        athleteId,
        dayPlan: resolvedDayPlan,
        date,
      });
    } catch (error) {
      toast({
        title: 'Could not open day',
        description: error.message || 'Could not create the day plan for editing.',
        variant: 'destructive',
      });
    }
  };

  const persistAthleteCoachPlan = useCallback(async (payload) => {
    if (!athleteEditor.dayPlan?.id) return;
    const updated = await appClient.entities.DayPlan.update(athleteEditor.dayPlan.id, payload);
    setAthleteEditor((current) => ({ ...current, dayPlan: { ...current.dayPlan, ...updated } }));
    queryClient.invalidateQueries({ queryKey: ['groupWeek'] });
    queryClient.invalidateQueries({ queryKey: ['dayPlans'] });
    queryClient.invalidateQueries({ queryKey: ['trainingWeek'] });
  }, [athleteEditor.dayPlan?.id, queryClient]);

  const handleLoadTemplate = (template) => {
    setDraft({
      name: template.name || '',
      description: template.description || '',
      goal_mileage_min: template.goal_mileage_min ?? null,
      goal_mileage_max: template.goal_mileage_max ?? null,
      days: normalizeTemplateDays(template.days),
    });
    setLoadOpen(false);
    toast({ title: 'Template loaded', description: `"${template.name}" is ready to write.` });
  };

  const templateEditorDay = templateEditorIndex !== null ? draft.days[templateEditorIndex] : null;
  const templateEditorDate = templateEditorIndex !== null
    ? addDays(currentWeekStart, templateEditorIndex)
    : null;
  const templateEditorDayPlan = templateEditorDay ? {
    id: `template-draft-${templateEditorIndex}`,
    date: format(templateEditorDate, 'yyyy-MM-dd'),
    am_coach: templateEditorDay.am_coach,
    pm_coach: templateEditorDay.pm_coach,
    lift_coach: templateEditorDay.lift_coach,
  } : null;

  if (isLoadingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <Loader2 className="h-8 w-8 animate-spin text-slate-400" />
      </div>
    );
  }

  if (!isCoach) {
    return (
      <div className="btc-app-shell min-h-screen text-slate-900 dark:text-slate-100">
        <div className="mx-auto max-w-3xl px-4 py-10">
          <div className="rounded-xl border border-slate-300 bg-white p-8 text-center shadow-md dark:border-slate-700 dark:bg-slate-950">
            <h1 className="text-xl font-semibold">Coach Access Only</h1>
            <div className="mt-5">
              <Link to={trainingLogUrl}>
                <Button>Back to Log</Button>
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="btc-app-shell min-h-screen text-slate-900 dark:text-slate-100">
      <AppPage>
        <AppHeader
          title="Bowerman Training Log"
          subtitle="Group Week"
          backTo={trainingLogUrl}
          actions={(
            <>
              <Link to={templatesUrl}>
                <Button className="h-9 rounded-full bg-red-700 px-3 text-sm font-semibold text-white shadow-sm hover:bg-red-800 dark:bg-red-600 dark:hover:bg-red-500 sm:px-4">
                  <Layers className="mr-2 h-4 w-4" />
                  Templates
                </Button>
              </Link>
            </>
          )}
          menuItems={[
            {
              key: 'account',
              label: 'Account',
              icon: UserCircle,
              to: accountUrl,
            },
            {
              key: 'sign-out',
              label: 'Sign Out',
              icon: LogOut,
              variant: 'ghost',
              separatorBefore: true,
              onClick: () => logout(),
            },
          ]}
        />

        <WeekNavigation currentWeekStart={currentWeekStart} onWeekChange={setCurrentWeekStart} />

        <PagePanel className="mt-4 p-3 sm:mt-5 sm:p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <Label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
              <Users className="h-4 w-4 text-red-700 dark:text-red-300" />
              Athletes to view
            </Label>
            {athleteOptions.length > 0 && (
              <button
                type="button"
                className="text-xs font-medium text-red-700 hover:text-red-800 dark:text-red-300"
                onClick={() => toggleAll(!allSelected)}
              >
                {allSelected ? 'Clear all' : 'Select all'}
              </button>
            )}
          </div>

          {loadingAthletes ? (
            <div className="flex justify-center py-6">
              <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
            </div>
          ) : athleteOptions.length === 0 ? (
            <div className="text-sm text-slate-500">No athletes available.</div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {athleteOptions.map((athlete) => {
                const checked = selectedAthleteIds.includes(athlete.id);
                return (
                  <label
                    key={athlete.id}
                    className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:hover:bg-slate-900"
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(value) => toggleAthlete(athlete.id, Boolean(value))}
                    />
                    <Avatar className="h-8 w-8">
                      <AvatarImage src={athlete.profile_image_url} alt={getDisplayName(athlete)} className="object-cover" />
                      <AvatarFallback className="text-xs font-semibold">{getInitials(athlete)}</AvatarFallback>
                    </Avatar>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">
                      {getDisplayName(athlete)}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </PagePanel>

        <div className="btc-panel mt-4 overflow-hidden sm:mt-5">
          <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-50 px-3 py-3 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between sm:px-4">
            <div>
              <div className="text-sm font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                Template
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Build a week plan, then write it to everyone selected below. You can still edit each athlete afterward.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" className="h-9" onClick={() => setLoadOpen(true)}>
                <FolderOpen className="mr-1.5 h-4 w-4" />
                Load template
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9"
                onClick={() => {
                  setSaveName(draft.name || '');
                  setSaveOpen(true);
                }}
                disabled={!draftHasContent}
              >
                <Save className="mr-1.5 h-4 w-4" />
                Save as template
              </Button>
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950">
                <Switch
                  id="group-week-overwrite"
                  checked={overwriteExisting}
                  onCheckedChange={setOverwriteExisting}
                />
                <Label htmlFor="group-week-overwrite" className="text-xs font-medium">
                  Overwrite existing
                </Label>
              </div>
              <Button
                type="button"
                size="sm"
                className="h-9 bg-red-700 text-white hover:bg-red-800 dark:bg-red-600 dark:hover:bg-red-500"
                disabled={!draftHasContent || selectedAthleteIds.length === 0 || writeMutation.isPending}
                onClick={() => writeMutation.mutate()}
              >
                {writeMutation.isPending ? (
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                ) : (
                  <Layers className="mr-1.5 h-4 w-4" />
                )}
                Write
              </Button>
            </div>
          </div>

          <div className="grid gap-3 border-b border-slate-200 px-3 py-3 dark:border-slate-800 sm:grid-cols-3 sm:px-4">
            <div className="space-y-1">
              <Label className="text-xs">Goal mileage min</Label>
              <Input
                type="number"
                value={formatOptionalNumber(draft.goal_mileage_min)}
                onChange={(event) => updateDraft({ goal_mileage_min: parseOptionalNumber(event.target.value) })}
                placeholder="e.g. 40"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Goal mileage max</Label>
              <Input
                type="number"
                value={formatOptionalNumber(draft.goal_mileage_max)}
                onChange={(event) => updateDraft({ goal_mileage_max: parseOptionalNumber(event.target.value) })}
                placeholder="e.g. 50"
              />
            </div>
            <div className="space-y-1 sm:col-span-1">
              <Label className="text-xs">Week coach notes</Label>
              <Textarea
                value={draft.description || ''}
                onChange={(event) => updateDraft({ description: event.target.value })}
                rows={2}
                placeholder="Optional notes written as coach feedback"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <div className="flex min-w-[52.5rem]">
              {draft.days.map((day, index) => (
                <TemplateDayCell
                  key={day.day_of_week}
                  day={day}
                  shortDay={TEMPLATE_SHORT_DAYS[index]}
                  dateLabel={format(addDays(currentWeekStart, index), 'MMM d')}
                  onEdit={() => setTemplateEditorIndex(index)}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="mt-4 space-y-4 sm:mt-6">
          {selectedAthletes.length === 0 ? (
            <PagePanel className="p-8 text-center">
              <Users className="mx-auto h-8 w-8 text-slate-400" />
              <h2 className="mt-3 text-lg font-semibold text-slate-800 dark:text-slate-100">Select athletes to view</h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Check the athletes training together this week. Their logs appear here so you can write a shared plan and tweak individuals.
              </p>
            </PagePanel>
          ) : loadingGroupData ? (
            <div className="flex justify-center py-16">
              <Loader2 className="h-8 w-8 animate-spin text-slate-400" />
            </div>
          ) : (
            selectedAthletes.map((athlete) => {
              const athleteData = groupWeekData[athlete.id] || { dayPlansByDate: {} };
              return (
                <div key={athlete.id} className="btc-panel overflow-hidden">
                  <div className="flex items-center gap-3 border-b border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900 sm:px-4">
                    <Avatar className="h-8 w-8">
                      <AvatarImage src={athlete.profile_image_url} alt={getDisplayName(athlete)} className="object-cover" />
                      <AvatarFallback className="text-xs font-semibold">{getInitials(athlete)}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-extrabold text-slate-900 dark:text-slate-100">
                        {getDisplayName(athlete)}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {athleteData.week
                          ? 'Click a coach plan cell to edit this athlete'
                          : 'No week yet — editing a day will create it'}
                      </div>
                    </div>
                    <Link
                      to={`${createPageUrl('TrainingLog')}?athlete=${athlete.id}&week=${weekStartDate}&view=week`}
                      className="text-xs font-medium text-red-700 hover:text-red-800 dark:text-red-300"
                    >
                      Open log
                    </Link>
                  </div>
                  <div className="overflow-x-auto">
                    <div className="flex min-w-[59.5rem] sm:min-w-[77rem]">
                      {DAYS.map((dayName, index) => {
                        const date = addDays(currentWeekStart, index);
                        const dateStr = format(date, 'yyyy-MM-dd');
                        const dayPlan = athleteData.dayPlansByDate?.[dateStr] || null;
                        return (
                          <DayColumn
                            key={`${athlete.id}-${dateStr}`}
                            date={date}
                            dayPlan={dayPlan}
                            isCoach
                            onEdit={(plan, _mode, dayDate) => handleEditAthleteDay(athlete.id, plan, dayDate || date)}
                          />
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </AppPage>

      <CoachPlanEditor
        open={templateEditorIndex !== null}
        onClose={() => setTemplateEditorIndex(null)}
        dayPlan={templateEditorDayPlan}
        date={templateEditorDate}
        onSave={async (payload) => {
          if (templateEditorIndex === null) return;
          updateDraftDay(templateEditorIndex, payload);
          setTemplateEditorIndex(null);
        }}
        onAutoSave={async (payload) => {
          if (templateEditorIndex === null) return;
          updateDraftDay(templateEditorIndex, payload);
        }}
      />

      <CoachPlanEditor
        open={athleteEditor.open}
        onClose={() => setAthleteEditor({ open: false, athleteId: null, dayPlan: null, date: null })}
        dayPlan={athleteEditor.dayPlan}
        date={athleteEditor.date}
        onSave={async (payload) => {
          await persistAthleteCoachPlan(payload);
          setAthleteEditor({ open: false, athleteId: null, dayPlan: null, date: null });
        }}
        onAutoSave={persistAthleteCoachPlan}
      />

      <Dialog open={loadOpen} onOpenChange={setLoadOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Load week template</DialogTitle>
          </DialogHeader>
          {loadingTemplates ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
            </div>
          ) : templates.length === 0 ? (
            <div className="py-4 text-sm text-slate-500">
              No templates yet. Build a draft here, or create one on the Templates page.
            </div>
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {templates.map((template) => (
                <button
                  key={template.id}
                  type="button"
                  onClick={() => handleLoadTemplate(template)}
                  className="flex w-full flex-col rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-left transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:hover:bg-slate-900"
                >
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{template.name}</span>
                  {template.description?.trim() && (
                    <span className="mt-0.5 line-clamp-2 text-xs text-slate-500">{template.description}</span>
                  )}
                </button>
              ))}
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setLoadOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Save as week template</DialogTitle>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="group-week-template-name">Template name</Label>
            <Input
              id="group-week-template-name"
              value={saveName}
              onChange={(event) => setSaveName(event.target.value)}
              placeholder="e.g. Group mileage week"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setSaveOpen(false)}>Cancel</Button>
            <Button
              type="button"
              disabled={!saveName.trim() || saveTemplateMutation.isPending}
              onClick={() => saveTemplateMutation.mutate({ name: saveName })}
            >
              {saveTemplateMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
