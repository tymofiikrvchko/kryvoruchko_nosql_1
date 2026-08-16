// Transform spotify.tracks_raw into the document-oriented spotify.tracks schema.
// Run: mongosh "$MONGO_URI" --file scripts/02_transform.js

const spotifyDb = db.getSiblingDB("spotify");

if (!spotifyDb.getCollectionNames().includes("tracks_raw")) {
  throw new Error(
    "Колекцію spotify.tracks_raw не знайдено. Спочатку запустіть scripts/01_load_data.py."
  );
}

const rawCount = spotifyDb.tracks_raw.countDocuments({});
if (rawCount === 0) {
  throw new Error("Колекція spotify.tracks_raw порожня.");
}

// The script is idempotent: each run recreates tracks from the current raw data.
spotifyDb.tracks.drop();

spotifyDb.tracks_raw
  .aggregate(
    [
      {
        $project: {
          track_id: 1,
          track_name: 1,
          album_name: 1,
          explicit: 1,
          popularity: 1,
          duration_ms: 1,
          track_genre: 1,
          artists_raw: "$artists",
          danceability: 1,
          energy: 1,
          loudness: 1,
          speechiness: 1,
          acousticness: 1,
          instrumentalness: 1,
          liveness: 1,
          valence: 1,
          tempo: 1,
          key: 1,
          mode: 1,
          time_signature: 1,
        },
      },
      {
        $set: {
          artists: {
            $filter: {
              input: {
                $map: {
                  input: { $split: [{ $ifNull: ["$artists_raw", ""] }, ";"] },
                  as: "artist",
                  in: { $trim: { input: "$$artist" } },
                },
              },
              as: "artist",
              cond: { $ne: ["$$artist", ""] },
            },
          },
          audio_features: {
            danceability: "$danceability",
            energy: "$energy",
            loudness: "$loudness",
            speechiness: "$speechiness",
            acousticness: "$acousticness",
            instrumentalness: "$instrumentalness",
            liveness: "$liveness",
            valence: "$valence",
            tempo: "$tempo",
            key: "$key",
            mode: "$mode",
            time_signature: "$time_signature",
          },
          duration_sec: { $round: [{ $divide: ["$duration_ms", 1000] }, 1] },
          popularity_tier: {
            $switch: {
              branches: [
                { case: { $gte: ["$popularity", 70] }, then: "high" },
                { case: { $gte: ["$popularity", 40] }, then: "medium" },
              ],
              default: "low",
            },
          },
        },
      },
      {
        $unset: [
          "artists_raw",
          "danceability",
          "energy",
          "loudness",
          "speechiness",
          "acousticness",
          "instrumentalness",
          "liveness",
          "valence",
          "tempo",
          "key",
          "mode",
          "time_signature",
        ],
      },
      { $out: "tracks" },
    ],
    { allowDiskUse: true }
  )
  .toArray();

const transformedCount = spotifyDb.tracks.countDocuments({});
if (transformedCount !== rawCount) {
  throw new Error(
    `Контроль кількості не пройдено: tracks_raw=${rawCount}, tracks=${transformedCount}`
  );
}

print(`Трансформовано документів: ${transformedCount}`);
print("Приклад документа tracks:");
printjson(spotifyDb.tracks.findOne());
