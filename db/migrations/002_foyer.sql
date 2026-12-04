-- Espace foyer. Uniquement des CREATE TABLE : le compte de production n'a pas DROP.
CREATE TABLE IF NOT EXISTS households (
  group_id VARCHAR(64) PRIMARY KEY,
  created_at DATETIME(3) NOT NULL,
  FOREIGN KEY (group_id) REFERENCES shared_groups(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS shopping_lists (
  id VARCHAR(64) PRIMARY KEY,
  group_id VARCHAR(64) NOT NULL,
  name VARCHAR(100) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  pending_since DATETIME(3) NULL,
  notified_at DATETIME(3) NULL,
  INDEX (group_id),
  INDEX (pending_since),
  FOREIGN KEY (group_id) REFERENCES shared_groups(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS shopping_items (
  id VARCHAR(64) PRIMARY KEY,
  list_id VARCHAR(64) NOT NULL,
  name VARCHAR(150) NOT NULL,
  checked BOOLEAN NOT NULL DEFAULT FALSE,
  added_by VARCHAR(128) NOT NULL,
  created_at DATETIME(3) NOT NULL,
  INDEX (list_id),
  FOREIGN KEY (list_id) REFERENCES shopping_lists(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4;

-- Mémoire des ajouts, pour proposer les articles fréquents.
CREATE TABLE IF NOT EXISTS frequent_items (
  group_id VARCHAR(64) NOT NULL,
  name VARCHAR(150) NOT NULL,
  uses INT NOT NULL DEFAULT 1,
  last_used_at DATETIME(3) NOT NULL,
  PRIMARY KEY (group_id, name),
  FOREIGN KEY (group_id) REFERENCES shared_groups(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4;

-- « Fait le… » (kind = routine) et entretiens de la maison (kind = maintenance).
CREATE TABLE IF NOT EXISTS home_tasks (
  id VARCHAR(64) PRIMARY KEY,
  group_id VARCHAR(64) NOT NULL,
  kind VARCHAR(16) NOT NULL,
  name VARCHAR(150) NOT NULL,
  note VARCHAR(500) NOT NULL DEFAULT '',
  interval_days INT NULL,
  last_done_at DATETIME(3) NULL,
  last_done_by VARCHAR(128) NULL,
  created_at DATETIME(3) NOT NULL,
  overdue_notified_at DATETIME(3) NULL,
  INDEX (group_id),
  FOREIGN KEY (group_id) REFERENCES shared_groups(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4;

CREATE TABLE IF NOT EXISTS reminders (
  id VARCHAR(64) PRIMARY KEY,
  group_id VARCHAR(64) NOT NULL,
  title VARCHAR(150) NOT NULL,
  starts_at DATETIME(3) NOT NULL,
  due_at DATETIME(3) NOT NULL,
  repeat_every VARCHAR(16) NOT NULL DEFAULT 'none',
  sent_at DATETIME(3) NULL,
  created_by VARCHAR(128) NOT NULL,
  INDEX (group_id),
  INDEX (due_at),
  FOREIGN KEY (group_id) REFERENCES shared_groups(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4;

-- Un canal ntfy secret par personne.
CREATE TABLE IF NOT EXISTS ntfy_topics (
  user_id VARCHAR(128) PRIMARY KEY,
  topic VARCHAR(64) NOT NULL UNIQUE,
  created_at DATETIME(3) NOT NULL
) CHARACTER SET utf8mb4;
