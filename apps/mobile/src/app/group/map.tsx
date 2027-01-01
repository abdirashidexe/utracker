/**
 * Map screen – last-known positions with accuracy circles.
 *
 * SPEC §3: "Second tab with last known positions, accuracy circles and age."
 * iOS: Apple Maps (default). Android: Google Maps (default).
 *
 * Markers are custom colored circles (SPEC §7: the only strong color is status).
 * Accuracy circles are semi-transparent.
 * Tapping a marker shows a callout with name + last-seen time.
 *
 * Initial region: fit to all markers, fall back to Masjid al-Haram.
 */
import { useEffect, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MapView, { Circle, Marker, Callout } from "react-native-maps";
import { useTranslation } from "react-i18next";
import type { MemberView } from "@ayna/shared";
import { computeStatus, STATUS_COLORS } from "../../utils/member";
import { useGroupContext } from "../../context/GroupContext";
import { LostFooter } from "../../ui/LostFooter";
import { OfflineBanner } from "../../ui/OfflineBanner";
import { Button } from "../../ui/Button";

// Masjid al-Haram fallback centre (SPEC §6 context: GPS in Makkah).
const HARAM_REGION = {
  latitude: 21.4225,
  longitude: 39.8262,
  latitudeDelta: 0.02,
  longitudeDelta: 0.02,
};

function formatAgo(
  fixTime: number,
  serverTime: number,
  t: ReturnType<typeof useTranslation>["t"],
): string {
  const minutes = Math.max(0, Math.round((serverTime - fixTime) / 60_000));
  if (minutes < 1) return t("roster.just_now");
  return t("roster.minutes_ago", { count: minutes });
}

export default function MapScreen() {
  const { t } = useTranslation();
  const { data, renderTime, clock, isOffline, cacheAge, refresh } = useGroupContext();
  const mapRef = useRef<MapView>(null);
  const serverTime = clock;

  const allMembers: MemberView[] = data ? [data.me, ...data.members] : [];
  const positioned = allMembers.filter((m) => m.position != null);

  // Fit to all markers when the data changes.
  useEffect(() => {
    if (!data || !mapRef.current) return;
    const pts = [data.me, ...data.members].filter((m) => m.position != null);
    if (pts.length === 0) return;
    const coords = pts.map((m) => ({
      latitude: m.position!.lat,
      longitude: m.position!.lng,
    }));
    // Small delay so the map has time to mount fully before fit.
    const timer = setTimeout(() => {
      mapRef.current?.fitToCoordinates(coords, {
        edgePadding: { top: 80, right: 40, bottom: 80, left: 40 },
        animated: true,
      });
    }, 400);
    return () => clearTimeout(timer);
  }, [data]);

  if (!data) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          {isOffline ? (
            <>
              <Text style={styles.centerText}>{t("group.offlineNoCache")}</Text>
              <Text style={styles.centerText}>{t("group.offlineNext")}</Text>
              <Button label={t("group.retry")} onPress={() => void refresh()} />
            </>
          ) : (
            <Text style={styles.centerText}>{t("common.loading")}</Text>
          )}
        </View>
        <LostFooter />
      </SafeAreaView>
    );
  }

  const meeting = data.group.meeting_point;

  return (
    <View style={styles.container}>
      <OfflineBanner visible={isOffline} cacheAge={cacheAge} now={renderTime} />
      <MapView
        ref={mapRef}
        style={styles.map}
        initialRegion={HARAM_REGION}
        showsUserLocation={false}
      >
        {meeting ? (
          <Marker
            coordinate={{ latitude: meeting.lat, longitude: meeting.lng }}
            anchor={{ x: 0.5, y: 0.5 }}
          >
            <View style={styles.meetingDot} />
            <Callout>
              <View style={styles.callout}>
                <Text style={styles.calloutName}>{t("roster.meeting_point_heading")}</Text>
                {meeting.note ? <Text style={styles.calloutMeta}>{meeting.note}</Text> : null}
              </View>
            </Callout>
          </Marker>
        ) : null}
        {positioned.map((member) => {
          const pos = member.position!;
          const status = computeStatus(member, serverTime);
          const color = STATUS_COLORS[status];
          const ageText = formatAgo(pos.fix_time, serverTime, t);

          return (
            <View key={`group-${member.id}`}>
              <Marker
                key={`marker-${member.id}`}
                coordinate={{ latitude: pos.lat, longitude: pos.lng }}
                anchor={{ x: 0.5, y: 0.5 }}
              >
                {/* Custom colored dot marker */}
                <View style={[styles.markerDot, { backgroundColor: color }]} />

                {/* Callout */}
                <Callout tooltip={false}>
                  <View style={styles.callout}>
                    <Text style={styles.calloutName}>{member.name}</Text>
                    <Text style={styles.calloutMeta}>{t("map.last_seen", { time: ageText })}</Text>
                    {pos.accuracy != null ? (
                      <Text style={styles.calloutMeta}>
                        {t("roster.accuracy", { metres: Math.round(pos.accuracy) })}
                      </Text>
                    ) : null}
                  </View>
                </Callout>
              </Marker>

              {/* Accuracy circle */}
              {pos.accuracy != null && pos.accuracy > 0 ? (
                <Circle
                  key={`circle-${member.id}`}
                  center={{ latitude: pos.lat, longitude: pos.lng }}
                  radius={pos.accuracy}
                  strokeColor="rgba(0,0,0,0.25)"
                  fillColor="rgba(0,0,0,0.05)"
                  strokeWidth={1}
                />
              ) : null}
            </View>
          );
        })}
      </MapView>

      {/* Empty state overlay */}
      {positioned.length === 0 && !meeting ? (
        <View style={styles.emptyOverlay} pointerEvents="none">
          <Text style={styles.emptyText}>{t("map.no_positions")}</Text>
        </View>
      ) : null}
      <LostFooter />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#fff" },
  container: { flex: 1 },
  map: { flex: 1 },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  centerText: { fontSize: 18, color: "#555" },

  meetingDot: {
    width: 18,
    height: 18,
    borderRadius: 2,
    backgroundColor: "#000",
    borderWidth: 2,
    borderColor: "#fff",
  },

  markerDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: "#fff",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.3,
    shadowRadius: 2,
    elevation: 3,
  },

  callout: {
    minWidth: 140,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  calloutName: {
    fontSize: 15,
    fontWeight: "700",
    color: "#000",
    marginBottom: 2,
  },
  calloutMeta: {
    fontSize: 13,
    color: "#555",
  },

  emptyOverlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: "flex-end",
    alignItems: "center",
    paddingBottom: 48,
  },
  emptyText: {
    fontSize: 16,
    color: "#555",
    backgroundColor: "rgba(255,255,255,0.85)",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
});
