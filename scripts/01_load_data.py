"""Load the Spotify CSV into spotify.tracks_raw in reproducible batches."""

from __future__ import annotations

import argparse
import os
from pathlib import Path
from pprint import pprint
from urllib.parse import urlsplit

import certifi
import pandas as pd
from dotenv import load_dotenv
from pymongo import MongoClient
from tqdm import tqdm


PROJECT_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_CSV_PATH = PROJECT_ROOT / "dataset.csv"
DB_NAME = "spotify"
BATCH_SIZE = 1_000

INT_COLUMNS = ["popularity", "duration_ms", "key", "mode", "time_signature"]
FLOAT_COLUMNS = [
    "danceability",
    "energy",
    "loudness",
    "speechiness",
    "acousticness",
    "instrumentalness",
    "liveness",
    "valence",
    "tempo",
]
REQUIRED_COLUMNS = {
    "track_id",
    "artists",
    "album_name",
    "track_name",
    "explicit",
    "track_genre",
    *INT_COLUMNS,
    *FLOAT_COLUMNS,
}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Завантаження Spotify CSV до spotify.tracks_raw"
    )
    parser.add_argument(
        "--csv",
        type=Path,
        default=DEFAULT_CSV_PATH,
        help=f"Шлях до CSV (типово: {DEFAULT_CSV_PATH})",
    )
    parser.add_argument(
        "--batch-size",
        type=int,
        default=BATCH_SIZE,
        help=f"Кількість документів в одному insert_many (типово: {BATCH_SIZE})",
    )
    return parser.parse_args()


def normalize_explicit(series: pd.Series) -> pd.Series:
    """Convert booleans and common textual/number representations to bool."""
    if pd.api.types.is_bool_dtype(series.dtype):
        return series.astype(bool)

    normalized = series.astype("string").str.strip().str.lower()
    converted = normalized.map(
        {
            "true": True,
            "false": False,
            "1": True,
            "0": False,
        }
    )
    if converted.isna().any():
        invalid_values = sorted(normalized[converted.isna()].dropna().unique().tolist())
        raise ValueError(f"Некоректні значення explicit: {invalid_values[:10]}")
    return converted.astype(bool)


def prepare_records(csv_path: Path) -> tuple[list[dict], int]:
    if not csv_path.is_file():
        raise FileNotFoundError(
            f"CSV не знайдено: {csv_path}. Покладіть dataset.csv у корінь проєкту "
            "або передайте --csv /шлях/до/файлу.csv."
        )

    frame = pd.read_csv(csv_path, low_memory=False)
    missing_columns = sorted(REQUIRED_COLUMNS.difference(frame.columns))
    if missing_columns:
        raise ValueError(f"У CSV відсутні обов'язкові колонки: {missing_columns}")

    source_count = len(frame)
    frame = frame.dropna(subset=["artists", "track_name"]).copy()
    frame["explicit"] = normalize_explicit(frame["explicit"])

    for column in INT_COLUMNS:
        frame[column] = pd.to_numeric(frame[column], errors="raise").astype(int)

    for column in FLOAT_COLUMNS:
        frame[column] = pd.to_numeric(frame[column], errors="raise").astype(float)

    # BSON should contain null rather than IEEE NaN for any optional CSV value.
    frame = frame.astype(object).where(pd.notna(frame), None)
    return frame.to_dict("records"), source_count


def main() -> None:
    args = parse_args()
    if args.batch_size <= 0:
        raise ValueError("--batch-size має бути додатним цілим числом")

    # The project .env is authoritative, so a stale shell variable cannot point
    # this destructive/idempotent import at a different cluster by accident.
    load_dotenv(PROJECT_ROOT / ".env", override=True)
    mongo_uri = os.getenv("MONGO_URI", "").strip()
    if not mongo_uri:
        raise RuntimeError(
            "MONGO_URI не задано. Скопіюйте .env.example у .env і вставте Atlas URI."
        )

    records, source_count = prepare_records(args.csv.resolve())
    if not records:
        raise ValueError("Після очищення CSV не залишилося жодного документа")

    skipped_count = source_count - len(records)
    print(
        f"Підготовлено {len(records):,} треків "
        f"(пропущено без artists/track_name: {skipped_count:,})."
    )

    client = MongoClient(
        mongo_uri,
        serverSelectionTimeoutMS=15_000,
        tlsCAFile=certifi.where(),
    )
    try:
        client.admin.command("ping")
        database = client[DB_NAME]

        target_host = urlsplit(mongo_uri).hostname or "невідомий host"
        print(f"Ціль імпорту: {target_host}/{DB_NAME}.tracks_raw")

        # Drop only after local validation, so a bad CSV cannot erase a good import.
        database["tracks_raw"].drop()
        for offset in tqdm(
            range(0, len(records), args.batch_size),
            unit="batch",
            desc="tracks_raw",
        ):
            batch = records[offset : offset + args.batch_size]
            if batch:
                database["tracks_raw"].insert_many(batch, ordered=False)

        loaded_count = database["tracks_raw"].count_documents({})
        if loaded_count != len(records):
            raise RuntimeError(
                f"Контроль кількості не пройдено: очікували {len(records)}, "
                f"отримали {loaded_count}."
            )

        print(f"Завантажено документів: {loaded_count:,}")
        print("Приклад документа tracks_raw:")
        pprint(database["tracks_raw"].find_one())
    finally:
        client.close()


if __name__ == "__main__":
    main()
