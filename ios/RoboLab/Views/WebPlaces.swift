import SwiftUI
import WebKit

/**
 Места главного экрана — Путь, Игры, Арена, Домашка — как настоящие вкладки.

 Раньше это была одна WKWebView, и нажатие на вкладку грузило новую страницу:
 заново разбирались скрипты по 600 КБ, поднимался трёхмерный остров, заново
 читался Firestore. Ребёнок видел «Приземляемся…» при каждом возврате на карту.

 Теперь у каждого места своя страница, и живёт она, пока жив главный экран.
 Страница создаётся при первом заходе, дальше вкладка только показывается.
 Все страницы лежат стопкой в одном контейнере, как `IndexedStack`: видна
 одна, остальные `isHidden`. Снимать страницу с окна нельзя — WebKit выбрасывает
 её отрисовку и при возврате полсекунды показывает пустой (чёрный) лист.

 Спрятанную (`isHidden`) страницу WebKit при этом считает видимой и крутит ей
 `requestAnimationFrame` 60 раз в секунду — остров и арена в фоне ели бы
 батарею. Поэтому кадры ставит на паузу сама страница: `WebPage.setActive`.

 Рейл мест при этом остаётся веб-овым, тем же, что в браузере: переход по его
 ссылке перехватывается здесь. Внутри места (игры → каталог → игра друга)
 страница ходит сама, как раньше.
 */
enum WebPlace: String, CaseIterable {
    case path = "/index.html"
    case game = "/game.html"
    case arena = "/arena.html"
    case homework = "/homework.html"

    var page: String { String(rawValue.dropFirst()) }
}

@MainActor
final class WebPlaces {
    private(set) var current: WebPlace = .path
    private var pages: [WebPlace: WebPage] = [:]
    /// Показать другое место: контейнер снимает одну страницу и ставит другую.
    var onSwitch: (() -> Void)?
    /// Переходы, которые уходят из веба в нативное (урок, кабинет, мастерская).
    var onNative: ((URL) -> Bool)?

    /// Места, чья страница уже догрузилась. Показываем только их: пустой
    /// WKWebView на весь экран — это чёрный лист на пару секунд.
    private var loaded: Set<WebPlace> = []
    /// Ребёнок нажал на место, которое ещё грузится: покажем, как догрузится.
    private var waiting: WebPlace?
    /// Прогреваем по очереди, чтобы не грузить четыре страницы разом.
    private var warmQueue: [WebPlace] = [.homework, .game, .arena]

    /// Стопка страниц. Фон — цвет фона сайта, а не системный чёрный/белый:
    /// если WebKit и мигнёт пустым кадром, он будет того же цвета, что страница.
    let host: UIView = {
        let view = StackHost()
        view.backgroundColor = .webGround
        return view
    }()

    init() {
        // Карту поднимаем сразу: это первый экран. Остальные места — следом,
        // за кадром, чтобы первое же нажатие на вкладку было мгновенным.
        _ = page(for: .path)
    }

    var currentPage: WebPage { page(for: current) }

    func page(for place: WebPlace) -> WebPage {
        if let page = pages[place] { return page }
        let page = WebPage(page: place.page, pausable: true) { [weak self] url, webView in
            self?.decide(url, from: webView) ?? false
        }
        page.bridges.onFinish = { [weak self] in self?.finished(place) }
        pages[place] = page
        let webView = page.webView!
        webView.backgroundColor = .webGround
        webView.scrollView.backgroundColor = .webGround
        webView.underPageBackgroundColor = .webGround
        // Размер ставит `StackHost.layoutSubviews`. Не `autoresizingMask`:
        // карта создаётся, когда у контейнера ещё нулевой размер, и маска
        // прибавила бы к её экранному размеру ещё один — страница вдвое шире.
        webView.frame = host.bounds.isEmpty ? UIScreen.main.bounds : host.bounds
        webView.isHidden = place != current
        page.setActive(place == current)
        // Новая страница — под текущую: грузится за кадром, но уже в окне.
        host.insertSubview(webView, at: 0)
        return page
    }

    /// Вернулись из урока или кабинета: все живые места освежают прогресс.
    func resumeAll() {
        for page in pages.values { page.resume() }
    }

    private func owner(of webView: WKWebView) -> WebPlace? {
        pages.first(where: { $0.value.webView === webView })?.key
    }

    private func decide(_ url: URL, from webView: WKWebView) -> Bool {
        guard url.scheme == "robolab", url.host == "app" else { return false }
        if onNative?(url) == true { return true }
        guard let target = WebPlace(rawValue: url.path), let from = owner(of: webView) else { return false }

        if target == from {
            // Своё же место из подстраницы («назад» из каталога в игры): если
            // оно прямо позади в истории, возвращаемся туда, а не грузим заново.
            if let back = webView.backForwardList.backItem?.url, back.path == url.path, back.query == url.query {
                webView.goBack()
                return true
            }
            return false
        }

        let page = self.page(for: target)
        // Ссылка с параметрами (`homework.html?lesson=…`) — это просьба
        // открыть место в определённом виде, её выполняем.
        if url.query != nil || url.fragment != nil {
            loaded.remove(target)
            page.webView.load(URLRequest(url: url))
        }
        show(target)
        return true
    }

    private func finished(_ place: WebPlace) {
        // Скрипт паузы стартует с «показана» — сообщаем правду после загрузки.
        if let page = pages[place] { page.setActive(!page.webView.isHidden) }
        guard !loaded.contains(place) else { return }
        loaded.insert(place)
        if waiting == place {
            waiting = nil
            show(place)
        }
        warmNext()
    }

    private func warmNext() {
        while let next = warmQueue.first {
            warmQueue.removeFirst()
            if pages[next] == nil {
                _ = page(for: next)
                return
            }
        }
    }

    func show(_ place: WebPlace) {
        guard place != current else { waiting = nil; return }
        _ = page(for: place)
        guard loaded.contains(place) else {
            // Старая вкладка остаётся на экране, пока новая не догрузится.
            waiting = place
            return
        }
        waiting = nil
        let previous = pages[current]?.webView
        current = place
        let page = self.page(for: place)
        // Сначала показываем новую поверх, старую прячем кадром позже: между
        // ними не должно быть ни одного кадра без страницы.
        page.webView.isHidden = false
        page.setActive(true)
        host.bringSubviewToFront(page.webView)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { [weak self, weak previous] in
            guard let self, let previous, self.pages[self.current]?.webView !== previous else { return }
            previous.isHidden = true
            self.pages.values.first(where: { $0.webView === previous })?.setActive(false)
        }
        // Принтер один на приложение — отвечать ему должна видимая страница.
        PrinterLink.shared.webView = page.webView
        // Освежать прогресс при каждом показе не нужно: он меняется только
        // через нативную часть, а на это `resumeAll` зовут все места сразу.
        // Лишний `robolab:resume` перерисовывал карточку и мигал моделью.
        onSwitch?()
    }
}

/// Контейнер: стопка страниц мест, видна текущая.
struct WebPlacesView: UIViewRepresentable {
    let places: WebPlaces
    /// Меняется, когда сменилось место, — чтобы SwiftUI перерисовал обёртку.
    let current: WebPlace

    func makeUIView(context: Context) -> UIView { places.host }
    func updateUIView(_ host: UIView, context: Context) {}
}

/// Каждой странице стопки — ровно размер контейнера.
private final class StackHost: UIView {
    override func layoutSubviews() {
        super.layoutSubviews()
        for view in subviews where view.frame != bounds { view.frame = bounds }
    }
}

extension UIColor {
    /// Фон сайта (`--bg` в `src/ui/theme.css`): светлая и тёмная тема.
    static let webGround = UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 0x0d / 255, green: 0x1a / 255, blue: 0x30 / 255, alpha: 1)
            : UIColor(red: 0xee / 255, green: 0xf5 / 255, blue: 0xfc / 255, alpha: 1)
    }
}
