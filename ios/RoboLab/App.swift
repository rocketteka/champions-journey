import FirebaseCore
import SwiftUI

@main
struct RoboLabApp: App {
    // Делегат держит одно — разрешённые повороты экрана. Спросить об этом
    // SwiftUI негде, а блочному редактору телефон нужен лёжа (`ScreenBridge`).
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @State private var session = Session.shared

    init() {
        guard !JourneyDemo.enabled else { return }
        FirebaseApp.configure()
        // Делегат нужен до первой доставки: без него уведомление, пришедшее
        // при открытом приложении, iOS не покажет вообще никак.
        NotifyPresenter.shared.install()
        Push.shared.install()
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(session)
                .task {
                    // Тема, выбранная в вебе в прошлый раз, — до первого кадра карты.
                    AppTheme.apply()
                    session.start()
                }
                .ignoresSafeArea(.keyboard)
        }
    }
}
