import FirebaseAuth
import FirebaseFirestore
import FirebaseStorage
import Foundation

/**
 Мост ролика урока: страница спрашивает, где лежит видео, а отвечает Storage.

 Ролики закрыты оплатой в `storage.rules` (папка `films`), и у страницы внутри
 приложения нет своей сессии Firebase, чтобы их получить. Есть она у нативной
 части: здесь читается документ `films/{урок}` — единственный источник правды
 о роликах (docs/FIREBASE.md) — и у Storage просится ссылка правами родителя.
 Ссылка живёт с токеном, который выдан именно этому зрителю после проверки
 правил; сам файл никуда не копируется.

 Поменять ролик после выпуска — загрузить файл и поправить документ
 (`scripts/lesson-films/film/publish.mjs`), приложение пересобирать не нужно.

 Нет документа или ролика на этом языке — отвечаем пустым объектом: страница
 покажет честную заглушку, а не красный текст.
 */
final class FilmBridge {
    private static var refreshedToken = false
    func handle(_ body: [String: Any], reply: @escaping (Result<[String: Any], Error>) -> Void) {
        guard body["method"] as? String == "film", let lessonId = body["lessonId"] as? String else {
            reply(.failure(BridgeTrouble.message("мост ролика не знает такого метода")))
            return
        }
        let wanted = body["lang"] as? String ?? "ru"
        Task {
            do {
                // Клейм `approved` появляется в токене только после обновления;
                // обновляем принудительно один раз за запуск, чтобы свежее
                // одобрение не ждало час.
                if !Self.refreshedToken, let user = Auth.auth().currentUser {
                    _ = try? await user.getIDTokenResult(forcingRefresh: true)
                    Self.refreshedToken = true
                }
                let snapshot = try await Firestore.firestore().collection("films").document(lessonId).getDocument()
                guard snapshot.exists, let data = snapshot.data() else {
                    NSLog("[film] %@: no document films/%@ (signed in: %@)", lessonId, lessonId, Auth.auth().currentUser?.uid ?? "nobody")
                    reply(.success([:]))
                    return
                }
                // Просили английский, а есть только русский — отдаём русский: ролик лучше, чем заглушка.
                let entry = (data[wanted] ?? data["ru"] ?? data["en"]) as? [String: Any]
                guard let path = entry?["path"] as? String else {
                    NSLog("[film] %@: no %@ entry with a path", lessonId, wanted)
                    reply(.success([:]))
                    return
                }
                let url = try await Storage.storage().reference(withPath: path).downloadURL()
                var payload: [String: Any] = ["url": url.absoluteString]
                if let seconds = entry?["seconds"] as? Int { payload["seconds"] = seconds }
                if let poster = entry?["poster"] as? String,
                   let posterURL = try? await Storage.storage().reference(withPath: poster).downloadURL() {
                    payload["poster"] = posterURL.absoluteString
                }
                NSLog("[film] %@: ok %@", lessonId, url.absoluteString.prefix(80) as CVarArg)
                reply(.success(payload))
            } catch {
                NSLog("[film] %@: FAILED (signed in: %@): %@", lessonId, Auth.auth().currentUser?.uid ?? "nobody", error.localizedDescription)
                reply(.failure(BridgeTrouble.message("ролик не отдался: \(error.localizedDescription)")))
            }
        }
    }
}
