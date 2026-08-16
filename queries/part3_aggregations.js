// Analytical pipelines for Part 3.
// Run: mongosh "$MONGO_URI" --file queries/part3_aggregations.js

const spotifyDb = db.getSiblingDB("spotify");
const MOOD_THRESHOLD = 0.5; // The assignment omits a boundary; >= 0.5 means "high".

function printHeading(title) {
  print(`\n=== ${title} ===`);
}

function printCursor(cursor) {
  cursor.forEach((document) => printjson(document));
}

function topArtistsPipeline(minimumTrackCount) {
  return [
    { $unwind: "$artists" },
    {
      $group: {
        _id: "$artists",
        track_count: { $sum: 1 },
        avg_popularity: { $avg: "$popularity" },
      },
    },
    { $match: { track_count: { $gte: minimumTrackCount } } },
    { $sort: { avg_popularity: -1, track_count: -1, _id: 1 } },
    { $limit: 10 },
    {
      $project: {
        _id: 0,
        artist: "$_id",
        track_count: 1,
        avg_popularity: { $round: ["$avg_popularity", 1] },
      },
    },
  ];
}

function danceableGenresPipeline(minimumTrackCount) {
  return [
    {
      $group: {
        _id: "$track_genre",
        avg_danceability: { $avg: "$audio_features.danceability" },
        avg_energy: { $avg: "$audio_features.energy" },
        avg_valence: { $avg: "$audio_features.valence" },
        track_count: { $sum: 1 },
      },
    },
    { $match: { track_count: { $gte: minimumTrackCount } } },
    { $sort: { avg_danceability: -1, _id: 1 } },
    {
      $project: {
        _id: 0,
        genre: "$_id",
        avg_danceability: { $round: ["$avg_danceability", 3] },
        avg_energy: { $round: ["$avg_energy", 3] },
        avg_valence: { $round: ["$avg_valence", 3] },
        track_count: 1,
      },
    },
  ];
}

if (!spotifyDb.getCollectionNames().includes("tracks")) {
  throw new Error("Колекцію spotify.tracks не знайдено. Виконайте частину 1.");
}

printHeading("3.1 Топ-10 виконавців (щонайменше 5 треків)");
printCursor(
  spotifyDb.tracks.aggregate(topArtistsPipeline(5), { allowDiskUse: true })
);

printHeading("3.2 Розподіл треків за настроєм");
printCursor(
  spotifyDb.tracks.aggregate(
    [
      {
        $set: {
          mood: {
            $switch: {
              branches: [
                {
                  case: {
                    $and: [
                      { $gte: ["$audio_features.valence", MOOD_THRESHOLD] },
                      { $gte: ["$audio_features.energy", MOOD_THRESHOLD] },
                    ],
                  },
                  then: "happy",
                },
                {
                  case: {
                    $and: [
                      { $lt: ["$audio_features.valence", MOOD_THRESHOLD] },
                      { $gte: ["$audio_features.energy", MOOD_THRESHOLD] },
                    ],
                  },
                  then: "angry",
                },
                {
                  case: {
                    $and: [
                      { $gte: ["$audio_features.valence", MOOD_THRESHOLD] },
                      { $lt: ["$audio_features.energy", MOOD_THRESHOLD] },
                    ],
                  },
                  then: "calm",
                },
              ],
              default: "sad",
            },
          },
        },
      },
      { $group: { _id: "$mood", track_count: { $sum: 1 } } },
      { $project: { _id: 0, mood: "$_id", track_count: 1 } },
      { $sort: { track_count: -1, mood: 1 } },
    ],
    { allowDiskUse: true }
  )
);

printHeading("3.3 Повний рейтинг жанрів із >= 100 треками");
const genreRanking100 = spotifyDb.tracks
  .aggregate(danceableGenresPipeline(100), { allowDiskUse: true })
  .toArray();
genreRanking100.forEach((document) => printjson(document));

printHeading("3.3 Найбільш танцювальний жанр (перший у рейтингу)");
printjson(genreRanking100[0]);

// These two controlled experiments provide factual evidence for the README answers.
printHeading("Експеримент 3.1: топ-10 із порогом >= 1 трек");
printCursor(
  spotifyDb.tracks.aggregate(topArtistsPipeline(1), { allowDiskUse: true })
);

printHeading("Експеримент 3.1: топ-10 із порогом > 50 треків");
printCursor(
  spotifyDb.tracks.aggregate(topArtistsPipeline(51), { allowDiskUse: true })
);

printHeading("Експеримент 3.3: жанри з >= 50 треками");
const genreRanking50 = spotifyDb.tracks
  .aggregate(danceableGenresPipeline(50), { allowDiskUse: true })
  .toArray();
genreRanking50.forEach((document) => printjson(document));

printHeading("Експеримент 3.3: переможець із порогом >= 50");
printjson(genreRanking50[0]);
