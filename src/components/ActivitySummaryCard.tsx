import React, { useMemo } from 'react';
import { Box, Circle, Flex, Icon, SimpleGrid, Text, useColorModeValue } from '@chakra-ui/react';
import { Link as RouterLink } from 'react-router-dom';
import { CheckIcon } from '@chakra-ui/icons';
import { FaChevronRight, FaTimes } from 'react-icons/fa';
import { formatDistanceToNowStrict } from 'date-fns';
import { Routine, Workout } from '../models/types';
import { getActivitySummary, WeekDay } from '../utils/activitySummary';
import { formatTotalDuration } from '../utils/historyStats';

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

interface Palette {
  accent: string;
  muted: string;
  faint: string;
  track: string;
}

const WeekStrip: React.FC<{ week: WeekDay[]; colors: Palette }> = ({ week, colors }) => (
  <SimpleGrid columns={7} spacing={1}>
    {week.map(({ date, label }, i) => (
      <Flex key={date.toDateString()} direction="column" align="center" gap={1}>
        <Text fontSize="10px" fontWeight="semibold" color={label === 'today' ? colors.accent : colors.muted}>
          {DAY_LETTERS[i]}
        </Text>
        <Circle
          size="22px"
          bg={label === 'done' ? colors.accent : label === 'rest' ? colors.faint : 'transparent'}
          borderWidth={label === 'today' || label === 'planned' ? '2px' : 0}
          borderStyle={label === 'planned' ? 'dashed' : 'solid'}
          borderColor={label === 'today' ? colors.accent : colors.track}
          title={`${date.toLocaleDateString(undefined, { weekday: 'long' })}: ${label}`}
        >
          {label === 'done' && <CheckIcon boxSize="10px" color="white" />}
          {label === 'missed' && <Icon as={FaTimes} boxSize="10px" color={colors.muted} />}
        </Circle>
      </Flex>
    ))}
  </SimpleGrid>
);

/** This week's progress as a small ring: days done out of days planned. */
const WeekRing: React.FC<{ done: number; planned: number; colors: Palette }> = ({ done, planned, colors }) => {
  const size = 60;
  const stroke = 5;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const frac = planned > 0 ? Math.min(done / planned, 1) : 0;
  return (
    <Box position="relative" boxSize={`${size}px`} flexShrink={0}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={colors.track} strokeWidth={stroke} />
        {frac > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={colors.accent}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${c * frac} ${c}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        )}
      </svg>
      <Flex position="absolute" inset={0} direction="column" align="center" justify="center" lineHeight={1}>
        <Text fontSize="md" fontWeight="bold">{done}/{planned}</Text>
        <Text fontSize="9px" fontWeight="semibold" textTransform="uppercase" color={colors.muted} mt={0.5}>week</Text>
      </Flex>
    </Box>
  );
};

interface ActivitySummaryCardProps {
  workouts: Workout[];
  routines: Routine[];
  title?: string;
  /** Link target, or a handler (e.g. opening a sheet). The whole card is the touch target. */
  to?: string;
  onOpen?: () => void;
  cta?: string;
  /** Lead with the streak; where a streak calendar already shows it, lead with this month instead. */
  showStreak?: boolean;
  /** For a retired routine: its streak is where it ended, not a live one. */
  ended?: boolean;
  /** Sits inside a strip that already draws the surface and edges (the routine page's header). */
  embedded?: boolean;
}

/**
 * The "how am I doing" band. It sets itself apart from the content cards by layout (full
 * bleed on phones, a tinted surface with hairline edges) rather than by color: one accent,
 * neutral everything else. The whole band is tappable.
 */
const ActivitySummaryCard: React.FC<ActivitySummaryCardProps> = ({
  workouts, routines, title = 'Activity', to, onOpen, cta = 'See all', showStreak = true, ended = false, embedded = false,
}) => {
  const summary = useMemo(() => getActivitySummary(workouts, routines), [workouts, routines]);
  const live = !ended && summary.status !== 'expired' && summary.streak > 0;
  const colors: Palette = {
    accent: useColorModeValue('cyan.600', 'cyan.300'),
    muted: useColorModeValue('gray.500', 'gray.400'),
    faint: useColorModeValue('gray.100', 'whiteAlpha.100'),
    track: useColorModeValue('#E2E8F0', 'rgba(255,255,255,0.16)'), // gray.200 / whiteAlpha.300 (SVG needs raw values)
  };
  const ringColors = { ...colors, accent: useColorModeValue('#0987A0', '#76E4F7') }; // cyan.600 / cyan.300
  const surface = useColorModeValue('white', 'gray.800');
  const edge = useColorModeValue('gray.200', 'whiteAlpha.100');
  const pressed = useColorModeValue('gray.50', 'gray.700');

  // Without the streak, lead with this month, or all time early in a month with none yet.
  const useMonth = summary.monthDone > 0;
  const count = useMonth ? summary.monthDone : summary.totalDone;
  const leadValue = showStreak ? summary.streak : count;
  const leadLabel = showStreak
    ? (ended ? 'day streak when it ended' : 'day streak')
    : `${count === 1 ? 'workout' : 'workouts'} ${useMonth ? 'this month' : 'so far'}`;

  const facts = [
    `${summary.totalDone} ${summary.totalDone === 1 ? 'workout' : 'workouts'}`,
    `${formatTotalDuration(summary.totalTimeMs)} total`,
    summary.lastWorkoutAt && `last ${formatDistanceToNowStrict(summary.lastWorkoutAt, { addSuffix: true })}`,
  ].filter(Boolean).join(' · ');
  const showBest = summary.best > 0 && (showStreak ? summary.best > summary.streak : true);

  const frame = embedded ? {
    display: 'block',
    w: '100%',
    textAlign: 'left',
    px: { base: 5, md: 6 },
    py: 4,
    transition: 'background 0.2s',
    _active: { bg: pressed },
    'data-testid': 'activity-summary',
  } as const : {
    display: 'block',
    textAlign: 'left',
    bg: surface,
    // Full-bleed on phones: break out of the page's side padding to the screen edges.
    w: { base: '100vw', md: '100%' },
    ml: { base: 'calc(50% - 50vw)', md: 0 },
    borderRadius: { base: 0, md: '2xl' },
    borderTopWidth: '1px',
    borderBottomWidth: '1px',
    borderLeftWidth: { base: 0, md: '1px' },
    borderRightWidth: { base: 0, md: '1px' },
    borderColor: edge,
    px: { base: 5, md: 6 },
    py: 4,
    transition: 'background 0.2s',
    _active: { bg: pressed },
    'data-testid': 'activity-summary',
  } as const;

  const content = (
    <>
      <Flex align="center" justify="space-between" mb={3}>
        <Text fontSize="xs" fontWeight="bold" textTransform="uppercase" letterSpacing="wider" color={colors.muted}>
          {title}
        </Text>
        <Flex align="center" gap={1} color={colors.accent} fontSize="sm" fontWeight="semibold">
          {cta}
          <Icon as={FaChevronRight} boxSize={2.5} />
        </Flex>
      </Flex>

      <Flex align="center" justify="space-between" gap={4} mb={ended ? 2 : 4}>
        <Box minW={0}>
          <Flex align="baseline" gap={2}>
            <Text fontSize="4xl" fontWeight="extrabold" lineHeight={1} letterSpacing="tight">
              {leadValue}
            </Text>
            {showStreak && live && <Text fontSize="xl" lineHeight={1}>🔥</Text>}
          </Flex>
          <Text fontSize="sm" fontWeight="medium" color={colors.muted} mt={1}>
            {leadLabel}
            {showBest && ` · best streak ${summary.best}`}
          </Text>
        </Box>
        {!ended && <WeekRing done={summary.weekDone} planned={summary.weekPlanned} colors={ringColors} />}
      </Flex>

      {!ended && (
        <Box mb={3}>
          <WeekStrip week={summary.week} colors={colors} />
        </Box>
      )}

      <Text fontSize="xs" color={colors.muted} noOfLines={1}>{facts}</Text>
    </>
  );

  return to ? (
    <Box as={RouterLink} to={to} {...frame}>{content}</Box>
  ) : (
    <Box as="button" type="button" onClick={onOpen} {...frame}>{content}</Box>
  );
};

export default React.memo(ActivitySummaryCard);
