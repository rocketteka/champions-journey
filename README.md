# CJ — Champions Journey

Онлайн-курс робототехники для детей на LEGO WeDo 2.0: путь из двенадцати уроков,
который ребёнок проходит сам. Каждый урок — ролик, сборка по шагам и программа
своими блоками. Работает в Chrome через Web Bluetooth, без Scratch Link и без
установки чего-либо.

Зачем: LEGO убрала родное приложение WeDo 2.0 из App Store и Google Play (30.07.2026). У сотен тысяч наборов не осталось первопартийного софта.

- Продуктовый контекст: [docs/PRD.md](docs/PRD.md)
- Текущее задание на код: [docs/MVP-BRIEF.md](docs/MVP-BRIEF.md)
- Контекст для агентов: [CLAUDE.md](CLAUDE.md)
- Разведка печати деталей: [docs/3D-PRINT-SPIKE.md](docs/3D-PRINT-SPIKE.md)
- Формат уроков и импорт инструкций: [docs/LESSON-FORMAT.md](docs/LESSON-FORMAT.md)

Страницы:

- `/` — карта пути: семестр, двенадцать уроков, герой и звёзды.
- `/lesson.html?lesson=<id>` — урок: ролик → сборка → программа.
- `/studio.html` — мастерская для взрослых: сырой редактор, пульт, диагностика.
- `/print.html` — разведка печати деталей.

Статус: собран первый урок из двенадцати, ролики пока заглушки.

## Запуск на iPad / iPhone

Нужны macOS, Xcode, Node.js и XcodeGen (`brew install xcodegen`). Из корня
репозитория после первого скачивания и после обновления кода:

```sh
npm ci
npm run ios:prepare
open ios/RoboLab.xcodeproj
```

`ios:prepare` собирает веб-страницы, копирует материалы курса и заново создаёт
проект Xcode из `ios/project.yml`, включая все Swift-файлы. Сам `.xcodeproj`
не хранится в Git, поэтому одного `git pull` для его обновления недостаточно.

В Xcode выбрать схему **RoboLab**, подключённый iPad и нажать Run. При первом
запуске настроить свою команду в Signing & Capabilities, доверие к Mac и
Developer Mode на устройстве. Обычная схема открывает актуальный остров,
школу кода и домашку после входа. Схема **JourneyDemo** запускает отдельный
нативный прототип.

Если после обновления появляется `Cannot find 'JourneyDemo' in scope`,
закрыть проект в Xcode, выполнить `npm run ios:prepare` и открыть его снова.
`JourneyDemo.swift` уже лежит в `ios/RoboLab/Views/Journey/`; устаревший
локальный проект может не включать его в сборку. Для обновления только списка
исходников достаточно `npm run ios:gen`.

Не аффилировано с LEGO Group. LEGO и WeDo — торговые знаки LEGO Group.
