import { useEffect, useState } from 'react';
import { Button, Flex, HStack, IconButton, Input, Text } from '@chakra-ui/react';
import { LuMinus, LuPlus } from 'react-icons/lu';
import { FaWeightHanging } from 'react-icons/fa';
import { WeightUnit, displayWeight, stepWeightKg, toKg, formatWeight } from '../utils/units';

interface WeightControlProps {
  /** The weight for the set, kg; undefined when none. */
  weightKg: number | undefined;
  unit: WeightUnit;
  /** kg, or undefined to clear it. */
  onChange: (weightKg: number | undefined) => void;
  /** Quiet line under the control, e.g. "Last time 3 × 8 @ 135 lb". */
  hint?: string;
  /** Last session's weight: offered as a tap-to-apply link while none is set, and where + starts. */
  lastKg?: number;
  /** One step heavier than last time, offered as a tap-to-apply link. */
  suggestionKg?: number;
  /** Start with the input showing (no "Add weight" link), e.g. in the edit-set sheet. */
  alwaysShown?: boolean;
  label?: string;
}

/**
 * A quiet weight input for a set: "+ Add weight" until there's a weight, then the number
 * with − and + either side. Tap the number to type one. Never required.
 */
const WeightControl: React.FC<WeightControlProps> = ({ weightKg, unit, onChange, hint, lastKg, suggestionKg, alwaysShown, label = 'Weight' }) => {
  const shown = weightKg !== undefined ? displayWeight(weightKg, unit) : undefined;
  const [text, setText] = useState(shown !== undefined ? String(shown) : '');
  const [focused, setFocused] = useState(false);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    if (!focused) setText(shown !== undefined ? String(shown) : '');
  }, [shown, focused]);

  const commit = () => {
    setFocused(false);
    setAdding(false);
    const value = parseFloat(text.replace(',', '.'));
    if (!Number.isFinite(value) || value <= 0) {
      if (weightKg !== undefined) onChange(undefined);
      return;
    }
    if (value !== shown) onChange(toKg(value, unit));
  };

  const useLast = weightKg === undefined && lastKg !== undefined ? lastKg : undefined;
  const suggestion = suggestionKg !== undefined && displayWeight(suggestionKg, unit) !== shown ? suggestionKg : undefined;

  if (weightKg === undefined && !adding && !alwaysShown) {
    return (
      <Button
        size="sm" variant="ghost" colorScheme="gray" color="gray.500" fontWeight="medium"
        leftIcon={<FaWeightHanging />} onClick={() => setAdding(true)} data-testid="add-weight"
      >
        Add weight
      </Button>
    );
  }

  return (
    <Flex direction="column" align="flex-end" gap={1} mr={2} data-testid="weight-control">
      {/* Same look as NumericStepper (reps), but the number can be typed. */}
      <HStack gap={0.5} align="center">
        <IconButton
          aria-label="Lighter" icon={<LuMinus />} size="xs" variant="solid" colorScheme="gray" borderRadius="full" px={1}
          isDisabled={weightKg === undefined}
          onClick={() => weightKg !== undefined && onChange(stepWeightKg(weightKg, unit, -1) || undefined)}
        />
        <HStack spacing={1} align="baseline" px={1}>
          <Input
            aria-label={`${label} in ${unit}`}
            data-testid="weight-input"
            value={text}
            placeholder="–"
            _placeholder={{ color: "gray.400", fontWeight: "normal" }}
            inputMode="decimal"
            enterKeyHint="done"
            autoFocus={adding}
            variant="unstyled"
            textAlign="right"
            fontSize="sm"
            fontWeight="medium"
            w={`${Math.max(2, text.length || 1) + 0.6}ch`}
            minW="2.6ch"
            h="auto"
            onFocus={e => { setFocused(true); e.target.select(); }}
            onChange={e => setText(e.target.value)}
            onBlur={commit}
            onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
          />
          <Text as="span" fontSize="8px" color="gray.400" textTransform="uppercase" letterSpacing="wider">{unit}</Text>
        </HStack>
        <IconButton
          aria-label="Heavier" icon={<LuPlus />} size="xs" variant="solid" colorScheme="gray" borderRadius="full" px={1}
          onClick={() => onChange(weightKg === undefined && lastKg !== undefined ? lastKg : stepWeightKg(weightKg ?? 0, unit, 1))}
        />
      </HStack>
      {(hint || suggestion !== undefined || useLast !== undefined) && (
        <HStack spacing={2} fontSize="xs" color="gray.500" flexWrap="wrap" justify="flex-end">
          {hint && <Text data-testid="weight-hint">{hint}</Text>}
          {useLast !== undefined && (
            <Button variant="link" size="xs" colorScheme="cyan" onClick={() => onChange(useLast)} data-testid="weight-use-last">
              Use {formatWeight(useLast, unit)}
            </Button>
          )}
          {suggestion !== undefined && (
            <Button
              variant="link" size="xs" colorScheme="cyan" onClick={() => onChange(suggestion)}
              data-testid="weight-suggestion"
            >
              Try {formatWeight(suggestion, unit)}?
            </Button>
          )}
        </HStack>
      )}
    </Flex>
  );
};

export default WeightControl;
