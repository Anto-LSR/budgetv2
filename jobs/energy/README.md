# Relevés gaz et électricité

Chaque matin, `fetch_energy.py` récupère la conso des derniers jours (GRDF pour le gaz,
Conso API pour l'électricité) et l'enregistre dans la base. Il appelle chaque source
une fois par jour au plus, et le relancer ne crée pas de doublons. Il n'écrit aucun
fichier : tout va dans la base, et les messages sur la sortie standard.

Le script lit ses réglages dans les variables d'environnement, et en complément dans un
`.env` posé à côté de lui s'il existe (facultatif). Les identifiants ne vont jamais dans git.

## Installation sur le VPS

| Quoi | Où |
|---|---|
| Code | `/srv/budget/api/code/jobs/energy/` (branche `main`, mis à jour par `deploy-budget`) |
| Environnement Python | `/opt/budget-energie/venv` (dépendances de `requirements.txt`) |
| Réglages de l'API, dont `ENERGY_GROUP_ID` et les `DB_…` | `/etc/budget-api.env` (root, 600) |
| Identifiants GRDF / Enedis et heures creuses | `/etc/budget-energie.env` (root, 600) |
| Lancement quotidien | timer systemd `budget-energie.timer`, vers 9 h 40, utilisateur dynamique non root |
| Journal | `journalctl -u budget-energie` |

`ENERGY_GROUP_ID` est l'identifiant du groupe foyer qui a accès au suivi : ouvrez le groupe
dans l'onglet Partagé, c'est la fin de l'adresse (`/shared-expenses/<identifiant>`). Sans
cette ligne dans `/etc/budget-api.env`, personne ne voit le suivi énergie.

Compléter les identifiants (voir `.env.example` pour la liste des variables) :

```bash
sudo nano /etc/budget-energie.env
```

Premier essai, en récupérant l'année écoulée :

```bash
sudo budget-energie --days 365
```

Voir les derniers passages :

```bash
journalctl -u budget-energie -n 50
```

## Options

- `--only gas` ou `--only elec` : une seule source.
- `--days 30` : récupérer plus de jours (7 par défaut).
- `--force` : rappeler une source déjà appelée aujourd'hui (pour un essai seulement).

## Où trouver les identifiants

- GRDF : compte sur monespace.grdf.fr ; numéro PCE (14 chiffres) sur la facture de gaz.
- Enedis : numéro PRM (14 chiffres) sur la facture d'électricité ; jeton sur conso.boris.sh,
  après avoir autorisé Conso-API dans l'espace Enedis (accès valable 3 ans).
- Heures creuses : sur la facture d'électricité. Pour l'option HP/HC, l'enregistrement de la
  consommation horaire doit être activé dans l'espace Enedis.
