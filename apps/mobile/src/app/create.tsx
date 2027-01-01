/**
 * Create-group form.
 *
 * Fields: group name, type (Family / Tour), trip length in days,
 * creator name, phone number, and optional hotel name/address (EN + AR).
 */
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { normalizeJoinCode } from "@ayna/shared";
import type { GroupType } from "@ayna/shared";
import { api } from "../api/client";
import { saveToken, saveGroupCache } from "../session/storage";
import { Button } from "../ui/Button";
import { TextField } from "../ui/TextField";

export default function CreateScreen() {
  const { t } = useTranslation();
  const router = useRouter();

  const [groupName, setGroupName] = useState("");
  const [type, setType] = useState<GroupType>("family");
  const [days, setDays] = useState(14);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [hotelName, setHotelName] = useState("");
  const [hotelNameAr, setHotelNameAr] = useState("");
  const [hotelAddress, setHotelAddress] = useState("");
  const [hotelAddressAr, setHotelAddressAr] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // suppress unused import warning: normalizeJoinCode used in join.tsx
  void normalizeJoinCode;

  const handleCreate = async () => {
    setError(null);
    if (!groupName.trim() || !name.trim() || !phone.trim()) {
      setError(t("common.requiredFields"));
      return;
    }

    setLoading(true);
    try {
      const trip_ends_at = Date.now() + days * 24 * 60 * 60 * 1000;
      const result = await api.createGroup({
        name: groupName.trim(),
        type,
        trip_ends_at,
        creator_name: name.trim(),
        creator_phone: phone.trim(),
        hotel_name: hotelName.trim() || null,
        hotel_name_ar: hotelNameAr.trim() || null,
        hotel_address: hotelAddress.trim() || null,
        hotel_address_ar: hotelAddressAr.trim() || null,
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
      const msg = err instanceof Error ? err.message : t("common.error");
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.inner}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.title}>{t("create.title")}</Text>

        <TextField
          label={t("create.groupName")}
          value={groupName}
          onChangeText={setGroupName}
          placeholder={t("create.groupNamePlaceholder")}
          maxLength={60}
          autoCapitalize="words"
        />

        {/* Group type */}
        <Text style={styles.sectionLabel}>{t("create.type")}</Text>
        <View style={styles.toggle}>
          {(["family", "tour"] as GroupType[]).map((option) => (
            <TouchableOpacity
              key={option}
              style={[
                styles.toggleOption,
                type === option && styles.toggleOptionActive,
              ]}
              onPress={() => setType(option)}
              accessibilityRole="radio"
              accessibilityState={{ selected: type === option }}
            >
              <Text
                style={[
                  styles.toggleText,
                  type === option && styles.toggleTextActive,
                ]}
              >
                {t(`create.${option}`)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Trip length */}
        <Text style={styles.sectionLabel}>{t("create.tripLength")}</Text>
        <View style={styles.stepperRow}>
          <TouchableOpacity
            style={styles.stepBtn}
            onPress={() => setDays((d) => Math.max(1, d - 1))}
            accessibilityLabel="-"
          >
            <Text style={styles.stepBtnText}>−</Text>
          </TouchableOpacity>
          <Text style={styles.daysValue}>{days}</Text>
          <Text style={styles.daysUnit}>{t("create.days")}</Text>
          <TouchableOpacity
            style={styles.stepBtn}
            onPress={() => setDays((d) => Math.min(90, d + 1))}
            accessibilityLabel="+"
          >
            <Text style={styles.stepBtnText}>+</Text>
          </TouchableOpacity>
        </View>

        <TextField
          label={t("create.yourName")}
          value={name}
          onChangeText={setName}
          placeholder={t("create.yourNamePlaceholder")}
          maxLength={60}
          autoCapitalize="words"
        />

        <TextField
          label={t("create.phone")}
          value={phone}
          onChangeText={setPhone}
          placeholder={t("create.phonePlaceholder")}
          keyboardType="phone-pad"
          maxLength={30}
        />

        {/* Hotel fields (optional) */}
        <TextField
          label={t("create.hotel_name")}
          value={hotelName}
          onChangeText={setHotelName}
          placeholder={t("create.hotel_namePlaceholder")}
          maxLength={120}
          autoCapitalize="words"
        />

        <TextField
          label={t("create.hotel_name_ar")}
          value={hotelNameAr}
          onChangeText={setHotelNameAr}
          placeholder={t("create.hotel_name_arPlaceholder")}
          maxLength={120}
          autoCapitalize="none"
        />

        <TextField
          label={t("create.hotel_address")}
          value={hotelAddress}
          onChangeText={setHotelAddress}
          placeholder={t("create.hotel_addressPlaceholder")}
          maxLength={255}
          autoCapitalize="words"
          multiline
        />

        <TextField
          label={t("create.hotel_address_ar")}
          value={hotelAddressAr}
          onChangeText={setHotelAddressAr}
          placeholder={t("create.hotel_address_arPlaceholder")}
          maxLength={255}
          autoCapitalize="none"
          multiline
        />

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <Button
          label={t("create.button")}
          onPress={() => void handleCreate()}
          loading={loading}
          style={styles.submitBtn}
        />

        <Button
          label={t("common.back")}
          onPress={() => router.back()}
          variant="secondary"
          style={styles.backBtn}
        />
      </ScrollView>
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
  sectionLabel: {
    fontSize: 16,
    fontWeight: "500",
    color: "#000",
    marginBottom: 8,
  },
  toggle: {
    flexDirection: "row",
    marginBottom: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#ccc",
    overflow: "hidden",
  },
  toggleOption: {
    flex: 1,
    paddingVertical: 14,
    alignItems: "center",
    backgroundColor: "#fff",
  },
  toggleOptionActive: { backgroundColor: "#000" },
  toggleText: { fontSize: 18, color: "#000" },
  toggleTextActive: { color: "#fff", fontWeight: "600" },
  stepperRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 16,
    gap: 12,
  },
  stepBtn: {
    width: 56,
    height: 56,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#ccc",
    alignItems: "center",
    justifyContent: "center",
  },
  stepBtnText: { fontSize: 24, color: "#000" },
  daysValue: { fontSize: 28, fontWeight: "600", color: "#000", minWidth: 40, textAlign: "center" },
  daysUnit: { fontSize: 18, color: "#555" },
  errorText: { color: "#c00", fontSize: 16, marginBottom: 12 },
  submitBtn: { marginTop: 8, marginBottom: 12 },
  backBtn: {},
});
