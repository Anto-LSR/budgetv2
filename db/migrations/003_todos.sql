-- Liste « À faire » du foyer. Uniquement un CREATE TABLE : le compte de production n'a pas DROP.
CREATE TABLE IF NOT EXISTS todos (
  id VARCHAR(64) PRIMARY KEY,
  group_id VARCHAR(64) NOT NULL,
  title VARCHAR(200) NOT NULL,
  done BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME(3) NOT NULL,
  INDEX (group_id),
  FOREIGN KEY (group_id) REFERENCES shared_groups(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4;
