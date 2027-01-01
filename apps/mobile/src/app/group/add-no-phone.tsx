/**
 * Add a group member who has no smartphone.
 * Leaders and co-leaders enter a name only.
 */
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import { useGroupContext } from "../../context/GroupContext";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/TextField";

export default function AddNoPhoneScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { refresh } = useGroupContext();
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAdd = async () => {
    setError(null);
    if (!name.trim()) {
      setError(t("common.requiredFields"));
      return;
    }
    setLoading(true);
    try {
      await api.addNoPhoneMember({ name: name.trim() });
      await refresh();
      router.back();
    } catch {
      setError(t("headcount.needNetwork"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.inner}>
        <Text style={styles.title}>{t("headcount.addTitle")}</Text>
        <TextField
          label={t("headcount.addName")}
          value={name}
          onChangeText={setName}
          placeholder={t("headcount.addNamePlaceholder")}
          autoCapitalize="words"
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button
          label={t("headcount.addButton")}
          onPress={() => void handleAdd()}
          loading={loading}
        />
        <Button
          label={t("common.back")}
          onPress={() => router.back()}
          variant="secondary"
          style={styles.back}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#fff" },
  inner: { padding: 16, paddingTop: 24 },
  title: { fontSize: 26, fontWeight: "bold", color: "#000", marginBottom: 16 },
  error: { fontSize: 16, color: "#c00", marginBottom: 12 },
  back: { marginTop: 12 },
});
