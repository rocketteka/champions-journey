import FirebaseAuth
import FirebaseFirestore
import Foundation

/**
 Мост Бипа-помощника: вопрос ребёнка из веба — в очередь Firestore и обратно.

 В браузере страница сама кладёт документ `users/{uid}/asks/{id}` и ждёт
 ответа воркера по подписке (`src/assist/queue.ts`). Внутри приложения у
 страницы нет сессии Firebase — вход держит нативная часть, — и без этого
 моста Бип на iPad молчал: «Я тебя сейчас не слышу», и только ответы без
 модели. Теперь документ пишет приложение от имени родителя, ждёт `done`
 или `failed` и возвращает странице то же, что она читала бы сама.

 Правила базы те же: создать может только владелец, только `queued`, без
 `say` и `calls`; читать — владелец. Мост ничего сверх этого не умеет:
 ни стереть переписку, ни включить Бипа — это родительский раздел.
 */
final class AssistBridge {
    /// Сколько ждать ответа воркера. Столько же в вебе (`WAIT_MS`).
    private let waitSeconds: TimeInterval = 25
    /// Срок жизни вопроса — как у веба: тридцать дней, стирает TTL-политика.
    private let ttlDays: Double = 30

    func handle(_ body: [String: Any], reply: @escaping (Result<[String: Any], Error>) -> Void) {
        switch body["method"] as? String {
        case "who":
            Task { @MainActor in
                let session = Session.shared
                reply(.success([
                    "signedIn": Auth.auth().currentUser != nil,
                    "assist": session.parent?.assist ?? false,
                ]))
            }

        case "ask":
            Task { @MainActor in
                guard let user = Auth.auth().currentUser else {
                    // Не вошёл — это состояние, а не поломка: страница ответит сама, без модели.
                    reply(.success(["signedIn": false]))
                    return
                }
                guard let moduleId = body["moduleId"] as? String,
                      let mode = body["mode"] as? String,
                      let prompt = body["prompt"] as? String, !prompt.isEmpty,
                      let snapshot = body["snapshot"] as? [String: Any] else {
                    reply(.failure(BridgeTrouble.message("мост Бипа: не понял вопрос")))
                    return
                }
                do {
                    let answer = try await self.ask(
                        uid: user.uid,
                        fields: [
                            "childId": body["childId"] as? String ?? NSNull(),
                            "moduleId": moduleId,
                            "moduleVersion": body["moduleVersion"] as? Int ?? 1,
                            "lessonId": body["lessonId"] as? String ?? NSNull(),
                            "mode": mode,
                            "prompt": String(prompt.prefix(1000)),
                            "snapshot": snapshot,
                            "history": (body["history"] as? [[String: Any]] ?? []).suffix(3).map { $0 },
                            "status": "queued",
                            "say": NSNull(),
                            "calls": NSNull(),
                            "error": NSNull(),
                            "at": FieldValue.serverTimestamp(),
                            "expiresAt": Timestamp(date: Date().addingTimeInterval(self.ttlDays * 86_400)),
                        ]
                    )
                    reply(.success(answer))
                } catch {
                    reply(.failure(BridgeTrouble.message("вопрос не дошёл: \(error.localizedDescription)")))
                }
            }

        default:
            reply(.failure(BridgeTrouble.message("мост Бипа не знает такого метода")))
        }
    }

    /// Положить вопрос и дождаться ответа воркера — подпиской, не опросом.
    private func ask(uid: String, fields: [String: Any]) async throws -> [String: Any] {
        let ref = Firestore.firestore().collection("users").document(uid).collection("asks").document()
        try await ref.setData(fields)

        return try await withCheckedThrowingContinuation { continuation in
            var settled = false
            var listener: ListenerRegistration?
            let finish: ([String: Any]) -> Void = { payload in
                guard !settled else { return }
                settled = true
                listener?.remove()
                continuation.resume(returning: payload)
            }
            listener = ref.addSnapshotListener { snap, error in
                if let error {
                    finish(Self.failed("Не получилось спросить. Попробуй ещё раз.", retry: true, grown: error.localizedDescription))
                    return
                }
                guard let snap, snap.exists, let data = snap.data() else {
                    finish(Self.failed("Вопрос куда-то делся. Спроси ещё раз.", retry: true, grown: nil))
                    return
                }
                let status = data["status"] as? String ?? "queued"
                if status == "done" || status == "failed" {
                    finish(Self.plist(data, status: status))
                }
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + waitSeconds) {
                finish(Self.failed("Бип задумался и молчит. Спроси ещё раз.", retry: true, grown: "нет ответа за отведённое время"))
            }
        }
    }

    private static func failed(_ message: String, retry: Bool, grown: String?) -> [String: Any] {
        ["signedIn": true, "status": "failed", "error": message, "canRetry": retry, "grown": grown ?? NSNull()]
    }

    /// Документ в том виде, в каком его читает `queue.ts`; всё, что не сериализуется в plist, — вон.
    private static func plist(_ data: [String: Any], status: String) -> [String: Any] {
        var out: [String: Any] = ["signedIn": true, "status": status]
        for key in ["say", "focus", "calls", "verdict", "error", "canRetry", "grown", "dropped", "usage", "modelMs"] {
            if let value = data[key] { out[key] = clean(value) }
        }
        return out
    }

    private static func clean(_ value: Any) -> Any {
        switch value {
        case let ts as Timestamp: return ts.dateValue().timeIntervalSince1970 * 1000
        case let dict as [String: Any]: return dict.mapValues(clean)
        case let list as [Any]: return list.map(clean)
        case is NSNull, is String, is NSNumber, is Bool, is Int, is Double: return value
        default: return String(describing: value)
        }
    }
}
