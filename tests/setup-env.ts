process.env.NODE_ENV = "test";

process.env.DATABASE_URL =
  "postgresql://tomato:tomato_dev_password@localhost:5432/tomato_live_test?schema=public";

process.env.JWT_SECRET =
  "tomato_live_integration_test_secret_key_2026_only";

process.env.JWT_EXPIRES_IN = "1d";

process.env.REDIS_HOST = "127.0.0.1";
process.env.REDIS_PORT = "6379";

if (!process.env.DATABASE_URL.includes("tomato_live_test")) {
  throw new Error("Integration tests must use tomato_live_test");
}
process.env.WEBHOOK_SECRET = "tomato_live_test_webhook_secret_2026";
