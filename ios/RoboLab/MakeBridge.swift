import FirebaseAuth
import Foundation
import UIKit

/**
 Мост мастерской: страница спрашивает, кто вошёл.

 Зачем он вообще нужен. В браузере страница сама держит сессию Firebase и
 берёт токен из SDK. Внутри приложения сессии у неё нет и быть не может: вход
 держит нативная часть (`Core/Session.swift`), а веб отдаётся по своей схеме
 `robolab://app/`, где ни всплывающее окно входа, ни редирект не работают.

 Без токена мастерская мертва: облачная функция отвечает 401 всем, у кого его
 нет, и правильно делает — за каждой генерацией стоят деньги.

 Отдаём ровно три вещи и ничего больше: сам токен, кого он представляет и
 какой ребёнок сейчас выбран. Пароля и `refreshToken` здесь нет и не будет —
 страница должна уметь обратиться к нашему серверу, а не войти заново.
 */
final class MakeBridge {
    /// Держим у моста, а не создаём на каждый запрос: внутри живой
    /// аудиодвижок, и второй такой же начал бы спорить за микрофон.
    private let listener = Listener()

    func handle(_ body: [String: Any], reply: @escaping (Result<[String: Any], Error>) -> Void) {
        switch body["method"] as? String {
        case "who":
            Task { @MainActor in
                let session = Session.shared
                guard let user = Auth.auth().currentUser else {
                    // Не вошёл — это не ошибка, а состояние. Страница покажет
                    // «родителю нужно войти», а не полосу с красным текстом.
                    reply(.success(["signedIn": false]))
                    return
                }
                do {
                    // Свежий токен просим у SDK, а не храним у себя: он живёт
                    // час, и закэшированный протух бы ровно посреди лепки.
                    let token = try await user.getIDToken()
                    reply(.success([
                        "signedIn": true,
                        "token": token,
                        "uid": user.uid,
                        "childId": session.activeChildId ?? "",
                    ]))
                } catch {
                    reply(.failure(BridgeTrouble.message("не получилось обновить токен: \(error.localizedDescription)")))
                }
            }

        case "listen":
            /*
             Послушать ребёнка и вернуть фразу.

             В WKWebView `webkitSpeechRecognition` объявлен, но не работает: у
             встроенного веба нет своего разрешения на микрофон. Поэтому слушает
             система, а странице приходит готовый текст.

             Отказ — это не ошибка моста, а состояние: страница на него отвечает
             «не слышу микрофон, давай напишем», а не полосой красного текста.
            */
            listener.listen { result in
                switch result {
                case .success(let said):
                    reply(.success(["heard": true, "text": said]))
                case .failure(let error):
                    reply(.success([
                        "heard": false,
                        "why": error.localizedDescription,
                    ]))
                }
            }

        case "save":
            /*
             Отдать файл наружу.

             В WKWebView ссылка с `download` не работает вовсе: нажатие просто
             ничего не делает, ошибки при этом нет — снаружи это выглядит как
             мёртвая кнопка. Скачивания там нет как механизма, поэтому файл
             уходит в системный лист «Поделиться».

             Это же и есть сегодняшний путь на принтер: из листа модель
             сохраняется в «Файлы» или сразу открывается в приложении Bambu,
             которое умеет нарезать у себя.
             */
            guard let name = body["name"] as? String,
                  let base64 = body["data"] as? String,
                  let data = Data(base64Encoded: base64) else {
                reply(.failure(BridgeTrouble.message("мост мастерской: не понял файл")))
                return
            }
            Task { @MainActor in
                do {
                    let url = FileManager.default.temporaryDirectory.appendingPathComponent(name)
                    try data.write(to: url, options: .atomic)
                    guard let presenter = Self.topViewController() else {
                        reply(.failure(BridgeTrouble.message("некуда показать лист «Поделиться»")))
                        return
                    }
                    let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
                    // На iPad лист обязан из чего-то расти, иначе приложение
                    // падает: у popover должен быть источник.
                    if let pop = sheet.popoverPresentationController {
                        pop.sourceView = presenter.view
                        pop.sourceRect = CGRect(
                            x: presenter.view.bounds.midX,
                            y: presenter.view.bounds.maxY - 80,
                            width: 1, height: 1
                        )
                        pop.permittedArrowDirections = [.down]
                    }
                    presenter.present(sheet, animated: true)
                    reply(.success(["shared": true]))
                } catch {
                    reply(.failure(BridgeTrouble.message("файл не сохранился: \(error.localizedDescription)")))
                }
            }

        default:
            reply(.failure(BridgeTrouble.message("мост мастерской: не понял \(body["method"] ?? "—")")))
        }
    }

    /// Кому показывать лист. Модальный урок и мастерская сами модальные,
    /// поэтому идём до самого верхнего показанного экрана.
    @MainActor
    private static func topViewController() -> UIViewController? {
        let scene = UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .first { $0.activationState == .foregroundActive }
        var top = scene?.keyWindow?.rootViewController
        while let next = top?.presentedViewController { top = next }
        return top
    }
}
