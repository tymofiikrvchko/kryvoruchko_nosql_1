# Аналітична платформа Spotify на MongoDB

Навчальний ETL та аналітичний проєкт для Spotify Tracks Dataset: завантаження
CSV до MongoDB Atlas, перехід від плоскої таблиці до документоорієнтованої
схеми, запити до масивів і вкладених полів, агрегації та перевірка індексів
через `explain("executionStats")`.

Назва репозиторію та архіву для здачі: **`kryvoruchko_nosql_1`**.

## Статус відтворення

- [x] Реалізовано завантаження, валідацію типів і пакетну вставку.
- [x] Реалізовано трансформацію `tracks_raw` → `tracks` через Aggregation Pipeline.
- [x] Реалізовано всі запити частин 2–4, включно з `$lookup`, `$unwind` та `explain()`.
- [x] Python-завантажувач перевірено на CSV; JS-файли пройшли grammar check.
- [x] MQL-файли виконано через `mongosh` на власному Atlas.
- [x] Додано фактичні результати частини 3 та `explain()` до `results/`.
- [x] Термінальний evidence збережено без URI та пароля.

Фактичний запуск виконано 15 серпня 2026 року на MongoDB Atlas 8.0.29. Повний
термінальний evidence доступний у
[`results/part4_explain.txt`](results/part4_explain.txt), тому числові висновки
нижче можна відтворити й перевірити.

## Структура

```text
.
├── .env                         # локальний Atlas URI; ігнорується Git
├── .env.example
├── .gitignore
├── requirements.txt
├── scripts/
│   ├── 01_load_data.py          # CSV → spotify.tracks_raw
│   └── 02_transform.js          # tracks_raw → tracks
├── queries/
│   ├── part2_queries.js
│   ├── part3_aggregations.js
│   └── part4_indexes.js
├── results/                     # текстові результати запусків
├── screenshots/                 # скріншоти для звіту
└── README.md
```

## Прийняті рішення для неоднозначних умов

1. У класифікації настрою `high` означає значення **`>= 0.5`**, а `low` —
   `< 0.5`. Саме число в умові не задане, тому воно винесене в константу
   `MOOD_THRESHOLD`.
2. У частині 2.2 «топ-20» означає сортування за `avg_popularity` від більшого
   до меншого. Додаткові критерії роблять результат детермінованим.
3. `track_count` — кількість документів, а не унікальних `track_id`. Це
   відповідає прямому пайплайну завдання. Канонічний CSV має повтори треків у
   різних рядках: після фільтрації це 113 999 документів, але 89 740 унікальних
   `track_id`. Прихована дедуплікація змінила б усі результати.
4. У звіті про темп повертаються всі жанри; для жанру без значень вище порогу
   `outlier_tracks` буде порожнім масивом.
5. У частині 3.3 друкується повний відсортований рейтинг жанрів, а перший
   документ окремо показаний як найбільш танцювальний. Так видно і переможця,
   і вплив порога 100 → 50 на всю множину кандидатів.

## Запуск з нуля

### 1. Передумови

- Python 3.11 (саме ця версія перевірена; новіші можуть потребувати інших pins);
- `mongosh`;
- обліковий запис MongoDB Atlas;
- завантажений `dataset.csv` з курсового Spotify Tracks Dataset.

Для завдання достатньо Atlas M0: під час створення обрати AWS і найближчий
регіон. У Atlas треба створити database user, додати власну IP-адресу в Network
Access і скопіювати Driver URI. Пароль зі
спецсимволами потрібно URL-encode. Доступ `0.0.0.0/0` для постійної роботи не
рекомендований.

### 2. Python-оточення

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
```

### 3. Датасет

Покласти CSV у корінь репозиторію під назвою `dataset.csv`. Файл і ZIP-архіви
вже додані до `.gitignore`, тому дані не потраплять до Git.

Контрольний SHA-256 використаної версії:
`b202fa49909b2d5cef71a04b1d21243cfeb36414535f2ca9272aa646721177bd`.
Перевірити його можна командою `shasum -a 256 dataset.csv`. Якщо хеш інший,
фактичні числа в аналітиці можуть відрізнятися.

Якщо налаштований Kaggle API, для оригінального набору можна використати:

```bash
kaggle datasets download -d maharshipandya/-spotify-tracks-dataset --unzip
```

Якщо файл має інше ім'я або розташування, завантажувач приймає `--csv`.

### 4. Atlas URI

Заповнити локальний `.env`:

```dotenv
MONGO_URI="mongodb+srv://USER:URL_ENCODED_PASSWORD@CLUSTER.mongodb.net/?retryWrites=true&w=majority"
```

`.env` ігнорується Git. Перевірка перед комітом:

```bash
git check-ignore -v .env
git status --short --ignored .env
```

Обидві команди мають підтвердити, що `.env` ігнорується. Перед push також
варто вручну переглянути staged diff і переконатися, що справжнього URI немає.

### 5. Послідовність виконання

```bash
python scripts/01_load_data.py

export MONGO_URI="$(python -c 'from dotenv import dotenv_values; print(dotenv_values(".env")["MONGO_URI"])')"

mongosh "$MONGO_URI" --file scripts/02_transform.js
mongosh "$MONGO_URI" --file queries/part2_queries.js
mongosh "$MONGO_URI" --quiet --file queries/part3_aggregations.js \
  | tee results/part3_output.txt
mongosh "$MONGO_URI" --quiet --file queries/part4_indexes.js \
  | tee results/part4_explain.txt
```

Скрипти 1 і 2 ідемпотентні: повторний запуск перестворює `tracks_raw` і
`tracks`. Завантажувач бере URI саме з проєктного `.env` і перед видаленням
друкує лише безпечну ціль `host/spotify.tracks_raw`, без логіна чи пароля.
Скрипт індексів видаляє лише два власні named indexes, показує список індексів
baseline і запускає початковий запит без `hint`. На чистій `tracks` перед
тестом має залишитися лише `_id_`.

## Частина 1 — завантаження і схема

`01_load_data.py` перевіряє наявність колонок до зміни бази, коректно
перетворює `true/false/1/0` у Boolean, приводить числа до потрібних типів,
відкидає рядки без `artists` або `track_name`, а потім вставляє батчами по
1 000 документів. Для канонічного CSV контрольна кількість після фільтрації —
**113 999**.

`02_transform.js` виконує `$project` → `$set` → `$unset` → `$out` і перевіряє,
що кількість документів у `tracks_raw` та `tracks` однакова.

### Підсумкова схема `tracks`

```javascript
{
  _id: ObjectId,
  track_id: String,
  track_name: String,
  album_name: String,
  explicit: Boolean,
  popularity: NumberInt,
  duration_ms: NumberInt,
  duration_sec: NumberDouble,
  track_genre: String,
  artists: [String],
  popularity_tier: "low" | "medium" | "high",
  audio_features: {
    danceability: NumberDouble,
    energy: NumberDouble,
    loudness: NumberDouble,
    speechiness: NumberDouble,
    acousticness: NumberDouble,
    instrumentalness: NumberDouble,
    liveness: NumberDouble,
    valence: NumberDouble,
    tempo: NumberDouble,
    key: NumberInt,
    mode: NumberInt,
    time_signature: NumberInt
  }
}
```

Приклад структури (значення наведено для ілюстрації формату):

```json
{
  "track_id": "5SuOikwiRyPMVoIQDJUgSV",
  "track_name": "Comedy",
  "album_name": "Comedy",
  "explicit": false,
  "popularity": 73,
  "duration_ms": 230666,
  "duration_sec": 230.7,
  "track_genre": "acoustic",
  "artists": ["Gen Hoshino"],
  "popularity_tier": "high",
  "audio_features": {
    "danceability": 0.676,
    "energy": 0.461,
    "loudness": -6.746,
    "speechiness": 0.143,
    "acousticness": 0.0322,
    "instrumentalness": 0.00000101,
    "liveness": 0.358,
    "valence": 0.715,
    "tempo": 87.917,
    "key": 1,
    "mode": 0,
    "time_signature": 4
  }
}
```

### 1.1 Чому `audio_features` — вкладений об'єкт?

Ці дванадцять полів описують одну логічну сутність — аудіопрофіль треку.
Вкладення прибирає змішування технічних ознак із метаданими, робить схему
читабельнішою та дозволяє проєктувати весь блок як `audio_features: 1`. Воно
вигідне, коли поля мають спільний життєвий цикл і читаються або оновлюються
разом. Запити залишаються прямими: наприклад,
`{"audio_features.energy": {$gt: 0.7}}`.

Проблеми виникають, якщо підоб'єкт неконтрольовано росте, різні його частини
мають незалежні права доступу чи життєві цикли, або запити майже завжди читають
лише окремі поля. Індекси все одно будуються за повним dot-path, а часте
оновлення великих вкладених структур збільшує обсяг запису. Для цього набору
об'єкт малий, стабільний і семантично цілісний, тому вкладення виправдане.

### 1.2 Чому `artists` — масив?

Один трек може мати кількох виконавців, отже рядок із `;` кодує множину в
невідповідному типі. Масив зберігає кожного артиста окремим значенням. Простий
запит `{"artists": "Artist name"}` знаходить як сольні, так і спільні треки;
також стають доступними `$all`, `$size`, array projections і `$unwind` для
групування. Пошук у рядку вимагав би regex, міг би дати часткові збіги та не
використовував би семантику multikey index.

### 1.3 `$out` і `$merge`

Обидва оператори ставляться наприкінці aggregation pipeline й записують його
результат у колекцію. `$out` формує повний новий результат і замінює цільову
колекцію після успішного завершення. Це саме поведінка повного rebuild, яка
потрібна для `tracks_raw` → `tracks`.

`$merge` зіставляє документи за ключем і окремо визначає поведінку для збігу та
відсутності збігу (`merge`, `replace`, `keepExisting`, `insert`, `fail` тощо).
Його варто брати для інкрементального ETL, upsert або оновлення частини
матеріалізованого представлення. `$out` простіший для повного snapshot, а
`$merge` — для контрольованого дозапису без видалення документів, яких не було
в поточному запуску.

## Частина 2 — запити

Код усіх чотирьох завдань міститься в `queries/part2_queries.js`.

Фактичні результати запуску на Atlas для канонічного `dataset.csv`:

| Перевірка | Фактичне значення |
|---|---:|
| Треки для вечірки | 7 311 документів |
| Артисти, які пройшли умови частини 2.2 | 334 артисти |
| Жанри з хоча б одним tempo-outlier | 112 із 114 |
| Рядки жанрового звіту | 114 |
| Усі tempo-outlier документи | 3 506 |
| Треки для фонової роботи | 9 324 документи |

Перші результати частини 2.2 за прийнятим сортуванням:

| artist | track_count | min_popularity | avg_popularity |
|---|---:|---:|---:|
| Harry Styles | 3 | 89 | 92.0 |
| Luar La L | 4 | 90 | 90.5 |
| Olivia Rodrigo | 5 | 86 | 87.4 |
| BYOR | 4 | 87 | 87.0 |
| IVE | 3 | 79 | 84.0 |

Для `acoustic` фактичні значення частини 2.3: `avg_tempo = 119.0`,
`outlier_threshold = 178.5`; порівняння виконується з неокругленим порогом, а
округлення застосовується лише до виводу. Жанри `drum-and-bass` і `happy` не
мають outlier за строгою умовою `tempo > mean + 2σ`, тому їхні масиви порожні.

### 2.1 Для чого `$unwind`?

`$unwind` перетворює один документ із масивом на потік документів — по одному
на кожен елемент. Для `artists: ["A", "B"]` після `$unwind` з'являються два
логічні рядки, тому наступний `$group` за `"$artists"` коректно зарахує трек
обом виконавцям. Треба пам'ятати, що це збільшує кількість проміжних документів;
параметри `preserveNullAndEmptyArrays` та `includeArrayIndex` дають контроль над
порожніми масивами й позицією елемента.

### 2.2 `$stdDevPop` проти `$stdDevSamp`

`$stdDevPop` ділить суму квадратів відхилень на `N` і трактує всі документи
групи як повну генеральну сукупність. `$stdDevSamp` використовує `N - 1` — це
поправка Бесселя для оцінювання невідомого відхилення більшої популяції за
вибіркою. Тут у базі є весь аналізований набір треків кожного жанру, а умова
прямо вимагає population standard deviation, тому використано `$stdDevPop`.

## Частина 3 — Aggregation Pipeline

### 3.1 Топ-10 артистів

Пайплайн розгортає `artists`, рахує кількість документів та середню
популярність, відсікає значення нижче порогу, сортує за неокругленим середнім і
лише у фінальній проєкції округлює результат.

Контрольний топ-10 для порогу `>= 5`:

| artist | track_count | avg_popularity |
|---|---:|---:|
| Olivia Rodrigo | 5 | 87.4 |
| Måneskin | 12 | 83.7 |
| Lil Nas X | 11 | 83.5 |
| One Direction | 5 | 83.0 |
| TV Girl | 5 | 82.0 |
| Bomba Estéreo | 6 | 81.5 |
| Mora | 7 | 79.7 |
| Beach Bunny | 7 | 79.4 |
| Mitski | 9 | 78.9 |
| Jhay Cortez | 7 | 78.7 |

Якщо знизити поріг до одного треку, до топу потрапляють артисти з єдиним
надзвичайно популярним записом: наприклад, Bizarrap і Quevedo мають середнє
99.0. Таке середнє має високу дисперсію й погано представляє каталог артиста.
Поріг `>= 5` — компроміс між якістю та охопленням.

Якщо вимагати **понад 50** документів (`$gte: 51`), множина кандидатів різко
звужується до виконавців із великим каталогом. У фактичному результаті першим
стає The Neighbourhood: 60 документів і середнє 75.6. Оцінка стає стабільнішою,
але виникає selection bias на користь продуктивних артистів; нові виконавці
взагалі не можуть потрапити до рейтингу.

### 3.2 Розподіл за настроєм

За правилом `high >= 0.5`, `low < 0.5` фактичний розподіл такий:

| mood | track_count |
|---|---:|
| happy | 43 404 |
| angry | 38 761 |
| sad | 23 086 |
| calm | 8 748 |
| **Разом** | **113 999** |

Сума категорій дорівнює кількості `tracks`, що є корисною перевіркою: жоден
документ не загубився та не був зарахований двічі.

### 3.3 Найбільш танцювальний жанр

Після групування беруться лише статистично достатні жанри, повний результат
сортується за `avg_danceability`, а перший документ додатково друкується як
переможець.

| minimum tracks | genre | avg_danceability | avg_energy | avg_valence | track_count |
|---:|---|---:|---:|---:|---:|
| 100 | kids | 0.779 | 0.613 | 0.681 | 1 000 |
| 50 | kids | 0.779 | 0.613 | 0.681 | 1 000 |

Зниження порогу зі 100 до 50 не змінило результат на цьому датасеті: після
фільтрації всі 114 жанрів усе одно мають щонайменше 999 документів, тому
множина кандидатів однакова. Загалом результат міг би змінитися лише тоді,
коли жанр із 50–99 треками мав би найбільше `avg_danceability`; статистично це
було б менш надійне порівняння.

## Частина 4 — індекси та `explain()`

### 4.1 Запит genre + danceability + popularity sort

Створений індекс:

```javascript
{
  track_genre: 1,
  popularity: -1,
  "audio_features.danceability": 1
}
```

Порядок відповідає ESR: спочатку точна рівність `track_genre`, далі поле
сортування `popularity`, потім range `danceability`. Це дозволяє пройти
потрібний сегмент індексу вже в порядку popularity й уникнути blocking `SORT`.
Компроміс полягає в тому, що діапазон danceability, розміщений після sort key,
може звужувати скан слабше, ніж ERS-варіант. Вибір оцінюється не лише часом, а
насамперед кількістю переглянутих ключів і документів.

Фактичні значення з `results/part4_explain.txt`:

| Поле | До індексу | Після індексу |
|---|---|---|
| `stages` | `COLLSCAN`, `SORT` | `FETCH`, `IXSCAN` |
| `indexes` | `[]` | `idx_genre_popularity_danceability` |
| `nReturned` | 354 | 354 |
| `totalDocsExamined` | 113 999 | 354 |
| `totalKeysExamined` | 0 | 412 |
| `executionTimeMillis` | 86 | 2 |

До індексу, коли список містить лише `_id_`, очікується `COLLSCAN`: MongoDB
читає колекцію та окремо сортує відібрані документи. Після створення індексу
використання підтверджують
`IXSCAN`, поле `indexName`, ненульове `totalKeysExamined` та істотно менше
`totalDocsExamined`. Відсутність `SORT` у winning plan показує, що порядок
взятий з індексу. `nReturned` до і після має бути однаковим — індекс змінює
спосіб виконання, не семантику.

`executionTimeMillis` на M0 може коливатися через кеш і спільні ресурси, тому
структурні метрики `docs/keys examined` надійніші за один вимір часу.

У цьому запуску індекс прибрав окремий `SORT`, скоротив читання документів у
322 рази (`113 999 → 354`) і час у 43 рази (`86 → 2` мс). Те, що ключів
переглянуто 412 для 354 результатів, показує ціну range-предиката після sort
key. [Повний план до/після](results/part4_explain.txt).

### 4.2 Індекс для музики під час роботи

Створений індекс:

```javascript
{
  explicit: 1,
  "audio_features.instrumentalness": 1,
  "audio_features.speechiness": 1
}
```

Equality-поле `explicit` стоїть першим. Із двох range-полів першим обрано
`instrumentalness`, бо умова `> 0.5` зазвичай селективніша для музичного
набору; фактичний ефект перевіряється `explain`. `loudness` свідомо не входить
до індексу, бо завдання вимагає індекс саме для трьох названих полів.

| Поле | До індексу | Після індексу |
|---|---|---|
| `stages` | `COLLSCAN` | `FETCH`, `IXSCAN` |
| `indexes` | `[]` | `idx_work_explicit_instrumentalness_speechiness` |
| `nReturned` | 16 141 | 16 141 |
| `totalDocsExamined` | 113 999 | 16 141 |
| `totalKeysExamined` | 0 | 16 602 |
| `executionTimeMillis` | 132 | 41 |

Індекс скоротив читання документів приблизно у 7 разів і час у 3,2 раза.
Ефект слабший, ніж у 4.1, бо запит повертає 16 141 документ — умови менш
селективні. Це практично підтверджує, що сам факт `IXSCAN` не гарантує однаковий
виграш для різних розподілів даних. [Повний план](results/part4_explain.txt).

### 4.3 Чи є початковий запит covered query?

Ні. Фільтр використовує `track_genre` і `popularity`, і обидва поля є в
індексі з частини 4.1. Але у початкового `find()` немає проєкції, тому клієнт
просить увесь документ, включно з `_id`, `artists`, `audio_features` та іншими
полями, яких індекс не містить. MongoDB мусить виконати `FETCH`; отже
`totalDocsExamined > 0`, і запит не є покривним.

Контрольний покривний варіант:

```javascript
db.tracks.find(
  {
    track_genre: "pop",
    popularity: { $gte: 70 }
  },
  {
    _id: 0,
    track_genre: 1,
    popularity: 1
  }
);
```

Тут усі поля фільтра й результату містяться в одному індексі, а `_id` явно
виключено. Ознаки покриття в `explain()` — `IXSCAN`/`PROJECTION_COVERED`,
відсутність `FETCH` та `totalDocsExamined: 0`. Скрипт частини 4 друкує обидва
плани поруч. Фактично початковий запит мав `FETCH`, 317 переглянутих документів
і 317 ключів; covered-варіант мав `PROJECTION_COVERED`, 0 переглянутих
документів і 317 ключів.

## Висновки

Документна схема виявилась природною для цього набору: масив `artists`
прибирає крихкий парсинг рядків, а вкладений `audio_features` відокремлює
аналітичні ознаки від метаданих. Головний практичний висновок щодо індексів:
«індекс використано» не означає автоматично «запит оптимальний». Треба разом
дивитися на форму winning plan, blocking sort, `totalDocsExamined`,
`totalKeysExamined` і стабільність результату. Так само пороги мінімальної
кількості треків — не технічна дрібниця, а захист рейтингу від малих і
нестабільних вибірок.

## Використані джерела

- [Spotify Tracks Dataset на Kaggle](https://www.kaggle.com/datasets/maharshipandya/-spotify-tracks-dataset)
- [MongoDB: `$out`](https://www.mongodb.com/docs/manual/reference/operator/aggregation/out/)
  і [MongoDB: `$merge`](https://www.mongodb.com/docs/manual/reference/operator/aggregation/merge/)
- [MongoDB: Equality–Sort–Range guideline](https://www.mongodb.com/docs/manual/tutorial/equality-sort-range-guideline/)
- [MongoDB: query optimization і covered queries](https://www.mongodb.com/docs/manual/core/query-optimization/)
- [MongoDB: поля результату `explain()`](https://www.mongodb.com/docs/manual/reference/explain-results/)

## Перед здачею

1. Завантажити код до репозиторію `kryvoruchko_nosql_1`.
2. У полі LMS вказати, чи приймається перша прохідна оцінка, чи робота буде
   доопрацьовуватися заради вищого бала.
3. За бажанням доповнити висновки власними спостереженнями — це
   важлива частина вимог курсу.

Безпечний ZIP треба створювати з committed-файлів, а не архівувати всю робочу
папку: інакше туди можуть потрапити `.env`, `.venv` і `dataset.csv`.

```bash
git add .
git commit -m "Complete MongoDB Spotify analytics assignment"
git archive --format=zip --output ../kryvoruchko_nosql_1.zip HEAD
```
