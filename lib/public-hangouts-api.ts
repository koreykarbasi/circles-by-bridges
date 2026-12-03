import { Platform } from "react-native";
import { fetch as expoFetch } from "expo/fetch";
import { getApiUrl } from "./query-client";
export type { PublicCatalog, PublicProfile, MemberDashboard, MemberOffer } from "@shared/public-hangouts";

// A development-only sandbox uses its own accounts/database. Never reroute legacy APIs.
export function publicHangoutsBase(): string {
  const sandbox = __DEV__ && process.env.EXPO_PUBLIC_BRIDGES_V3_SANDBOX === "1";
  return new URL(`${sandbox ? "/__v3-sandbox" : ""}/api/v3/public-hangouts`, getApiUrl()).toString();
}
export async function v3Request<T>(method: string, path: string, data?: unknown): Promise<T> {
  const fetcher = Platform.OS === "web" ? globalThis.fetch : expoFetch;
  const res = await fetcher(`${publicHangoutsBase()}${path}`, {
    method, credentials: "include",
    headers: { "Content-Type": "application/json", "X-Bridges-Client": "2" },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.message || `Public Hangouts request failed (${res.status})`);
  return body as T;
}
