/**
 * Join-group form.
 *
 * Fields: 8-character join code, your name, phone.
 * The code is normalised (strip spaces/dashes, uppercase) before submission.
 * A "Scan QR code" button opens the camera scanner to fill the code field.
 */
import { ScrollView, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { normalizeJoinCode } from "@ayna/shared";
import { api } from "../api/client";
import { userFacingError } from "../api/errors";
import { saveToken, saveGroupCache } from "../session/storage";
import { Button } from "../ui/Button";
import { TextField } from "../ui/TextField";
import { ScannerModal } from "../ui/ScannerModal";

export default function JoinScreen() {
  const { t } = useTranslation();
  const router = useRouter();

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scannerVisible, setScannerVisible] = useState(false);

  const handleJoin = async () => {
    setError(null);
    if (!code.trim() || !name.trim() || !phone.trim()) {
      setError(t("common.requiredFields"));
      return;
    }

    setLoading(true);
    try {
      const result = await api.joinGroup({
        code: normalizeJoinCode(code),
        name: name.trim(),
        phone: phone.trim(),
      });

      await saveToken(result.token);
      await saveGroupCache({
        group: result.group,
        me: result.member,
        members: [],
        server_time: Date.now(),
      });

      router.replace("/disclosure");
    } catch (err) {
      setError(userFacingError(err, t, "join"));
    } finally {
      setLoading(false);
    }
  };

  const handleScan = (scannedCode: string) => {
    setCode(normalizeJoinCode(scannedCode));
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.inner}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.title}>{t("join.title")}</Text>

        {/* Scan QR button */}
        <Button
          label={t("join.scan_qr")}
          onPress={() => setScannerVisible(true)}
          variant="secondary"
          style={styles.scanBtn}
        />

        <TextField
          label={t("join.code")}
          value={code}
          onChangeText={setCode}
          placeholder={t("join.codePlaceholder")}
          autoCapitalize="characters"
          maxLength={20}
          autoCorrect={false}
          style={{ writingDirection: "ltr" }}
        />

        <TextField
          label={t("join.yourName")}
          value={name}
          onChangeText={setName}
          placeholder={t("join.yourNamePlaceholder")}
          maxLength={60}
          autoCapitalize="words"
        />

        <TextField
          label={t("join.phone")}
          value={phone}
          onChangeText={setPhone}
          placeholder={t("join.phonePlaceholder")}
          keyboardType="phone-pad"
          maxLength={30}
          style={{ writingDirection: "ltr" }}
        />

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <Button
          label={t("join.button")}
          onPress={() => void handleJoin()}
          loading={loading}
          style={styles.submitBtn}
        />

        <Button
          label={t("common.back")}
          onPress={() => router.back()}
          variant="secondary"
        />
      </ScrollView>

      <ScannerModal
        visible={scannerVisible}
        onScan={handleScan}
        onClose={() => setScannerVisible(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#fff" },
  inner: { paddingHorizontal: 24, paddingTop: 32, paddingBottom: 48 },
  title: {
    fontSize: 28,
    fontWeight: "bold",
    color: "#000",
    marginBottom: 24,
  },
  scanBtn: { marginBottom: 16 },
  errorText: { color: "#c00", fontSize: 16, marginBottom: 12 },
  submitBtn: { marginTop: 8, marginBottom: 12 },
});
