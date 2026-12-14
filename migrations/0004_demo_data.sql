-- Marks sandbox ("demo") data created from the admin system-test page so it can be hidden and wiped safely.
ALTER TABLE users ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0;
ALTER TABLE exam_periods ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0;
CREATE INDEX idx_users_demo ON users(is_demo);
CREATE INDEX idx_periods_demo ON exam_periods(is_demo);
