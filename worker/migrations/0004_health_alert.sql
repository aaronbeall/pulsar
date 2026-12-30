-- The hourly health check's memory (worker/health/): one row per check that is currently
-- failing, so it emails once when a problem starts, daily while it lasts, and once when it
-- clears. Times are ms since the epoch.
CREATE TABLE "health_alert" (
  "check" text NOT NULL PRIMARY KEY,  -- 'openai' | 'ai_failures' | 'ai_budget'
  "failingSince" integer NOT NULL,
  "lastAlertAt" integer NOT NULL
);
