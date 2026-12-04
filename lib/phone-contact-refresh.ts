import * as Contacts from "expo-contacts";
import { Platform } from "react-native";
import { deviceBirthday, devicePhoto, type DeviceContactFields } from "@shared/device-contact-fields";
import { matchPhoneContact, type RefreshContact, type RefreshDeviceContact } from "@shared/contact-refresh";

export class PhoneContactsPermissionError extends Error {}

interface PhoneContactRecord extends DeviceContactFields {
  id?: string;
  name?: string;
  phoneNumbers?: { number?: string }[];
  emails?: { email?: string }[];
}

/** Embed photos instead of saving a device-only file/content URI to the server. */
export async function refreshPhoto(
  record: DeviceContactFields,
  readBase64: (uri: string) => Promise<string>,
): Promise<string | undefined> {
  const embedded = record.rawImage?.base64;
  let photo = embedded?.startsWith("data:image/") ? embedded.replace(/\s/g, "")
    : embedded ? `data:image/jpeg;base64,${embedded.replace(/\s/g, "")}` : undefined;
  if (!photo) {
    const uri = record.image?.uri || (record.rawImage as { uri?: string } | null)?.uri;
    if (!uri) return;
    if (uri.startsWith("data:image/")) photo = uri;
    else {
      const encoded = (await readBase64(uri.startsWith("/") ? `file://${uri}` : uri)).replace(/\s/g, "");
      if (!encoded) throw new Error("The phone contact photo could not be read. No changes were saved.");
      // Native thumbnails may be JPEG or PNG; preserve their actual encoding.
      photo = `data:image/${encoded.startsWith("iVBOR") ? "png" : "jpeg"};base64,${encoded}`;
    }
  }
  if (photo.length > 1400000) throw new Error("This contact photo is too large to refresh. Choose a smaller photo in your phone contacts and try again.");
  return photo;
}

/** Injected I/O keeps permission and limited-access handling testable without native modules. */
export async function readPhoneContacts(deps: {
  platform: string;
  requestPermission: () => Promise<{ status: string; accessPrivileges?: string }>;
  getContacts: () => Promise<{ data: PhoneContactRecord[] }>;
  readPhoto?: (record: DeviceContactFields) => Promise<string | undefined>;
  targets?: RefreshContact[];
}): Promise<{ contacts: RefreshDeviceContact[]; limited: boolean }> {
  if (deps.platform === "web") throw new Error("Open Bridges on your iPhone or Android phone to refresh from phone contacts.");
  const permission = await deps.requestPermission();
  if (permission.status !== "granted") throw new PhoneContactsPermissionError(
    "To refresh contact details, enable Contacts access for Bridges in your device Settings, then try again.",
  );
  const { data } = await deps.getContacts();
  const contacts: RefreshDeviceContact[] = data.map((record, index) => ({
    id: record.id ?? `device-${index}`,
    name: record.name ?? "",
    phones: record.phoneNumbers?.flatMap(p => p.number?.trim() ? [p.number] : []) ?? [],
    emails: record.emails?.flatMap(e => e.email?.trim() ? [e.email] : []) ?? [],
    photoUri: devicePhoto(record),
    birthday: deviceBirthday(record),
  }));
  // Only open photos belonging to unambiguous matches, not the entire address book.
  const matchedIds = deps.targets && new Set(deps.targets.flatMap(target => {
    const match = matchPhoneContact(target, contacts).contact;
    return match ? [match.id] : [];
  }));
  if (deps.readPhoto) {
    for (let index = 0; index < contacts.length; index++) {
      if (!matchedIds || matchedIds.has(contacts[index].id)) {
        contacts[index].photoUri = await deps.readPhoto(data[index]);
      }
    }
  }
  return {
    limited: permission.accessPrivileges === "limited",
    contacts,
  };
}

export function loadPhoneContactsForRefresh(targets?: RefreshContact[]) {
  return readPhoneContacts({
    platform: Platform.OS,
    targets,
    requestPermission: () => Contacts.requestPermissionsAsync(),
    getContacts: () => Contacts.getContactsAsync({
      fields: [Contacts.Fields.Name, Contacts.Fields.PhoneNumbers, Contacts.Fields.Emails,
        Contacts.Fields.Birthday, Contacts.Fields.Image],
    }),
    readPhoto: record => refreshPhoto(record, async uri => {
      const fs = await import("expo-file-system/legacy");
      return fs.readAsStringAsync(uri, { encoding: fs.EncodingType.Base64 });
    }),
  });
}
