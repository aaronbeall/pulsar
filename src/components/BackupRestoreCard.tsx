import React, { useEffect, useState } from 'react';
import {
  Box,
  Button,
  Flex,
  Heading,
  Icon,
  Stack,
  Text,
  useColorModeValue,
  useToast,
} from '@chakra-ui/react';
import { FaDatabase, FaDownload, FaUpload, FaCheckCircle, FaExclamationCircle } from 'react-icons/fa';
import { formatDistanceToNow } from 'date-fns';
import { readLastBackup, useRestoreBackup, useSaveBackup } from '../hooks/useBackupFile';
import { PersistenceStatus, getPersistenceStatus, requestPersistentStorage } from '../utils/storagePersistence';

const BackupRestoreCard: React.FC = () => {
  const toast = useToast();
  const [lastBackupAt, setLastBackupAt] = useState<number | null>(readLastBackup);
  const [persistence, setPersistence] = useState<PersistenceStatus | null>(null);
  const saveBackup = useSaveBackup();
  const restore = useRestoreBackup();

  const cardBg = useColorModeValue('white', 'gray.800');
  const cardBorder = useColorModeValue('gray.200', 'gray.700');
  const mutedColor = useColorModeValue('gray.600', 'gray.400');

  useEffect(() => {
    getPersistenceStatus().then(setPersistence);
  }, []);

  const handleRequestPersistence = async () => {
    const status = await requestPersistentStorage();
    setPersistence(status);
    if (status !== 'persistent') {
      toast({
        title: "The browser didn't allow it",
        description: 'Installing Pulsar to your home screen usually helps. Keep a backup either way.',
        status: 'warning',
        duration: 5000,
        isClosable: true,
      });
    }
  };

  const handleExport = async () => {
    const savedAt = await saveBackup();
    if (savedAt) setLastBackupAt(savedAt);
  };

  return (
    <Box bg={cardBg} borderWidth="1px" borderColor={cardBorder} borderRadius="xl" p={{ base: 4, sm: 5 }} boxShadow="sm">
      <Flex align="center" gap={2} mb={1}>
        <Icon as={FaDatabase} color="cyan.500" />
        <Heading size="sm">Backup &amp; Restore</Heading>
      </Flex>
      <Text fontSize="xs" color={mutedColor} mb={3}>
        Your routines and workout history live only on this device. Save a backup file to keep them safe or move them to a new phone.
      </Text>

      {persistence && persistence !== 'unsupported' && (
        <Flex
          align="center"
          gap={2}
          mb={3}
          fontSize="sm"
          color={persistence === 'persistent' ? 'green.500' : 'orange.400'}
        >
          <Icon as={persistence === 'persistent' ? FaCheckCircle : FaExclamationCircle} flexShrink={0} />
          <Text flex={1}>
            {persistence === 'persistent'
              ? 'Storage is protected from automatic cleanup.'
              : 'The browser may clear this data if space runs low.'}
          </Text>
          {persistence !== 'persistent' && (
            <Button size="sm" variant="ghost" colorScheme="orange" onClick={handleRequestPersistence} flexShrink={0}>
              Protect
            </Button>
          )}
        </Flex>
      )}

      <Text fontSize="sm" mb={4}>
        Last backup:{' '}
        <Text as="span" fontWeight="semibold">
          {lastBackupAt ? `${formatDistanceToNow(lastBackupAt)} ago` : 'never'}
        </Text>
      </Text>

      <Stack direction={{ base: 'column', sm: 'row' }} spacing={3}>
        <Button colorScheme="cyan" leftIcon={<FaDownload />} onClick={handleExport} flex={1} minH="44px">
          Save Backup
        </Button>
        <Button variant="outline" leftIcon={<FaUpload />} onClick={restore.chooseFile} flex={1} minH="44px">
          Restore Backup
        </Button>
      </Stack>
      {restore.elements}
    </Box>
  );
};

export default BackupRestoreCard;
