import { useState } from 'react';
import { Box, Button, ButtonGroup, Collapse, Flex, HStack, Icon, IconButton, Text, VStack, useColorModeValue } from '@chakra-ui/react';
import { FaCheckCircle, FaChevronDown } from 'react-icons/fa';
import { TbBarbell, TbRepeat } from 'react-icons/tb';
import type { IconType } from 'react-icons';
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
  // "Complete 7 Reps" + "160 lb" just fits a 375px phone; longer pairs step the text down.
  const labelSize = weightText && label.length + weightText.length > 21 ? 'sm' : 'md';
  const ariaLabel = weightText ? `${label} at ${weightText}` : label;

  const main = (
    <Button
      colorScheme="green" size="lg" flex={1} minW={0} onClick={onComplete}
      data-testid="complete-set" aria-label={ariaLabel}
      justifyContent={weightText ? "space-between" : "center"} gap={1.5} px={weightText ? 2.5 : 3}
    >
      <HStack as="span" spacing={weightText ? 1.5 : 2} minW={0}>
        <Icon as={FaCheckCircle} flexShrink={0} boxSize={weightText ? 4 : undefined} />
        <Text as="span" fontSize={labelSize} noOfLines={1}>{label}</Text>
      </HStack>
      {weightText && (
        <Box as="span" flexShrink={0} ml="auto">
          <SetChip icon={TbBarbell} testId="complete-set-weight">{weightText}</SetChip>
        </Box>
      )}
    </Button>
  );

  if (!hasOptions) return <Box w="100%">{main}</Box>;

  return (
    <VStack w="100%" spacing={2}>
      <ButtonGroup isAttached w="100%" colorScheme="green" size="lg" >
        {main}
        <IconButton
          aria-label={open ? 'Hide set options' : 'Adjust reps and weight'}
          aria-expanded={open}
          data-testid="set-options"
          icon={<Icon as={FaChevronDown} boxSize={3.5} transform={open ? 'rotate(180deg)' : undefined} transition="transform 0.2s" />}
          onClick={() => setOpen(o => !o)}
          borderLeftWidth="1px"
          borderLeftColor="blackAlpha.300"
          minW="46px"
        />
      </ButtonGroup>
      <Box w="100%">
        <Collapse in={open} animateOpacity>
          <VStack bg={panelBg} borderRadius="lg" px={3} py={3} spacing={3} align="stretch" data-testid="set-options-panel">
            {reps && (
              <Flex justify="space-between" align="flex-start" gap={3} data-testid="reps-control">
                <OptionLabel icon={TbRepeat}>Reps done</OptionLabel>
                <Flex direction="column" align="flex-end" gap={1}>
                  <NumericStepper value={reps.value} min={0} onChange={reps.onChange} label="reps" />
                  <Text fontSize="xs" color="gray.500" mr={2}>Planned {reps.planned}</Text>
                </Flex>
              </Flex>
            )}
            {weight && (
              <Flex justify="space-between" align="flex-start" gap={3}>
                <OptionLabel icon={TbBarbell}>Weight</OptionLabel>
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
          leftIcon={<Icon as={TbBarbell} boxSize={4} />}
          onClick={() => setOpen(true)} data-testid="set-weight-link"
        >
          Set weight
        </Button>
      )}
    </VStack>
  );
};

/** A reps or weight value inside the Complete button: icon + value on a darker pill. */
const SetChip: React.FC<{ icon: IconType; testId: string; children: React.ReactNode }> = ({ icon, testId, children }) => (
  <HStack
    as="span" spacing={0.5} bg="blackAlpha.200" borderRadius="full" px={1.5} py={0.5}
    fontSize="sm" fontWeight="semibold" data-testid={testId}
  >
    <Icon as={icon} boxSize={3.5} />
    <Text as="span">{children}</Text>
  </HStack>
);

const OptionLabel: React.FC<{ icon: IconType; children: React.ReactNode }> = ({ icon, children }) => (
  <HStack spacing={1.5} h={6}>
    <Icon as={icon} boxSize={4} color="gray.500" />
    <Text fontSize="sm" fontWeight="medium">{children}</Text>
  </HStack>
);

export default CompleteSetButton;
