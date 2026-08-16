// Queries for Part 2.
// Run: mongosh "$MONGO_URI" --file queries/part2_queries.js

const spotifyDb = db.getSiblingDB("spotify");

function printHeading(title) {
  print(`\n=== ${title} ===`);
}

function printCursor(cursor) {
  cursor.forEach((document) => printjson(document));
}

if (!spotifyDb.getCollectionNames().includes("tracks")) {
  throw new Error("Колекцію spotify.tracks не знайдено. Виконайте частину 1.");
}

printHeading("2.1 Треки для вечірки");
printCursor(
  spotifyDb.tracks
    .find(
      {
        "audio_features.danceability": { $gt: 0.7 },
        "audio_features.energy": { $gt: 0.7 },
        duration_ms: { $gte: 180000, $lte: 300000 },
      },
      {
        _id: 0,
        track_name: 1,
        artists: 1,
        duration_ms: 1,
        popularity: 1,
        "audio_features.danceability": 1,
        "audio_features.energy": 1,
      }
    )
    .sort({ popularity: -1, track_name: 1 })
);

printHeading("2.2 Топ-20 артистів, у яких усі треки популярні");
printCursor(
  spotifyDb.tracks.aggregate(
    [
      { $unwind: "$artists" },
      {
        $group: {
          _id: "$artists",
          track_count: { $sum: 1 },
          min_popularity: { $min: "$popularity" },
          avg_popularity: { $avg: "$popularity" },
        },
      },
      { $match: { track_count: { $gte: 3 }, min_popularity: { $gte: 60 } } },
      // "Top" is defined explicitly as highest average popularity.
      { $sort: { avg_popularity: -1, min_popularity: -1, track_count: -1, _id: 1 } },
      { $limit: 20 },
      {
        $project: {
          _id: 0,
          artist: "$_id",
          track_count: 1,
          min_popularity: 1,
          avg_popularity: { $round: ["$avg_popularity", 1] },
        },
      },
    ],
    { allowDiskUse: true }
  )
);

printHeading("2.3 Нетипово швидкі треки у своєму жанрі");
printCursor(
  spotifyDb.tracks.aggregate(
    [
      {
        $group: {
          _id: "$track_genre",
          avg_tempo: { $avg: "$audio_features.tempo" },
          tempo_stddev: { $stdDevPop: "$audio_features.tempo" },
        },
      },
      {
        $set: {
          outlier_threshold: {
            $add: ["$avg_tempo", { $multiply: [2, "$tempo_stddev"] }],
          },
        },
      },
      {
        // A self-$lookup joins each genre statistic to tracks above its own threshold.
        $lookup: {
          from: "tracks",
          let: { genre: "$_id", threshold: "$outlier_threshold" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ["$track_genre", "$$genre"] },
                    { $gt: ["$audio_features.tempo", "$$threshold"] },
                  ],
                },
              },
            },
            {
              $project: {
                _id: 1,
                track_name: 1,
                popularity: 1,
                artists: 1,
                "audio_features.tempo": 1,
              },
            },
            { $sort: { "audio_features.tempo": -1, track_name: 1 } },
          ],
          as: "outlier_tracks",
        },
      },
      {
        $project: {
          _id: 0,
          avg_tempo: { $round: ["$avg_tempo", 1] },
          genre: "$_id",
          outlier_threshold: { $round: ["$outlier_threshold", 1] },
          outlier_tracks: 1,
        },
      },
      { $sort: { genre: 1 } },
    ],
    { allowDiskUse: true }
  )
);

printHeading("2.4 Треки для фонової роботи");
printCursor(
  spotifyDb.tracks
    .find(
      {
        "audio_features.loudness": { $lt: -10 },
        "audio_features.speechiness": { $lt: 0.1 },
        "audio_features.instrumentalness": { $gt: 0.5 },
        explicit: false,
      },
      {
        _id: 0,
        track_name: 1,
        artists: 1,
        explicit: 1,
        "audio_features.loudness": 1,
        "audio_features.speechiness": 1,
        "audio_features.instrumentalness": 1,
      }
    )
    .sort({ "audio_features.instrumentalness": -1, track_name: 1 })
);
