import Foundation
import WebKit

/**
 Мост прогресса между уроком в WKWebView и нативной картой.

 На iOS звёзды и карта живут в нативной части, а веб внутри приложения играет
 только сам урок. Поэтому урок ничего не хранит: он спрашивает, где ребёнок
 остановился, и сообщает, что прошёл. Всё остальное решает `Session`.

 В браузере тот же самый урок работает ровно как раньше, через localStorage и
 свою синхронизацию: мост там просто отсутствует, и веб этого даже не замечает.
 */
final class ProgressBridge {
    func handle(_ body: [String: Any], reply: @escaping (Result<[String: Any], Error>) -> Void) {
        let session = Session.shared

        switch body["method"] as? String {
        case "load":
            // Урок спрашивает при открытии: чей прогресс и какой.
            Task { @MainActor in
                reply(.success([
                    "lessons": session.progress.firestoreMap,
                    "childId": session.activeChildId ?? "",
                    "champion": session.champion.id,
                ]))
            }

        case "stage":
            guard let lessonId = body["lessonId"] as? String,
                  let raw = body["stage"] as? String,
                  let stage = LessonStage(rawValue: raw) else {
                reply(.failure(BridgeTrouble.message("мост прогресса: не понял часть урока")))
                return
            }
            Task { @MainActor in
                session.mark(lessonId: lessonId, stage: stage)
                reply(.success([:]))
            }

        case "step":
            guard let lessonId = body["lessonId"] as? String,
                  let step = body["step"] as? Int else {
                reply(.failure(BridgeTrouble.message("мост прогресса: не понял шаг")))
                return
            }
            Task { @MainActor in
                session.remember(lessonId: lessonId, step: step)
                reply(.success([:]))
            }

        case "sync":
            // Урок прислал свою карту целиком — сливаем, ничего не теряя.
            guard let lessons = body["lessons"] as? [String: Any] else {
                reply(.failure(BridgeTrouble.message("мост прогресса: не понял карту")))
                return
            }
            Task { @MainActor in
                session.merge(lessons: lessons)
                if let champion = body["champion"] as? String, champion != session.champion.id {
                    session.chooseChampion(champion)
                }
                reply(.success([:]))
            }

        default:
            reply(.failure(BridgeTrouble.message("мост прогресса не знает такого метода")))
        }
    }
}

enum BridgeTrouble: LocalizedError {
    case message(String)
    var errorDescription: String? {
        switch self { case .message(let text): return text }
    }
}
