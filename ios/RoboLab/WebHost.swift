import SwiftUI
import UIKit
import WebKit

/// Редактор целиком приезжает из собранного веб-приложения, лежащего в бандле.
///
/// Отдаём его не по file://, а через собственную схему: ES-модули, которыми
/// собирает Vite, из file:// блокируются проверкой источника, и страница
/// молча остаётся пустой. Со своей схемой WebKit считает это нормальным
/// происхождением, и всё грузится как по HTTP.
private let appScheme = "robolab"
private let appHost = "app"

final class BundleSchemeHandler: NSObject, WKURLSchemeHandler {
    private let root: URL

    init(root: URL) {
        self.root = root
        super.init()
    }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }

        // Голый корень ведёт на редактор; страницу выбирает Swift при загрузке.
        var path = url.path
        if path.isEmpty || path == "/" { path = "/index.html" }

        let file = root.appendingPathComponent(String(path.dropFirst()))
        guard let data = try? Data(contentsOf: file) else {
            let response = HTTPURLResponse(url: url, statusCode: 404, httpVersion: nil, headerFields: nil)!
            task.didReceive(response)
            task.didReceive(Data())
            task.didFinish()
            return
        }

        let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: [
            "Content-Type": Self.mime(for: file.pathExtension),
            "Access-Control-Allow-Origin": "*",
        ])!
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}

    private static func mime(for ext: String) -> String {
        switch ext.lowercased() {
        case "html": return "text/html; charset=utf-8"
        case "js", "mjs": return "text/javascript; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "json": return "application/json; charset=utf-8"
        case "svg": return "image/svg+xml"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "m4a": return "audio/mp4"
        case "mp3": return "audio/mpeg"
        case "mp4": return "video/mp4"
        case "woff2": return "font/woff2"
        // Модели сборки: LDraw это обычный текст, и грузится он как текст.
        case "mpd", "ldr", "dat": return "text/plain; charset=utf-8"
        case "stl": return "model/stl"
        case "wasm": return "application/wasm"
        default: return "application/octet-stream"
        }
    }
}

/// Оба моста живут рядом: один до хаба по Bluetooth, другой до принтера по сети.
///
/// Входа здесь больше нет: на iOS профили и вход держит нативная часть
/// (`Core/Session.swift`), а вебу внутри приложения остаётся только урок.
@MainActor
final class Bridges: NSObject, WKNavigationDelegate {
    let hub = HubBridge()
    /// Связь с принтером — общая на всё приложение, а не своя у этой страницы:
    /// печатает теперь ещё и нативная мастерская, а принтер физически один.
    let printer = PrinterLink.shared
    let progress = ProgressBridge()
    let screen = ScreenBridge()
    let make = MakeBridge()
    let assist = AssistBridge()
    /// Ролик урока: ссылка на закрытый файл в Storage правами родителя.
    let film = FilmBridge()
    /// Решает, куда уходит переход. `true` — перехват, страница остаётся где была.
    var onNavigate: ((URL, WKWebView) -> Bool)?

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if action.targetFrame?.isMainFrame == true,
           let url = action.request.url, onNavigate?(url, webView) == true {
            decisionHandler(.cancel)
        } else {
            decisionHandler(.allow)
        }
    }

    /// Спрятанную вкладку iOS может выгрузить под нехваткой памяти — тогда
    /// вместо страницы остаётся белый лист. Поднимаем её заново сами.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }

    /// Страница догрузилась — вкладки ждут этого, прежде чем её показать.
    var onFinish: (() -> Void)?

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        onFinish?()
    }
}

/// Приёмник сообщений из JS. Отвечает промисом, а не колбэком с id:
/// WKScriptMessageHandlerWithReply умеет это сам с iOS 14.
final class MessageRouter: NSObject, WKScriptMessageHandlerWithReply {
    private let route: ([String: Any], @escaping (Result<[String: Any], Error>) -> Void) -> Void

    init(route: @escaping ([String: Any], @escaping (Result<[String: Any], Error>) -> Void) -> Void) {
        self.route = route
        super.init()
    }

    func userContentController(_ controller: WKUserContentController,
                               didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard let body = message.body as? [String: Any] else {
            replyHandler(nil, "мост получил не объект")
            return
        }
        route(body) { result in
            switch result {
            case .success(let payload): replyHandler(payload, nil)
            case .failure(let error): replyHandler(nil, error.localizedDescription)
            }
        }
    }
}

/**
 Одна веб-страница приложения вместе со своими мостами.

 Вынесена из `WebHost` в объект, потому что вкладки главного экрана
 (`Views/WebPlaces.swift`) держат свои страницы живыми между переключениями:
 SwiftUI-представление пересоздаётся, а страница — нет.
 */
@MainActor
final class WebPage {
    /// Задаётся в `init` последним: до него в замыканиях мостов нужен `self`.
    private(set) var webView: WKWebView!
    let bridges = Bridges()
    var onExit: (() -> Void)?

    /// Скрипт до всего кода страницы: пока вкладка спрятана, кадры анимации
    /// откладываются и отдаются, когда её снова покажут. Остров и арена сами
    /// об этом не знают — они просто не получают кадров.
    private static let pauseScript = """
    (function () {
      var raf = window.requestAnimationFrame.bind(window)
      var caf = window.cancelAnimationFrame.bind(window)
      var held = new Map(), next = -1
      window.__cjHidden = false
      window.requestAnimationFrame = function (cb) {
        if (!window.__cjHidden) return raf(cb)
        var id = next--
        held.set(id, cb)
        return id
      }
      window.cancelAnimationFrame = function (id) {
        if (id < 0) held.delete(id); else caf(id)
      }
      window.addEventListener('robolab:visibility', function () {
        if (window.__cjHidden) return
        var list = Array.from(held.values())
        held.clear()
        list.forEach(function (cb) { raf(cb) })
      })
    })();
    """

    /// Показана ли страница. Для вкладок главного экрана (`pausable`).
    func setActive(_ active: Bool) {
        webView.evaluateJavaScript("window.__cjHidden = \(!active); window.dispatchEvent(new Event('robolab:visibility'))", completionHandler: nil)
    }

    init(page: String, pausable: Bool = false, onNavigate: ((URL, WKWebView) -> Bool)? = nil) {
        let root = Bundle.main.url(forResource: "web", withExtension: nil) ?? Bundle.main.bundleURL

        let config = WKWebViewConfiguration()
        if JourneyDemo.enabled { config.websiteDataStore = .nonPersistent() }
        // Keep the lesson film inside the page so picture activities follow it.
        config.allowsInlineMediaPlayback = true
        config.setURLSchemeHandler(BundleSchemeHandler(root: root), forURLScheme: appScheme)
        if pausable {
            config.userContentController.addUserScript(
                WKUserScript(source: WebPage.pauseScript, injectionTime: .atDocumentStart, forMainFrameOnly: true)
            )
        }
        let bridges = self.bridges
        bridges.onNavigate = onNavigate
        let lesson = MessageRouter { [weak self] body, reply in
            guard body["method"] as? String == "close" else {
                reply(.failure(BridgeTrouble.message("неизвестное действие урока")))
                return
            }
            reply(.success([:]))
            Task { @MainActor in self?.onExit?() }
        }
        config.userContentController.addScriptMessageHandler(lesson, contentWorld: .page, name: "robolabLesson")
        config.userContentController.addScriptMessageHandler(
            MessageRouter { body, reply in bridges.hub.handle(body, reply: reply) },
            contentWorld: .page,
            name: "robolabHub"
        )
        config.userContentController.addScriptMessageHandler(
            MessageRouter { body, reply in bridges.printer.handle(body, reply: reply) },
            contentWorld: .page,
            name: "robolabPrinter"
        )
        // Урок сообщает сюда о пройденных частях: звёзды и карта живут в
        // нативной части, а веб внутри приложения ничего не хранит сам.
        config.userContentController.addScriptMessageHandler(
            MessageRouter { body, reply in bridges.progress.handle(body, reply: reply) },
            contentWorld: .page,
            name: "robolabProgress"
        )

        // Урок просит повернуть телефон на части «программируем» и отпускает
        // на выходе: блокам нужна ширина, всему остальному — нет.
        config.userContentController.addScriptMessageHandler(
            MessageRouter { body, reply in bridges.screen.handle(body, reply: reply) },
            contentWorld: .page,
            name: "robolabScreen"
        )

        // Мастерская спрашивает отсюда токен родителя: своей сессии Firebase у
        // страницы внутри приложения нет, а без токена облачная функция её не
        // пустит — и правильно, за генерацией стоят деньги.
        config.userContentController.addScriptMessageHandler(
            MessageRouter { body, reply in bridges.make.handle(body, reply: reply) },
            contentWorld: .page,
            name: "robolabMake"
        )

        // Бип-помощник: вопрос ребёнка идёт в очередь Firestore от имени
        // родителя — у самой страницы сессии нет. См. AssistBridge.swift.
        config.userContentController.addScriptMessageHandler(
            MessageRouter { body, reply in bridges.assist.handle(body, reply: reply) },
            contentWorld: .page,
            name: "robolabAssist"
        )

        // Слайд с роликом спрашивает отсюда ссылку на видео: файл закрыт
        // оплатой, а сессия Firebase есть только у нативной части.
        config.userContentController.addScriptMessageHandler(
            MessageRouter { body, reply in bridges.film.handle(body, reply: reply) },
            contentWorld: .page,
            name: "robolabFilm"
        )

        // Размер экрана сразу, а не ноль: вкладка грузится за кадром, и
        // раскладка должна быть готова к тому моменту, как её покажут.
        let webView = WKWebView(frame: UIScreen.main.bounds, configuration: config)
        webView.navigationDelegate = bridges
        webView.isOpaque = false
        // Фон под страницей — фон сайта в текущей теме (`UIColor.webGround`):
        // пустой кадр при загрузке того же цвета, что страница, а не чёрный.
        webView.backgroundColor = .webGround
        webView.scrollView.backgroundColor = .webGround
        webView.scrollView.bounces = false
        /*
         Страница сама разбирается с вырезом и «шторкой»: в разметке стоит
         `viewport-fit=cover`, в стилях — `env(safe-area-inset-*)`.

         Без этой строки WebKit пытается помочь и отступает от безопасной зоны
         сам, за счёт высоты страницы. Внизу оставалась белая полоса в высоту
         «шторки»: веб кончался выше края экрана, а из-под него виднелся фон
         самого WKWebView. Отступы считаем в CSS, здесь — не мешаем.
         */
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        #if DEBUG
        // Safari → Разработка → iPad увидит эту вкладку и покажет консоль.
        if #available(iOS 16.4, *) { webView.isInspectable = true }
        #endif

        bridges.hub.webView = webView
        bridges.printer.webView = webView
        webView.load(URLRequest(url: WebPage.url(page)))
        self.webView = webView
    }

    static func url(_ page: String) -> URL {
        URL(string: "\(appScheme)://\(appHost)/\(page)")!
    }

    /// Страница снова на экране (или вернулись из урока, кабинета): пусть
    /// освежит прогресс. Слушает `src/native/progress-bridge.ts`.
    func resume() {
        webView.evaluateJavaScript("window.dispatchEvent(new Event('robolab:resume'))", completionHandler: nil)
    }
}

/// Одна страница на весь экран: урок. У вкладок главного экрана своё
/// представление — `WebPlaces`.
struct WebHost: UIViewRepresentable {
    /// Стартовая страница внутри бандла.
    let page: String
    var onExit: (() -> Void)? = nil
    var onNavigate: ((URL) -> Bool)? = nil

    func makeCoordinator() -> WebPage {
        WebPage(page: page, onNavigate: onNavigate.map { handler in { url, _ in handler(url) } })
    }

    func makeUIView(context: Context) -> WKWebView {
        context.coordinator.onExit = onExit
        return context.coordinator.webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {
        context.coordinator.onExit = onExit
    }
}
