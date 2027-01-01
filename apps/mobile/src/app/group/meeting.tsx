/**
 * Meeting point screen.
 *
 * Leaders drop a pin with a note. Members see distance and walking directions.
 */
import { useEffect, useRef, useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MapView, { Marker } from "react-native-maps";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import * as Location from "expo-location";
import { useGroupContext } from "../../context/GroupContext";
import { api } from "../../api/client";
import { userFacingError } from "../../api/errors";
import { OfflineBanner } from "../../ui/OfflineBanner";
import { HIGH_ACCURACY } from "../../config";
import { approxDistanceM, haversineMetres, mapsWalkUrl } from "../../utils/help";
import { loadLocalFix } from "../../alerts/lost";
import { Button } from "../../ui/Button";
import { TextField } from "../../ui/TextField";

const HARAM = { latitude: 21.4225, longitude: 39.8262 };

export default function MeetingScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { data, isOffline, cacheAge, renderTime, refresh } = useGroupContext();
  const mapRef = useRef<MapView>(null);

  const isLeader = data?.me.role === "leader" || data?.me.role === "co_leader";
  const existing = data?.group.meeting_point ?? null;

  const [pin, setPin] = useState({
    latitude: existing?.lat ?? HARAM.latitude,
    longitude: existing?.lng ?? HARAM.longitude,
  });
  const [note, setNote] = useState(existing?.note ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [myPos, setMyPos] = useState<{ lat: number; lng: number } | null>(
    data?.me.position ? { lat: data.me.position.lat, lng: data.me.position.lng } : null,
  );

  useEffect(() => {
    void loadLocalFix().then((fix) => {
      if (fix) setMyPos({ lat: fix.lat, lng: fix.lng });
    });
  }, []);

  const fillFromMyLocation = async () => {
    try {
      const loc = await Location.getCurrentPositionAsync({ accuracy: HIGH_ACCURACY });
      const next = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
      setPin(next);
      setMyPos({ lat: next.latitude, lng: next.longitude });
      mapRef.current?.animateToRegion({
        ...next,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      });
    } catch {
      setError(t("meeting.locationFailed"));
    }
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await api.putMeetingPoint({
        lat: pin.latitude,
        lng: pin.longitude,
        note: note.trim(),
      });
      router.back();
    } catch (err) {
      setError(userFacingError(err, t));
    } finally {
      setSaving(false);
    }
  };

  const clear = async () => {
    setSaving(true);
    try {
      await api.deleteMeetingPoint();
      router.back();
    } catch (err) {
      setError(userFacingError(err, t));
    } finally {
      setSaving(false);
    }
  };

  const distance =
    existing && myPos
      ? approxDistanceM(haversineMetres(myPos.lat, myPos.lng, existing.lat, existing.lng))
      : null;

  if (!data) {
    return (
      <SafeAreaView style={styles.safe}>
        {isOffline ? (
          <>
            <Text style={styles.body}>{t("group.offlineNoCache")}</Text>
            <Text style={styles.body}>{t("group.offlineNext")}</Text>
            <Button label={t("group.retry")} onPress={() => void refresh()} style={styles.btn} />
          </>
        ) : (
          <Text style={styles.body}>{t("common.loading")}</Text>
        )}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <OfflineBanner visible={isOffline} cacheAge={cacheAge} now={renderTime} />
      <Text style={styles.title}>{t("meeting.title")}</Text>
      {existing?.note ? <Text style={styles.note}>{existing.note}</Text> : null}
      {distance != null ? (
        <Text style={styles.body}>{t("meeting.distance", { metres: distance })}</Text>
      ) : null}

      <View style={styles.mapWrap}>
        <MapView
          ref={mapRef}
          style={styles.map}
          initialRegion={{
            latitude: pin.latitude,
            longitude: pin.longitude,
            latitudeDelta: 0.01,
            longitudeDelta: 0.01,
          }}
          onRegionChangeComplete={(region) => {
            if (isLeader) {
              setPin({ latitude: region.latitude, longitude: region.longitude });
            }
          }}
        >
          {!isLeader && existing ? (
            <Marker coordinate={{ latitude: existing.lat, longitude: existing.lng }} />
          ) : null}
        </MapView>
        {isLeader ? (
          <View style={styles.centerPin} pointerEvents="none">
            <View style={styles.pinDot} />
          </View>
        ) : null}
      </View>

      {isLeader ? (
        <View style={styles.form}>
          <Text style={styles.hint}>{t("meeting.panHint")}</Text>
          <TextField
            label={t("meeting.note")}
            value={note}
            onChangeText={setNote}
            placeholder={t("meeting.notePlaceholder")}
            maxLength={120}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Button
            label={t("meeting.useMyLocation")}
            onPress={() => void fillFromMyLocation()}
            variant="secondary"
            style={styles.btn}
          />
          <Button
            label={t("meeting.save")}
            onPress={() => void save()}
            loading={saving}
            style={styles.btn}
          />
          {existing ? (
            <Button
              label={t("meeting.clear")}
              onPress={() => void clear()}
              variant="secondary"
              style={styles.btn}
            />
          ) : null}
        </View>
      ) : (
        <View style={styles.form}>
          {existing ? (
            <Button
              label={t("meeting.directions")}
              onPress={() => void Linking.openURL(mapsWalkUrl(existing.lat, existing.lng))}
              style={styles.btn}
            />
          ) : (
            <Text style={styles.body}>{t("meeting.noneMember")}</Text>
          )}
        </View>
      )}

      <Button
        label={t("common.back")}
        onPress={() => router.back()}
        variant="secondary"
        style={styles.back}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#fff" },
  title: {
    fontSize: 24,
    fontWeight: "700",
    color: "#000",
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  note: { fontSize: 18, color: "#000", paddingHorizontal: 16, marginTop: 6 },
  body: { fontSize: 18, color: "#000", paddingHorizontal: 16, marginTop: 6 },
  mapWrap: { flex: 1, marginTop: 8 },
  map: { flex: 1 },
  centerPin: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  pinDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "#000",
    borderWidth: 2,
    borderColor: "#fff",
    marginBottom: 18,
  },
  form: { paddingHorizontal: 16, paddingTop: 8 },
  hint: { fontSize: 16, color: "#555", marginBottom: 8 },
  error: { color: "#c00", fontSize: 16, marginBottom: 8 },
  btn: { marginTop: 8 },
  back: { margin: 16 },
});
