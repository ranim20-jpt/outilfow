"use server";

import { reverseGeocoderPoint } from "@/lib/geo";

/** Retrouve l'adresse, la ville et le gouvernorat à partir du repère placé sur la carte. */
export async function adresseDepuisPosition(latitude: number, longitude: number) {
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }
  return reverseGeocoderPoint(latitude, longitude);
}
