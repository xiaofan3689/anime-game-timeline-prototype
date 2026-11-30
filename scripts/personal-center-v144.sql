-- Upgrade an existing email reminder account database without replacing any rows.
ALTER TABLE email_subscriptions ADD COLUMN followed TEXT NOT NULL DEFAULT '[]';
ALTER TABLE email_subscriptions ADD COLUMN timeline_preferences TEXT NOT NULL DEFAULT '{}';
ALTER TABLE email_subscriptions ADD COLUMN reminder_preferences TEXT NOT NULL DEFAULT '{}';
