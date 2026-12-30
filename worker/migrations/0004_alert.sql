-- When each kind of alert was last emailed (worker/alerts.ts), so an outage sends one email
-- a day rather than one per failed call. Times are ms since the epoch.
CREATE TABLE "alert" (
  "key" text NOT NULL PRIMARY KEY,  -- e.g. 'openai-404-model_not_found', 'daily_budget'
  "lastSentAt" integer NOT NULL
);
