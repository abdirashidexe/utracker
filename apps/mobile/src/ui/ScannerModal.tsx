/**
 * ScannerModal – full-screen QR-code camera scanner.
 *
 * Uses expo-camera's CameraView with barcode scanning.
 * Requests camera permission on open; shows a plain message if denied.
 * Fires onScan once then closes.
 *
 * SPEC §7: touch targets ≥ 56 dp.
 */
import { useEffect, useRef } from 'react';
import { Linking, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { CameraView, useCameraPermissions } from 'expo-camera';
import type { BarcodeScanningResult } from 'expo-camera';

interface Props {
  visible: boolean;
  onScan: (code: string) => void;
  onClose: () => void;
}

export function ScannerModal({ visible, onScan, onClose }: Props) {
  const { t } = useTranslation();
  const [permission, requestPermission] = useCameraPermissions();
  // Prevent the onBarcodeScanned callback from firing more than once.
  const scannedRef = useRef(false);
  // Track whether we've already asked for permission in this open; use a ref
  // (not state) so we don't call setState inside an effect body.
  const permissionRequestedRef = useRef(false);

  // Request permission when the modal opens.
  useEffect(() => {
    if (visible && !permissionRequestedRef.current) {
      permissionRequestedRef.current = true;
      void requestPermission();
    }
    if (!visible) {
      // Reset for next open.
      scannedRef.current = false;
      permissionRequestedRef.current = false;
    }
  }, [visible, requestPermission]);

  const handleBarcode = (result: BarcodeScanningResult) => {
    if (scannedRef.current) return;
    scannedRef.current = true;
    onScan(result.data);
    onClose();
  };

  const renderContent = () => {
    if (permission === null) {
      // Permission status not yet known – show blank while loading.
      return <View style={styles.center} />;
    }

    if (!permission.granted) {
      // Permission denied.
      return (
        <View style={styles.center}>
          <Text style={styles.permissionText}>
            {t('join.scanner_permission_denied')}
          </Text>
          <TouchableOpacity
            onPress={() => void Linking.openSettings()}
            accessibilityRole="button"
            style={styles.settingsBtn}
          >
            <Text style={styles.settingsText}>{t('group.openSettings')}</Text>
          </TouchableOpacity>
        </View>
      );
    }

    // Permission granted – show camera.
    // CameraView does not support children, so the reticle is overlaid via
    // absolute positioning in a sibling View.
    return (
      <View style={styles.cameraContainer}>
        <CameraView
          style={styles.camera}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={handleBarcode}
        />
        <View style={styles.reticleOverlay} pointerEvents="none">
          <View style={styles.reticle} />
        </View>
      </View>
    );
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <SafeAreaView style={styles.safe}>
        {/* Close button */}
        <TouchableOpacity
          style={styles.closeBtn}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('common.back')}
        >
          <Text style={styles.closeBtnText}>✕</Text>
        </TouchableOpacity>

        {renderContent()}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: '#000',
  },
  closeBtn: {
    position: 'absolute',
    top: 56,
    end: 16,
    zIndex: 10,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(255,255,255,0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeBtnText: {
    fontSize: 20,
    color: '#fff',
    fontWeight: '600',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  permissionText: {
    fontSize: 18,
    color: '#fff',
    textAlign: 'center',
    lineHeight: 26,
  },
  settingsBtn: {
    minHeight: 56,
    marginTop: 16,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  settingsText: {
    fontSize: 18,
    color: '#fff',
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  cameraContainer: {
    flex: 1,
  },
  camera: {
    flex: 1,
  },
  reticleOverlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  reticle: {
    width: 220,
    height: 220,
    borderRadius: 12,
    borderWidth: 3,
    borderColor: '#fff',
    backgroundColor: 'transparent',
  },
});
