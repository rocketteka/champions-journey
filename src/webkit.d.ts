/**
 * Мосты нативной оболочки. Объявлены в одном месте, потому что window.webkit
 * один на всё приложение: два разных описания в двух файлах TypeScript не сводит.
 *
 * Файл намеренно без import и export — иначе он станет модулем, и объявления
 * перестанут быть глобальными.
 */

interface WebkitMessageHandler {
  /** Ответ приходит промисом: на той стороне WKScriptMessageHandlerWithReply. */
  postMessage(message: unknown): Promise<unknown>
}

interface Window {
  webkit?: {
    messageHandlers?: {
      /** Хаб WeDo через CoreBluetooth. */
      robolabHub?: WebkitMessageHandler
      /** Принтер Bambu через MQTT. */
      robolabPrinter?: WebkitMessageHandler
      /**
       * Прогресс урока. Внутри приложения его держит нативная карта пути,
       * а не веб — см. native/progress-bridge.ts. Вход туда же переехал
       * целиком и моста больше не требует.
       */
      robolabLesson?: WebkitMessageHandler
      robolabProgress?: WebkitMessageHandler
      /**
       * Поворот экрана. Блочный редактор на телефоне живёт только лёжа —
       * см. native/screen-bridge.ts и ios/RoboLab/ScreenBridge.swift.
       */
      robolabScreen?: WebkitMessageHandler
      /**
       * Кто вошёл. Нужен только мастерской: своей сессии Firebase у страницы
       * внутри приложения нет, вход держит нативная часть.
       * См. ios/RoboLab/MakeBridge.swift.
       */
      robolabMake?: WebkitMessageHandler
      /**
       * Бип-помощник: вопрос ребёнка в очередь Firestore от имени родителя.
       * См. native/assist-bridge.ts и ios/RoboLab/AssistBridge.swift.
       */
      robolabAssist?: WebkitMessageHandler
      /** Ролик урока: ссылка на файл в Storage правами родителя (FilmBridge.swift). */
      robolabFilm?: WebkitMessageHandler
    }
  }
  /** Сюда Swift стучится сам: нотификации хаба и обрыв связи. */
  __robolabHub?: {
    onNotify(characteristic: string, base64: string): void
    onDisconnected(): void
  }
  /** Живой статус принтера. Приходит сам, без запроса. */
  __robolabPrinter?: {
    onStatus(status: unknown): void
    onOffline(): void
  }
}
