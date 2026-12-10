-- Premier jour suivi (emménagement) : les jours d'avant ne comptent ni dans le réel ni dans l'estimation.
ALTER TABLE energy_household ADD COLUMN tracking_start DATE NULL;
