# Нарезка на сервере: OrcaSlicer без экрана.
#
# Зачем вообще контейнер. На iPad нарезать нечем: слайсер — это настольная
# программа, в WKWebView её не запустить. На макбуке разработчика она есть, и
# `server/dev-api.mjs` зовёт её напрямую, но дома у ребёнка макбука нет.
# Поэтому то же самое переезжает сюда и отвечает по тому же адресу.
#
# Версия прибита намеренно. 2.4.2 — та, которой нарезаны файлы, проверенные на
# настоящем принтере (`public/parts/*.gcode.3mf`). Смена версии меняет и
# стартовый gcode, и профили, а проверять это придётся снова на железе.
#
# База — ubuntu:24.04, и это не вкусовщина: Orca собирает свой AppImage именно
# на 24.04 (см. имя файла релиза). На debian:bookworm сборка не доходит даже до
# слайсера — там нет `libwebkit2gtk-4.0-37`, эту сборку webkit выкинули после
# bullseye, а в noble она называется `libwebkit2gtk-4.1-0`.
FROM ubuntu:24.04

# Точное имя файла у каждого релиза своё, поэтому ссылка — аргумент сборки.
# Значение по умолчанию — проверенная 2.4.2 под Ubuntu 24.04 x86_64, чтобы
# обычная сборка не требовала ни конфига, ни лишних флагов. Взять другую так:
#   gh release view v2.4.2 --repo SoftFever/OrcaSlicer --json assets \
#     -q '.assets[].name' | grep -i appimage
ARG ORCA_VERSION=2.4.2
ARG ORCA_URL=https://github.com/OrcaSlicer/OrcaSlicer/releases/download/v2.4.2/OrcaSlicer_Linux_AppImage_Ubuntu2404_V2.4.2.AppImage

ENV DEBIAN_FRONTEND=noninteractive

# GTK тянется даже в консольном режиме: OrcaSlicer собран одним бинарником с
# интерфейсом, и часть его инициализации выполняется до разбора аргументов.
#
# Имена с суффиксом t64 — след перехода Ubuntu на 64-битный time_t: в noble
# настоящий пакет называется `libgtk-3-0t64`, а старое имя оставлено не везде.
# Поэтому ставим с откатом на прежнее имя: так один и тот же файл собирается
# и на noble, и на jammy, если базу однажды придётся откатить.
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl unzip xvfb \
      libgl1 libegl1 libglu1-mesa \
      libnss3 libgbm1 libsm6 libxext6 libxrender1 \
 && (apt-get install -y --no-install-recommends libgtk-3-0t64 \
     || apt-get install -y --no-install-recommends libgtk-3-0) \
 && (apt-get install -y --no-install-recommends libwebkit2gtk-4.1-0 \
     || apt-get install -y --no-install-recommends libwebkit2gtk-4.0-37) \
 && rm -rf /var/lib/apt/lists/*

# Node ставим из NodeSource, а не из ubuntu: в noble лежит 18-й, а functions
# живут на 22-м, и firebase-admin в обоих местах должен быть один и тот же.
# Расходиться тут нечему — проверка токена обязана вести себя одинаково.
RUN curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \
 && apt-get install -y --no-install-recommends nodejs \
 && rm -rf /var/lib/apt/lists/*

# AppImage распаковываем, а не запускаем как есть: запуск требует FUSE, а
# давать контейнеру FUSE ради одного бинарника не нужно.
WORKDIR /opt
RUN curl -fsSL -o orca.AppImage "$ORCA_URL" \
 && chmod +x orca.AppImage \
 && ./orca.AppImage --appimage-extract > /dev/null \
 && mv squashfs-root orcaslicer \
 && rm orca.AppImage

ENV ORCA_BIN=/opt/orcaslicer/AppRun
ENV ORCA_PROFILES=/opt/orcaslicer/resources/profiles/BBL
ENV PORT=8080

# Проверяем на сборке две вещи, и обе — те, что иначе всплывут на первом
# запросе ребёнка: что бинарник вообще стартует без экрана и что профили лежат
# там, где их ищет index.mjs. Пустой каталог профилей выглядит в бою как
# «слайсер не отдал файл» — ошибка, которая про что угодно, кроме причины.
RUN xvfb-run -a "$ORCA_BIN" --help > /dev/null 2>&1 \
      && echo "orca стартует" \
      || (echo "ОШИБКА: $ORCA_BIN не запустился"; exit 1)
RUN test -f "$ORCA_PROFILES/machine/Bambu Lab A1 mini 0.4 nozzle.json" \
      && test -f "$ORCA_PROFILES/process/0.20mm Standard @BBL A1M.json" \
      && test -f "$ORCA_PROFILES/filament/Bambu PLA Basic @BBL A1M.json" \
      && echo "профили A1 mini на месте" \
      || (echo "ОШИБКА: профили не найдены в $ORCA_PROFILES"; ls -R "$ORCA_PROFILES" | head -50; exit 1)

WORKDIR /srv
COPY package.json .
RUN npm install --omit=dev
COPY index.mjs .
EXPOSE 8080
CMD ["node", "index.mjs"]
