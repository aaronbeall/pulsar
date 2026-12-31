import { useState, type ReactNode } from 'react';
import {
  Box,
  Button,
  Drawer,
  DrawerBody,
  DrawerCloseButton,
  DrawerContent,
  DrawerHeader,
  DrawerOverlay,
  Flex,
  Icon,
  Text,
  useColorModeValue,
} from '@chakra-ui/react';
import { FaCheck, FaDownload, FaShareSquare } from 'react-icons/fa';
import { useUrlModal } from '../hooks/useUrlModal';
import { useSaveBackup } from '../hooks/useBackupFile';
import { useRoutines, useWorkouts } from '../store/pulsarStore';
import { useInstallPromptStore } from '../store/installPromptStore';
import { iosInstallAdvice, type IOSInstallAdvice } from '../utils/installAdvice';

/**
 * What to tell this iPhone/iPad user about installing (see utils/installAdvice.ts): nothing,
 * install before making anything, or carry their Safari data over with a backup.
 */
export function useIOSInstallAdvice(): IOSInstallAdvice {
  const { isIOS, isInstalled } = useInstallPromptStore();
  const routines = useRoutines();
  const workouts = useWorkouts();
  return iosInstallAdvice({ isIOS, isInstalled, hasData: routines.length > 0 || workouts.length > 0 });
}

/** Opens the install sheet (URL key `install`). */
export function useInstallSheet() {
  const modal = useUrlModal('install');
  return { open: () => modal.open() };
}

const ShareIcon = () => (
  <Icon as={FaShareSquare} display="inline" verticalAlign="text-bottom" mx={1} aria-label="Share" />
);

const Step = ({ n, done, title, children }: { n: number; done?: boolean; title: string; children?: ReactNode }) => {
  const muted = useColorModeValue('gray.600', 'gray.400');
  return (
    <Flex gap={3} align="start">
      <Flex
        flexShrink={0} align="center" justify="center" boxSize="32px" borderRadius="full" fontWeight="bold" fontSize="sm"
        bg={done ? 'green.400' : 'cyan.500'} color="white"
      >
        {done ? <Icon as={FaCheck} boxSize={3} /> : n}
      </Flex>
      <Box flex={1} minW={0} pt={1}>
        <Text fontWeight="bold" lineHeight="short" mb={1}>{title}</Text>
        <Box fontSize="sm" color={muted}>{children}</Box>
      </Box>
    </Flex>
  );
};

/**
 * How to install Pulsar on iPhone and iPad, where Safari can't do it for us and the Home
 * Screen app keeps its own storage, apart from Safari's. With data already made in Safari,
 * the first step saves a backup, and the last restores it in the installed app (from the
 * welcome screen there). Rendered once in App; open it with useInstallSheet().
 */
const InstallSheet = () => {
  const sheet = useUrlModal('install');
  const advice = useIOSInstallAdvice();
  const saveBackup = useSaveBackup();
  const browser = useInstallPromptStore(s => s.browserLabel);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const muted = useColorModeValue('gray.600', 'gray.400');

  if (!sheet.isOpen || advice === 'none') return null;
  const moveData = advice === 'move-data';
  let n = 0;

  return (
    <Drawer isOpen placement="bottom" onClose={sheet.close}>
      <DrawerOverlay />
      <DrawerContent borderTopRadius="2xl" maxH="94vh" pb="env(safe-area-inset-bottom)" data-testid="install-sheet">
        <DrawerCloseButton top={4} />
        <DrawerHeader pb={1}>{moveData ? 'Install Pulsar, keep your data' : 'Install Pulsar first'}</DrawerHeader>
        <DrawerBody pb={6} px={5}>
          <Text fontSize="sm" color={muted} mb={5}>
            {moveData
              ? `On iPhone and iPad, the Pulsar app on your Home Screen keeps its own data, apart from ${browser}. A backup brings your routines and workouts along.`
              : `On iPhone and iPad, the Pulsar app on your Home Screen keeps its own data, apart from ${browser}. Install now and start there, so nothing gets left behind.`}
          </Text>
          <Flex direction="column" gap={5}>
            {moveData && (
              <Step n={++n} done={!!savedAt} title={savedAt ? 'Backup saved' : 'Save a backup'}>
                <Text mb={3}>Choose "Save to Files" so you can find it from the app.</Text>
                <Button
                  colorScheme="cyan" leftIcon={<FaDownload />} minH="44px" w="full"
                  variant={savedAt ? 'outline' : 'solid'}
                  onClick={async () => { const at = await saveBackup(); if (at) setSavedAt(at); }}
                >
                  {savedAt ? 'Save it again' : 'Save Backup'}
                </Button>
              </Step>
            )}
            <Step n={++n} title="Add Pulsar to your Home Screen">
              <Text>
                {browser === 'Safari'
                  ? <>Tap <ShareIcon /> Share, then "Add to Home Screen". If you don't see Share, it's in the ··· menu.</>
                  : <>Tap <ShareIcon /> Share in the address bar or the browser's menu, then "Add to Home Screen".</>}
              </Text>
            </Step>
            <Step n={++n} title="Open Pulsar from your Home Screen">
              <Text>
                {moveData
                  ? 'Tap "Restore a backup" on the welcome screen and pick the file you saved.'
                  : 'Build your first routine there.'}
              </Text>
            </Step>
          </Flex>
        </DrawerBody>
      </DrawerContent>
    </Drawer>
  );
};

export default InstallSheet;
