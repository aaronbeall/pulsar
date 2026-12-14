import { useState } from 'react';
import { Box, Button, ButtonGroup, Collapse, Flex, Icon, IconButton, Text, VStack, useColorModeValue } from '@chakra-ui/react';
import { FaCheckCircle, FaChevronDown } from 'react-icons/fa';
import { WeightUnit, formatWeight } from '../utils/units';
import WeightControl from './WeightControl';
import NumericStepper from './NumericStepper';

interface CompleteSetButtonProps {
  /** "End Set Early" for a timed set; otherwise "Complete N Reps". */
  timed: boolean;
  unit: WeightUnit;
  onComplete: () => void;
  /** Rep exercises: reps done for this set, out of the plan. */
  reps?: { value: number; planned: number; onChange: (reps: number) => void };
  /** Weighted exercises: the set's weight, if one was set. */
  weight?: {
    kg: number | undefined;
    lastKg?: number;
    hint?: string;
    suggestionKg?: number;
    onChange: (weightKg: number | undefined) => void;
  };
}

/**
 * The set's Complete button. When there's anything to adjust (reps done, the weight), it's a
 * split button: the arrow reveals those options. A set weight shows in the label; a weighted
 * exercise with no weight gets a quiet "Set weight" link underneath. Nothing is required.
 */
const CompleteSetButton: React.FC<CompleteSetButtonProps> = ({ timed, unit, onComplete, reps, weight }) => {
  const [open, setOpen] = useState(false);
  const panelBg = useColorModeValue('whiteAlpha.800', 'blackAlpha.500');
  const hasOptions = !!reps || !!weight;
  const weightText = weight?.kg !== undefined ? formatWeight(weight.kg, unit) : null;
  const label = timed ? 'End Set Early' : `Complete ${reps?.value ?? ''} Reps`.replace('  ', ' ');

  const main = (
    <Button
      colorScheme="green" size="lg" flex={1} minW={0} onClick={onComplete}
      leftIcon={<FaCheckCircle />} data-testid="complete-set"
      h="auto" minH={12} py={weightText ? 1.5 : 0}
    >
      <VStack as="span" spacing={0} align="center" minW={0}>
        <Text as="span" noOfLines={1}>{label}</Text>
        {weightText && (
          <Text as="span" fontSize="sm" fontWeight="semibold" opacity={0.85} lineHeight={1.2} data-testid="complete-set-weight">
            @ {weightText}
          </Text>
        )}
      </VStack>
    </Button>
  );

  if (!hasOptions) return <Box w="100%">{main}</Box>;

  return (
    <VStack w="100%" spacing={2}>
      <ButtonGroup isAttached w="100%" colorScheme="green" size="lg" alignItems="stretch">
        {main}
        <IconButton
          aria-label={open ? 'Hide set options' : 'Adjust reps and weight'}
          aria-expanded={open}
          data-testid="set-options"
          icon={<Icon as={FaChevronDown} boxSize={3.5} transform={open ? 'rotate(180deg)' : undefined} transition="transform 0.2s" />}
          onClick={() => setOpen(o => !o)}
          borderLeftWidth="1px"
          borderLeftColor="blackAlpha.300"
          minW="52px"
          h="auto"
        />
      </ButtonGroup>
      <Box w="100%">
        <Collapse in={open} animateOpacity>
          <VStack bg={panelBg} borderRadius="lg" px={3} py={3} spacing={3} align="stretch" data-testid="set-options-panel">
            {reps && (
              <Flex justify="space-between" align="center" gap={3} data-testid="reps-control">
                <Text fontSize="sm" fontWeight="medium">Reps done</Text>
                <Flex align="center" gap={1}>
                  <NumericStepper value={reps.value} min={0} onChange={reps.onChange} label="reps" />
                  <Text fontSize="sm" color="gray.500">of {reps.planned}</Text>
                </Flex>
              </Flex>
            )}
            {weight && (
              <Flex justify="space-between" align="center" gap={3} flexWrap="wrap">
                <Text fontSize="sm" fontWeight="medium">Weight</Text>
                <WeightControl
                  weightKg={weight.kg}
                  unit={unit}
                  onChange={weight.onChange}
                  hint={weight.hint}
                  lastKg={weight.lastKg}
                  suggestionKg={weight.suggestionKg}
                  alwaysShown
                />
              </Flex>
            )}
          </VStack>
        </Collapse>
      </Box>
      {weight && weight.kg === undefined && !open && (
        <Button
          variant="link" size="sm" colorScheme="gray" color="gray.500" fontWeight="medium"
          onClick={() => setOpen(true)} data-testid="set-weight-link"
        >
          Set weight
        </Button>
      )}
    </VStack>
  );
};

export default CompleteSetButton;
