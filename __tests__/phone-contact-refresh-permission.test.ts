jest.mock("expo-contacts", () => ({}));
jest.mock("react-native", () => ({ Platform: { OS: "ios" } }));
import { PhoneContactsPermissionError, readPhoneContacts, refreshPhoto } from "../lib/phone-contact-refresh";
import { previewContactRefresh } from "../shared/contact-refresh";

test.each(["ios", "android"])("%s denial explains Settings and does not read the address book", async platform => {
  const getContacts = jest.fn();
  await expect(readPhoneContacts({
    platform, requestPermission: async () => ({ status: "denied" }), getContacts,
  })).rejects.toBeInstanceOf(PhoneContactsPermissionError);
  expect(getContacts).not.toHaveBeenCalled();
});

test("limited access imports only shared contacts and reports the limitation", async () => {
  const result = await readPhoneContacts({
    platform: "ios", requestPermission: async () => ({ status: "granted", accessPrivileges: "limited" }),
    getContacts: async () => ({ data: [{
      id: "shared", name: "Shared", phoneNumbers: [{ number: "123" }, { number: "456" }],
      emails: [{ email: "one@example.test" }, { email: "two@example.test" }],
      birthday: { month: 0, day: 1 }, imageAvailable: true, rawImage: { base64: "photo" },
    }] }),
  });
  expect(result.limited).toBe(true);
  expect(result.contacts).toEqual([{
    id: "shared", name: "Shared", phones: ["123", "456"], emails: ["one@example.test", "two@example.test"],
    birthday: "01/01", photoUri: "data:image/jpeg;base64,photo",
  }]);
});

test("web explains native availability, without requesting permission", async () => {
  const requestPermission = jest.fn();
  await expect(readPhoneContacts({ platform: "web", requestPermission, getContacts: jest.fn() })).rejects.toThrow("iPhone or Android");
  expect(requestPermission).not.toHaveBeenCalled();
});

test("address-book failures are surfaced, not reported as an empty successful scan", async () => {
  await expect(readPhoneContacts({
    platform: "android", requestPermission: async () => ({ status: "granted" }),
    getContacts: async () => { throw new Error("Device read failed"); },
  })).rejects.toThrow("Device read failed");
});

test.each(["ios", "android"])("%s refresh imports email and a portable photo from actual native URI shapes", async platform => {
  const read = jest.fn(async () => "iVBORphoto");
  const result = await readPhoneContacts({
    platform, requestPermission: async () => ({ status: "granted" }),
    getContacts: async () => ({ data: [{
      id: "1", name: "Alex", imageAvailable: true,
      image: { uri: platform === "ios" ? "/cache/contact.png" : "content://contacts/1/photo" },
      phoneNumbers: [{ number: "4165551212" }], emails: [{ email: "new@example.test" }],
    }] }),
    readPhoto: record => refreshPhoto(record, read),
  });
  const preview = previewContactRefresh({
    id: "bridges", name: "Alex", phone: "old number", email: "old@example.test", photoUri: "file://stale",
  }, result.contacts, undefined, true);
  expect(preview.changes).toMatchObject({
    phone: "4165551212", email: "new@example.test", photoUri: "data:image/png;base64,iVBORphoto",
  });
  expect(read).toHaveBeenCalledWith(platform === "ios" ? "file:///cache/contact.png" : "content://contacts/1/photo");
});

test("already-prefixed iOS base64 is not prefixed twice; raw photo URI also works", async () => {
  const read = jest.fn(async () => "/9j/photo");
  expect(await refreshPhoto({ rawImage: { base64: "data:image/png;base64,iVBOR\nphoto" } }, read))
    .toBe("data:image/png;base64,iVBORphoto");
  expect(read).not.toHaveBeenCalled();
  expect(await refreshPhoto({ rawImage: { uri: "/raw.jpg" } } as any, read))
    .toBe("data:image/jpeg;base64,/9j/photo");
});

test("missing photos remain absent and unreadable photos fail explicitly", async () => {
  expect(await refreshPhoto({}, jest.fn())).toBeUndefined();
  await expect(refreshPhoto({ image: { uri: "/bad" } }, async () => { throw new Error("Cannot read photo"); }))
    .rejects.toThrow("Cannot read photo");
});

test("an unrelated device photo is not read when refreshing one contact", async () => {
  const readPhoto = jest.fn(async () => "data:image/jpeg;base64,photo");
  await readPhoneContacts({
    platform: "ios", requestPermission: async () => ({ status: "granted" }),
    getContacts: async () => ({ data: [{ id: "1", name: "Alex" }, { id: "2", name: "Unrelated" }] }),
    targets: [{ id: "bridges", name: "Alex" }], readPhoto,
  });
  expect(readPhoto).toHaveBeenCalledTimes(1);
  expect(readPhoto).toHaveBeenCalledWith({ id: "1", name: "Alex" });
});
