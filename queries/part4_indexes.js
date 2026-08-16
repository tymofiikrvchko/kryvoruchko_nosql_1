// Index profiling for Part 4.
// Run and preserve evidence:
// mongosh "$MONGO_URI" --quiet --file queries/part4_indexes.js | tee results/part4_explain.txt

const spotifyDb = db.getSiblingDB("spotify");
const tracks = spotifyDb.tracks;

const QUERY_INDEX_NAME = "idx_genre_popularity_danceability";
const WORK_INDEX_NAME = "idx_work_explicit_instrumentalness_speechiness";

function printHeading(title) {
  print(`\n=== ${title} ===`);
}

function collectPlanFacts(node, facts = { stages: new Set(), indexes: new Set() }) {
  if (node === null || node === undefined) {
    return facts;
  }
  if (Array.isArray(node)) {
    node.forEach((item) => collectPlanFacts(item, facts));
    return facts;
  }
  if (typeof node !== "object") {
    return facts;
  }
  if (typeof node.stage === "string") {
    facts.stages.add(node.stage);
  }
  if (typeof node.indexName === "string") {
    facts.indexes.add(node.indexName);
  }
  Object.values(node).forEach((value) => collectPlanFacts(value, facts));
  return facts;
}

function printExplainEvidence(label, explanation) {
  const facts = collectPlanFacts({
    winningPlan: explanation.queryPlanner.winningPlan,
    executionStages: explanation.executionStats.executionStages,
  });
  printjson({
    label,
    stages: Array.from(facts.stages).sort(),
    indexes: Array.from(facts.indexes).sort(),
    nReturned: explanation.executionStats.nReturned,
    totalDocsExamined: explanation.executionStats.totalDocsExamined,
    totalKeysExamined: explanation.executionStats.totalKeysExamined,
    executionTimeMillis: explanation.executionStats.executionTimeMillis,
    winningPlan: explanation.queryPlanner.winningPlan,
  });
}

function assertWinningPlanUsesIndex(label, explanation, expectedIndexName) {
  const facts = collectPlanFacts({
    winningPlan: explanation.queryPlanner.winningPlan,
    executionStages: explanation.executionStats.executionStages,
  });
  if (!facts.indexes.has(expectedIndexName)) {
    throw new Error(
      `${label}: оптимізатор не використав очікуваний індекс ${expectedIndexName}`
    );
  }
}

function dropIndexIfPresent(indexName) {
  if (tracks.getIndexes().some((index) => index.name === indexName)) {
    tracks.dropIndex(indexName);
  }
}

if (!spotifyDb.getCollectionNames().includes("tracks")) {
  throw new Error("Колекцію spotify.tracks не знайдено. Виконайте частину 1.");
}

// Remove only indexes owned by this script. A clean run should now have only _id_.
dropIndexIfPresent(QUERY_INDEX_NAME);
dropIndexIfPresent(WORK_INDEX_NAME);

printHeading("4.1 Індекси перед baseline");
const baselineIndexes = tracks.getIndexes();
printjson(baselineIndexes);
const unexpectedIndexes = baselineIndexes.filter((index) => index.name !== "_id_");
if (unexpectedIndexes.length > 0) {
  print(
    "УВАГА: залишилися сторонні індекси. Для строгого baseline виконайте тест " +
      "на чистій tracks або поясніть їх вплив у README."
  );
}

const task1Filter = {
  track_genre: "pop",
  "audio_features.danceability": { $gte: 0.7 },
};
const task1Sort = { popularity: -1 };

printHeading("4.1 ДО індексу: точний запит без hint");
const beforeIndex = tracks
  .find(task1Filter)
  .sort(task1Sort)
  .explain("executionStats");
printExplainEvidence("task_1_before", beforeIndex);

// ESR order: equality (genre), sort (popularity), then range (danceability).
tracks.createIndex(
  {
    track_genre: 1,
    popularity: -1,
    "audio_features.danceability": 1,
  },
  { name: QUERY_INDEX_NAME }
);

printHeading("4.1 ПІСЛЯ індексу: рішення оптимізатора без hint");
const afterIndex = tracks
  .find(task1Filter)
  .sort(task1Sort)
  .explain("executionStats");
printExplainEvidence("task_1_after", afterIndex);
assertWinningPlanUsesIndex("task_1_after", afterIndex, QUERY_INDEX_NAME);

const workMusicFilter = {
  explicit: false,
  "audio_features.instrumentalness": { $gt: 0.5 },
  "audio_features.speechiness": { $lt: 0.1 },
};

printHeading("4.2 ДО складеного індексу");
const workMusicBefore = tracks
  .find(workMusicFilter)
  .explain("executionStats");
printExplainEvidence("task_2_before", workMusicBefore);

tracks.createIndex(
  {
    explicit: 1,
    "audio_features.instrumentalness": 1,
    "audio_features.speechiness": 1,
  },
  { name: WORK_INDEX_NAME }
);

printHeading("4.2 ПІСЛЯ складеного індексу");
const workMusicAfter = tracks
  .find(workMusicFilter)
  .explain("executionStats");
printExplainEvidence("task_2_after", workMusicAfter);
assertWinningPlanUsesIndex("task_2_after", workMusicAfter, WORK_INDEX_NAME);

const coveredFilter = {
  track_genre: "pop",
  popularity: { $gte: 70 },
};

printHeading("4.3 Початковий запит без проєкції (не covered)");
const uncoveredExplain = tracks
  .find(coveredFilter)
  .hint(QUERY_INDEX_NAME)
  .explain("executionStats");
printExplainEvidence("task_3_original_uncovered", uncoveredExplain);

printHeading("4.3 Контрольний covered-варіант із вузькою проєкцією");
const coveredExplain = tracks
  .find(coveredFilter, { _id: 0, track_genre: 1, popularity: 1 })
  .hint(QUERY_INDEX_NAME)
  .explain("executionStats");
printExplainEvidence("task_3_projection_covered", coveredExplain);

print("\nСтворені індекси:");
printjson(tracks.getIndexes());
