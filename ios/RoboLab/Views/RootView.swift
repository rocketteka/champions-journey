import SwiftUI

/// Куда попадает человек, открывший приложение. Решает состояние сессии.
struct RootView: View {
    @Environment(Session.self) private var session

    var body: some View {
        Group {
            if JourneyDemo.enabled {
                if session.state == .ready { JourneyView() }
                else { ProgressView() }
            } else {
                switch session.state {
                case .loading:
                    // Заставка, а не экран входа: показать вход раньше ответа
                    // Firebase значит мигнуть им перед уже вошедшим родителем.
                    ZStack {
                        Palette.bg.ignoresSafeArea()
                        ProgressView().controlSize(.large).tint(Palette.green)
                    }
                case .signedOut: SignInView()
                case .unapproved: WaitingView()
                case .onboarding: OnboardingView()
                case .ready: WebHomeView()
                }
            }
        }
        .animation(.snappy(duration: 0.28), value: session.state)
    }
}

/**
 Дверь для экранов, которые открываются поверх карты: урок, мастерская.

 `RootView` уже не пускает дальше входа и ожидания оплаты, но урок и мастерская
 — это `fullScreenCover`, а он живёт своей жизнью: снятая посреди урока оплата
 или выход в кабинете родителя не обязаны его закрывать. Здесь содержимое
 пропадает в тот же миг, как сессия перестала быть `ready`, и лист закрывается.

 Вебу внутри приложения своя проверка не нужна: `backend/guard.ts` на схеме
 `robolab://` молчит, потому что страницу сюда пускает только этот код.
 */
struct RequiresAccess: ViewModifier {
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss

    func body(content: Content) -> some View {
        Group {
            if session.state == .ready {
                content
            } else {
                Palette.bg.ignoresSafeArea()
            }
        }
        .onChange(of: session.state) { _, state in
            if state != .ready { dismiss() }
        }
    }
}

extension View {
    func requiresAccess() -> some View { modifier(RequiresAccess()) }
}

/// Главный экран: места из веба, каждое своей живой страницей (`WebPlaces`).
/// Account controls and hardware lessons keep their native presentation.
private struct WebHomeView: View {
    @Environment(Session.self) private var session

    var body: some View {
        // Другой ребёнок — другие страницы: прогресс и игры у каждого свои.
        WebPlacesScreen()
            .id(session.activeChildId)
    }
}

private struct WebPlacesScreen: View {
    @Environment(Session.self) private var session
    @State private var places = WebPlaces()
    @State private var current: WebPlace = .path
    @State private var openLesson: Lesson?
    @State private var showParent = false
    @State private var showMake = false

    var body: some View {
        WebPlacesView(places: places, current: current)
            .accessibilityIdentifier("home.experience")
            .ignoresSafeArea()
            .onAppear {
                places.onSwitch = { current = places.current }
                places.onNative = navigate
            }
            .fullScreenCover(item: $openLesson, onDismiss: refresh) { LessonView(lesson: $0) }
            .fullScreenCover(isPresented: $showMake, onDismiss: refresh) { MakeView() }
            .sheet(isPresented: $showParent, onDismiss: refresh) { ParentGateView() }
            .onChange(of: session.progress) { _, _ in refresh() }
            .onChange(of: session.activeChild?.champion) { _, _ in refresh() }
    }

    private func refresh() { places.resumeAll() }

    private func navigate(_ url: URL) -> Bool {
        switch url.path {
        case "/lesson.html":
            guard let id = URLComponents(url: url, resolvingAgainstBaseURL: false)?
                .queryItems?.first(where: { $0.name == "lesson" })?.value,
                  let lesson = Curriculum.lesson(id: id) else { return false }
            openLesson = lesson
            return true
        case "/account.html":
            showParent = true
            return true
        case "/make.html":
            showMake = true
            return true
        default:
            return false
        }
    }
}
