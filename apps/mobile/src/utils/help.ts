/**
 * Pure helpers for the I'm-lost help card, SMS, and walking directions.
 * No React imports.
 *
 * Map links use Google's documented Maps URLs so they work in SMS on both
 * platforms: https://developers.google.com/maps/documentation/urls/get-started
 */
import type { GetGroupResponse, MemberView } from "@ayna/shared";

export interface HelpContact {
  name: string;
  phone: string;
}

export interface LocalFix {
  lat: number;
  lng: number;
  accuracy: number | null;
  recorded_at: number;
}

export function mapsSearchUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat}%2C${lng}`;
}

export function mapsWalkUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${lat},${lng}`)}&travelmode=walking`;
}

/** Who the lost person should call. Prefer another leader over self. */
export function pickHelpContact(data: GetGroupResponse): HelpContact | null {
  const others = data.members.filter(
    (m) => m.id !== data.me.id && (m.role === "leader" || m.role === "co_leader"),
  );
  const leader = others.find((m) => m.role === "leader") ?? others[0];
  if (leader?.phone) return { name: leader.name, phone: leader.phone };
  if (data.me.phone) return { name: data.me.name, phone: data.me.phone };
  return null;
}

export function hotelLines(data: GetGroupResponse, preferArabic: boolean): string[] {
  const name = preferArabic
    ? data.group.hotel_name_ar || data.group.hotel_name
    : data.group.hotel_name || data.group.hotel_name_ar;
  const address = preferArabic
    ? data.group.hotel_address_ar || data.group.hotel_address
    : data.group.hotel_address || data.group.hotel_address_ar;
  return [name, address].filter((v): v is string => Boolean(v));
}

export function haversineMetres(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Round to 10 m so we never imply more precision than GPS can give. */
export function approxDistanceM(metres: number): number {
  return Math.max(10, Math.round(metres / 10) * 10);
}

export interface SmsCopy {
  intro: string;
  noLocation: string;
  age: string;
  accuracy: string | null;
}

export function buildLostSms(fix: LocalFix | null, copy: SmsCopy): string {
  if (!fix) return `${copy.intro} ${copy.noLocation}`;
  const parts = [copy.intro, mapsSearchUrl(fix.lat, fix.lng), copy.age];
  if (copy.accuracy) parts.push(copy.accuracy);
  return parts.join(" ");
}

export function recipientsForLost(data: GetGroupResponse): MemberView[] {
  const withPhone = data.members.filter((m) => m.has_phone !== false);
  if (data.group.type === "family") {
    return withPhone;
  }
  return withPhone.filter((m) => m.role === "leader" || m.role === "co_leader");
}
