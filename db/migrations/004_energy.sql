-- Suivi gaz et électricité, réservé au foyer désigné par ENERGY_GROUP_ID.
-- Uniquement des CREATE TABLE : le compte de production n'a pas DROP.
-- Aucun identifiant GRDF / Enedis ici : ils restent dans le .env du job, sur le serveur.

-- Une ligne par jour et par énergie : relancer le job met la ligne à jour, sans doublon.
CREATE TABLE IF NOT EXISTS energy_readings (
  group_id VARCHAR(64) NOT NULL,
  energy VARCHAR(8) NOT NULL,            -- 'gas' ou 'elec'
  day DATE NOT NULL,
  kwh DECIMAL(10,3) NOT NULL,
  kwh_offpeak DECIMAL(10,3) NULL,        -- part en heures creuses (élec HP/HC), sinon NULL
  fetched_at DATETIME(3) NOT NULL,
  PRIMARY KEY (group_id, energy, day),
  FOREIGN KEY (group_id) REFERENCES shared_groups(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4;

-- Un appel par jour et par source au plus : la ligne est posée avant l'appel.
CREATE TABLE IF NOT EXISTS energy_fetch_runs (
  energy VARCHAR(8) NOT NULL,
  run_date DATE NOT NULL,
  started_at DATETIME(3) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'running',   -- running, ok, error
  message VARCHAR(500) NOT NULL DEFAULT '',
  days_saved INT NOT NULL DEFAULT 0,
  PRIMARY KEY (energy, run_date)
) CHARACTER SET utf8mb4;

-- Historique des prix : chaque jour est chiffré avec le tarif valable ce jour-là.
CREATE TABLE IF NOT EXISTS energy_tariffs (
  id VARCHAR(64) PRIMARY KEY,
  group_id VARCHAR(64) NOT NULL,
  energy VARCHAR(8) NOT NULL,
  valid_from DATE NOT NULL,
  price_kwh DECIMAL(8,5) NOT NULL,                 -- TTC ; heures pleines si HP/HC
  price_kwh_offpeak DECIMAL(8,5) NULL,             -- TTC, heures creuses
  subscription_month DECIMAL(8,2) NOT NULL,        -- TTC
  UNIQUE KEY (group_id, energy, valid_from),
  FOREIGN KEY (group_id) REFERENCES shared_groups(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4;

-- Estimation annuelle, mensualité et profil saisonnier (12 parts, de janvier à décembre).
CREATE TABLE IF NOT EXISTS energy_settings (
  group_id VARCHAR(64) NOT NULL,
  energy VARCHAR(8) NOT NULL,
  annual_kwh DECIMAL(10,1) NOT NULL DEFAULT 0,
  monthly_installment DECIMAL(8,2) NULL,
  contract_start_month TINYINT NOT NULL DEFAULT 1,
  profile VARCHAR(255) NOT NULL,                   -- JSON : 12 nombres
  PRIMARY KEY (group_id, energy),
  FOREIGN KEY (group_id) REFERENCES shared_groups(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4;

-- Mensualité unique pour le gaz et l'électricité (contrat bi-énergie). NULL = une mensualité par énergie.
CREATE TABLE IF NOT EXISTS energy_household (
  group_id VARCHAR(64) PRIMARY KEY,
  shared_installment DECIMAL(8,2) NULL,
  FOREIGN KEY (group_id) REFERENCES shared_groups(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4;
