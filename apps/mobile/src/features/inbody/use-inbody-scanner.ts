import { useToast } from '@/components/feedback/toast-provider';
import {
  computeInBodyResizeTarget,
  mapInBodyScanError,
  resolveInBodyScanAvailability,
  type InBodyScanRequest,
  type MappedInBodyScanError,
} from '@brofit/shared';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as Linking from 'expo-linking';
import * as Network from 'expo-network';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActionSheetIOS, Alert, Platform } from 'react-native';
import { useInBodyDraftStore } from './inbody-draft.store';
import { useScanInBodyMutation } from './use-inbody';

export type InBodyCaptureSource = 'camera' | 'library';

const JPEG_COMPRESS_QUALITY = 0.8;
const MAX_IMAGE_DIMENSION = 1280;

async function compressInBodyImageAsset(
  asset: ImagePicker.ImagePickerAsset,
): Promise<InBodyScanRequest> {
  const resizeTarget = computeInBodyResizeTarget({
    width: asset.width,
    height: asset.height,
    maxDimension: MAX_IMAGE_DIMENSION,
  });

  const context = ImageManipulator.manipulate(asset.uri);
  let rendered: Awaited<ReturnType<typeof context.renderAsync>> | null = null;

  try {
    if (resizeTarget !== null) {
      context.resize(resizeTarget);
    }

    rendered = await context.renderAsync();
    const saved = await rendered.saveAsync({
      compress: JPEG_COMPRESS_QUALITY,
      format: SaveFormat.JPEG,
      base64: true,
    });

    if (!saved.base64 || saved.base64.trim().length === 0) {
      throw new Error('Compressed InBody image did not produce base64 output.');
    }

    return {
      imageBase64: saved.base64,
      mimeType: 'image/jpeg',
      timezoneOffsetMinutes: new Date().getTimezoneOffset()
    };
  } finally {
    rendered?.release();
    context.release();
  }
}

export interface UseInBodyScannerResult {
  isScanning: boolean;
  sourceSheetVisible: boolean;
  openScanEntry: () => Promise<void>;
  closeSourceSheet: () => void;
  pickFromSource: (source: InBodyCaptureSource) => Promise<void>;
  openManualEntry: () => void;
  cancelScan: () => void;
}

export function useInBodyScanner(): UseInBodyScannerResult {
  const { t } = useTranslation();
  const router = useRouter();
  const { showToast } = useToast();
  const scanMutation = useScanInBodyMutation();
  const setScanDraft = useInBodyDraftStore((s) => s.setScanDraft);
  const setManualDraft = useInBodyDraftStore((s) => s.setManualDraft);

  const [isScanning, setIsScanning] = useState(false);
  const [sourceSheetVisible, setSourceSheetVisible] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, []);

  const openManualEntry = useCallback(() => {
    setSourceSheetVisible(false);
    setManualDraft();
    router.push({ pathname: '/inbody-review', params: { mode: 'manual' } });
  }, [router, setManualDraft]);

  const closeSourceSheet = useCallback(() => {
    setSourceSheetVisible(false);
  }, []);

  const cancelScan = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    if (isMountedRef.current) {
      setIsScanning(false);
    }
  }, []);

  const showPermissionDeniedAlert = useCallback(
    (source: InBodyCaptureSource) => {
      const title =
        source === 'camera'
          ? t('inbody.permissionCameraTitle')
          : t('inbody.permissionLibraryTitle');
      const message =
        source === 'camera'
          ? t('inbody.permissionCameraMessage')
          : t('inbody.permissionLibraryMessage');

      Alert.alert(title, message, [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('inbody.actions.enterManually'),
          onPress: openManualEntry,
        },
        {
          text: t('inbody.actions.openSettings'),
          onPress: () => {
            void Linking.openSettings();
          },
        },
      ]);
    },
    [openManualEntry, t],
  );

  const presentErrorRecovery = useCallback(
    (mapped: MappedInBodyScanError, onRetry: () => void) => {
      if (mapped.code === 'CANCELLED') {
        return;
      }

      let title = t('inbody.errors.unavailableTitle');
      let message = t('inbody.errors.unavailableMessage');

      if (mapped.code === 'INVALID_INBODY_IMAGE') {
        title = t('inbody.errors.invalidImageTitle');
        message = t('inbody.errors.invalidImageMessage');
      } else if (mapped.code === 'OCR_TIMEOUT') {
        title = t('inbody.errors.timeoutTitle');
        message = t('inbody.errors.timeoutMessage');
      }

      const buttons: Parameters<typeof Alert.alert>[2] = [
        { text: t('common.cancel'), style: 'cancel' },
      ];

      if (mapped.allowManualEntry) {
        buttons.push({
          text: t('inbody.actions.enterManually'),
          onPress: openManualEntry,
        });
      }

      if (mapped.allowRetake) {
        buttons.push({
          text: t('inbody.actions.retake'),
          onPress: onRetry,
        });
      }

      Alert.alert(title, message, buttons);
    },
    [openManualEntry, t],
  );

  const pickFromSource = useCallback(
    async (source: InBodyCaptureSource): Promise<void> => {
      setSourceSheetVisible(false);

      try {
        const permission =
          source === 'camera'
            ? await ImagePicker.requestCameraPermissionsAsync()
            : await ImagePicker.requestMediaLibraryPermissionsAsync();

        if (!permission.granted) {
          showPermissionDeniedAlert(source);
          return;
        }

        const pickerOptions: ImagePicker.ImagePickerOptions = {
          mediaTypes: ['images'],
          allowsEditing: false,
          quality: 1,
          exif: false,
        };

        const result =
          source === 'camera'
            ? await ImagePicker.launchCameraAsync(pickerOptions)
            : await ImagePicker.launchImageLibraryAsync(pickerOptions);

        // Silent return on user cancellation: zero toast, zero API call.
        if (result.canceled || !result.assets?.[0]) {
          return;
        }

        const asset = result.assets[0];

        if (!isMountedRef.current) return;
        setIsScanning(true);

        const controller = new AbortController();
        abortControllerRef.current?.abort();
        abortControllerRef.current = controller;

        let compressedPayload: InBodyScanRequest;
        try {
          compressedPayload = await compressInBodyImageAsset(asset);
        } catch {
          if (isMountedRef.current) {
            setIsScanning(false);
            Alert.alert(
              t('inbody.errors.compressionFailedTitle'),
              t('inbody.errors.compressionFailedMessage'),
              [
                { text: t('common.cancel'), style: 'cancel' },
                { text: t('inbody.actions.enterManually'), onPress: openManualEntry },
                {
                  text: t('inbody.actions.retake'),
                  onPress: () => {
                    void pickFromSource(source);
                  },
                },
              ],
            );
          }
          return;
        }

        if (controller.signal.aborted) {
          return;
        }

        const extraction = await scanMutation.mutateAsync({
          payload: compressedPayload,
          signal: controller.signal,
        });

        if (!isMountedRef.current || controller.signal.aborted) {
          return;
        }

        setScanDraft(extraction);
        router.push('/inbody-review');
      } catch (error: unknown) {
        if (!isMountedRef.current) return;
        const mapped: MappedInBodyScanError =
          typeof error === 'object' && error !== null && 'code' in error && 'allowRetake' in error
            ? (error as MappedInBodyScanError)
            : mapInBodyScanError(error);

        presentErrorRecovery(mapped, () => {
          void pickFromSource(source);
        });
      } finally {
        abortControllerRef.current = null;
        if (isMountedRef.current) {
          setIsScanning(false);
        }
      }
    },
    [
      openManualEntry,
      presentErrorRecovery,
      router,
      scanMutation,
      setScanDraft,
      showPermissionDeniedAlert,
      t,
    ],
  );

  const openScanEntry = useCallback(async (): Promise<void> => {
    if (isScanning) return;

    let isOnline = true;
    try {
      const networkState = await Network.getNetworkStateAsync();
      isOnline = Boolean(networkState.isConnected && networkState.isInternetReachable !== false);
    } catch {
      isOnline = true;
    }

    const availability = resolveInBodyScanAvailability({ isOnline });
    if (availability.mode === 'manual_fallback') {
      showToast({
        title: t('inbody.offlineToastTitle'),
        message: t('inbody.offlineToastMessage'),
        tone: 'default',
      });
      Alert.alert(t('inbody.offlineAlertTitle'), t('inbody.offlineAlertMessage'), [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('inbody.actions.enterManually'),
          onPress: openManualEntry,
        },
      ]);
      return;
    }

    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: t('inbody.actionSheetTitle'),
          options: [t('inbody.takePhoto'), t('inbody.chooseFromLibrary'), t('common.cancel')],
          cancelButtonIndex: 2,
        },
        (buttonIndex) => {
          if (buttonIndex === 0) {
            void pickFromSource('camera');
          } else if (buttonIndex === 1) {
            void pickFromSource('library');
          }
        },
      );
      return;
    }

    setSourceSheetVisible(true);
  }, [isScanning, openManualEntry, pickFromSource, showToast, t]);

  return {
    isScanning,
    sourceSheetVisible,
    openScanEntry,
    closeSourceSheet,
    pickFromSource,
    openManualEntry,
    cancelScan,
  };
}
