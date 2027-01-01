/**
 * QrModal – full-screen overlay showing the group join code as a QR code.
 *
 * Uses react-native-qrcode-svg (already installed in Phase 1).
 * SPEC §7: touch targets ≥ 56 dp.
 */
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import QRCode from 'react-native-qrcode-svg';

interface Props {
  code: string | null;
  onClose: () => void;
}

export function QrModal({ code, onClose }: Props) {
  const { t } = useTranslation();

  return (
    <Modal
      visible={code !== null}
      animationType="fade"
      transparent
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <SafeAreaView style={styles.card}>
          {/* Close button */}
          <TouchableOpacity
            style={styles.closeBtn}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t('roster.close_qr')}
          >
            <Text style={styles.closeBtnText}>✕</Text>
          </TouchableOpacity>

          {/* QR code */}
          {code ? (
            <View style={styles.qrWrapper}>
              <QRCode
                value={code}
                size={240}
                color="#000000"
                backgroundColor="#ffffff"
              />
              <Text style={[styles.codeText, { writingDirection: "ltr" }]}>
                {code}
              </Text>
            </View>
          ) : null}
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.85)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    width: '85%',
    maxWidth: 360,
  },
  closeBtn: {
    position: 'absolute',
    top: 12,
    end: 12,
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f0f0f0',
  },
  closeBtnText: {
    fontSize: 20,
    color: '#000',
    fontWeight: '600',
  },
  qrWrapper: {
    alignItems: 'center',
    marginTop: 24,
    gap: 16,
  },
  codeText: {
    fontSize: 22,
    fontWeight: '700',
    color: '#000',
    letterSpacing: 3,
  },
});
