import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertDialog,
  AlertDialogBody,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogOverlay,
  Box,
  Button,
  Flex,
  Icon,
  Text,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import { FaExclamationCircle } from 'react-icons/fa';
import { format } from 'date-fns';
import { usePulsarStore } from '../store/pulsarStore';
import { useUrlModal } from './useUrlModal';
import {
  BackupParseError,
  PulsarBackup,
  backupFileName,
  compareBackupToDevice,
  createBackup,
  parseBackup,
  summarizeBackup,
} from '../utils/backup';

// Saving and restoring a backup file, shared by Settings' Backup & Restore card, the install
// sheet (save in Safari before installing on iPhone) and the welcome screen (restore it in
// the installed app).

const LAST_BACKUP_KEY = 'pulsar:lastBackupAt';

export const readLastBackup = (): number | null => {
  try {
    const raw = localStorage.getItem(LAST_BACKUP_KEY);
    return raw ? Number(raw) || null : null;
  } catch {
    return null;
  }
};

const writeLastBackup = (at: number) => {
  try {
    localStorage.setItem(LAST_BACKUP_KEY, String(at));
  } catch {
    // Private mode etc. The backup itself still worked.
  }
};

const formatDate = (t: number | null) => (t ? format(t, 'MMM d, yyyy h:mm a') : 'none');

/**
 * On phones, hand the file to the OS share sheet (lets it go to Files / iCloud Drive /
 * Google Drive / email). Elsewhere, or if sharing files isn't supported, download it.
 * Returns false if the user cancelled the share sheet.
 */
async function saveBackupFile(json: string, fileName: string): Promise<boolean> {
  const file = new File([json], fileName, { type: 'application/json' });
  const isTouch = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  if (isTouch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Pulsar backup' });
      return true;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return false;
      // Some browsers claim support then fail; fall through to a plain download.
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

/** Save everything to a backup file. Resolves to when it was saved, or null if cancelled or failed. */
export function useSaveBackup(): () => Promise<number | null> {
  const toast = useToast();
  return async () => {
    const { exercises, routines, workouts } = usePulsarStore.getState();
    const now = Date.now();
    const json = JSON.stringify(createBackup({ exercises, routines, workouts }, now));
    try {
      const saved = await saveBackupFile(json, backupFileName(now));
      if (!saved) return null;
      writeLastBackup(now);
      toast({ title: 'Backup saved', status: 'success', duration: 2500, isClosable: true });
      return now;
    } catch (err) {
      toast({
        title: 'Could not save backup',
        description: err instanceof Error ? err.message : undefined,
        status: 'error',
        duration: 5000,
        isClosable: true,
      });
      return null;
    }
  };
}

/**
 * Restore from a backup file: `chooseFile` opens the file picker (call it from a tap), and
 * `elements` (the hidden file input and the confirmation dialog) must be rendered. Only one
 * place on a page should use this, since the dialog's URL param is `restore`.
 */
export function useRestoreBackup() {
  const toast = useToast();
  const replaceAll = usePulsarStore(s => s.replaceAll);
  const [pendingRestore, setPendingRestore] = useState<PulsarBackup | null>(null);
  // ?restore=1 so Back cancels. The chosen file only lives in memory, so a reload drops it.
  const restoreDialog = useUrlModal('restore', { isStale: () => !pendingRestore });
  // Compared once when a file is chosen, against what's on the device at that moment.
  const comparison = useMemo(
    () => (pendingRestore ? compareBackupToDevice(pendingRestore, usePulsarStore.getState()) : null),
    [pendingRestore],
  );
  const [isRestoring, setIsRestoring] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const cardBorder = useColorModeValue('gray.200', 'gray.700');
  const mutedColor = useColorModeValue('gray.600', 'gray.400');

  const handleFileChosen = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow choosing the same file again
    if (!file) return;
    try {
      setPendingRestore(parseBackup(await file.text()));
      restoreDialog.open();
    } catch (err) {
      toast({
        title: 'Could not read backup',
        description: err instanceof BackupParseError ? err.message : 'The file could not be read.',
        status: 'error',
        duration: 6000,
        isClosable: true,
      });
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore) return;
    setIsRestoring(true);
    try {
      await replaceAll(pendingRestore);
      toast({
        title: 'Backup restored',
        description: summarizeBackup(pendingRestore),
        status: 'success',
        duration: 4000,
        isClosable: true,
      });
      await restoreDialog.close();
      setPendingRestore(null);
    } catch (err) {
      toast({
        title: 'Restore failed',
        description: `Your existing data was left as it was. ${err instanceof Error ? err.message : ''}`,
        status: 'error',
        duration: 6000,
        isClosable: true,
      });
    } finally {
      setIsRestoring(false);
    }
  };

  const elements = (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        style={{ display: 'none' }}
        onChange={handleFileChosen}
        data-testid="restore-file-input"
      />
      <AlertDialog
        isOpen={restoreDialog.isOpen && !!pendingRestore}
        leastDestructiveRef={cancelRef}
        onClose={() => !isRestoring && restoreDialog.close()}
        isCentered
      >
        <AlertDialogOverlay>
          <AlertDialogContent mx={4}>
            <AlertDialogHeader fontSize="lg" fontWeight="bold">Restore this backup?</AlertDialogHeader>
            <AlertDialogBody>
              {pendingRestore && (
                <>
                  <Box fontSize="sm" borderWidth="1px" borderColor={cardBorder} borderRadius="md" mb={3}>
                    <Box p={3} borderBottomWidth="1px" borderColor={cardBorder}>
                      <Text fontWeight="semibold">
                        Backup{pendingRestore.exportedAt ? `, saved ${formatDate(pendingRestore.exportedAt)}` : ''}
                      </Text>
                      <Text color={mutedColor}>{summarizeBackup(pendingRestore)}</Text>
                      <Text color={mutedColor}>Last activity: {formatDate(comparison?.backupLatest ?? null)}</Text>
                    </Box>
                    <Box p={3}>
                      <Text fontWeight="semibold">This device now</Text>
                      <Text color={mutedColor}>{summarizeBackup(createBackup(usePulsarStore.getState()))}</Text>
                      <Text color={mutedColor}>Last activity: {formatDate(comparison?.deviceLatest ?? null)}</Text>
                    </Box>
                  </Box>
                  {comparison?.deviceIsNewer && (
                    <Flex gap={2} color="orange.400" fontSize="sm" mb={3} align="start">
                      <Icon as={FaExclamationCircle} mt={0.5} flexShrink={0} />
                      <Text>This device has newer activity than the backup. Restoring will lose it.</Text>
                    </Flex>
                  )}
                  <Text fontWeight="semibold">It will replace everything currently in Pulsar on this device.</Text>
                </>
              )}
            </AlertDialogBody>
            <AlertDialogFooter gap={3}>
              <Button ref={cancelRef} onClick={() => restoreDialog.close()} isDisabled={isRestoring}>
                Cancel
              </Button>
              <Button colorScheme="red" onClick={handleConfirmRestore} isLoading={isRestoring}>
                Replace &amp; Restore
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialogOverlay>
      </AlertDialog>
    </>
  );

  return { chooseFile: () => fileInputRef.current?.click(), elements };
}
