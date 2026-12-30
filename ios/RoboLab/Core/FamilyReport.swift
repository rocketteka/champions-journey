import FirebaseFirestore
import Foundation
import Observation

/**
 Всё, что родительский раздел показывает про детей.

 Отдельно от `Session`, и намеренно: `Session` держит то, без чего приложение
 не работает — вход, оплату, активного ребёнка и его прогресс. Отчёт нужен
 только когда родитель зашёл посмотреть, и грузить его на каждом старте
 приложения ради экрана, который открывают раз в неделю, незачем.

 Прогресс здесь читается из облака, а не из `Session.progress`. Это важно:
 в сессии лежит прогресс того ребёнка, который сейчас за планшетом, а второй
 ребёнок мог вообще ни разу не заниматься на этом устройстве. Родитель обязан
 видеть обоих одинаково подробно, поэтому источник — Firestore.
 */
@Observable
final class FamilyReport {
    private(set) var stats: [String: StudyStats] = [:]
    private(set) var progress: [String: Progress] = [:]
    private(set) var events: [FamilyEvent] = []
    private(set) var loading = true

    var unread: Int { events.filter { !$0.read }.count }

    private var listener: ListenerRegistration?
    private let uid: String

    init(uid: String) {
        self.uid = uid
    }

    deinit { listener?.remove() }

    /// Лента живая: второй родитель на своём телефоне отметит прочитанным, и
    /// значок обязан погаснуть здесь сам.
    func start(children: [Child]) {
        listener?.remove()
        listener = Events.ref(uid: uid)
            .order(by: "at", descending: true)
            .limit(to: 100)
            .addSnapshotListener { [weak self] snap, _ in
                guard let self else { return }
                events = (snap?.documents ?? []).compactMap { FamilyEvent(id: $0.documentID, data: $0.data()) }
                Notifier.badge(unread)
            }

        Task { await load(children: children) }
    }

    /// Разовое чтение, а не подписка: цифры за прошлые дни не меняются, пока
    /// родитель на них смотрит, а держать по два слушателя на ребёнка — платить
    /// за живость, которая никому не нужна.
    private func load(children: [Child]) async {
        await withTaskGroup(of: (String, StudyStats?, Progress?).self) { group in
            for child in children {
                group.addTask { [uid] in
                    async let timeSnap = try? await StudyTime.ref(uid: uid, childId: child.id).getDocument()
                    async let progressSnap = try? await Firestore.firestore()
                        .collection("users").document(uid)
                        .collection("children").document(child.id)
                        .collection("progress").document(Curriculum.semester.id)
                        .getDocument()

                    let stats = await (timeSnap?.data()).map(StudyStats.init)
                    let lessons = await (progressSnap?.data()?["lessons"] as? [String: [String: Any]]) ?? [:]
                    return (child.id, stats, Progress(cloud: lessons))
                }
            }
            for await (id, stat, prog) in group {
                if let stat { stats[id] = stat }
                if let prog { progress[id] = prog }
            }
        }
        loading = false
    }

    func markAllRead() {
        guard !uid.isEmpty else { return }
        Events.markRead(uid: uid, events: events)
    }

    #if DEBUG
    /**
     Отчёт для `-demo`: родительский раздел иначе не открыть, не входя в Google.

     Цифры не выдуманы, а выведены из того же прогресса, что и в `startDemo`:
     ролик на полторы минуты посмотрен, сборка идёт второй день и стоит на шестом
     шаге. Приукрашивать демо — значит доводить экран, которого ни у кого нет.
     */
    static func demo(childId: String) -> FamilyReport {
        let report = FamilyReport(uid: "")
        var stats = StudyStats()
        let today = StudyTime.day()
        let yesterday = StudyTime.day(Calendar.current.date(byAdding: .day, value: -1, to: .now) ?? .now)
        stats.days = [yesterday: 640, today: 515]
        stats.lessons = ["mine-railway": ["watch": 95, "build": 1060]]
        stats.total = 1155
        report.stats = [childId: stats]
        report.progress = [childId: Progress(lessons: [
            "mine-railway": LessonProgress(watch: true, build: false, code: false, step: 6),
        ])]
        report.events = [
            FamilyEvent(id: "stage_demo_mine-railway_watch", data: [
                "childId": childId, "kind": "stage", "lessonId": "mine-railway",
                "stage": "watch", "read": false,
            ]),
        ].compactMap { $0 }
        report.loading = false
        return report
    }
    #endif
}

extension Progress {
    /// Из карты, как её отдаёт Firestore. Тот же разбор, что и в `sync.ts`.
    init(cloud raw: [String: [String: Any]]) {
        self.init(lessons: raw.mapValues { value in
            LessonProgress(
                watch: value["watch"] as? Bool ?? false,
                build: value["build"] as? Bool ?? false,
                code: value["code"] as? Bool ?? false,
                step: value["step"] as? Int ?? 0
            )
        })
    }
}
