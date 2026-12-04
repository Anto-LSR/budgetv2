-- Schéma MySQL 8 / MariaDB. Les id sont en VARCHAR pour pouvoir reprendre les id Firestore.
CREATE TABLE IF NOT EXISTS users (
  uid VARCHAR(128) PRIMARY KEY,
  email VARCHAR(320) NULL,
  display_name VARCHAR(255) NULL
) CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS categories (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(128) NOT NULL,
  name VARCHAR(255) NOT NULL,
  icon VARCHAR(64) NOT NULL DEFAULT '',
  color VARCHAR(32) NOT NULL DEFAULT '',
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  INDEX (user_id)
) CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS expenses (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(128) NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  description VARCHAR(500) NOT NULL DEFAULT '',
  date DATETIME(3) NOT NULL,
  category_id VARCHAR(64) NOT NULL DEFAULT '',
  is_fixed_charge BOOLEAN NOT NULL DEFAULT FALSE,
  type VARCHAR(16) NOT NULL DEFAULT 'expense',
  INDEX (user_id, date)
) CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS fixed_charges (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(128) NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  description VARCHAR(500) NOT NULL DEFAULT '',
  category_id VARCHAR(64) NOT NULL DEFAULT '',
  INDEX (user_id)
) CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS subscriptions (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(128) NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  description VARCHAR(500) NOT NULL DEFAULT '',
  category_id VARCHAR(64) NOT NULL DEFAULT '',
  is_paused BOOLEAN NOT NULL DEFAULT FALSE,
  INDEX (user_id)
) CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS salaries (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(128) NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  month TINYINT NOT NULL,
  year SMALLINT NOT NULL,
  UNIQUE KEY (user_id, year, month)
) CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS shared_groups (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  created_by VARCHAR(128) NOT NULL,
  created_at DATETIME(3) NOT NULL
) CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS group_members (
  group_id VARCHAR(64) NOT NULL,
  user_id VARCHAR(128) NOT NULL,
  PRIMARY KEY (group_id, user_id),
  INDEX (user_id),
  FOREIGN KEY (group_id) REFERENCES shared_groups(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS group_archives (
  group_id VARCHAR(64) NOT NULL,
  user_id VARCHAR(128) NOT NULL,
  PRIMARY KEY (group_id, user_id),
  FOREIGN KEY (group_id) REFERENCES shared_groups(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS shared_expenses (
  id VARCHAR(64) PRIMARY KEY,
  group_id VARCHAR(64) NOT NULL,
  title VARCHAR(500) NOT NULL DEFAULT '',
  amount DECIMAL(12,2) NOT NULL,
  paid_by VARCHAR(128) NOT NULL,
  date DATETIME(3) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  type VARCHAR(16) NOT NULL DEFAULT 'expense',
  add_to_personal BOOLEAN NOT NULL DEFAULT FALSE,
  personal_category_id VARCHAR(64) NULL,
  INDEX (group_id, date),
  FOREIGN KEY (group_id) REFERENCES shared_groups(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS shared_expense_splits (
  expense_id VARCHAR(64) NOT NULL,
  user_id VARCHAR(128) NOT NULL,
  position SMALLINT NOT NULL,
  PRIMARY KEY (expense_id, user_id),
  FOREIGN KEY (expense_id) REFERENCES shared_expenses(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4;
