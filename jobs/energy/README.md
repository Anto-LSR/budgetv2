# Relevés gaz et électricité

Chaque matin, `fetch_energy.py` récupère la conso des derniers jours (GRDF pour le gaz,
Conso API pour l'électricité) et l'enregistre dans la base. Il appelle chaque source
une fois par jour au plus, et le relancer ne crée pas de doublons.

Les identifiants restent dans `jobs/energy/.env`, sur le serveur seulement (jamais dans git).

## Installation sur le VPS (une seule fois)

Remplacer `/chemin/vers/budgetV2` par le dossier du projet sur le VPS.

```bash
sudo apt install -y python3-venv
```

```bash
cd /chemin/vers/budgetV2/jobs/energy && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
```

```bash
cd /chemin/vers/budgetV2/jobs/energy && cp .env.example .env && chmod 600 .env && nano .env
```

`ENERGY_GROUP_ID` est l'identifiant de votre groupe foyer : ouvrez le groupe dans l'onglet
Partagé, c'est la fin de l'adresse (`/shared-expenses/<identifiant>`).

Dans le `.env` de l'API (à la racine du projet), ajouter la même ligne `ENERGY_GROUP_ID=…`
pour afficher l'éclair dans le Foyer, puis redémarrer l'API. Sans cette ligne, personne
ne voit le suivi énergie.

Premier essai à la main, en récupérant l'année écoulée :

```bash
/chemin/vers/budgetV2/jobs/energy/.venv/bin/python /chemin/vers/budgetV2/jobs/energy/fetch_energy.py --days 365
```

## Lancement automatique

```bash
crontab -e
```

Ajouter cette ligne (tous les jours à 9 h 40 : Enedis publie la veille vers 8 h) :

```
40 9 * * * /chemin/vers/budgetV2/jobs/energy/.venv/bin/python /chemin/vers/budgetV2/jobs/energy/fetch_energy.py >> /chemin/vers/budgetV2/jobs/energy/fetch.log 2>&1
```

## Options

- `--only gas` ou `--only elec` : une seule source.
- `--days 30` : récupérer plus de jours (7 par défaut).
- `--force` : rappeler une source déjà appelée aujourd'hui (pour un essai seulement).
