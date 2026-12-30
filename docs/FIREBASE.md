# Firebase: аккаунты, оплата, прогресс

Проект `champions-journey`. Аккаунт владельца — `phoenix.pvl@gmail.com`.

До этого прогресс лежал в localStorage (`src/curriculum/progress.ts`), аккаунтов
не было вовсе. Firebase появляется ради трёх вещей, и только ради них:

1. **Родитель платит за место, а не за устройство.** Ребёнок открывает урок
   на планшете дома и на ноутбуке в классе — прогресс один.
2. **Мы должны уметь сказать «оплачено».** Флаг ставит человек из админки,
   код его только читает.
3. **Уроки должны приезжать без переcборки приложения.** Картинки сборки и
   модели LDraw переезжают в Storage.

## Кто в базе

Пользователь Firebase Auth — это **всегда родитель**. У ребёнка своего входа нет
и в этом семестре не будет: ему семь лет, он не помнит пароль и не читает почту.
Ребёнок — это профиль внутри родителя, как в Netflix.

## Схема Firestore

```
users/{uid}                                   ← родитель, uid из Firebase Auth
  email          string | null                  Apple умеет прятать почту
  displayName    string | null
  photoURL       string | null
  providers      string[]                       ['apple'] | ['google'] | оба
  locale         'ru' | 'kk' | 'en'
  role           'parent' | 'admin'
  approved       boolean   = false            ← ТОЛЬКО АДМИН. оплачено?
  childrenCount  number    = 1                ← ТОЛЬКО АДМИН. куплено мест
  childrenUsed   number    = 0                  занято мест
  assist         boolean   = false              согласие на Бипа-помощника: данные
                                                ребёнка уезжают в модель в США
  createdAt      timestamp
  updatedAt      timestamp
  lastSeenAt     timestamp

users/{uid}/asks/{askId}                      ← вопрос Бипу (docs/ASSIST-MODULE.md)
  childId        string | null
  moduleId       'blocks' | 'game'
  moduleVersion  number                         версия словаря действий
  lessonId       string | null
  mode           'hint' | 'explain' | 'fix'     ступень лестницы, выбирает клиент
  prompt         string                         ≤ 1000, что сказал ребёнок
  snapshot       map                            что на экране, форму знает модуль
  history        [{ prompt, say }]              последние обмены
  status         'queued' | 'thinking' | 'done' | 'failed'
  say            string | null                ← ТОЛЬКО ВОРКЕР. фраза ребёнку
  focus          string | null                ← ТОЛЬКО ВОРКЕР. что подсветить
  calls          [{ tool, args }] | null      ← ТОЛЬКО ВОРКЕР. проверенные вызовы
  error, canRetry, grown                        как у turns
  usage          { model, input, output, cacheRead, cacheWrite }
  modelMs        number                         замер задержки
  at, startedAt, doneAt   timestamp
  expiresAt      timestamp                      +30 дней; стирает TTL-политика

users/{uid}/children/{childId}                ← профиль ребёнка
  name           string                         «Алиса», пишет родитель
  birthYear      number | null                  только год: возраст нужен для
                                                подбора темпа, дата рождения — нет
  champion       string    = 'bolt'             id из curriculum/avatars.ts
  championChosen boolean   = false
  archived       boolean   = false              освобождает место, прогресс цел
  createdAt      timestamp
  updatedAt      timestamp

users/{uid}/children/{childId}/progress/{semesterId}   ← 's1'
  lessons  map {
    'mine-railway': { watch: true, build: true, code: false, step: 7 }
  }
  updatedAt      timestamp

users/{uid}/children/{childId}/stats/{semesterId}     ← сколько занимался
  days     map { '2026-09-02': 1840 }        секунды активного времени за день
  lessons  map { 'mine-railway': { build: 3650 } }   секунды по частям урока
  total    number                            секунды за весь семестр
  updatedAt      timestamp

users/{uid}/children/{childId}/creations/{creationId}   ← что слепил в мастерской
  title    string                              «Мой герой»
  source   'text' | 'photo' | 'voice' | 'gallery'
  prompt   string                              что попросил ребёнок
  edit     map { height, turn, base }          размер в мм, поворот, подставка
  thumb    string | null                       ссылка на картинку в Storage
  at       number                              когда слеплено, мс
  updatedAt timestamp

users/{uid}/quota/{YYYY-MM-DD}                ← счётчики генераций за день
  count      number                             модели. ТОЛЬКО ФУНКЦИЯ, клиенту read-only
  games      number                             игры. ТОЛЬКО ФУНКЦИЯ, клиенту read-only
  updatedAt  timestamp

users/{uid}/tokens/{token}                    ← куда слать пуш
  platform 'ios' | 'web'
  updatedAt      timestamp

users/{uid}/events/{eventId}                  ← лента для родителя
  childId  string                              чей это результат
  kind     'stage' | 'lesson' | 'grew' | 'streak' | 'semester'
  lessonId string | null
  stage    'watch' | 'build' | 'code' | null
  n        number | null                       ступень героя или дней подряд
  at       timestamp
  read     boolean  = false

films/{lessonId}                              ← ролик урока: где лежит и сколько идёт
  lesson         string                         id урока
  ru | en        map { path, poster, seconds }  пути в Storage (`films/...`), длина в секундах
  updatedAt      timestamp
                                                Единственный источник правды о роликах:
                                                сайт и приложение читают его при открытии
                                                слайда (`src/backend/films.ts`, на iOS —
                                                `FilmBridge.swift`), ссылку на файл выдаёт
                                                Storage по правилам. Заменить ролик =
                                                `scripts/lesson-films/film/publish.mjs <урок>`,
                                                без пересборки. Пишет только админ.

games/{gameId}                                ← игра, сделанная словами (docs/GAME-MODULE.md)
  ownerUid       string                         родитель; коллекция верхнего
                                                уровня — ради каталога и ремиксов
  childId        string | null                  чей профиль
  title          string                         придумывает дизайнер, ребёнок правит
  prompt         string                         первая просьба
  source         'text' | 'voice' | 'idea' | 'remix'
  status         'queued' | 'working' | 'ready' | 'failed'   ← ТОЛЬКО ВОРКЕР,
                                                кроме копии из каталога: она
                                                рождается сразу ready
  files          map { '/App.js': '...' }      текущая играбельная версия
  design         map | null                     замысел дизайнера, ТОЛЬКО ВОРКЕР
    .multiplayer map { shape, players, why, roles }   как играть вдвоём
  version        number                         растёт на каждую запись воркера
  visibility     'private' | 'link' | 'public'  link — по ссылке другу;
                                                public — в каталоге, ставит
                                                и снимает сам ребёнок
  authorName     string                         имя в каталоге: первое слово,
                                                не длиннее 24 знаков
  authorChampion string                         его герой, для карточки
  blocked        boolean = false                взрослый убрал из каталога;
                                                ребёнок не снимает и не
                                                публикует заново
  shape          'solo' | 'score' | 'turns' | 'world'   ТОЛЬКО ВОРКЕР, по
                                                маркерам в коде (docs/MULTIPLAYER.md)
  playedCount    number                         сколько раз открыли; одно из
                                                двух полей, что пишет чужой
  remixOf        string | null                  из какой игры взята копия
  remixCount     number                         сколько раз взяли себе; второе
                                                поле, что пишет чужой
  createdAt      timestamp
  updatedAt      timestamp

games/{gameId}/turns/{turnId}                 ← просьба: очередь воркера и лента
  kind           'new' | 'edit' | 'fix' | 'remix' | 'hand' | 'together'
  prompt         string
  status         'queued' | 'design' | 'write' | 'done' | 'failed'
                                                клиент пишет только queued
                                                (hand — сразу done)
  note           string | null                  фраза модели ребёнку
  error          string | null                  фраза ребёнку, если не вышло
  design         map | null                     у new — приезжает раньше кода
  worker         string | null                  кто взял: cloud:… или local:…
  at             timestamp
  startedAt      timestamp
  doneAt         timestamp

rooms/{roomId}                                ← одна партия вдвоём (docs/MULTIPLAYER.md)
  gameId         string
  gameVersion    number                         версия зафиксирована на партию
  shape          'score' | 'turns' | 'world'
  hostUid        string                         родитель того, кто позвал
  hostPlayerId   string                         uid + '_' + childId
  code           string                         «КОТ42», сказать через парту
  status         'lobby' | 'playing' | 'closed' двигает только хозяин
  title, emoji   string                         чтобы гость видел, куда пришёл
  files          map                            копия файлов игры на партию
  createdAt, updatedAt, expiresAt   timestamp   живёт часы; сносит sweepRooms

rooms/{roomId}/players/{playerId}             ← playerId = uid + '_' + childId
  uid, childId   string                         записать себя может каждый,
                                                другого — никто
  name, champion string                         имя чемпиона с карты пути
  ready          boolean
  score          number                         гонка за очками, раз в секунду
  left           boolean                        закрыл вкладку
  joinedAt, seenAt   timestamp                  seenAt — «я здесь», раз в 10 с

rooms/{roomId}/signals/{signalId}             ← рукопожатие WebRTC, живёт секунды
  uid, from, to  string
  kind           'offer' | 'answer'
  payload        string                         SDP вместе с кандидатами
  at             timestamp

codes/{CODE}                                  ← короткий код → комната
  roomId         string
  hostUid        string
  expiresAt      timestamp                      создание проваливается, если
                                                код занят — это и есть уникальность

arena/{challengeId}                           ← задание недели (docs/ARENA-CONCEPT.md)
  title, blurb   string                         название и фраза Бипа
  discipline     'race' | 'maze'                из реестра ядра (shared/arena/disciplines)
  map            string[]                       карта строками, как в ядре
  blocks         string[]                       какие блоки есть у всех на неделе
  limits         { maxRules }                   1..8 — правила базы разворачивают проверку по индексу
  scoring        map                            веса мер: { finished: 100, stars: 10, ticks: -1, … }
  seed, core     number, string                 сид и версия ядра; сид организатор не видит
  mapMode        'fixed' | 'random'             нет поля — fixed. random: `map` только образец размера,
                                                карта ребёнка = challengeFor(задание, uid_childId) из shared/arena/gen.ts
  week           number                         порядок недель в лобби
  status         'draft' | 'scheduled' | 'open' | 'closed' | 'judging' | 'done'
                                                организатор двигает до closed; judging/done — ТОЛЬКО ФУНКЦИЯ
  opensAt, closesAt   timestamp | null          часы функции открывают и закрывают по ним
  reference      { brain, score, ticks, finished, stars, core } | null
                                                эталон организатора; без него публикация запрещена
  results        { top[8], total, judgedAt } | null   ← ТОЛЬКО ФУНКЦИЯ. итоги недели
  createdAt, updatedAt, closedAt, judgedAt   timestamp

arena/{challengeId}/entries/{uid_childId}     ← попытка ребёнка, одна на неделю
  uid, childId   string                         записать можно только своего ребёнка
  name           string                         из двух списков (shared/arena/names.ts), правила проверяют регуляркой
  skin           map                            шасси, цвета, наклейка — из закрытых списков
  brain          { v: 3, rules[] }              rule = { when, do[1..8] }: шаг — действие { id, arg? } или управление
                                                { if, then, else? } | { repeat, do } | { until, do } (глубина ≤ 3);
                                                правила проверяют верхний уровень, внутрь смотрит судья (validateBrain);
                                                v: 1 (одно действие) правила не принимают, старые попытки читаются normalizeBrain
  status         'queued' | 'judging' | 'done' | 'failed'
                                                клиент пишет только 'queued'; остальное — ТОЛЬКО ФУНКЦИЯ
  attempt        number                         +1 на каждую переотправку, не больше 30
  submittedAt    timestamp                      обязан равняться request.time
  core           string
  score, measures, traceHash, judgeMs   ← ТОЛЬКО ФУНКЦИЯ. вердикт судьи
  judgedAt       timestamp                      когда судья взял (judging) и когда ответил (done/failed)
  judgeTries     number                         сколько раз брали; после трёх — failed
  worker, error  string | null
  rank           number | null                ← ТОЛЬКО ФУНКЦИЯ. место после итогов

payments/{paymentId}                          ← история, пишет только админ
  uid            string
  kind           'semester' | 'seat'
  seatsAdded     number
  amount         number
  currency       'KZT'
  paidAt         timestamp
  note           string
  createdBy      string

admins/{uid}                                  ← существование документа = админ
  email          string
  addedAt        timestamp
```

### Почему счётчик генераций пишет только функция

Полей в документе дня три: `count` — модели Meshy, `games` — ходы игр,
`asks` — вопросы Бипу (плюс `asksAt` — метка последнего, для паузы между
вопросами). Ведёт их общий `functions/quota.js`.

`quota` — единственная коллекция, куда клиенту запись запрещена совсем, и
причина та же, что у `approved`: это деньги. Каждая генерация Meshy стоит, а
кнопка «слепить заново» стоит рядом с семилетним ребёнком. Счётчик ведёт
облачная функция через Admin SDK — правила Admin SDK не проходит вовсе,
поэтому разрешать ей ничего не нужно, а клиенту достаточно чтения, чтобы
показать «на сегодня осталось».

Считается на родителя, а не на ребёнка: платит он, и это настоящая единица
счёта. Один маскот по фотографии — четыре обращения (три ракурса и лепка),
одна модель по описанию — одно.

### Почему игры лежат в корне, а не внутри ребёнка

Всё остальное детское — прогресс, время, поделки — живёт под
`users/{uid}/children/{childId}/…`, и игры туда просились по привычке. Не
попали они туда ради каталога игр всех детей, и решение оправдалось: каталог
— это запрос «все публичные, свежие сверху» по одной коллекции с одним
индексом. Из подколлекций его пришлось бы собирать `collectionGroup`-запросом,
а правила для него писать через `get()` родителя на каждый документ. Поэтому
`games` в корне, хозяин — поле `ownerUid`, и правила смотрят на него.

`visibility: public` ставит сам ребёнок — это кнопка «Показать всем», и та же
кнопка возвращает игру в `private`. Здесь было записано обратное («открывать
через взрослого»), и на бумаге это правильнее; на экране — нет. Очередь на
проверку превращает кнопку в ожидание, а ожидание восьмилетка читает как «не
сработало». Публикация при этом обратима одним нажатием, то есть это дешёвая
ошибка, а не решение навсегда.

Ответственность никуда не делась, она переехала в `blocked`: админ убирает
игру из каталога, и ребёнок не может ни снять эту отметку, ни выложить игру
заново. Больше админу над чужой игрой не разрешено ничего — ни переписать,
ни переименовать. Правила проверяют это явно, тесты — тоже
(`scripts/rules-test.mjs`).

Имя и герой автора (`authorName`, `authorChampion`) лежат в самой игре, а не
берутся по `childId`: профили детей внутри родителя, и чужого ребёнка правила
не отдают. Имя не длиннее двадцати четырёх знаков, и проверяется это здесь, а
не только на клиенте.

Копия чужой игры (`remixOf`) разрешена только с публичной: чужую приватную не
скопировать. Копия — единственный случай, когда клиент создаёт игру сразу
`ready`: файлы у неё уже есть, просьбы нет, и воркеру в ней делать нечего.
Форму (`shape`) такая копия обязана взять у источника, и правила сверяют это
`get()`-ом, а не верят клиенту.

### Арена: почему судья — функция, а очередь — документы

Заезд детерминирован: тот же мозг и тот же сид дают ту же трассу на любом
устройстве. Поэтому ребёнок отправляет не результат, а мозг — двести байт, —
а счёт считает `onArenaEntry` (`functions/arena.js`) тем же `shared/arena`,
собранным в `functions/shared/arena` скриптом `scripts/sync-shared.cjs`.
Присланный клиентом счёт не читается, потому что его нет: правила базы не
дают клиенту записать `score`, `measures`, `rank` ни при создании, ни при
переотправке.

Очередь — это сами документы попыток. Лобби (`league.html`) подписано на
`entries` задания и само считает, кто ждёт, кто у судьи, кто засчитан;
отдельной очереди нет, и ей нечему рассинхронизироваться с правдой.

Таймауты, которых требует любая очередь, устроены в три слоя:

- **В ядре.** Заезд не длиннее `MAX_TICKS`, а застрявший робот заканчивает
  его раньше (`STALL_TICKS`): упёрся в стену, встал по «стоп» — запись
  кончается, событие `stall`. Это одинаково у ребёнка, у судьи и в лобби.
- **У судьи.** Попытку берут транзакцией (`queued` → `judging`, метка
  `judgedAt`). Судья, молчащий дольше `LEAGUE.judgeStuckMs` (3 минуты),
  считается пропавшим: часы `arenaClock` возвращают попытку в очередь, а
  после `judgeTriesMax` (3) честно пишут `failed` с причиной. Забытая
  очередь (триггер не пришёл) досуживается теми же часами.
- **На экране.** Ребёнок, не дождавшийся вердикта за `verdictWaitMs`
  (полторы минуты), видит «судья задерживается», а не ошибку и не мёртвую
  кнопку: результат появится сам, и в лобби тоже.

Неделя движется часами: `arenaClock` раз в пять минут открывает задания по
`opensAt`, закрывает по `closesAt`, досуживает всех, расставляет места и
пишет `results` — восемь лучших для эфира. Организатор двигает состояние
только до `closed`; `judging` и `done` ставит функция, и организатор не
может «подвести итоги руками» — правила это запрещают явно.

Публикация без эталона запрещена в коде лобби организатора
(`publishProblems`), а не в правилах: правила не умеют гонять заезд.
Организатор — админ (`admins/{uid}`), пишет через обычный клиент; ему
разрешены все поля задания, кроме итогов и времени закрытия.

Схема без выкатки: новая неделя — документ. Новая дисциплина — модуль в
`shared/arena/disciplines` плюс строка в реестре; страницы, судья и правила
про неё не узнают. Настройки игры лежат в необязательном словаре `params`
задания (`park` — секунды на парковке миссии, `obstacles` и `gaps` —
столбики и разрывы случайной линии); правила проверяют ключи и границы
(`paramsOk`), а ядро читает его `parseChallengeDoc`. Меры судьи у попытки
(`measures`) с версии ядра 0.3.0 включают `off`, `parked`, `delivered`;
у старых попыток их нет, и ядро читает их нулями. Первый сезон можно заранее положить на полку скриптом
`node scripts/arena-seed.mjs --track forest --week 1 --status draft`.

### Почему просьба — это документ, а не запрос

Раньше страница держала HTTP-запрос сорок секунд, и закрытая вкладка
означала потерянную игру: ответ приходил в никуда, а деньги за него уже были
списаны. Теперь просьба — документ `turns/{turnId}`, на его появление
срабатывает триггер `onGameTurn` (`functions/games.js`), и ему всё равно,
смотрит ли кто-нибудь. Ребёнок закрыл планшет, открыл ноутбук — игра там, а
если ещё пишется, лента показывает, на каком шаге.

Триггер обещает доставку «хотя бы раз», и рядом может работать локальный
воркер разработчика (`npm run worker`). Поэтому просьбу сперва захватывают
транзакцией (`queued` → `design`/`write` с меткой `worker`), и кто первым
перевёл — тот и делает. Второй видит чужую метку и уходит. Без этого одна
просьба уходила бы к модели дважды и дважды оплачивалась.

Клиент пишет `status` только при создании и только `queued`; всё остальное —
воркер через Admin SDK, который правила не проходит. Клиент, приписавший
себе `ready`, ничего не выиграл бы, но врать ленте работы незачем, и правила
это запрещают явно.

### Почему время пишется только инкрементами

`stats` не перезаписывается никогда — только `FieldValue.increment`. Сложение
коммутативно, поэтому планшет и телефон, занимавшиеся в один день, складываются,
а не затирают друг друга. Это та же логика, по которой части урока сливаются
через ИЛИ: конфликта не бывает не потому, что мы его разрешаем, а потому что
операция его не создаёт.

Считается только время открытого приложения, и простой длиннее пяти минут не
идёт в зачёт (`Core/StudyTime.swift`). Родителю показывается ровно это число,
и приукрашивать его нельзя: отчёт, которому перестали верить, хуже, чем никакой.

## Пуш на второе устройство

Локальное уведомление лежит на том планшете, где занимался ребёнок. Просили
другое: ребёнок дома закончил урок — у родителя на работе зазвонил телефон.
Между устройствами связи нет, поэтому разносит их функция.

```
ребёнок закрыл часть урока
  → Session.mark пишет users/{uid}/events/{id}
     → onFamilyEvent (functions/index.js) просыпается на создание
        → шлёт на все users/{uid}/tokens, кроме event.source
```

`source` — токен того устройства, которое записало событие. Его исключаем: там
уведомление уже показал `Notifier`, и пуш приехал бы вторым таким же. На случай,
если оба всё-таки доедут, у пуша стоит `apns-collapse-id` с тем же
идентификатором, что и у локального, — система покажет одно.

Мёртвые токены (переустановили приложение) чистит функция по ответу FCM.
Клиент про свой мёртвый токен не знает и узнать не может.

Части урока по отдельности не рассылаются — только «урок целиком», «герой
вырос», «серия», «семестр». Три сообщения за один урок — повод выключить
уведомления совсем.

### Что нужно включить руками

1. **Ключ APNs.** Firebase Console → Project Settings → Cloud Messaging →
   iOS app → APNs Authentication Key. Без него FCM не с чем идти в Apple, и
   пуш молча не приходит.
2. **Тариф Blaze.** Функции второго поколения на бесплатном не разворачиваются.
3. `cd functions && npm install && npx firebase deploy --only functions`
4. Возможность Push Notifications у App ID в аккаунте разработчика.

До этих четырёх шагов работает всё остальное: лента, статистика и локальное
уведомление на том же устройстве.

### Почему лента событий у родителя, а не у ребёнка

Она одна на семью и перемешивает всех детей: родитель заходит с вопросом «что
нового», а не «что у Алии». Идентификатор документа детерминированный
(`lesson_{childId}_{lessonId}`) — из него же и получается защита от повтора,
без чтения перед записью: вернуться в пройденный урок ребёнок может сколько
угодно раз, а строчка в ленте и уведомление должны случиться один раз.

### Почему прогресс отдельным документом, а не полем в ребёнке

`rememberStep` пишется на каждом шаге сборки — это десятки записей за урок.
Профиль ребёнка при этом не меняется никогда. Разнесены, чтобы частая запись
не трогала документ, который читают все экраны.

Семестр в пути документа (`progress/s1`), потому что второй семестр — это
следующие двенадцать уроков, и складывать их в одну карту незачем.

### Почему одна карта `lessons`, а не документ на урок

Карту пути рисуют все двенадцать уроков сразу — это одно чтение вместо
двенадцати. Гонки за это не платим: пишем по пути поля
(`lessons.mine-railway.build`), а не документ целиком, так что два устройства
в разных уроках не затирают друг друга.

## Место как товар

`childrenCount` — сколько мест оплачено, `childrenUsed` — сколько занято.
Ребёнок создаётся батчем: документ ребёнка + инкремент `childrenUsed`.
Правило проверяет, что после батча `childrenUsed <= childrenCount`.

Клиент не может тронуть ни `approved`, ни `childrenCount`, ни `role` — правила
требуют, чтобы эти поля в запросе совпадали с тем, что уже лежит в базе.
Ставит их человек из консоли или админки: запись через Admin SDK и через
консоль правила не проходит, поэтому админке ничего особенного не нужно.

Архивация ребёнка уменьшает `childrenUsed`, но документ и прогресс остаются.
Родитель, опечатавшийся в имени, не должен терять оплаченное место.

## Storage

```
lessons/{lessonId}/lesson.json
lessons/{lessonId}/thumb.jpg
lessons/{lessonId}/img/*.png        шаги сборки
lessons/{lessonId}/ui/*.png
models/{modelId}.ldr.gz             упакованная модель LDraw
parts/{partId}.stl
parts/{partId}.{printer}.gcode.3mf
avatars/{championId}/{stage}.png    когда приедут герои от нейросети

users/{uid}/children/{childId}/creations/{creationId}.stl   что слепил ребёнок
users/{uid}/children/{childId}/creations/{creationId}.jpg   картинка на витрину
```

Читает любой вошедший, пишет только админ — кроме `creations`.

`creations` — единственное место, куда пишет не админ, и единственное, что
читает не «любой вошедший», а только своя семья. Всё остальное здесь —
содержимое уроков: оно приезжает от нас и одинаково для всех. А фигурку
придумал ребёнок, часто по своей же фотографии, и она похожа на него — это не
тот файл, который стоит отдавать всем вошедшим заодно с картинками сборки.

Размер ограничен десятью мегабайтами: STL на шестьдесят тысяч треугольников
весит около трёх, а десять — это уже не модель, а чужой файл под нашим именем.

Гейт по `approved` в правилах Storage сделать можно, но каждый PNG стоил бы
тогда чтения Firestore, а шагов сборки в уроке под сотню. Платный контент
закрывается на уровне списка уроков, а не каждой картинки.

Первый урок остаётся в бандле (`public/lessons/`) — приложение должно
открываться без сети. Storage нужен для уроков, которые приедут после релиза.
Переключатель — база URL в одном месте, а не расползшиеся пути.

## Что уже заведено

| Что | Значение |
| --- | --- |
| Проект | `champions-journey-97f98` (отображается как `champions-journey`) |
| Firestore | `eur3`, мультирегион Европа |
| Storage | `champions-journey-97f98.firebasestorage.app`, `EUR4` |
| Веб-приложение | `1:969122820990:web:fe0cf1173d869ab6fd792f` |
| iOS-приложение | `1:969122820990:ios:1c8275b02a75f834fd792f`, `kz.champions.journey` |
| iOS-приложение (старое) | `1:969122820990:ios:dabe233ab6218724fd792f`, `kz.robolab.editor` — не удалено, на нём собраны сборки, которые уже стоят на устройствах |
| Вход через Google | включён, для веба и для iOS |
| Функции | `api` (us-central1), `onFamilyEvent`, `onGameTurn`, `onGameDeleted`, `sweepRooms`, `onAssistAsk`, `onArenaEntry`, `arenaClock` (europe-west1, рядом с базой) |
| Hosting | два сайта: `champions-journey-97f98` (цель `app`) и `champions-journey-play` (цель `play`, площадка друга) — см. docs/MULTIPLAYER.md |
| Секреты функций | `MESHY_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY` |
| Индексы Firestore | `games`: ownerUid+updatedAt, visibility+updatedAt; `turns.status` по группе — см. `firestore.indexes.json` |
| Вход через Apple | **не включён**, см. ниже |
| Домены для входа | `localhost`, `*.firebaseapp.com`, `*.web.app`, `champions-journey-play.web.app` |

Storage изначально встал в `US-EAST1`, и это пересоздано в Европу, пока корзина
была пуста. Картинки сборки — самое тяжёлое, что мы отдаём, и возить их
ребёнку в Алматы из Вирджинии значило бы добавить полсекунды к каждому шагу.

Правила выкатываются без входа в firebase CLI — через Rules API с токеном
gcloud. Проверка правил лежит в том же API: тринадцать случаев, из которых
главные — «выписать себе `approved`», «завести ребёнка сверх оплаченных мест»
и «завести ребёнка, не тронув счётчик».

Случаи мультиплеера — `node scripts/rules-test.mjs`: тридцать пять случаев
про ссылку, комнату, игроков, сигналы и код, с токеном из Firebase CLI
(`scripts/cli-token.mjs`), без эмулятора и без входа в браузере. В моках
Rules API путь для `get()` передаётся строкой, а не развёрнутыми сегментами,
которые API печатает в ошибках, — на этом теряется час.

### Почему идентификатор сменился

`kz.robolab.editor` был зарегистрирован на чужую команду, и своя получить его
не могла — Xcode отвечал «cannot be registered to your development team».
Отвоёвывать занятое имя не стали: переименование продукта всё равно предстояло
(CLAUDE.md, про рабочее имя), и проще было взять свободное.

Под новый идентификатор заведено отдельное iOS-приложение Firebase со своим
`GoogleService-Info.plist`. Старое не удалено: на нём собраны сборки, которые
уже стоят на устройствах, и его удаление сломало бы им вход.

Из этого следует одно неочевидное: **APNs-ключ и Sign in with Apple настроены
на старый App ID**. Пуш и вход через Apple на новом идентификаторе придётся
завести заново — шаги ниже те же, только имя другое.

## Что осталось сделать руками

- **TTL на вопросы Бипу.** Документы `asks` несут поле `expiresAt`, но
  политику стирания Firestore включает не деплой, а команда (нужен gcloud):

  ```
  gcloud firestore fields ttls update expiresAt --collection-group=asks --enable-ttl --project champions-journey-97f98
  ```

  Пока она не включена, вопросы лежат вечно; кнопка «стереть переписку» в
  кабинете при этом работает.
- **Ключ Anthropic для помощника** (по желанию): `firebase functions:secrets:set ANTHROPIC_API_KEY`
  и `defineSecret` в `functions/assist.js`. Без него помощник ходит через
  OpenRouter, как игры.

**Вход через Apple.** В Firebase его нельзя включить из командной строки:
нужен Services ID и ключ `.p8`, а их выдаёт только портал Apple.

1. developer.apple.com → Certificates, Identifiers & Profiles
2. Identifiers → App IDs → `kz.champions.journey` → включить Sign in with Apple
3. Identifiers → Services IDs → новый, например `kz.champions.journey.web`,
   домен `champions-journey-97f98.firebaseapp.com`,
   возврат `https://champions-journey-97f98.firebaseapp.com/__/auth/handler`
4. Keys → новый ключ с Sign in with Apple, скачать `.p8` (даётся один раз)
5. Firebase Console → Authentication → Sign-in method → Apple: вписать
   Services ID, Team ID (`H87Y95872P`), Key ID и содержимое `.p8`
6. В `ios/project.yml` добавить entitlement — сейчас его там нет намеренно,
   иначе сборка перестанет подписываться до шага 2:

   ```yaml
   entitlements:
     path: RoboLab/RoboLab.entitlements
     properties:
       com.apple.developer.applesignin: [Default]
   ```

Кода это не потребует: `signIn('apple')` уже написан и на вебе, и в мосте.

**Это не «когда-нибудь», а условие выхода в App Store.** Guideline 4.8 требует
Sign in with Apple везде, где предлагается вход через стороннего провайдера.
С одним только Google приложение развернут на ревью.

**Первый админ.** Правила запрещают заводить админов из клиента, поэтому
первый заводится руками: коллекция `admins`, документ с id, равным `uid`
родителя, внутри `email` и `addedAt`. После этого он сможет читать `payments`.

**Включить оплату родителю.** В `users/{uid}`: `approved: true`, при покупке
второго места — `childrenCount: 2`. Экран родителя перерисуется сам, подписка
живая, просить перезапустить приложение не нужно.

## Вход на iPhone и iPad

Родители заходят с телефона, дети — с планшета и с веба. На iOS всё это живёт
в WKWebView, и вот там вход веб-способом не работает: Google с 2021 года
закрывает OAuth во встроенных вебвью и отвечает `disallowed_useragent`.
Подменять user-agent нельзя — это ровно то, что проверяют, и за это же
прилетает от ревью.

Поэтому на iOS вход нативный (`ios/RoboLab/AuthBridge.swift`):
Google — `ASWebAuthenticationSession` (настоящий Safari, свои куки и связка
ключей), Apple — `ASAuthorizationController` (системный лист с Face ID).
Наружу мост отдаёт только `idToken`, а сессию Firebase из него делает уже веб.
Firebase SDK на нативной стороне не нужен.

Снаружи разницы нет: `signIn('google')` возвращает `User` и там, и там.

## Dinosaur World assets (2026-09-12)

All 11 Dinosaur World builds (885 PNG pages) and their packed models are published to versioned Storage objects.
`shared/build-assets.json` selects the published version; legacy lessons retain
bundled assets. The publisher and validation workflow are documented in
[`artifacts/dinosaurs/README.md`](../artifacts/dinosaurs/README.md). PNGs are loaded
on demand, and step-grid thumbnails are not created until the grid opens.
The same URLs and step timeline are used in the native iOS lesson player.
Published teaching assets have Firebase download links; existing Storage rules
and family-upload access are unchanged.
Source images and PNG/review caches are ignored by Git; no Git LFS copy is needed.
To restore verified PNGs for editing, run
`node scripts/verify-build-assets.mjs <lesson-id> --restore-pngs`.
