import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Save, MessageSquare, CheckCircle, ChevronDown, Lock } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import { usePersistentBoolean } from "@/hooks/usePersistentBoolean";
import { appClient } from "@/api/client";

const AUTOSAVE_DELAY_MS = 1800;

function AutoExpandingTextarea({ value, isOpen, className, onChange, ...props }) {
  const textareaRef = useRef(null);

  const resize = useCallback(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    textarea.style.height = 'auto';
    textarea.style.height = `${Math.max(textarea.scrollHeight, 112)}px`;
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;

    const frame = window.requestAnimationFrame(resize);
    return () => window.cancelAnimationFrame(frame);
  }, [isOpen, resize, value]);

  return (
    <Textarea
      ref={textareaRef}
      value={value}
      onChange={(event) => {
        onChange?.(event);
        window.requestAnimationFrame(resize);
      }}
      className={cn("min-h-[7rem] resize-y overflow-hidden", className)}
      {...props}
    />
  );
}

function ReflectionCard({
  title,
  value,
  onChange,
  placeholder,
  disabled,
  className,
  icon: Icon = MessageSquare,
  iconClassName,
  isOpen,
  onOpenChange,
  subtitle,
}) {
  const hasText = value.trim().length > 0;

  return (
    <Collapsible open={isOpen} onOpenChange={onOpenChange} className="self-start">
      <Card className={cn("btc-panel btc-role-zone overflow-hidden", className)}>
        <CardHeader className="pb-2">
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="flex w-full items-center justify-between gap-3 text-left"
              aria-label={isOpen ? `Collapse ${title}` : `Expand ${title}`}
            >
              <div className="min-w-0">
                <CardTitle className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                  <Icon className={cn("h-4 w-4 shrink-0", iconClassName)} />
                  {title}
                </CardTitle>
                {subtitle ? (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
                ) : null}
              </div>
              <span className="flex shrink-0 items-center gap-2">
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-bold text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                  {hasText ? 'Added' : 'Empty'}
                </span>
                <ChevronDown
                  className={cn(
                    "h-4 w-4 text-slate-500 transition-transform dark:text-slate-400",
                    isOpen && "rotate-180"
                  )}
                />
              </span>
            </button>
          </CollapsibleTrigger>
        </CardHeader>

        <CollapsibleContent>
          <CardContent>
            <AutoExpandingTextarea
              placeholder={placeholder}
              value={value}
              onChange={onChange}
              isOpen={isOpen}
              rows={4}
              disabled={disabled}
              className={disabled ? 'bg-slate-50 dark:bg-slate-900' : ''}
            />
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}

export default function WeeklyReflection({ trainingWeek, onSave, isCoach }) {
  const queryClient = useQueryClient();
  const [reflectionOpen, setReflectionOpen] = usePersistentBoolean('btc.weeklyReflection.athlete.open', true);
  const [feedbackOpen, setFeedbackOpen] = usePersistentBoolean('btc.weeklyReflection.coach.open', true);
  const [privateNotesOpen, setPrivateNotesOpen] = usePersistentBoolean('btc.weeklyReflection.private.open', true);
  const [reflection, setReflection] = useState('');
  const [feedback, setFeedback] = useState('');
  const [privateNotes, setPrivateNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [hasUserEdited, setHasUserEdited] = useState(false);
  const [hasPrivateEdited, setHasPrivateEdited] = useState(false);
  const saveTimer = useRef(null);
  const privateSaveTimer = useRef(null);
  const editVersionRef = useRef(0);
  const privateEditVersionRef = useRef(0);
  const hasUserEditedRef = useRef(false);
  const hasPrivateEditedRef = useRef(false);
  const loadedWeekKeyRef = useRef(null);
  const loadedPrivateWeekKeyRef = useRef(null);
  const privateNoteIdRef = useRef(null);

  const markEdited = () => {
    editVersionRef.current += 1;
    hasUserEditedRef.current = true;
    setHasUserEdited(true);
  };

  const markClean = () => {
    hasUserEditedRef.current = false;
    setHasUserEdited(false);
  };

  const markPrivateEdited = () => {
    privateEditVersionRef.current += 1;
    hasPrivateEditedRef.current = true;
    setHasPrivateEdited(true);
  };

  const markPrivateClean = () => {
    hasPrivateEditedRef.current = false;
    setHasPrivateEdited(false);
  };

  const showSaved = () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const { data: privateNoteRows = [] } = useQuery({
    queryKey: ['coachPrivateWeekNotes', trainingWeek?.id],
    queryFn: () => appClient.entities.CoachPrivateWeekNote.filter({
      training_week_id: trainingWeek.id,
    }),
    enabled: Boolean(isCoach && trainingWeek?.id),
  });

  const savePrivateNotes = useCallback(async (notes) => {
    if (!trainingWeek?.id) {
      throw new Error('Training week is required');
    }

    let savedNote;
    if (privateNoteIdRef.current) {
      savedNote = await appClient.entities.CoachPrivateWeekNote.update(privateNoteIdRef.current, { notes });
    } else {
      savedNote = await appClient.entities.CoachPrivateWeekNote.create({
        training_week_id: trainingWeek.id,
        notes,
      });
      privateNoteIdRef.current = savedNote.id;
    }

    queryClient.invalidateQueries({ queryKey: ['coachPrivateWeekNotes', trainingWeek.id] });
    return savedNote;
  }, [queryClient, trainingWeek?.id]);

  useEffect(() => {
    const nextWeekKey = trainingWeek?.id || 'none';
    const isNewWeek = loadedWeekKeyRef.current !== nextWeekKey;

    if (hasUserEditedRef.current && !isNewWeek) {
      return;
    }

    setReflection(trainingWeek?.athlete_reflection || '');
    setFeedback(trainingWeek?.coach_feedback || '');
    loadedWeekKeyRef.current = nextWeekKey;
    editVersionRef.current = 0;
    markClean();
  }, [trainingWeek?.athlete_reflection, trainingWeek?.coach_feedback, trainingWeek?.id]);

  useEffect(() => {
    if (!isCoach) {
      return;
    }

    const nextWeekKey = trainingWeek?.id || 'none';
    const isNewWeek = loadedPrivateWeekKeyRef.current !== nextWeekKey;
    const note = privateNoteRows[0];

    if (hasPrivateEditedRef.current && !isNewWeek) {
      return;
    }

    privateNoteIdRef.current = note?.id || null;
    setPrivateNotes(note?.notes || '');
    loadedPrivateWeekKeyRef.current = nextWeekKey;
    privateEditVersionRef.current = 0;
    markPrivateClean();
  }, [isCoach, privateNoteRows, trainingWeek?.id]);

  useEffect(() => {
    if (!trainingWeek?.id || !hasUserEdited) {
      return undefined;
    }

    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      const versionAtSave = editVersionRef.current;
      const payload = isCoach
        ? { coach_feedback: feedback }
        : { athlete_reflection: reflection };

      Promise.resolve(onSave(payload))
        .then(() => {
          if (editVersionRef.current === versionAtSave) {
            markClean();
          }
          showSaved();
        })
        .catch(() => {});
    }, AUTOSAVE_DELAY_MS);

    return () => window.clearTimeout(saveTimer.current);
  }, [feedback, hasUserEdited, isCoach, onSave, reflection, trainingWeek?.id]);

  useEffect(() => {
    if (!isCoach || !trainingWeek?.id || !hasPrivateEdited) {
      return undefined;
    }

    window.clearTimeout(privateSaveTimer.current);
    privateSaveTimer.current = window.setTimeout(() => {
      const versionAtSave = privateEditVersionRef.current;

      savePrivateNotes(privateNotes)
        .then(() => {
          if (privateEditVersionRef.current === versionAtSave) {
            markPrivateClean();
          }
          showSaved();
        })
        .catch(() => {});
    }, AUTOSAVE_DELAY_MS);

    return () => window.clearTimeout(privateSaveTimer.current);
  }, [hasPrivateEdited, isCoach, privateNotes, savePrivateNotes, trainingWeek?.id]);

  const handleSave = async () => {
    window.clearTimeout(saveTimer.current);
    window.clearTimeout(privateSaveTimer.current);
    setSaving(true);
    const versionAtSave = editVersionRef.current;
    const privateVersionAtSave = privateEditVersionRef.current;

    try {
      const tasks = [
        onSave(isCoach
          ? { coach_feedback: feedback }
          : { athlete_reflection: reflection }),
      ];

      if (isCoach && hasPrivateEditedRef.current) {
        tasks.push(savePrivateNotes(privateNotes));
      }

      await Promise.all(tasks);

      if (editVersionRef.current === versionAtSave) {
        markClean();
      }
      if (privateEditVersionRef.current === privateVersionAtSave) {
        markPrivateClean();
      }
      showSaved();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={cn("grid items-start gap-4 md:grid-cols-2", isCoach && "lg:grid-cols-3")}>
      <ReflectionCard
        title="Athlete Reflection"
        value={reflection}
        onChange={(e) => {
          setReflection(e.target.value);
          markEdited();
        }}
        placeholder="How did the week feel? Any highs or lows?"
        disabled={isCoach}
        className="btc-role-zone-athlete"
        iconClassName="btc-stat-icon-primary"
        isOpen={reflectionOpen}
        onOpenChange={setReflectionOpen}
      />

      <ReflectionCard
        title="Coach Feedback"
        value={feedback}
        onChange={(e) => {
          setFeedback(e.target.value);
          markEdited();
        }}
        placeholder="Coach's notes and feedback for the week..."
        disabled={!isCoach}
        className="btc-role-zone-coach"
        iconClassName="btc-stat-icon-deep"
        isOpen={feedbackOpen}
        onOpenChange={setFeedbackOpen}
      />

      {isCoach ? (
        <ReflectionCard
          title="Private notes"
          subtitle="Coach-only — not shared with the athlete"
          value={privateNotes}
          onChange={(e) => {
            setPrivateNotes(e.target.value);
            markPrivateEdited();
          }}
          placeholder="Private notes for this week (athlete cannot see these)..."
          disabled={false}
          className="btc-role-zone-coach"
          icon={Lock}
          iconClassName="btc-stat-icon-deep"
          isOpen={privateNotesOpen}
          onOpenChange={setPrivateNotesOpen}
        />
      ) : null}
      
      <div className={cn("flex flex-wrap items-center justify-end gap-3 md:col-span-2", isCoach && "lg:col-span-3")}>
        <Button onClick={handleSave} disabled={saving}>
          {saved ? (
            <><CheckCircle className="w-4 h-4 mr-2" /> Saved</>
          ) : saving ? (
            'Saving...'
          ) : (
            <><Save className="w-4 h-4 mr-2" /> Save</>
          )}
        </Button>
      </div>
    </div>
  );
}
