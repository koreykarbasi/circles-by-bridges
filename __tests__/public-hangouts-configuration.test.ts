jest.mock("pg", () => ({ Pool: jest.fn().mockImplementation(() => ({ connect: jest.fn() })) }));
jest.mock("node:timers", () => ({ setInterval: jest.fn() }));
jest.mock("../server/public-hangouts/routes", () => ({ registerPublicRoutes: jest.fn() }));
jest.mock("../server/public-hangouts/delivery", () => ({
  emailTransport: jest.fn(() => ({ send: jest.fn() })),
  processDeliveries: jest.fn(),
}));
import { Pool } from "pg";
import { createPublicPool } from "../server/public-hangouts/store";
import { registerPublicHangouts } from "../server/public-hangouts/integration";
import { registerPublicRoutes } from "../server/public-hangouts/routes";

const originalEnv = process.env;
beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  process.env = {
    NODE_ENV: "test", SUPABASE_URL: "postgres://legacy.invalid/legacy",
    DATABASE_URL: "postgres://managed.invalid/feature",
    BRIDGES_V3_ENABLED: "1", BRIDGES_V3_USE_MANAGED_DATABASE: "1", BRIDGES_V3_OWNER_PREVIEW: "1",
  };
});
afterEach(() => {
  jest.clearAllTimers(); jest.useRealTimers(); process.env = originalEnv;
});

test("an enabled feature without an account allowlist remains disabled", () => {
  registerPublicHangouts({} as any, jest.fn());
  const options = (registerPublicRoutes as jest.Mock).mock.calls[0][1];
  expect(options.enabled).toBe(false);
  expect(options.canAccess("any-account")).toBe(false);
});

test("configured owner restriction does not silently include other members or admins", () => {
  process.env.BRIDGES_V3_ALLOWED_USER_IDS = " owner ";
  process.env.BRIDGES_V3_ADMIN_USER_IDS = "owner,unapproved-admin";
  registerPublicHangouts({} as any, jest.fn());
  const options = (registerPublicRoutes as jest.Mock).mock.calls[0][1];
  expect(options.enabled).toBe(true);
  expect(options.previewOnly).toBe(true);
  expect(options.canAccess("owner")).toBe(true);
  expect(options.canAccess("unapproved-admin")).toBe(false);
  expect(options.canAccess("other")).toBe(false);
});

test("private mode never creates a real outbound email transport", async () => {
  process.env.BRIDGES_V3_ALLOWED_USER_IDS = "owner";
  process.env.BRIDGES_V3_OUTBOUND_EMAIL = "1";
  const findEmail = jest.fn();
  registerPublicHangouts({} as any, findEmail);
  const { transport } = (registerPublicRoutes as jest.Mock).mock.calls[0][1];
  await expect(transport.send({})).rejects.toThrow("unavailable in the private test");
  expect(findEmail).not.toHaveBeenCalled();
});

test("managed storage is explicit and connects separately from the legacy app", () => {
  createPublicPool();
  expect(Pool).toHaveBeenCalledWith(expect.objectContaining({
    connectionString: "postgres://managed.invalid/feature", max: 3,
  }));
});

test("managed storage cannot replace a legacy app using the managed database", () => {
  delete process.env.SUPABASE_URL;
  expect(() => createPublicPool()).toThrow("existing app to remain");
});

test("managed storage rejects the legacy database even when credentials differ", () => {
  process.env.DATABASE_URL = "postgres://different-user@legacy.invalid/legacy";
  expect(() => createPublicPool()).toThrow("not the legacy database");
});

test("there is no implicit fallback to managed or legacy storage", () => {
  delete process.env.BRIDGES_V3_USE_MANAGED_DATABASE;
  expect(() => createPublicPool()).toThrow("isolated BRIDGES_V3_DATABASE_URL");
});
