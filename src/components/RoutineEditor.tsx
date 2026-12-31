import { ExerciseName } from './ExerciseName';
import DayRoutineTemplateChooser from './DayRoutineTemplateChooser';
// RoutineEditor.tsx
// Provides an interactive editor for routines, allowing drag-and-drop reordering, day/kind editing, and exercise management.

import {
  Badge,
  Box, // Import CloseButton
  Button,
  Flex,
  IconButton,
  Input, // Import Select component
  Menu, // Import Menu components
  MenuButton,
  MenuItem,
  Text,
  Textarea,
  useColorModeValue,
  useBreakpointValue,
  VStack,
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalBody,
  ModalFooter,
  ModalCloseButton,
  Switch,
  useToast,
} from '@chakra-ui/react';
import { FaCopy, FaPaste, FaArrowRight, FaSave, FaChevronDown } from 'react-icons/fa';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { produce } from 'immer';
import { DragDropContext, Draggable, DraggableProvided, DraggableStateSnapshot, Droppable, DroppableProvided, DroppableStateSnapshot, DropResult, OnDragEndResponder } from 'react-beautiful-dnd';
import { FaCheck, FaCheckCircle, FaCog, FaDumbbell, FaEdit, FaExchangeAlt, FaGripVertical, FaPlus, FaRegCalendarAlt, FaSearch, FaStopwatch, FaSync, FaThumbsDown, FaThumbsUp, FaTimes, FaUndo, FaEllipsisV, FaBook } from 'react-icons/fa'; // Import icons
import ExerciseDetailsDialog from './ExerciseDetailsDialog'; // Import ExerciseDetailsDialog
import NumericStepper from './NumericStepper';
import { DAYS_OF_WEEK } from '../constants/days'; // Import DAYS_OF_WEEK
import type { DayOfWeek, Exercise, Routine, RoutineChangeItemKey, RoutineChangeOp, RoutineDay, ScheduledExercise, WorkoutExercise } from '../models/types';
import { applyDayOp, getChangeItemKeys, getDayOp, PendingProposals } from '../utils/routineChangeUtils';
import { DayProposalPanel, DescriptionProposalPanel } from './RoutineChangeDiff';
import DayKindBadge from './DayKindBadge';
import DayKindEditor from './DayKindBadgeEditor';
import { Autocomplete } from './Autocomplete';
import { PortalMenuList } from './PortalMenuList';
import { getAddedExercise, normalizeExerciseName, searchExerciseSuggestions } from '../services/routineBuilderService';
import { exerciseTemplates, ExerciseTemplate } from '../services/exerciseTemplates';
import { useExercise, usePulsarStore } from '../store/pulsarStore';
import { useNavigate } from 'react-router-dom';
import { useUrlModal } from '../hooks/useUrlModal';
import { v4 as uuidv4 } from 'uuid';

// Helper to ensure all days are present in the schedule
function ensureAllDays(schedule: Routine['dailySchedule']): Routine['dailySchedule'] {
  return DAYS_OF_WEEK.map(day => {
    const found = schedule.find(s => s.day === day);
    return found ? found : { day, kind: '', exercises: [] };
  });
}

// Editable routine with drag and drop, now using react-beautiful-dnd
export const RoutineEditor: React.FC<{
  initialRoutine: Routine;
  onSave: (routine: Routine) => void;
  onSaveAs: (routine: Routine) => void;
  onRevert: () => void;
  /** AI suggestions still waiting for review, shown inline against the draft. */
  proposals?: PendingProposals;
  onDecide?: (changeId: string, keys: RoutineChangeItemKey[], status: 'accepted' | 'rejected') => void;
  /** Shown between the header strip and the days (the routine page puts Pulsar AI here). */
  afterHeader?: React.ReactNode;
}> = ({ initialRoutine, onSave, onSaveAs, onRevert, proposals, onDecide, afterHeader }) => {
  const [editRoutine, setEditRoutine] = useState<Routine>(() => ({
    ...initialRoutine,
    dailySchedule: ensureAllDays(initialRoutine.dailySchedule),
  }));
  const [editChanged, setEditChanged] = useState(false);

  // Start a fresh draft only when a different routine is opened. Other updates to the stored
  // routine while editing (chat messages, AI suggestions and decisions) must not wipe out
  // unsaved edits.
  useEffect(() => {
    const next = produce(initialRoutine, draft => {
      draft.dailySchedule = ensureAllDays(draft.dailySchedule);
    });
    setEditRoutine(next);
    setEditChanged(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRoutine.id]);

  // AI suggestions accepted while editing (inline here, in the chat summary, or in the review
  // view) are applied to the stored routine right away; mirror them into the draft too, so
  // what's on screen matches and a later Save doesn't undo them.
  const appliedDecisions = useRef<Set<string> | null>(null);
  useEffect(() => {
    const acceptedNow: Array<{ id: string; key: RoutineChangeItemKey; op?: RoutineChangeOp; description?: string }> = [];
    for (const change of initialRoutine.changes || []) {
      for (const key of getChangeItemKeys(change)) {
        if (change.decisions?.[key]?.status !== 'accepted') continue;
        acceptedNow.push({
          id: `${change.id}:${key}`,
          key,
          op: key === 'description' ? undefined : getDayOp(change, key),
          description: key === 'description' ? change.patch.description : undefined,
        });
      }
    }
    if (!appliedDecisions.current) {
      // Everything accepted before editing started is already in the draft.
      appliedDecisions.current = new Set(acceptedNow.map(a => a.id));
      return;
    }
    const fresh = acceptedNow.filter(a => !appliedDecisions.current!.has(a.id));
    if (fresh.length === 0) return;
    fresh.forEach(a => appliedDecisions.current!.add(a.id));
    setEditRoutine(current => produce(current, draft => {
      let schedule = draft.dailySchedule.filter(d => d.exercises.length > 0) as RoutineDay[];
      for (const a of fresh) {
        if (a.op) schedule = applyDayOp(schedule, a.op);
        if (a.description !== undefined) draft.description = a.description;
      }
      draft.dailySchedule = ensureAllDays(schedule);
    }));
  }, [initialRoutine.changes]);

  // react-beautiful-dnd handlers
  const handleExerciseDragEnd = useCallback((result: DropResult) => {
    const { source, destination } = result;
    if (!destination) return;
    const sourceDayIdx = parseInt(source.droppableId.replace('day-', ''));
    const destDayIdx = parseInt(destination.droppableId.replace('day-', ''));
    if (sourceDayIdx === destDayIdx && source.index === destination.index) return;
    
    setEditRoutine(current => produce(current, draft => {
      const [moved] = draft.dailySchedule[sourceDayIdx].exercises.splice(source.index, 1);
      draft.dailySchedule[destDayIdx].exercises.splice(destination.index, 0, moved);
    }));
    setEditChanged(true);
  }, []);

  // Edit exercise handler
  const handleEditExercise = useCallback((dayIdx: number, exIdx: number, newExercise: ScheduledExercise | null) => {
    setEditRoutine(current => produce(current, draft => {
      if (newExercise === null) {
        draft.dailySchedule[dayIdx].exercises.splice(exIdx, 1);
      } else {
        draft.dailySchedule[dayIdx].exercises[exIdx] = newExercise;
      }
    }));
    setEditChanged(true);
  }, []);

  // Add exercise handler
  const handleAddExercise = useCallback((dayIdx: number, exercise: Exercise | ScheduledExercise) => {
    setEditRoutine(current => produce(current, draft => {
      const exerciseId = 'exerciseId' in exercise ? exercise.exerciseId : exercise.id;
      const { timed, sets, reps, duration } = "exerciseId" in exercise 
        ? {
          timed: !!exercise.duration,
          ...exercise
        }
        : {
          ...exercise,
          reps: undefined,
          sets: undefined,
          duration: undefined
        };
      draft.dailySchedule[dayIdx].exercises.push({ 
        exerciseId, 
        // TODO: find a default value from exercises
        sets: sets ?? 1, 
        reps: reps ?? (timed ? undefined : 10),
        duration: duration ?? (timed ? 30 : undefined) 
      });
    }));
    setEditChanged(true);
  }, []);

  // Handle changing the day for a schedule (swap days)
  const handleChangeDay = useCallback((fromDayIdx: number, newDay: string) => {
    setEditRoutine(current => {
      const toDayIdx = current.dailySchedule.findIndex(s => s.day === newDay);
      if (toDayIdx === -1) return current; // Should not happen
      
      return produce(current, draft => {
        // Swap the two days' data, but also swap their 'day' fields
        const temp = { ...draft.dailySchedule[fromDayIdx] };
        draft.dailySchedule[fromDayIdx] = {
          ...draft.dailySchedule[toDayIdx],
          day: draft.dailySchedule[fromDayIdx].day,
        };
        draft.dailySchedule[toDayIdx] = {
          ...temp,
          day: draft.dailySchedule[toDayIdx].day,
        };
      });
    });
    setEditChanged(true);
  }, []);

  const handleEditDayKind = useCallback((dayIdx: number, newKind: string) => {
    setEditRoutine(current => produce(current, draft => {
      draft.dailySchedule[dayIdx].kind = newKind;
    }));
    setEditChanged(true);
  }, []);

  const handleNameChange = useCallback((newName: string) => {
    setEditRoutine(current => produce(current, draft => {
      draft.name = newName;
    }));
    setEditChanged(true);
  }, []);      

  // Save changes
  const handleSave = useCallback(() => {
    const trimmed = produce(editRoutine, draft => {
      draft.dailySchedule = draft.dailySchedule.filter((s: RoutineDay) => s.exercises.length > 0);
    });
    onSave(trimmed);
    setEditChanged(false);
  }, [editRoutine, onSave]);

  // Save As handler
  const handleSaveAs = useCallback((saveAsName: string) => {
    const trimmed = produce(editRoutine, draft => {
      draft.dailySchedule = draft.dailySchedule.filter((s: RoutineDay) => s.exercises.length > 0);
    });
    const { id, favorite, ...rest } = trimmed;
    const uuid = uuidv4();
    const newRoutine: Routine = {
      ...rest,
      id: uuid,
      name: saveAsName,
      dailySchedule: trimmed.dailySchedule,
      active: false,
      createdAt: Date.now(),
    };
    onSaveAs(newRoutine);
    setEditChanged(false);
  }, [editRoutine, onSaveAs]);

  // Revert changes
  const handleRevert = useCallback(() => {
    setEditRoutine(produce(initialRoutine, draft => {
      draft.dailySchedule = ensureAllDays(draft.dailySchedule);
    }));
    setEditChanged(false);
    onRevert();
  }, [initialRoutine, onRevert]);

  const stripBg = useColorModeValue('white', 'gray.800');
  const stripEdge = useColorModeValue('gray.200', 'gray.700');
  const fullBleed = {
    w: { base: '100vw', md: '100%' },
    ml: { base: 'calc(50% - 50vw)', md: 0 },
    bg: stripBg,
    borderColor: stripEdge,
    borderLeftWidth: { base: 0, md: '1px' },
    borderRightWidth: { base: 0, md: '1px' },
    px: { base: 5, md: 6 },
  } as const;

  return (
    <Box w="100%">
      {/* The routine page's header strip, switched to editing in place: name and description where they're shown. */}
      <Box {...fullBleed} borderTopWidth="1px" borderTopRadius={{ base: 0, md: '2xl' }} pt={4} pb={3}>
        <Input
          aria-label="Routine name"
          value={editRoutine.name}
          onChange={e => handleNameChange(e.target.value)}
          variant="flushed"
          fontSize={{ base: 'xl', sm: '2xl' }}
          fontWeight="bold"
          color="cyan.600"
          _dark={{ color: 'cyan.300' }}
          h="auto"
          py={1}
          placeholder="Routine name"
        />
        {proposals?.description && onDecide && (
          <Box mt={3}>
            <DescriptionProposalPanel
              current={editRoutine.description}
              proposed={proposals.description.text}
              onAccept={() => onDecide(proposals.description!.change.id, ['description'], 'accepted')}
              onReject={() => onDecide(proposals.description!.change.id, ['description'], 'rejected')}
            />
          </Box>
        )}
        <Textarea
          aria-label="Description"
          value={editRoutine.description || ''}
          onChange={e => {
            setEditRoutine(current => produce(current, draft => {
              draft.description = e.target.value;
            }));
            setEditChanged(true);
          }}
          placeholder="Add a description (optional)"
          fontSize="sm"
          fontStyle="italic"
          color="gray.600"
          _dark={{ color: 'gray.300' }}
          resize="vertical"
          minH="60px"
          mt={3}
        />
      </Box>
      {/* Cancel and Save take the place of Active and Edit, and stay in reach while scrolling. */}
      <Box
        {...fullBleed}
        position="sticky"
        top={0}
        zIndex={20}
        borderBottomWidth="1px"
        borderBottomRadius={{ base: 0, md: '2xl' }}
        pb={4}
        pt={1}
        mb={4}
      >
        <SaveBar
          onSave={handleSave}
          onSaveAs={handleSaveAs}
          onRevert={handleRevert}
          editName={editRoutine.name}
          editChanged={editChanged}
        />
      </Box>
      {afterHeader && <Flex justify="center">{afterHeader}</Flex>}
      <ExerciseScheduleEditor
        dailySchedule={editRoutine.dailySchedule}
        onChangeDay={(handleChangeDay)}
        onEditDayKind={handleEditDayKind}
        onEditExercise={handleEditExercise}
        onAddExercise={handleAddExercise}
        onDragExercise={handleExerciseDragEnd}
        proposals={proposals}
        onDecide={onDecide}
      />
    </Box>
  );
};

const SaveBar = React.memo<{
  editName: string;
  editChanged: boolean;
  onSave: () => void;
  onSaveAs: (saveAsName: string) => void;
  onRevert: () => void;
}>(({ editName, editChanged, onSave, onSaveAs, onRevert }) => {
  const saveAs = useUrlModal('saveAs');
  const [saveAsName, setSaveAsName] = useState(editName);

  return (
    <>
      <Flex gap={3} align="center">
        {editChanged ? (
          <Button leftIcon={<FaUndo />} variant="outline" size="sm" onClick={onRevert}>Revert</Button>
        ) : (
          <Button leftIcon={<FaTimes />} variant="outline" colorScheme="gray" size="sm" onClick={onRevert}>Cancel</Button>
        )}
        {/* Split Save/Save As button using Flex */}
        <Flex>
          <Button
            leftIcon={<FaCheck />}
            colorScheme="green"
            size="sm"
            fontWeight="bold"
            onClick={onSave}
            isDisabled={!editChanged}
            borderRightRadius={0}
            borderRightWidth={0}
          >
            Save
          </Button>
          <Menu>
            <MenuButton
              as={Button}
              aria-label="More save options"
              colorScheme="green"
              size="sm"
              borderLeftRadius={0}
              borderLeftWidth={0}
              px={3}
              isDisabled={!editChanged}
              borderLeft="1px solid"
              borderColor="gray.300"
              _dark={{ borderColor: 'gray.600' }}
            >
              <Box as={FaChevronDown} />
            </MenuButton>
            <PortalMenuList>
              <MenuItem icon={<FaCheck />} onClick={onSave} isDisabled={!editChanged}>Save</MenuItem>
              <MenuItem icon={<FaEdit />} onClick={() => { setSaveAsName(editName); saveAs.open(); }}>Save As...</MenuItem>
            </PortalMenuList>
          </Menu>
        </Flex>
      </Flex>

      {/* Save As Modal */}
      <Modal isOpen={saveAs.isOpen} onClose={saveAs.close} isCentered>
        <ModalOverlay />
        <ModalContent>
          <ModalHeader>Save Routine As...</ModalHeader>
          <ModalCloseButton />
          <ModalBody>
            <Input
              value={saveAsName}
              onChange={e => setSaveAsName(e.target.value)}
              placeholder="Routine Name"
              size="lg"
              autoFocus
            />
          </ModalBody>
          <ModalFooter>
            <Button onClick={saveAs.close} mr={3} leftIcon={<FaTimes />} variant="ghost">
              Cancel
            </Button>
            <Button colorScheme="green" onClick={async () => { await saveAs.close(); onSaveAs(saveAsName); }} isDisabled={!saveAsName.trim()} leftIcon={<FaCheck />} fontWeight="bold">
              Create
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>

      </>
  );
});

const ExerciseScheduleEditor = React.memo<{ 
  dailySchedule: Routine['dailySchedule'];
  onChangeDay: (dayIdx: number, newDay: DayOfWeek) => void;
  onEditDayKind: (dayIdx: number, newKind: string) => void;
  onEditExercise: (dayIdx: number, exIdx: number, ex: ScheduledExercise | null) => void;
  onAddExercise: (dayIdx: number, exercise: Exercise | ScheduledExercise) => void;
  onDragExercise: OnDragEndResponder;
  proposals?: PendingProposals;
  onDecide?: (changeId: string, keys: RoutineChangeItemKey[], status: 'accepted' | 'rejected') => void;
}>(({ dailySchedule, onChangeDay, onEditDayKind, onEditExercise, onAddExercise, onDragExercise, proposals, onDecide }) => {

  // Add state and handler for exercise details dialog
  const exerciseDetails = useUrlModal('exercise');

  const isMdOrLarger = useBreakpointValue({ base: false, md: true });

  return (
    <DragDropContext onDragEnd={onDragExercise}>
      <VStack align="start" spacing={4}>
        {dailySchedule.map((schedule, dayIdx) => (
          <ExerciseDayEditor 
            key={schedule.day}
            schedule={schedule}
            dailySchedule={dailySchedule}
            dayIdx={dayIdx}
            onChangeDay={onChangeDay}
            onEditDayKind={onEditDayKind}
            onEditExercise={onEditExercise}
            onAddExercise={onAddExercise}
            onOpenExerciseDetails={exerciseDetails.open}
            isMdOrLarger={isMdOrLarger}
            proposal={proposals?.days[schedule.day]}
            onDecide={onDecide}
          />
        ))}
      </VStack>
      {/* Exercise details dialog */}
      {exerciseDetails.value && (
        <ExerciseDetailsDialog
          exerciseId={exerciseDetails.value}
          onClose={exerciseDetails.close}
          mode="edit"
        />
      )}
    </DragDropContext>
  );
});

const ExerciseDayEditor = React.memo<{ 
  schedule: RoutineDay;
  dailySchedule: Routine['dailySchedule'];
  dayIdx: number;
  onChangeDay: (dayIdx: number, newDay: DayOfWeek) => void;
  onEditDayKind: (dayIdx: number, newKind: string) => void;
  onEditExercise: (dayIdx: number, exIdx: number, ex: ScheduledExercise | null) => void;
  onAddExercise: (dayIdx: number, exercise: Exercise | ScheduledExercise) => void;
  onOpenExerciseDetails: (exerciseId: string) => void;
  isMdOrLarger?: boolean;
  proposal?: PendingProposals['days'][DayOfWeek];
  onDecide?: (changeId: string, keys: RoutineChangeItemKey[], status: 'accepted' | 'rejected') => void;
}>(({ schedule, dailySchedule, dayIdx, onChangeDay, onEditDayKind, onEditExercise, onOpenExerciseDetails, onAddExercise, isMdOrLarger, proposal, onDecide }) => {
  // Add state and handler for editing kind
  const [editKind, setEditKind] = useState(false);
  const [editKindValue, setEditKindValue] = useState('');
  const toast = useToast();
  const setCopiedRoutineDay = usePulsarStore(s => s.setCopiedRoutineDay);
  const copiedRoutineDay = usePulsarStore(s => s.copiedRoutineDay);
  // This day's dialogs live in the URL, keyed by day, so Back closes them.
  const removeAllDialog = useUrlModal('removeAll');
  const pasteDialog = useUrlModal('paste', { isStale: day => day === schedule.day && !copiedRoutineDay });
  const templateChooser = useUrlModal('dayTemplates');
  // The picked template only lives in memory, so after a reload its confirmation can't be shown.
  const [pendingTemplate, setPendingTemplate] = useState<RoutineDay | null>(null);
  const templateApplyDialog = useUrlModal('applyTemplate', { isStale: day => day === schedule.day && !pendingTemplate });
  const showRemoveAllConfirm = removeAllDialog.isOpenFor(schedule.day);
  const showPasteConfirm = pasteDialog.isOpenFor(schedule.day);
  const showTemplateChooser = templateChooser.isOpenFor(schedule.day);
  const showTemplateApplyConfirm = templateApplyDialog.isOpenFor(schedule.day);

  // Handler for selecting a template
  const handleSelectTemplate = useCallback((template: RoutineDay) => {
    // If the current day is empty, apply immediately. Otherwise ask for confirmation like paste.
    if (!schedule.exercises || schedule.exercises.length === 0) {
      onEditDayKind(dayIdx, template.kind);
      schedule.exercises.forEach((_, exIdx) => onEditExercise(dayIdx, 0, null));
      template.exercises.forEach(ex => onAddExercise(dayIdx, ex));
      templateChooser.close();
      toast({
        title: `Template applied to ${schedule.day}`,
        status: 'success',
        duration: 2000,
        isClosable: true,
      });
      return;
    }
    // Otherwise store pending template and show confirmation modal
    setPendingTemplate(template);
    templateApplyDialog.open(schedule.day);
  }, [dayIdx, schedule, onEditDayKind, onEditExercise, onAddExercise, toast, templateChooser.close, templateApplyDialog.open]);

  const confirmApplyTemplate = useCallback(() => {
    if (!pendingTemplate) return;
    onEditDayKind(dayIdx, pendingTemplate.kind);
    schedule.exercises.forEach((_, exIdx) => onEditExercise(dayIdx, 0, null));
    pendingTemplate.exercises.forEach(ex => onAddExercise(dayIdx, ex));
    // Closing the chooser also closes the confirmation stacked on it.
    templateChooser.close().then(() => setPendingTemplate(null));
    toast({
      title: `Template applied to ${schedule.day}`,
      status: 'success',
      duration: 2000,
      isClosable: true,
    });
  }, [pendingTemplate, dayIdx, schedule, onEditDayKind, onEditExercise, onAddExercise, toast, templateChooser.close]);

  const cancelApplyTemplate = useCallback(() => {
    templateApplyDialog.close().then(() => setPendingTemplate(null));
  }, [templateApplyDialog.close]);

  const handleAddExercise = useCallback((exercise: Exercise) => onAddExercise(dayIdx, exercise), [dayIdx, onAddExercise]);

  // Copy handler
  const handleCopyDay = useCallback(() => {
    setCopiedRoutineDay({ ...schedule });
    toast({
      title: `Copied ${schedule.day} routine`,
      description: 'You can now paste this day elsewhere.',
      status: 'success',
      duration: 2000,
      isClosable: true,
    });
  }, [schedule, setCopiedRoutineDay, toast]);

  // Paste handler
  const handlePasteDay = useCallback(() => {
    if (!copiedRoutineDay) return;
    if (schedule.exercises.length === 0) {
      // Paste immediately if empty
      copiedRoutineDay.exercises.forEach(ex => onAddExercise(dayIdx, ex));
      toast({
        title: `Pasted to ${schedule.day}`,
        description: 'Exercises have been added.',
        status: 'success',
        duration: 2000,
        isClosable: true,
      });
    } else {
      pasteDialog.open(schedule.day);
    }
  }, [copiedRoutineDay, schedule, dayIdx, onAddExercise, toast, pasteDialog.open]);

  // Confirm paste handler
  const confirmPaste = useCallback(() => {
    if (!copiedRoutineDay) return;
    schedule.exercises.forEach((_, exIdx) => onEditExercise(dayIdx, 0, null));
    copiedRoutineDay.exercises.forEach(ex => onAddExercise(dayIdx, ex));
    pasteDialog.close();
    toast({
      title: `Pasted to ${schedule.day}`,
      description: 'Exercises have been replaced.',
      status: 'success',
      duration: 2000,
      isClosable: true,
    });
  }, [copiedRoutineDay, schedule, dayIdx, onEditExercise, onAddExercise, toast, pasteDialog.close]);

  return (
    <Box
      key={schedule.day}
      id={`routine-day-${schedule.day}`}
      width="100%"
      borderWidth="1px"
      borderRadius="md"
      borderColor="gray.200"
      _dark={{ borderColor: 'gray.700', bg: 'gray.900' }}
      bg="gray.50"
      p={4}
      mb={2}
      boxShadow="sm"
    >
      <Flex align="center" mb={2}>
        {/* Combined day name and calendar icon as a single button */}
        <Menu>
          <MenuButton
            as={Button}
            leftIcon={<FaRegCalendarAlt />}
            size="sm"
            colorScheme="cyan"
            mr={2}
            fontWeight="bold"
            px={3}
            py={1.5}
            borderRadius="md"
            aria-label={`Move day: ${schedule.day}`}
            _focus={{ boxShadow: 'outline' }}
            variant={schedule.exercises.length === 0 ? 'outline' : undefined}
          >
            {schedule.day}
          </MenuButton>
          <PortalMenuList
            bg="white"
            _dark={{ bg: 'gray.800', borderColor: 'gray.700' }}
            borderColor="gray.200"
          >
            <Box px={3} py={1} fontWeight="semibold" fontSize="sm" fontStyle="italic" letterSpacing="wide" color="gray.400" _dark={{ color: 'gray.500' }}>
              Move to...
            </Box>
            {dailySchedule.map((s, idx) => {
              const isCurrent = s.day === schedule.day;
              const isEmpty = s.exercises.length === 0;
              const hasExercises = !isCurrent && s.exercises && s.exercises.length > 0;
              let icon = undefined;
              if (isCurrent) {
                icon = <FaRegCalendarAlt style={{ color: 'var(--chakra-colors-cyan-400)', filter: 'drop-shadow(0 0 2px var(--chakra-colors-cyan-200))' }} />;
              } else if (isEmpty) {
                icon = <FaArrowRight style={{ color: 'var(--chakra-colors-cyan-400)' }} />;
              } else if (hasExercises) {
                icon = <FaExchangeAlt style={{ color: 'var(--chakra-colors-orange-400)' }} />;
              }
              return (
                <MenuItem
                  key={s.day}
                  onClick={() => !isCurrent && onChangeDay(dayIdx, s.day)}
                  isDisabled={isCurrent}
                  icon={icon}
                  bg="white"
                  _dark={{ bg: 'gray.800', color: isCurrent ? 'cyan.300' : 'gray.100', _hover: { bg: 'gray.700' } }}
                >
                  {s.day}
                </MenuItem>
              );
            })}
          </PortalMenuList>
        </Menu>
        {/* Kind label remains immediately after the day button */}
        {editKind ? (
          <DayKindEditor
            value={editKindValue}
            onChange={setEditKindValue}
            onSave={() => {
              onEditDayKind(dayIdx, editKindValue);
              setEditKind(false);
            }}
            onCancel={() => setEditKind(false)}
          />
        ) : (
          <DayKindBadge
            kind={schedule.kind}
            editable
            onClick={() => {
              setEditKind(true);
              setEditKindValue(schedule.kind || '');
            }}
          />
        )}
        {/* Actions menu on the far right */}
        <Box ml="auto">
          <Menu>
            <MenuButton as={IconButton} aria-label="Day actions" icon={<FaEllipsisV />} size="sm" variant="ghost" />
            <PortalMenuList bg="white" _dark={{ bg: 'gray.800', borderColor: 'gray.700' }} borderColor="gray.200">
              <MenuItem
                icon={<FaBook style={{ color: 'var(--chakra-colors-cyan-400)' }} />}
                onClick={() => templateChooser.open(schedule.day)}
                bg="white"
                _dark={{ bg: 'gray.800', color: 'gray.100', _hover: { bg: 'gray.700' } }}
              >
                Choose from Template...
              </MenuItem>
              <Box as="hr" my={2} borderColor="gray.200" _dark={{ borderColor: 'gray.700' }} />
              <MenuItem
                icon={<FaCopy style={{ color: 'var(--chakra-colors-blue-400)' }} />}
                onClick={handleCopyDay}
                bg="white"
                _dark={{ bg: 'gray.800', color: 'gray.100', _hover: { bg: 'gray.700' } }}
              >
                Copy this day's routine
              </MenuItem>
              <MenuItem
                icon={<FaPaste style={{ color: 'var(--chakra-colors-green-400)' }} />}
                onClick={handlePasteDay}
                isDisabled={!copiedRoutineDay}
                bg="white"
                _dark={{ bg: 'gray.800', color: 'gray.100', _hover: { bg: 'gray.700' } }}
              >
                Paste copied routine
              </MenuItem>
              <Box as="hr" my={2} borderColor="gray.200" _dark={{ borderColor: 'gray.700' }} />
              <MenuItem
                icon={<FaTimes style={{ color: 'var(--chakra-colors-red-400)' }} />}
                onClick={() => removeAllDialog.open(schedule.day)}
                isDisabled={schedule.exercises.length === 0}
                bg="white"
                _dark={{ bg: 'gray.800', color: 'red.300', _hover: { bg: 'gray.700' } }}
              >
                Remove all exercises
              </MenuItem>
            </PortalMenuList>
          </Menu>
        </Box>
        {/* Paste confirmation modal */}
        <Modal isOpen={showPasteConfirm} onClose={pasteDialog.close} isCentered>
          <ModalOverlay />
          <ModalContent>
            <ModalHeader>Overwrite all exercises?</ModalHeader>
            <ModalCloseButton />
            <ModalBody>
              <Box mb={2}>This will replace all exercises in <b>{schedule.day}</b> with the copied routine. The following exercises will be <b>added</b>:</Box>
              <Box as="ul" pl={4} color="gray.600">
                {copiedRoutineDay?.exercises.map((ex, idx) => (
                  <li key={ex.exerciseId || idx}>
                    <ExerciseName exerciseId={ex.exerciseId} schedule={ex} />
                  </li>
                ))}
              </Box>
            </ModalBody>
            <ModalFooter>
              <Button onClick={pasteDialog.close} mr={3} leftIcon={<FaTimes />} variant="ghost">
                Cancel
              </Button>
              <Button colorScheme="cyan" onClick={confirmPaste} leftIcon={<FaPaste />} fontWeight="bold">
                Overwrite
              </Button>
            </ModalFooter>
          </ModalContent>
        </Modal>
        {/* Remove all confirmation modal */}
        <Modal isOpen={showRemoveAllConfirm} onClose={removeAllDialog.close} isCentered>
          <ModalOverlay />
          <ModalContent>
            <ModalHeader>Remove all exercises?</ModalHeader>
            <ModalCloseButton />
            <ModalBody>
              Are you sure you want to remove all exercises from {schedule.day}?
            </ModalBody>
            <ModalFooter>
              <Button onClick={removeAllDialog.close} mr={3} leftIcon={<FaTimes />} variant="ghost">
                Cancel
              </Button>
              <Button colorScheme="red" onClick={() => {
                schedule.exercises.forEach((_, exIdx) => onEditExercise(dayIdx, 0, null));
                removeAllDialog.close();
                toast({
                  title: `Removed all exercises from ${schedule.day}`,
                  status: 'info',
                  duration: 2000,
                  isClosable: true,
                });
              }} leftIcon={<FaTimes />} fontWeight="bold">
                Remove All
              </Button>
            </ModalFooter>
          </ModalContent>
        </Modal>
        {/* Template chooser modal */}
        <Modal isOpen={showTemplateChooser} onClose={templateChooser.close} isCentered>
          <ModalOverlay />
          <ModalContent maxW="3xl">
            <ModalHeader>Select a Routine Template</ModalHeader>
            <ModalCloseButton />
            <ModalBody>
              <DayRoutineTemplateChooser
                day={schedule.day}
                exercises={usePulsarStore(s => s.exercises)}
                addExercise={usePulsarStore(s => s.addExercise)}
                onSelect={handleSelectTemplate}
                onCancel={templateChooser.close}
              />
            </ModalBody>
          </ModalContent>
        </Modal>
        {/* Template apply confirmation modal (when day already has exercises) */}
        <Modal isOpen={showTemplateApplyConfirm} onClose={cancelApplyTemplate} isCentered>
          <ModalOverlay />
          <ModalContent>
            <ModalHeader>Overwrite all exercises?</ModalHeader>
            <ModalCloseButton />
            <ModalBody>
              <Box mb={2}>This will replace all exercises in <b>{schedule.day}</b> with the selected template. The following exercises will be <b>added</b>:</Box>
              <Box as="ul" pl={4} color="gray.600">
                {pendingTemplate?.exercises.map((ex, idx) => (
                  <li key={ex.exerciseId || idx}>
                    <ExerciseName exerciseId={ex.exerciseId} schedule={ex} />
                  </li>
                ))}
              </Box>
            </ModalBody>
            <ModalFooter>
              <Button onClick={cancelApplyTemplate} mr={3} leftIcon={<FaTimes />} variant="ghost">
                Cancel
              </Button>
              <Button colorScheme="cyan" onClick={confirmApplyTemplate} leftIcon={<FaPlus />} fontWeight="bold">
                Overwrite
              </Button>
            </ModalFooter>
          </ModalContent>
        </Modal>
        
      </Flex>
      {proposal && onDecide && (
        <Box mb={3}>
          <DayProposalPanel
            current={schedule}
            op={proposal.op}
            source={proposal.change.source}
            onAccept={() => onDecide(proposal.change.id, [schedule.day], 'accepted')}
            onReject={() => onDecide(proposal.change.id, [schedule.day], 'rejected')}
          />
        </Box>
      )}
      <Droppable droppableId={`day-${dayIdx}`}>
        {(provided: DroppableProvided, snapshot: DroppableStateSnapshot) => (
          <VStack
          align="start"
          spacing={2}
          w="100%"
          ref={provided.innerRef}
          {...provided.droppableProps}
          bg={snapshot.isDraggingOver ? 'rgba(56, 189, 248, 0.04)' : 'transparent'}
          _dark={{ bg: snapshot.isDraggingOver ? 'rgba(56, 189, 248, 0.08)' : 'transparent' }}
          minH={10}
          borderRadius="md"
          border={
            snapshot.isDraggingOver
            ? '1px solid #38bdf8' // cyan.400
            : schedule.exercises.length === 0
            ? '1px dashed #90cdf4'
            : undefined
          }
          boxShadow={undefined}
          style={{
            transition: 'background 0.15s, border 0.15s',
          }}
          >
          {/* Draggable exercises */}
          {schedule.exercises.map((ex, exIdx: number) => (
            <DraggableExerciseEditorRow 
              key={ex.exerciseId} 
              dayIdx={dayIdx} 
              exIdx={exIdx} 
              ex={ex} 
              onEditExercise={onEditExercise}
              onOpenExerciseDetails={onOpenExerciseDetails}
              isMdOrLarger={isMdOrLarger}
              />
          ))}
          {/* Persistent empty row for adding a new exercise */}
          <AddExerciseRow isDraggingOver={snapshot.isDraggingOver} onAddExercise={handleAddExercise} />
          {provided.placeholder}
          </VStack>
        )}
      </Droppable>
    </Box>
  );
});

const DraggableExerciseEditorRow = React.memo<{ 
  dayIdx: number; 
  exIdx: number; 
  ex: ScheduledExercise; 
  onEditExercise: (dayIdx: number, exIdx: number, ex: ScheduledExercise | null) => void;
  onOpenExerciseDetails: (exerciseId: string) => void;
  isMdOrLarger?: boolean;
}>(({ dayIdx, exIdx, ex, onEditExercise, onOpenExerciseDetails, isMdOrLarger }) => {
  const exercise = useExercise(ex.exerciseId);
  return (
    <Draggable key={`ex-${dayIdx}-${exIdx}`} draggableId={`ex-${dayIdx}-${exIdx}`} index={exIdx}>
    {(provided: DraggableProvided, snapshot: DraggableStateSnapshot) => (
      <Flex
      direction="column"
      align="stretch"
      w="100%"
      bg={snapshot.isDragging ? 'cyan.50' : 'white'}
      _dark={{
        bg: snapshot.isDragging ? 'cyan.900' : 'gray.800',
        borderColor: snapshot.isDragging ? 'cyan.500' : 'gray.700',
      }}
      borderWidth="1px"
      borderColor={snapshot.isDragging ? 'cyan.300' : 'gray.200'}
      boxShadow={snapshot.isDragging ? 'lg' : 'xs'}
      p={2}
      borderRadius="lg"
      transition="box-shadow 0.15s, border-color 0.15s"
      ref={provided.innerRef}
      {...provided.draggableProps}
      style={{ ...provided.draggableProps.style, opacity: snapshot.isDragging ? 0.9 : 1 }}
      >
      <Flex align="center" w="100%">
        <Box
        {...provided.dragHandleProps}
        mr={2}
        color="gray.400"
        _dark={{ color: 'gray.500' }}
        p={1}
        borderRadius="md"
        flexShrink={0}
        cursor={snapshot.isDragging ? 'grabbing' : 'grab'}
        _hover={{ bg: 'gray.100', _dark: { bg: 'gray.700' } }}
        >
          <FaGripVertical />
        </Box>
        {/* Exercise name and edit icon */}
        <Flex align="center" flex={1} minW={0} mr={2}>
          <Text
          fontWeight="semibold"
          color="cyan.700"
          _dark={{ color: 'cyan.300' }}
          minW={0}
          isTruncated={isMdOrLarger}
          fontSize={{ base: 'sm', md: 'md' }}
          whiteSpace={isMdOrLarger ? 'nowrap' : 'normal'}
          wordBreak="break-word"
          >
          {exercise?.name || ''}
          </Text>
          <IconButton
          aria-label="Edit exercise details"
          icon={<FaEdit />}
          size="sm"
          colorScheme="gray"
          variant="ghost"
          ml={2}
          flexShrink={0}
          onClick={() => onOpenExerciseDetails(ex.exerciseId)}
          />
        </Flex>
        {/* Gear menu stays anchored next to the name, not off past the steppers */}
        <Menu>
        <MenuButton
          as={IconButton}
          size="sm"
          colorScheme="gray"
          aria-label="More options"
          icon={<FaCog />} // Use a gear icon for the menu
          variant="ghost"
          flexShrink={0}
        />
        <PortalMenuList>
          <MenuItem
          icon={<FaTimes color="#E53E3E" />} // Red X icon
          onClick={() => onEditExercise(dayIdx, exIdx, null)}
          >
          Remove Exercise
          </MenuItem>
          <MenuItem
          onClick={() => {
            // Toggle between reps and duration
            if (ex.reps !== undefined) {
              // Switch to duration, remove reps
              onEditExercise(dayIdx, exIdx, { ...ex, duration: 30, reps: undefined });
            } else if (ex.duration !== undefined) {
              // Switch to reps, remove duration
              onEditExercise(dayIdx, exIdx, { ...ex, reps: 10, duration: undefined });
            }
          }}
          >
          {ex.reps !== undefined ? (
            <Flex align="center">
            <Box as={FaStopwatch} color="#3182CE" mr={2} />
            Switch to Duration
            </Flex>
          ) : (
            <Flex align="center">
            <Box as={FaSync} color="#3182CE" mr={2} />
            Switch to Reps
            </Flex>
          )}
          </MenuItem>
        </PortalMenuList>
        </Menu>
      </Flex>
      {/* Steppers get their own line, indented past the drag handle, and wrap instead of overflowing */}
      <Flex align="center" gap={2} flexWrap="wrap" ml="28px" mt={2}>
        <NumericStepper
          value={ex.sets || 1}
          onChange={(val: number) => onEditExercise(dayIdx, exIdx, { ...ex, sets: val })}
          label="sets"
        />
        {ex.reps !== undefined && (
          <NumericStepper
          value={ex.reps}
          onChange={(val: number) => onEditExercise(dayIdx, exIdx, { ...ex, reps: val })}
          label="reps"
          />
        )}
        {ex.duration !== undefined && (
          <NumericStepper
          value={ex.duration}
          onChange={(val: number) => onEditExercise(dayIdx, exIdx, { ...ex, duration: val })}
          label="sec"
          />
        )}
      </Flex>
      </Flex>
    )}
    </Draggable>
  );
});

const AddExerciseRow = React.memo<{ 
  onAddExercise: (exercise: Exercise) => void;
  isDraggingOver: boolean;
}>(({ onAddExercise, isDraggingOver }) => {
  const [addExerciseInput, setAddExerciseInput] = useState("");

  const exercises = usePulsarStore(s => s.exercises);
  const addExercise = usePulsarStore(s => s.addExercise);

  const exerciseSuggestions = useMemo(() => {
    const exerciseNames = new Set(exercises.map(e => normalizeExerciseName(e.name)));
    const uniqueTemplates = exerciseTemplates
      .filter(t => !exerciseNames.has(normalizeExerciseName(t.name)));
    return [...exercises, ...uniqueTemplates];
  }, [exercises]);

  return (
    <Flex
      align="center"
      w="100%"
      bg="transparent"
      _dark={{ bg: 'transparent' }}
      p={2}
      borderRadius="md"
      opacity={isDraggingOver ? 0 : 1}
      pointerEvents={isDraggingOver ? 'none' : 'auto'}
    >
      <Box mr={2} color="gray.300" _dark={{ color: 'gray.600' }} p={1}>
      <FaGripVertical style={{ opacity: 0.3 }} />
      </Box>
      <Autocomplete
      items={exerciseSuggestions}
      getItemLabel={(ex: Exercise | ExerciseTemplate) => ex.name}
      getKey={(ex: Exercise | ExerciseTemplate, idx: number) => 'id' in ex ? ex.id : `template-${ex.name}`}
      value={addExerciseInput}
      onChange={setAddExerciseInput}
      onSelect={async (item: Exercise | ExerciseTemplate) => {
        if ('id' in item) {
          onAddExercise(item);
        } else {
          const newEx = await getAddedExercise(item.name, exercises, addExercise);
          onAddExercise(newEx);
        }
        setAddExerciseInput('');
      }}
      onCreate={async (input: string) => {
        const newEx = await getAddedExercise(input, exercises, addExercise);
        onAddExercise(newEx);
        setAddExerciseInput('');
      }}
      filterItems={searchExerciseSuggestions}
      placeholder="Add new exercise..."
      renderItemLabel={(item: Exercise | ExerciseTemplate, isHighlighted: boolean) => {
        const isExercise = 'id' in item && item.id && exercises.find((e: Exercise) => e.id === item.id);
        const liked = isExercise && (item as Exercise).liked;
        const disliked = isExercise && (item as Exercise).disliked;
        let icon: React.ReactNode = null;
        if (liked) {
          icon = <FaThumbsUp color={isHighlighted ? '#059669' : '#38bdf8'} style={{ marginRight: 6 }} />;
        } else if (disliked) {
          icon = <FaThumbsDown color={isHighlighted ? '#dc2626' : '#f87171'} style={{ marginRight: 6 }} />;
        } else if (isExercise) {
          icon = <FaCheck color={isHighlighted ? '#059669' : '#a0aec0'} style={{ marginRight: 6 }} />;
        } else {
          icon = <FaPlus color={isHighlighted ? '#2563eb' : '#a0aec0'} style={{ marginRight: 6 }} />;
        }
        return (
        <Flex align="center" gap={2}>
          {icon}
          <Box fontWeight={isHighlighted ? 'bold' : 'normal'}>{item.name}</Box>
          {Array.isArray(item.targetMuscles) && item.targetMuscles.length > 0 && (
          <Flex gap={1} flexWrap="wrap">
            {item.targetMuscles.map((muscle: string) => (
            <Box
              key={muscle}
              fontSize="xs"
              px={2}
              py={0.5}
              borderRadius="full"
              bg={isHighlighted ? 'cyan.100' : 'gray.100'}
              color={isHighlighted ? 'cyan.700' : 'gray.600'}
              _dark={{ bg: isHighlighted ? 'cyan.900' : 'gray.700', color: isHighlighted ? 'cyan.200' : 'gray.300' }}
            >
              {muscle}
            </Box>
            ))}
          </Flex>
          )}
        </Flex>
        );
      }}
      renderCreateLabel={(input: string) => `Create "${input}"`}
      />
    </Flex>
  );
});