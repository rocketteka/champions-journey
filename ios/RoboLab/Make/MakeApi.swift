import FirebaseAuth
import Foundation
import UIKit

/**
 Серверная часть мастерской, вид со стороны приложения.

 Пути те же, что зовёт веб: `/api/meshy/...`, `/api/gemini/image`, `/api/file`.
 Одна облачная функция обслуживает обе мастерские, и это не совпадение —
 ключи Meshy и Gemini стоят денег, и держать их в двух местах значило бы
 удвоить и счёт, и число мест, где их можно потерять.

 Токен берём прямо у Auth: здесь, в отличие от страницы внутри WKWebView,
 сессия своя и настоящая, и просить её через мост незачем.
 */
enum MakeApi {
    /// Тот же адрес, что зашит в `src/make/api.ts`.
    private static let root = "https://us-central1-champions-journey-97f98.cloudfunctions.net/api"

    /// Лепка идёт минутами, и всё это время висит опрос состояния.
    private static let session: URLSession = {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 120
        return URLSession(configuration: config)
    }()

    enum Trouble: LocalizedError {
        case signedOut
        case server(String)
        case empty

        var errorDescription: String? {
            switch self {
            case .signedOut: return "Нужно войти в аккаунт родителя."
            case .server(let why): return why
            case .empty: return "Сервер ничего не ответил."
            }
        }
    }

    // MARK: - Что умеем

    struct Capabilities: Decodable {
        let meshy: Bool
        let gemini: Bool
        let slice: Bool
        /// Полный адрес службы нарезки. Приходит с сервера, а не зашит здесь.
        let sliceUrl: String?
        /// Принтеры, под которые есть проверенный профиль.
        let slicePrinters: [String]?
        let signedIn: Bool?
        let dailyLimit: Int?

        func canSlice(_ printerId: String) -> Bool {
            slice && sliceUrl != nil && (slicePrinters ?? []).contains(printerId)
        }
    }

    static func capabilities() async throws -> Capabilities {
        try await get("capabilities")
    }

    // MARK: - Нарезка

    struct Sliced {
        let gcode3mf: Data
        /// Оценки слайсера, как он их сам назвал. Могут не приехать.
        let time: String?
        let grams: Double?
    }

    /**
     Нарезать модель под конкретный принтер.

     Живёт не там же, где остальное `/api`, и это вынужденно: нарезке нужен
     бинарник OrcaSlicer и виртуальный экран, а Functions — это Node без того
     и другого. Служба стоит в Cloud Run, адрес её приезжает в `capabilities`,
     а токен предъявляется тот же самый — отдельного входа для нарезки нет.

     Отдаётся `.gcode.3mf`, а не простой gcode: на `gcode_file` принтер
     отвечает отказом и печатает только по `project_file` с архивом внутри.
     Подробности в `docs/3D-PRINT-SPIKE.md`.
     */
    static func slice(stl: Data, printerId: String, sliceUrl: String) async throws -> Sliced {
        guard let url = URL(string: "\(sliceUrl)/slice?printer=\(printerId)") else {
            throw Trouble.server("Неверный адрес нарезки.")
        }
        var request = try await authorized(url, method: "POST")
        request.setValue("application/octet-stream", forHTTPHeaderField: "Content-Type")
        request.httpBody = stl
        // Нарезка идёт десятками секунд, а холодный запуск службы добавляет
        // сверху ещё столько же: образ со слайсером большой. Общий срок здесь
        // свой, длиннее обычного, иначе запрос обрывается ровно в тот момент,
        // когда всё уже почти готово.
        request.timeoutInterval = 300

        /*
         Обрыв связи — не отказ, а повод повторить.

         `NSURLErrorNetworkConnectionLost` на слабом Wi-Fi приходит regularly:
         ответ нарезки весит мегабайты, и на 12 КБ/с он едет минутами, а
         соединение столько не живёт. Сам слайсер при этом отработал — в его
         логах ровный 200, — и только клиент не досчитал ответ.

         Повторяем трижды и только сетевые обрывы: отказ слайсера повторять
         нечего, он ответит тем же самым и потратит минуты.
        */
        var data = Data()
        var response: URLResponse?
        for attempt in 1...3 {
            do {
                (data, response) = try await slicing.data(for: request)
                break
            } catch let error as URLError where
                error.code == .networkConnectionLost || error.code == .timedOut {
                if attempt == 3 { throw error }
                try await _Concurrency.Task.sleep(nanoseconds: 2_000_000_000)
            }
        }
        let code = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(code) else {
            let said = (try? JSONDecoder().decode([String: String].self, from: data))?["error"]
            throw Trouble.server(said ?? "Слайсер ответил \(code)")
        }

        let headers = (response as? HTTPURLResponse)
        let time = (headers?.value(forHTTPHeaderField: "x-print-time"))
            .flatMap { $0.removingPercentEncoding }
        let grams = (headers?.value(forHTTPHeaderField: "x-print-grams")).flatMap(Double.init)
        return Sliced(gcode3mf: data, time: time, grams: grams)
    }

    /// Своя сессия под нарезку: у неё срок ожидания другой, чем у всего прочего.
    private static let slicing: URLSession = {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 300
        config.timeoutIntervalForResource = 600
        return URLSession(configuration: config)
    }()

    // MARK: - Общая связь

    private static func authorized(_ url: URL, method: String) async throws -> URLRequest {
        guard let user = Auth.auth().currentUser else { throw Trouble.signedOut }
        var request = URLRequest(url: url)
        request.httpMethod = method
        // Свежий токен просим каждый раз: он живёт час, и закэшированный
        // протухает ровно посреди долгой лепки.
        request.setValue("Bearer \(try await user.getIDToken())", forHTTPHeaderField: "Authorization")
        return request
    }

    private static func run(_ request: URLRequest) async throws -> Data {
        let (data, response) = try await session.data(for: request)
        let code = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(code) else {
            // Функция отвечает по-русски и по делу — «на сегодня хватит»,
            // «нужно войти». Показываем ребёнку её слова, а не номер ошибки.
            let said = (try? JSONDecoder().decode([String: String].self, from: data))?["error"]
            throw Trouble.server(said ?? "Сервер ответил \(code)")
        }
        return data
    }

    private static func get<T: Decodable>(_ path: String) async throws -> T {
        let request = try await authorized(URL(string: "\(root)/\(path)")!, method: "GET")
        return try JSONDecoder().decode(T.self, from: await run(request))
    }

    private static func post<T: Decodable>(_ path: String, body: [String: Any]) async throws -> T {
        var request = try await authorized(URL(string: "\(root)/\(path)")!, method: "POST")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        return try JSONDecoder().decode(T.self, from: await run(request))
    }

    // MARK: - Картинка

    private struct Drawn: Decodable { let image: String? }

    /**
     Нарисовать лист с тремя видами.

     `wide` — это широкий кадр под три колонки: в квадрате каждая фигура ужалась
     бы до трети ширины, и лепить было бы не с чего.
     */
    static func draw(prompt: String, photos: [UIImage] = [], sharp: Bool = false) async throws -> UIImage {
        var body: [String: Any] = ["prompt": prompt, "wide": true]
        // Образцов может быть два: сам герой и деталь, которую к нему просят
        // приделать. Порядок важен — про него сказано в самой просьбе.
        let uris = photos.compactMap { dataURI($0, sharp: sharp) }
        if !uris.isEmpty { body["images"] = uris }

        let drawn: Drawn = try await post("gemini/image", body: body)
        guard let uri = drawn.image,
              let comma = uri.firstIndex(of: ","),
              let bytes = Data(base64Encoded: String(uri[uri.index(after: comma)...])),
              let image = UIImage(data: bytes) else {
            throw Trouble.empty
        }
        return image
    }

    /**
     Снимок с телефона — двенадцать мегапикселей, модели нужен примерно один.

     Кроме случая, когда просят сходство: там всё держится на лице, а лицо на
     групповом снимке занимает малую долю кадра. Ужатое до тысячи точек, оно
     доезжает пятном, и «непохоже» получается ещё до того, как модель начала
     рисовать. Полтора раза больше стороны — вчетверо больше точек на лице,
     и это дешевле, чем лишняя попытка.
     */
    private static func dataURI(_ image: UIImage, sharp: Bool = false) -> String? {
        let side: CGFloat = sharp ? 1536 : 1024
        guard let data = image.shrunk(to: side).jpegData(compressionQuality: sharp ? 0.95 : 0.9)
        else { return nil }
        return "data:image/jpeg;base64," + data.base64EncodedString()
    }

    // MARK: - Объём

    private struct Started: Decodable { let result: String }

    private struct Task: Decodable {
        let status: String
        let progress: Int?
        let model_urls: [String: String]?
        let thumbnail_url: String?
        let task_error: TaskError?
        let printability: Printability?

        struct TaskError: Decodable { let message: String? }
    }

    /**
     Что Meshy думает о сетке.

     Это про файл, а не про физику: замкнута ли поверхность, нет ли дыр и рёбер,
     поделённых тремя гранями. Нависающую голову эта проверка не увидит и увидеть
     не может — за неё отвечают поддержки в слайсере, а не форма файла.
     */
    private struct Printability: Decodable {
        let status: String?
    }

    /**
     Слепить объём по трём видам.

     `origin_at: bottom` ставит ноль модели в её низ — деталь садится на стол
     сама. `stl` просим прямо в `target_formats`: Meshy умеет отдать его сам, и
     это снимает целый слой возни с конвертацией.
     */
    static func sculpt(
        views: [UIImage],
        onProgress: @escaping @MainActor (Int) -> Void
    ) async throws -> (stl: Data, thumb: URL?) {
        let uris = views.compactMap { dataURI($0) }
        guard !uris.isEmpty else { throw Trouble.empty }

        let path = uris.count > 1 ? "v1/multi-image-to-3d" : "v1/image-to-3d"
        var body: [String: Any] = [
            "should_texture": true,
            "target_formats": ["stl", "glb"],
            "origin_at": "bottom",
            "should_remesh": true,
            "topology": "triangle",
            "target_polycount": 60_000,
        ]
        if uris.count > 1 { body["image_urls"] = uris } else { body["image_url"] = uris[0] }

        let started: Started = try await post("meshy/\(path)", body: body)
        let done = try await wait(path: path, id: started.result, onProgress: onProgress)

        guard let link = done.model_urls?["stl"] else { throw Trouble.server("Meshy не отдал STL") }
        return (try await file(await mended(link)), done.thumbnail_url.flatMap(URL.init(string:)))
    }

    /**
     Проверить сетку и, если она порвана, починить.

     `analyze` бесплатен — зовём всегда. `repair` стоит десять кредитов, поэтому
     зовём его только когда analyze сказал `error`: это ремонт по факту поломки,
     а не страховка на всякий случай.

     Ничего не бросает, и это главное в ней. Не ответил analyze — печатаем что
     есть: сетка с дырой чаще всего режется всё равно, а отказ вместо фигурки не
     переживает никто. Тот же принцип, что у ракурсов.

     Обязана совпадать с `mended()` в `src/make/meshy.ts`: обе мастерские ходят
     в одну функцию и печатают на один принтер.
     */
    private static func mended(_ link: String) async -> String {
        do {
            let started: Started = try await post(
                "meshy/v1/print/analyze", body: ["model_url": link])
            let checked = try await wait(
                path: "v1/print/analyze", id: started.result,
                onProgress: { _ in }, budget: 3 * 60)
            guard checked.printability?.status == "error" else { return link }

            let fix: Started = try await post(
                "meshy/v1/print/repair", body: ["model_url": link])
            let repaired = try await wait(
                path: "v1/print/repair", id: fix.result,
                onProgress: { _ in }, budget: 3 * 60)
            return repaired.model_urls?["stl"] ?? link
        } catch {
            return link
        }
    }

    /**
     Ждём и рассказываем, как идёт дело.

     Свой процент, а не чужой: Meshy отдаёт честный, но рывками — минуту стоит
     на нуле, потом прыгает. Полоса, которая стоит, читается как зависшая.
     */
    private static func wait(
        path: String,
        id: String,
        onProgress: @escaping @MainActor (Int) -> Void,
        budget: TimeInterval = 12 * 60
    ) async throws -> Task {
        let deadline = Date().addingTimeInterval(budget)
        var shown = 0

        while Date() < deadline {
            try _Concurrency.Task.checkCancellation()
            let task: Task = try await get("meshy/\(path)/\(id)")
            shown = max(shown, task.progress ?? 0, min(shown + 2, 95))
            await onProgress(shown)

            switch task.status {
            case "SUCCEEDED":
                await onProgress(100)
                return task
            case "FAILED", "CANCELED":
                throw Trouble.server(task.task_error?.message ?? "Meshy не справился с этой моделью")
            default:
                try await _Concurrency.Task.sleep(nanoseconds: 2_500_000_000)
            }
        }
        throw Trouble.server("Модель делается слишком долго — попробуйте описание попроще")
    }

    /**
     Забрать готовый файл через свой сервер.

     Напрямую нельзя: раздача Meshy не ставит заголовок CORS. Приложению он не
     помеха, но ходить туда всё равно через себя — так один список доверенных
     адресов на обе мастерские, а не два расходящихся.
     */
    static func file(_ link: String) async throws -> Data {
        let escaped = link.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? link
        let request = try await authorized(URL(string: "\(root)/file?url=\(escaped)")!, method: "GET")
        return try await run(request)
    }
}

extension UIImage {
    /// Ужать по длинной стороне, сохранив пропорции.
    func shrunk(to longest: CGFloat) -> UIImage {
        let side = max(size.width, size.height)
        guard side > longest else { return self }
        let scale = longest / side
        let target = CGSize(width: size.width * scale, height: size.height * scale)
        return UIGraphicsImageRenderer(size: target).image { _ in
            draw(in: CGRect(origin: .zero, size: target))
        }
    }
}
