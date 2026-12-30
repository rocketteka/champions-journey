import FirebaseAuth
import FirebaseFirestore
import Foundation
import Observation

/**
 Одно место, где сходятся вход, оплата, дети и прогресс.

 Экраны не знают ни про Firebase, ни про Firestore: они смотрят на `state` и
 рисуют то, что там написано. Состояние живое — админ ставит `approved` руками
 в консоли, пока родитель смотрит на «ждём подтверждения оплаты», и экран
 обязан открыться сам, без просьбы перезапустить приложение.

 Прогресс здесь же, а не в вебе: карта пути на iOS нативная, звёзды рисует
 она, и держать их за стеклом WKWebView было бы странно. Урок остаётся вебом
 и сообщает о пройденных частях через мост.
 */

struct Parent {
    var email: String?
    var displayName: String?
    var photoURL: String?
    /// Оплачено. Ставит админ, клиент не может.
    var approved = false
    /// Сколько мест куплено. Тоже админ.
    var childrenCount = 1
    var childrenUsed = 0
    /// Бип-помощник включён: согласие родителя, что вопросы ребёнка и снимок
    /// его экрана уезжают в модель. Проверяет воркер, клиент только показывает.
    var assist = false
    /// `parent` или `admin`. Админ проходит без оплаты — как в вебе (`backend/guard.ts`).
    var role = "parent"
    /// Все уроки открыты (ставит админ): демо, показ, разработчик.
    var unlockAll = false

    var seatsLeft: Int { max(0, childrenCount - childrenUsed) }

    /// Можно ли дальше экранов входа и ожидания. Одно правило с вебом.
    var hasAccess: Bool { approved || role == "admin" }

    init(_ data: [String: Any]) {
        role = data["role"] as? String ?? "parent"
        email = data["email"] as? String
        displayName = data["displayName"] as? String
        photoURL = data["photoURL"] as? String
        approved = data["approved"] as? Bool ?? false
        childrenCount = data["childrenCount"] as? Int ?? 1
        childrenUsed = data["childrenUsed"] as? Int ?? 0
        assist = data["assist"] as? Bool ?? false
        unlockAll = data["unlockAll"] as? Bool ?? false
    }
}

struct Child: Identifiable, Hashable {
    let id: String
    var name: String
    var birthYear: Int?
    var champion: String
    var championChosen: Bool
    var createdAt: Date

    init?(id: String, data: [String: Any]) {
        guard data["archived"] as? Bool != true else { return nil }
        self.id = id
        name = data["name"] as? String ?? ""
        birthYear = data["birthYear"] as? Int
        champion = data["champion"] as? String ?? Champions.defaultId
        championChosen = data["championChosen"] as? Bool ?? false
        createdAt = (data["createdAt"] as? Timestamp)?.dateValue() ?? .distantPast
    }
}

enum SessionState: Equatable {
    /// Ещё не знаем, вошёл ли. Показываем заставку, а не экран входа: иначе он мигнёт.
    case loading
    case signedOut
    /// Вошёл, но оплата не подтверждена.
    case unapproved
    /// Оплачено, но ни одного ребёнка ещё не завели.
    case onboarding
    /// Всё готово: ребёнок выбран, карта открыта.
    case ready
}

@Observable
final class Session {
    static let shared = Session()

    private(set) var state: SessionState = .loading
    private(set) var user: User?
    private(set) var parent: Parent?
    private(set) var children: [Child] = []
    private(set) var progress = Progress()
    private(set) var activeChildId: String?
    /// Последняя ошибка входа. Отмена окна сюда не попадает — это не ошибка.
    var trouble: String?

    var activeChild: Child? { children.first { $0.id == activeChildId } }
    var champion: Champion { Champions.named(activeChild?.champion ?? Champions.defaultId) }
    var stage: Stage { Champions.stage(done: progress.doneCount) }

    /// Вычисляемое, а не хранимое, и это принципиально: `Session.shared`
    /// создаётся инициализатором свойства в `RoboLabApp`, а он выполняется
    /// раньше тела `init()`, где зовётся `FirebaseApp.configure()`. Хранимое
    /// `Firestore.firestore()` попадало бы туда до настройки и роняло
    /// приложение на старте. `Firestore.firestore()` и так отдаёт один и тот
    /// же экземпляр, так что обращение здесь ничего не стоит.
    private var db: Firestore { Firestore.firestore() }
    private var authHandle: AuthStateDidChangeListenerHandle?
    private var parentListener: ListenerRegistration?
    private var childrenListener: ListenerRegistration?
    private var progressListener: ListenerRegistration?

    /// Кого выбрали в прошлый раз: между запусками ребёнок меняться не должен.
    private let pickedKey = "robolab.child.picked"

    private init() {}

    func start() {
        #if DEBUG
        if JourneyDemo.enabled {
            startDemo()
            progress = Progress(lessons: [
                "dimetrodon": LessonProgress(watch: true, build: true, code: true),
                "sauropod": LessonProgress(watch: true, build: true, code: true),
                "plesiosaurus": LessonProgress(watch: true),
            ])
            return
        }
        // Карту нельзя доводить, если каждый запуск требует настоящего входа
        // через Google. С `-demo` в схеме запуска приложение открывается сразу
        // на карте с выдуманным ребёнком и парой пройденных уроков.
        // Только в отладочной сборке: в релиз этот код не попадает вовсе.
        if ProcessInfo.processInfo.arguments.contains("-demo") {
            startDemo()
            return
        }
        #endif
        guard authHandle == nil else { return }
        authHandle = Auth.auth().addStateDidChangeListener { [weak self] _, user in
            guard let self else { return }
            let switched = self.user?.uid != user?.uid
            self.user = user
            self.detach()
            // Другой человек — прежнее «готово» ему не принадлежит. Без сброса
            // карта с детьми прошлого аккаунта стояла бы открытой, пока не
            // придёт документ нового родителя.
            if switched, user != nil {
                self.parent = nil
                self.children = []
                self.progress = Progress()
                self.activeChildId = nil
                self.state = .loading
            }
            guard let user else {
                self.children = []
                self.parent = nil
                self.progress = Progress()
                self.activeChildId = nil
                self.state = .signedOut
                return
            }
            Task { await self.ensureUserDoc(user) }
            // Пуш привязывается к тому, кто вошёл: токен устройства должен
            // лежать у нужного родителя, иначе уведомления про чужих детей.
            Task { @MainActor in
                Push.shared.attach(uid: user.uid)
                await Push.shared.registerIfAllowed()
            }
            self.watchParent(uid: user.uid)
            self.watchChildren(uid: user.uid)
        }
    }

    // MARK: - Вход

    func signIn(_ provider: SignInProvider) async {
        trouble = nil
        do {
            let credential = provider == .google
                ? try await SocialAuth.google()
                : try await SocialAuth.apple()
            try await Auth.auth().signIn(with: credential)
        } catch let error as AuthTrouble {
            // У отмены нет текста: человек просто закрыл окно.
            if case .cancelled = error { return }
            trouble = error.errorDescription
        } catch {
            trouble = error.localizedDescription
        }
    }

    func signOut() {
        // Токен отвязываем до выхода: после `signOut` правила Firestore уже не
        // пустят к документу, и адрес этого устройства остался бы у родителя
        // навсегда — вместе с уведомлениями про детей, которых тут больше нет.
        MainActor.assumeIsolated { Push.shared.detach() }
        try? Auth.auth().signOut()
        UserDefaults.standard.removeObject(forKey: pickedKey)
    }

    enum SignInProvider { case google, apple }

    /// Заводим документ родителя при первом входе. Не `merge`: слепая запись
    /// затирала бы `approved` дефолтом на каждом входе, то есть снимала оплату.
    private func ensureUserDoc(_ user: User) async {
        let ref = db.collection("users").document(user.uid)
        let snap = try? await ref.getDocument()
        if snap?.exists == true {
            try? await ref.updateData([
                "email": user.email as Any,
                "displayName": user.displayName as Any,
                "photoURL": user.photoURL?.absoluteString as Any,
                "lastSeenAt": FieldValue.serverTimestamp(),
                "updatedAt": FieldValue.serverTimestamp(),
            ])
            return
        }
        try? await ref.setData([
            "email": user.email as Any,
            "displayName": user.displayName as Any,
            "photoURL": user.photoURL?.absoluteString as Any,
            "providers": user.providerData.map(\.providerID),
            "locale": Locale.current.language.languageCode?.identifier ?? "ru",
            "role": "parent",
            "approved": false,
            "childrenCount": 1,
            "childrenUsed": 0,
            "createdAt": FieldValue.serverTimestamp(),
            "updatedAt": FieldValue.serverTimestamp(),
            "lastSeenAt": FieldValue.serverTimestamp(),
        ])
    }

    // MARK: - Подписки

    private func watchParent(uid: String) {
        parentListener = db.collection("users").document(uid)
            .addSnapshotListener(includeMetadataChanges: true) { [weak self] snap, _ in
                guard let self else { return }
                guard let snap else {
                    // Правила не пустили к своему же документу — значит, и
                    // дальше пускать не за что.
                    self.revoke()
                    return
                }
                guard snap.exists else {
                    // Кэш документа не знает — это «ещё не ответил сервер»,
                    // а не «нет доступа». Ждём, иначе мигнёт экран ожидания.
                    if !snap.metadata.isFromCache { self.revoke() }
                    return
                }
                self.parent = snap.data().map(Parent.init)
                self.progress.unlockAll = self.parent?.unlockAll ?? false
                self.settle()
            }
    }

    /// Документа родителя нет или его не отдают: доступа нет, что бы ни было
    /// открыто до этого.
    private func revoke() {
        parent = nil
        progressListener?.remove(); progressListener = nil
        activeChildId = nil
        state = .unapproved
    }

    private func watchChildren(uid: String) {
        childrenListener = db.collection("users").document(uid).collection("children")
            .addSnapshotListener { [weak self] snap, _ in
                guard let self else { return }
                self.children = (snap?.documents ?? [])
                    .compactMap { Child(id: $0.documentID, data: $0.data()) }
                    .sorted { $0.createdAt < $1.createdAt }
                self.settle()
            }
    }

    private func settle() {
        guard let parent, let user else { return }
        guard parent.hasAccess else {
            // Оплату сняли посреди урока: прогресс чужого теперь ребёнка
            // слушать незачем, а при возврате оплаты `settle` подпишется заново.
            progressListener?.remove(); progressListener = nil
            activeChildId = nil
            state = .unapproved
            return
        }

        let remembered = UserDefaults.standard.string(forKey: pickedKey)
        let chosen = children.first { $0.id == remembered } ?? children.first
        guard let chosen else { state = .onboarding; return }

        if activeChildId != chosen.id {
            activeChildId = chosen.id
            UserDefaults.standard.set(chosen.id, forKey: pickedKey)
            watchProgress(uid: user.uid, childId: chosen.id)
        }
        state = .ready
    }

    private func watchProgress(uid: String, childId: String) {
        progressListener?.remove()
        progressListener = progressRef(uid: uid, childId: childId)
            .addSnapshotListener { [weak self] snap, _ in
                guard let self else { return }
                let map = snap?.data()?["lessons"] as? [String: Any] ?? [:]
                // Сливаем, а не подменяем: локальные отметки, не успевшие уйти
                // в облако, обязаны пережить приход снимка.
                self.progress = self.progress.merged(with: Progress(firestore: map))
                self.progress.unlockAll = self.parent?.unlockAll ?? false
            }
    }

    private func progressRef(uid: String, childId: String) -> DocumentReference {
        db.collection("users").document(uid)
            .collection("children").document(childId)
            .collection("progress").document(Curriculum.semester.id)
    }

    private func detach() {
        parentListener?.remove(); parentListener = nil
        childrenListener?.remove(); childrenListener = nil
        progressListener?.remove(); progressListener = nil
    }

    // MARK: - Дети

    func pick(_ child: Child) {
        guard let uid = user?.uid, child.id != activeChildId else { return }
        activeChildId = child.id
        UserDefaults.standard.set(child.id, forKey: pickedKey)
        progress = Progress()
        watchProgress(uid: uid, childId: child.id)
    }

    /// Ребёнок заводится батчем: документ плюс инкремент занятых мест.
    /// Правило смотрит на состояние после батча и сверх оплаченного не пустит.
    func createChild(name: String, birthYear: Int?) async throws {
        guard let uid = user?.uid else { return }
        let ref = db.collection("users").document(uid).collection("children").document()
        let batch = db.batch()
        batch.setData([
            "name": name.trimmingCharacters(in: .whitespacesAndNewlines),
            "birthYear": birthYear as Any,
            "champion": Champions.defaultId,
            "championChosen": false,
            "archived": false,
            "createdAt": FieldValue.serverTimestamp(),
            "updatedAt": FieldValue.serverTimestamp(),
        ], forDocument: ref)
        batch.updateData([
            "childrenUsed": FieldValue.increment(Int64(1)),
            "updatedAt": FieldValue.serverTimestamp(),
        ], forDocument: db.collection("users").document(uid))
        try await batch.commit()
    }

    /// Включить или выключить Бипа-помощника. То же поле, что ставит веб-кабинет
    /// (`users/{uid}.assist`); без него воркер отвечает отказом до модели.
    func setAssist(_ on: Bool) async throws {
        guard let uid = user?.uid else { return }
        try await db.collection("users").document(uid).updateData([
            "assist": on,
            "updatedAt": FieldValue.serverTimestamp(),
        ])
    }

    /// Сколько раз Бип помогал сегодня — из счётчика квоты. День считается
    /// по Казахстану (UTC+5), как в вебе и на воркере.
    func assistCountToday() async -> Int {
        guard let uid = user?.uid else { return 0 }
        let formatter = DateFormatter()
        formatter.dateFormat = "yyyy-MM-dd"
        formatter.timeZone = TimeZone(secondsFromGMT: 5 * 3600)
        let day = formatter.string(from: Date())
        let snap = try? await db.collection("users").document(uid).collection("quota").document(day).getDocument()
        return snap?.data()?["asks"] as? Int ?? 0
    }

    func chooseChampion(_ id: String) {
        guard let uid = user?.uid, let childId = activeChildId else { return }
        db.collection("users").document(uid).collection("children").document(childId)
            .updateData(["champion": id, "championChosen": true,
                         "updatedAt": FieldValue.serverTimestamp()])
    }

    // MARK: - Прогресс

    /// Часть урока пройдена. Зовётся мостом из урока и сразу же рисуется:
    /// звезда должна появиться в тот же миг, а не когда ответит сеть.
    func mark(lessonId: String, stage: LessonStage) {
        var entry = progress[lessonId]
        guard !entry.has(stage) else { return }
        let grewFrom = Champions.stage(done: progress.doneCount)
        entry.mark(stage)
        progress[lessonId] = entry
        push()
        note(lessonId: lessonId, stage: stage, grewFrom: grewFrom)
    }

    /**
     Рассказать родителю о том, что сейчас произошло.

     Здесь, а не в экране урока: часть можно закрыть и из веб-редактора через
     мост, и повторять запись событий во втором месте — верный способ получить
     две разные ленты. `mark` — единственная дверь, через которую звезда
     появляется, поэтому запись висит на ней.
     */
    private func note(lessonId: String, stage: LessonStage, grewFrom: Stage) {
        guard let uid = user?.uid, let child = activeChild else { return }
        Events.record(uid: uid, child: child, kind: .stage, lessonId: lessonId, stage: stage)

        if progress[lessonId].done {
            Events.record(uid: uid, child: child, kind: .lesson, lessonId: lessonId)
        }
        let grewTo = Champions.stage(done: progress.doneCount)
        if grewTo > grewFrom {
            Events.record(uid: uid, child: child, kind: .grew, n: grewTo)
        }
        if progress.doneCount == Curriculum.lessons.count {
            Events.record(uid: uid, child: child, kind: .semester)
        }
    }

    func remember(lessonId: String, step: Int) {
        var entry = progress[lessonId]
        guard step > entry.step else { return }
        entry.step = step
        progress[lessonId] = entry
        push()
    }

    /// Приняли карту целиком (урок прислал своё состояние). Сливаем.
    func merge(lessons: [String: Any]) {
        let incoming = Progress(firestore: lessons)
        let merged = progress.merged(with: incoming)
        guard merged != progress else { return }
        progress = merged
        push()
    }

    #if DEBUG
    private func startDemo() {
        parent = Parent(["approved": true, "childrenCount": 2, "childrenUsed": 1,
                         "email": "demo@champions.kz", "displayName": "Демо"])
        children = [Child(id: "demo", data: [
            "name": "Алиса", "champion": "ryzhik", "championChosen": true,
            "archived": false, "createdAt": Timestamp(date: .now),
        ])].compactMap { $0 }
        activeChildId = "demo"
        // Ровно то, что видит настоящий ребёнок сейчас: готов один урок,
        // ролик посмотрен, сборка в процессе. Приукрашивать демо-данные —
        // значит доводить экран, которого ни у кого нет.
        progress = Progress(lessons: [
            "mine-railway": LessonProgress(watch: true, build: false, code: false, step: 6),
        ])
        state = .ready
    }
    #endif

    private func push() {
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("-demo") || JourneyDemo.enabled { return }
        #endif

        guard let uid = user?.uid, let childId = activeChildId else { return }
        progressRef(uid: uid, childId: childId).setData([
            "lessons": progress.firestoreMap,
            "updatedAt": FieldValue.serverTimestamp(),
        ], merge: true)
    }
}
