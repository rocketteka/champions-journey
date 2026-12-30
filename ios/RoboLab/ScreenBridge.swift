import UIKit
import WebKit

/**
 Поворот экрана, о котором просит урок.

 Блочный редактор — единственная часть урока, которой на телефоне нужна
 ширина, а не высота: палитра, холст и задание рядом друг с другом в 393
 точки не помещаются никак. Стоймя там остаётся полоска, в которую не влезает
 даже один блок. Поэтому на части «программируем» телефон поворачивается сам,
 а на выходе отпускается обратно.

 Планшета это не касается: там места хватает в любом положении, и вертеть
 экран под ребёнком, который держит iPad стоймя, — грубость без причины.

 В браузере моста нет, и повернуть экран оттуда нельзя вообще: Safari на iOS
 не умеет `screen.orientation.lock`. Там урок просто просит повернуть сам.
 */
final class ScreenBridge {
    func handle(_ body: [String: Any], reply: @escaping (Result<[String: Any], Error>) -> Void) {
        switch body["method"] as? String {
        case "landscape":
            apply(.landscape)
            reply(.success(["locked": UIDevice.current.userInterfaceIdiom == .phone]))

        case "free":
            apply(.all)
            reply(.success([:]))

        case "theme":
            // Страница сообщает тему при каждой загрузке и при нажатии на
            // «солнце/луну»: нативные экраны должны быть того же цвета.
            let theme = body["theme"] as? String ?? "system"
            Task { @MainActor in AppTheme.set(theme) }
            reply(.success([:]))

        default:
            reply(.failure(BridgeTrouble.message("мост экрана: не понял \(body["method"] ?? "ничего")")))
        }
    }

    private func apply(_ mask: UIInterfaceOrientationMask) {
        guard UIDevice.current.userInterfaceIdiom == .phone else { return }

        Task { @MainActor in
            Orientation.allowed = mask
            guard let scene = UIApplication.shared.connectedScenes
                .compactMap({ $0 as? UIWindowScene })
                .first(where: { $0.activationState == .foregroundActive }) else { return }

            // Сначала сказать системе, что разрешено, потом попросить повернуть:
            // в обратном порядке поворот отменяется тем, что ещё не разрешено.
            scene.keyWindow?.rootViewController?.setNeedsUpdateOfSupportedInterfaceOrientations()
            scene.requestGeometryUpdate(.iOS(interfaceOrientations: mask)) { _ in
                // Отказ системы (например, включён замок поворота) — не беда:
                // урок покажет свою просьбу повернуть телефон руками.
            }
        }
    }
}

/**
 Что сейчас разрешено. Читает `AppDelegate`, пишет `ScreenBridge`.

 Ставить это на конкретный экран в SwiftUI нечем: `fullScreenCover` не
 объявляет своих ориентаций, а разрешение спрашивают у делегата приложения.
 Поэтому одно значение на приложение — благо экран с блоками ровно один.
 */
enum Orientation {
    @MainActor static var allowed: UIInterfaceOrientationMask = .all
}

/// Делегат нужен ровно ради одного метода: другого места спросить нас нет.
final class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication,
                     supportedInterfaceOrientationsFor window: UIWindow?) -> UIInterfaceOrientationMask {
        MainActor.assumeIsolated { Orientation.allowed }
    }
}
