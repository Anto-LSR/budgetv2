#!/usr/bin/env python3
"""Récupère la consommation de gaz (GRDF, via pygazpar) et d'électricité (Enedis, via Conso API)
et l'enregistre jour par jour dans la base du budget.

- Un appel par jour et par source au plus : la tentative est inscrite dans energy_fetch_runs
  avant l'appel. --force passe outre (à réserver aux essais).
- Idempotent : chaque jour est une ligne (group_id, energy, day) mise à jour si elle existe.
- Chaque appel couvre les derniers jours (7 par défaut), pas seulement la veille : GRDF publie
  souvent avec quelques jours de retard, et un jour manqué est rattrapé le lendemain.

Usage : fetch_energy.py [--only gas|elec] [--days N] [--force]
Les secrets sont lus dans le fichier .env à côté de ce script (voir .env.example).
"""

import argparse
import datetime as dt
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import pymysql

HERE = Path(__file__).resolve().parent
CONSO_API = "https://conso.boris.sh/api"
USER_AGENT = "budget-foyer-energie/1.0 (usage personnel)"


def load_env(path: Path) -> None:
    """Lecteur minimal de .env : CLE=valeur, lignes # ignorées. Ne remplace pas l'environnement existant."""
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def env(name: str, required: bool = True) -> str:
    value = os.environ.get(name, "")
    if required and not value:
        sys.exit(f"Variable manquante dans .env : {name}")
    return value


def connect():
    options = dict(user=env("DB_USER"), password=env("DB_PASSWORD"), database=env("DB_NAME"), charset="utf8mb4", autocommit=True)
    if os.environ.get("DB_SOCKET"):
        options["unix_socket"] = os.environ["DB_SOCKET"]
    else:
        options["host"] = os.environ.get("DB_HOST") or "127.0.0.1"
        options["port"] = int(os.environ.get("DB_PORT") or 3306)
    return pymysql.connect(**options)


# --- Gaz : pygazpar -------------------------------------------------------------------------

def fetch_gas(days: int) -> dict:
    import pygazpar

    client = pygazpar.Client(pygazpar.JsonWebDataSource(username=env("GRDF_USERNAME"), password=env("GRDF_PASSWORD")))
    data = client.load_since(pce_identifier=env("GRDF_PCE"), last_n_days=days, frequencies=[pygazpar.Frequency.DAILY])
    result = {}
    for row in data.get(pygazpar.Frequency.DAILY.value, []) or []:
        kwh = row.get("energy_kwh")
        if kwh is None:
            continue  # « Absence de Données » : rien à enregistrer
        if row.get("start_date"):
            day = dt.date.fromisoformat(str(row["start_date"])[:10])
        else:
            day = dt.datetime.strptime(row["time_period"], "%d/%m/%Y").date()
        result[day] = (float(kwh), None)
    return result


# --- Électricité : Conso API (format « Mesure synchrone V2 », depuis novembre 2026) -----------

def conso_api(kind: str, start: dt.date, end: dt.date) -> dict:
    query = urllib.parse.urlencode({"pointId": env("ENEDIS_PRM"), "dateDebut": start.isoformat(), "dateFin": end.isoformat()})
    request = urllib.request.Request(
        f"{CONSO_API}/{kind}?{query}",
        headers={"Authorization": f"Bearer {env('CONSO_API_TOKEN')}", "Accept": "application/json", "User-Agent": USER_AGENT},
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        body = error.read().decode("utf-8", "replace")[:300]
        raise RuntimeError(f"Conso API {error.code} : {body}") from None


def consumption_points(payload: dict):
    """Les points de consommation (grandeurMetier CONS), avec leur unité."""
    for grandeur in payload.get("grandeur", []):
        if grandeur.get("grandeurMetier", "CONS") == "CONS":
            yield grandeur.get("unite", ""), grandeur.get("points", [])


def to_kwh(value: float, unit: str) -> float:
    if unit == "Wh":
        return value / 1000
    if unit == "kWh":
        return value
    raise RuntimeError(f"Unité inattendue : {unit!r}")


def offpeak_ranges(day: dt.date):
    """Plages d'heures creuses du jour : celles d'été (1er avril - 31 octobre) si elles sont définies."""
    summer = os.environ.get("ELEC_OFFPEAK_HOURS_SUMMER", "").strip()
    if summer and 4 <= day.month <= 10:
        return parse_offpeak(summer)
    return parse_offpeak(os.environ["ELEC_OFFPEAK_HOURS"])


def offpeak_share(begins: dt.datetime, step: int) -> float:
    """Part du pas passée en heures creuses, à la minute près (les plages peuvent commencer à xx:26)."""
    ranges = offpeak_ranges(begins.date())
    minutes = sum(in_offpeak(begins + dt.timedelta(minutes=i), ranges) for i in range(step))
    return minutes / step


def in_offpeak(moment: dt.datetime, ranges) -> bool:
    minutes = moment.hour * 60 + moment.minute
    for start, end in ranges:
        if start <= end and start <= minutes < end:
            return True
        if start > end and (minutes >= start or minutes < end):  # plage qui passe minuit
            return True
    return False


def parse_offpeak(spec: str):
    """« 22:00-06:00 » ou « 01:30-07:30,12:30-14:30 » -> [(minutes début, minutes fin)]."""
    ranges = []
    for part in spec.split(","):
        start, end = (p.strip() for p in part.split("-"))
        to_min = lambda hhmm: int(hhmm.split(":")[0]) * 60 + int(hhmm.split(":")[1])
        ranges.append((to_min(start), to_min(end)))
    return ranges


def fetch_elec(days: int) -> dict:
    end = dt.date.today()  # dateFin exclue : jusqu'à la veille
    start = end - dt.timedelta(days=days)
    offpeak = os.environ.get("ELEC_OFFPEAK_HOURS", "").strip()

    if not offpeak:
        # Option Base : un total par jour suffit.
        result = {}
        for unit, points in consumption_points(conso_api("consommation_quotidienne", start, end)):
            for point in points:
                if point.get("v") is not None:
                    result[dt.date.fromisoformat(point["d"][:10])] = (to_kwh(float(point["v"]), unit), None)
        return result

    # HP/HC : courbe de charge (puissance moyenne par pas de 30 min), répartie selon les heures creuses
    # (à la minute près, avec des plages différentes l'été si ELEC_OFFPEAK_HOURS_SUMMER est rempli).
    # L'horodatage marque la FIN de chaque pas : 00:30 couvre 00:00-00:30.
    totals, minutes = {}, {}
    # La courbe de charge se demande par tranches de 7 jours (une seule tranche par défaut).
    chunk_start = start
    while chunk_start < end:
        chunk_end = min(chunk_start + dt.timedelta(days=7), end)
        for unit, points in consumption_points(conso_api("courbe_de_charge_consommation", chunk_start, chunk_end)):
            if unit != "W":
                raise RuntimeError(f"Unité inattendue pour la courbe de charge : {unit!r}")
            for point in points:
                if point.get("v") is None:
                    continue
                ends = dt.datetime.strptime(point["d"][:19], "%Y-%m-%d %H:%M:%S")
                step = int(str(point.get("p") or "PT30M").removeprefix("PT").removesuffix("M"))
                begins = ends - dt.timedelta(minutes=step)
                kwh = float(point["v"]) * step / 60 / 1000
                total, off = totals.get(begins.date(), (0.0, 0.0))
                totals[begins.date()] = (total + kwh, off + kwh * offpeak_share(begins, step))
                minutes[begins.date()] = minutes.get(begins.date(), 0) + step
        chunk_start = chunk_end
    # Un jour incomplet serait sous-compté : il sera repris le lendemain (23 h minimum, pour les changements d'heure).
    return {day: values for day, values in totals.items() if minutes[day] >= 23 * 60}


# --- Enregistrement ------------------------------------------------------------------------

def claim_run(db, energy: str, force: bool) -> bool:
    """Inscrit la tentative du jour. False si la source a déjà été appelée aujourd'hui."""
    today = dt.date.today()
    with db.cursor() as cur:
        if force:
            cur.execute("DELETE FROM energy_fetch_runs WHERE energy = %s AND run_date = %s", (energy, today))
        cur.execute(
            "INSERT IGNORE INTO energy_fetch_runs (energy, run_date, started_at) VALUES (%s, %s, NOW(3))",
            (energy, today),
        )
        return cur.rowcount == 1


def finish_run(db, energy: str, status: str, message: str, saved: int) -> None:
    with db.cursor() as cur:
        cur.execute(
            "UPDATE energy_fetch_runs SET status = %s, message = %s, days_saved = %s WHERE energy = %s AND run_date = %s",
            (status, message[:500], saved, energy, dt.date.today()),
        )


def save(db, group_id: str, energy: str, readings: dict) -> int:
    with db.cursor() as cur:
        for day, (kwh, kwh_offpeak) in sorted(readings.items()):
            cur.execute(
                """INSERT INTO energy_readings (group_id, energy, day, kwh, kwh_offpeak, fetched_at)
                   VALUES (%s, %s, %s, %s, %s, NOW(3))
                   ON DUPLICATE KEY UPDATE kwh = VALUES(kwh), kwh_offpeak = VALUES(kwh_offpeak), fetched_at = VALUES(fetched_at)""",
                (group_id, energy, day, round(kwh, 3), None if kwh_offpeak is None else round(kwh_offpeak, 3)),
            )
    return len(readings)


def main() -> int:
    parser = argparse.ArgumentParser(description="Relevés quotidiens gaz et électricité")
    parser.add_argument("--only", choices=["gas", "elec"], help="une seule source")
    parser.add_argument("--days", type=int, default=7, help="nombre de jours récupérés (défaut 7, 365 pour rattraper un an)")
    parser.add_argument("--force", action="store_true", help="rappeler la source même si elle l'a déjà été aujourd'hui")
    args = parser.parse_args()

    load_env(HERE / ".env")
    group_id = env("ENERGY_GROUP_ID")
    sources = {"gas": fetch_gas, "elec": fetch_elec}
    failed = False

    db = connect()
    try:
        for energy, fetch in sources.items():
            if args.only and energy != args.only:
                continue
            if not claim_run(db, energy, args.force):
                print(f"{energy} : déjà appelé aujourd'hui, rien à faire (--force pour forcer)")
                continue
            try:
                saved = save(db, group_id, energy, fetch(args.days))
                finish_run(db, energy, "ok", "", saved)
                print(f"{energy} : {saved} jour(s) enregistré(s)")
            except Exception as error:  # une source en panne ne bloque pas l'autre
                failed = True
                finish_run(db, energy, "error", f"{type(error).__name__}: {error}", 0)
                print(f"{energy} : échec — {error}", file=sys.stderr)
    finally:
        db.close()
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
