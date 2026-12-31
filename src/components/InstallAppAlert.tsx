import React from 'react';
import { Box, Button, CloseButton, Flex, Text, SlideFade, useToast, useColorModeValue } from '@chakra-ui/react';
import { FaMobileAlt, FaDownload } from 'react-icons/fa';
import { useLocation } from 'react-router-dom';
import { useInstallPromptStore } from '../store/installPromptStore';
import { useInstallSheet, useIOSInstallAdvice } from './InstallSheet';

const InstallAppAlert: React.FC = () => {
  const { deferredPrompt, isInstalled, dismissed, dismiss, promptInstall, browserLabel } = useInstallPromptStore();
  const iosAdvice = useIOSInstallAdvice();
  const installSheet = useInstallSheet();
  const { pathname } = useLocation();
  const toast = useToast();
  const glassBg = useColorModeValue('whiteAlpha.700', 'blackAlpha.400');
  const glassBorder = useColorModeValue('whiteAlpha.800', 'whiteAlpha.100');
  const mutedColor = useColorModeValue('gray.600', 'gray.300');

  const canPromptInstall = !!deferredPrompt;
  // iPhone/iPad: Safari can't install for us, and the installed app won't see Safari's data,
  // so this points to the install sheet, which walks through both.
  const showIOSInstructions = !canPromptInstall && iosAdvice !== 'none';

  // Home's welcome card already asks a new iPhone user to install first.
  const welcomeSaysIt = showIOSInstructions && iosAdvice === 'install-first' && pathname === '/';

  if (isInstalled || dismissed || welcomeSaysIt || !(canPromptInstall || showIOSInstructions)) {
    return null;
  }

  const handleInstall = async () => {
    const outcome = await promptInstall();
    if (outcome === 'accepted') {
      toast({ title: 'Installing Pulsar...', status: 'success', duration: 2000, isClosable: true });
    }
  };

  // Floats over the page just above the bottom nav instead of sitting in the flow, so it
  // never pushes any view's content down (and stays within thumb reach).
  return (
    <Box
      position="fixed"
      left={0}
      right={0}
      bottom="calc(env(safe-area-inset-bottom, 0px) + 88px)"
      zIndex="sticky"
      px={4}
      pointerEvents="none"
    >
      <SlideFade in={true} offsetY="20px">
        <Box
          position="relative"
          maxW="lg"
          mx="auto"
          pointerEvents="auto"
          borderRadius="xl"
          p={{ base: 4, sm: 5 }}
          bg={glassBg}
          backdropFilter="blur(16px) saturate(180%)"
          border="1px solid"
          borderColor={glassBorder}
          boxShadow="0 8px 32px rgba(0,0,0,0.25)"
        >
          <CloseButton
            position="absolute"
            top={2}
            right={2}
            size="sm"
            onClick={dismiss}
            aria-label="Dismiss install prompt"
          />
          <Flex align="center" gap={4} pr={8}>
            <Flex
              flexShrink={0}
              align="center"
              justify="center"
              boxSize={{ base: '44px', sm: '52px' }}
              borderRadius="full"
              bgGradient="linear(to-br, cyan.400, blue.500)"
              color="white"
              fontSize="lg"
            >
              <FaMobileAlt />
            </Flex>
            <Box flex={1} minW={0}>
              <Text fontWeight="bold" fontSize={{ base: 'sm', sm: 'md' }} mb={0.5}>
                {iosAdvice === 'install-first' && showIOSInstructions ? 'Install Pulsar first' : 'Install Pulsar'}
              </Text>
              <Text fontSize="xs" color={mutedColor} mb={2}>
                {!showIOSInstructions
                  ? 'Add to your home screen for offline, full-screen access.'
                  : iosAdvice === 'install-first'
                    ? `The Home Screen app keeps its own data, apart from ${browserLabel}, so start there.`
                    : 'The Home Screen app keeps its own data. A backup brings yours along.'}
              </Text>
              {showIOSInstructions && (
                <Button size="sm" colorScheme="blue" fontWeight="bold" onClick={installSheet.open} data-testid="install-banner-how">
                  Show me how
                </Button>
              )}
              {canPromptInstall && (
                <Button
                  size="sm"
                  colorScheme="blue"
                  fontWeight="bold"
                  leftIcon={<FaDownload />}
                  onClick={handleInstall}
                >
                  Install App
                </Button>
              )}
            </Box>
          </Flex>
        </Box>
      </SlideFade>
    </Box>
  );
};

export default InstallAppAlert;
