import AVKit
import CocoaMQTT
import Foundation
import Network
import OSLog
import WebKit

/// Мост до принтера Bambu по локальной сети.
///
/// Ровно та же история, что и с хабом: у вкладки нет сырых сокетов, а у нативного
/// кода есть. Принтер слушает MQTT поверх голого TLS на 8883 — без HTTP и без
/// WebSocket, поэтому из браузера туда не попасть, а отсюда можно.
///
/// Соединение держим открытым, пока открыта страница печати. Принтер сам шлёт
/// изменения, и статус на экране обновляется без нажатий — иначе «печатает 0%»
/// висит до тех пор, пока ребёнок не догадается ткнуть кнопку.
/**
 Что принтер рассказывает о себе.

 Отдельный объект, а не поля в `PrinterLink`, по одной причине: `PrinterLink`
 наследует NSObject ради моста в веб, а `@Observable` с NSObject уживается
 плохо. Экранам нужно наблюдать именно состояние, а не связь, — вот оно и
 вынесено.

 Все числа приходят от принтера как есть: проценты, минуты, градусы. Ничего не
 пересчитываем — то, что показано ребёнку, обязано совпадать с экраном самого
 принтера, иначе спорить будут с нами.
 */
@MainActor
@Observable
final class PrinterState {
    /// Связь жива. До первого отчёта это ещё не значит, что печать идёт.
    var online = false
    /// `IDLE`, `PREPARE`, `RUNNING`, `FINISH`, `FAILED` — словами принтера.
    var state = "—"
    /// Имя задания, которое сейчас на столе.
    var job = ""
    var percent = 0
    /// Осталось минут, по счёту самого принтера.
    var remaining = 0
    var layer = 0
    var totalLayers = 0
    var nozzle = 0.0
    var nozzleTarget = 0.0
    var bed = 0.0
    var bedTarget = 0.0

    /**
     Когда принтер сказал хоть что-нибудь в последний раз.

     Без этой отметки замерший статус неотличим от живого: числа копятся в
     накопленном отчёте и остаются на экране навсегда, даже если принтер давно
     молчит. Ровно так «7%» от прошлой попытки висели как текущая печать, пока
     на самом принтере не происходило ничего.
     */
    var lastReport: Date?

    /// Свежесть отчёта. Тридцать секунд: принтер шлёт изменения чаще, но во
    /// время калибровки замолкает и на двадцать.
    func fresh(at now: Date) -> Bool {
        guard let lastReport else { return false }
        return now.timeIntervalSince(lastReport) < 30
    }

    /// Печатает прямо сейчас — то есть уходить с экрана рано.
    var printing: Bool { state == "RUNNING" || state == "PREPARE" }

    /// Забыть всё, что знали. Зовётся перед новой отправкой: числа от прошлой
    /// попытки на экране новой — это ложь, а не «пока нет данных».
    func forget() {
        state = "—"
        job = ""
        percent = 0
        remaining = 0
        layer = 0
        totalLayers = 0
        lastReport = nil
    }

    /// Остаток словами. «12 минут» ребёнку понятнее, чем «0:12».
    var remainingText: String {
        guard remaining > 0 else { return "" }
        if remaining < 60 { return "\(remaining) мин" }
        let hours = remaining / 60, minutes = remaining % 60
        return minutes == 0 ? "\(hours) ч" : "\(hours) ч \(minutes) мин"
    }
}

final class PrinterLink: NSObject {
    /**
     Один принтер на всё приложение.

     Раньше связь заводил себе `WebHost` под страницу урока, и это было верно,
     пока печать жила только в вебе. Теперь печатает ещё и нативная мастерская,
     а соединение с принтером — одно физическое: два MQTT-клиента на один хаб
     дают две подписки, два потока отчётов и гонку за то, чей статус покажут.
     */
    @MainActor static let shared = PrinterLink()

    /// Состояние, за которым следят нативные экраны.
    @MainActor let live = PrinterState()

    private static let port: UInt16 = 8883
    /// Логин у всех принтеров Bambu одинаковый, пароль — код доступа с экрана.
    private static let user = "bblp"

    private static let log = Logger(subsystem: "kz.champions.journey", category: "printer")

    /// Дублируем в stdout: `devicectl process launch --console` показывает именно его,
    /// а до системного журнала устройства с Mac уже не дотянуться.
    private static func note(_ message: String) {
        log.info("\(message, privacy: .public)")
        print("[printer] \(message)")
    }

    private var mqtt: CocoaMQTT?
    private var connecting = false
    private var waiters: [(Result<CocoaMQTT, Error>) -> Void] = []

    /**
     Накопленное состояние принтера.

     Принтер шлёт не полную картину, а только изменившееся: в одном сообщении
     температура стола, в другом — процент. Поэтому отчёты сливаем в один
     словарь, иначе экран мигал бы прочерками между обновлениями.
     */
    private var snapshot: [String: Any] = [:]

    weak var webView: WKWebView?

    // MARK: - Вызовы из JS

    func handle(_ body: [String: Any], reply: @escaping (Result<[String: Any], Error>) -> Void) {
        switch body["method"] as? String ?? "" {
        case "settings": reply(.success(settings()))
        case "configure": configure(body, reply: reply)
        case "watch": watch(reply: reply)
        case "unwatch":
            stop()
            reply(.success([:]))
        case "print": printFile(body, reply: reply)
        case "timelapses": listTimelapses(reply: reply)
        case "playTimelapse": playTimelapse(body, reply: reply)
        default: reply(.failure(BridgeError("неизвестный метод принтера")))
        }
    }

    /// Код доступа наружу не отдаём — только факт, что он задан.
    private func settings() -> [String: Any] {
        [
            "ip": PrinterStore.ip,
            "serial": PrinterStore.serial,
            "hasCode": !PrinterStore.accessCode.isEmpty,
            "configured": PrinterStore.configured,
            // Свой адрес показываем рядом: чаще всего в поле попадает адрес
            // роутера, а не принтера, и увидеть это глазами проще всего.
            "localIp": Self.localAddress(),
        ]
    }

    private func configure(_ body: [String: Any], reply: @escaping (Result<[String: Any], Error>) -> Void) {
        if let ip = body["ip"] as? String { PrinterStore.ip = ip.trimmingCharacters(in: .whitespaces) }
        if let serial = body["serial"] as? String { PrinterStore.serial = serial.trimmingCharacters(in: .whitespaces) }
        // Пустую строку принимаем как «не менять»: страница не знает старый код
        // и не должна затирать его при правке одного лишь адреса.
        if let code = body["code"] as? String, !code.isEmpty {
            PrinterStore.accessCode = code.trimmingCharacters(in: .whitespaces)
        }
        // Реквизиты сменились — старое соединение больше не про этот принтер.
        stop()
        reply(.success(settings()))
    }

    /// Подключиться и держать связь, пока страница открыта.
    private func watch(reply: @escaping (Result<[String: Any], Error>) -> Void) {
        guard PrinterStore.configured else {
            reply(.failure(BridgeError("Принтер не настроен: нужны адрес, серийный номер и код доступа.")))
            return
        }
        connect { result in
            switch result {
            case .success: reply(.success(["watching": true]))
            case .failure(let error): reply(.failure(error))
            }
        }
    }

    func stop() {
        mqtt?.autoReconnect = false
        mqtt?.disconnect()
        mqtt = nil
        connecting = false
        snapshot = [:]
    }

    // MARK: - Печать

    /**
     Заливает файл на карту и просит принтер его напечатать.

     Это единственное место во всём проекте, после которого железо начинает
     физически двигаться и греться. Кнопку жмёт человек, сами мы ничего не
     запускаем. Если команда не дойдёт, файл всё равно уже лежит на карте и
     его можно выбрать с экрана принтера — тупика нет.
     */
    private func printFile(_ body: [String: Any], reply: @escaping (Result<[String: Any], Error>) -> Void) {
        guard let name = body["file"] as? String, let clean = Self.safeName(name) else {
            reply(.failure(BridgeError("Недопустимое имя файла.")))
            return
        }
        guard let root = Bundle.main.url(forResource: "web", withExtension: nil),
              let data = try? Data(contentsOf: root.appendingPathComponent("parts/\(clean)")) else {
            reply(.failure(BridgeError("Файл \(clean) не найден в приложении.")))
            return
        }
        deliver(data, as: clean, timelapse: body["timelapse"] as? Bool ?? false) { result in
            switch result {
            case .failure(let error): reply(.failure(error))
            case .success: reply(.success(["sent": true, "file": clean]))
            }
        }
    }

    /**
     Имя файла, пригодное для провода.

     Оно уходит в команду FTP `STOR <имя>` и внутрь MQTT как `file:///sdcard/<имя>`,
     то есть в два текстовых протокола подряд. Путь, перевод строки или кавычка
     ломают там не наш разбор, а чужой, и ответ приходит бесполезный.

     Кириллицу тоже не пускаем — но не здесь: имена сгенерированных моделей
     переводит в латиницу `Translit.slug` до вызова. Здесь только последняя
     проверка, общая для обеих мастерских.
     */
    static func safeName(_ name: String) -> String? {
        let clean = name.trimmingCharacters(in: .whitespaces)
        guard !clean.isEmpty, clean.count <= 100,
              !clean.contains("/"), !clean.contains("\\"), !clean.contains("\""),
              clean.rangeOfCharacter(from: .newlines) == nil,
              clean.allSatisfy({ $0.isASCII }) else { return nil }
        return clean
    }

    /**
     Залить байты на карту и запустить печать.

     Это единственное место во всём проекте, после которого железо начинает
     физически двигаться и греться. Кнопку жмёт человек, сами мы ничего не
     запускаем. Если команда не дойдёт, файл всё равно уже лежит на карте и
     его можно выбрать с экрана принтера — тупика нет.

     Байтами, а не именем файла, и в этом вся разница с прежней версией: у
     каталожной детали файл лежит в бандле, а фигурку из мастерской ребёнок
     придумал минуту назад, и лежать ей негде. Оба пути сходятся здесь.
     */
    func deliver(
        _ data: Data,
        as name: String,
        timelapse: Bool,
        progress: @escaping (Double) -> Void = { _ in },
        reply: @escaping (Result<Void, Error>) -> Void
    ) {
        guard PrinterStore.configured else {
            reply(.failure(BridgeError(
                "Принтер не настроен: нужны адрес, серийный номер и код доступа.")))
            return
        }
        guard let clean = Self.safeName(name) else {
            reply(.failure(BridgeError("Недопустимое имя файла.")))
            return
        }

        Self.note("печать \(clean): \(data.count) байт на \(PrinterStore.ip)")
        // Прежние числа — от прошлой печати, и на экране новой они врут.
        Task { @MainActor in self.live.forget() }

        FtpsClient.send(data, as: clean, host: PrinterStore.ip, password: PrinterStore.accessCode,
                        log: { Self.note($0) },
                        progress: progress) { [weak self] error in
            guard let self else { return }
            if let error {
                Self.note("заливка не удалась: \(error.localizedDescription)")
                reply(.failure(error))
                return
            }
            Self.note("файл на карте, отправляю команду печати")

            self.connect { result in
                switch result {
                case .failure(let error): reply(.failure(error))
                case .success(let mqtt):
                    let sequence = Int(Date().timeIntervalSince1970) % 100000
                    let command = Self.startCommand(for: clean, sequence: sequence, timelapse: timelapse)
                    Self.note("команда печати: \(command)")
                    mqtt.publish("device/\(PrinterStore.serial)/request", withString: command, qos: .qos0)
                    // Результат прилетит в report и уедет наверх обычным обновлением статуса.
                    reply(.success(()))
                }
            }
        }
    }

    /// То же самое для нативных экранов, которым удобнее `await`.
    /// `onProgress` зовётся с фонового потока — приводить к главному экрану.
    ///
    /// Именно `send`, а не `print`: метод с именем `print` внутри класса
    /// перекрывает глобальный, и ближайший же отладочный вывод в этом файле
    /// перестаёт собираться с сообщением про несовместимые типы. Один раз уже
    /// наступили.
    func send(
        _ data: Data,
        named name: String,
        timelapse: Bool = false,
        onProgress: @escaping (Double) -> Void = { _ in }
    ) async throws {
        try await withCheckedThrowingContinuation { (go: CheckedContinuation<Void, Error>) in
            deliver(data, as: name, timelapse: timelapse, progress: onProgress) {
                go.resume(with: $0)
            }
        }
    }

    /**
     Попросить принтер рассказать о себе целиком.

     Он шлёт только изменившееся, и если мы пропустили его рассказ — например,
     связь моргнула, — ждать нового изменения можно долго. Это тот же запрос,
     что уходит сразу после подключения.
     */
    func refresh() {
        guard let mqtt, mqtt.connState == .connected, !PrinterStore.serial.isEmpty else { return }
        mqtt.publish(
            "device/\(PrinterStore.serial)/request",
            withString: #"{"pushing":{"sequence_id":"0","command":"pushall"}}"#,
            qos: .qos0
        )
    }

    /// Подключиться и держать связь, пока открыт экран печати.
    func watch() async throws {
        try await withCheckedThrowingContinuation { (go: CheckedContinuation<Void, Error>) in
            connect { result in go.resume(with: result.map { _ in () }) }
        }
    }

    /**
     Команда запуска.

     Простой `gcode_file` принтер отвергает: на него приходит
     `{"result":"fail","reason":"error string"}`. Рабочий путь — тот же, которым
     ходит сам Bambu Studio: залить `.gcode.3mf` и запустить `project_file`,
     указав в `param` путь к плите внутри архива, а в `url` — файл на карте.

     Ветку с `gcode_file` оставляем для принтеров, которые её понимают.
     */
    private static func startCommand(for name: String, sequence: Int, timelapse: Bool) -> String {
        guard name.lowercased().hasSuffix(".3mf") else {
            return #"{"print":{"sequence_id":"\#(sequence)","command":"gcode_file","param":"\#(name)"}}"#
        }
        return #"{"print":{"sequence_id":"\#(sequence)","command":"project_file","param":"Metadata/plate_1.gcode","url":"file:///sdcard/\#(name)","subtask_name":"\#(name)","project_id":"0","profile_id":"0","task_id":"0","subtask_id":"0","timelapse":\#(timelapse),"bed_type":"auto","bed_leveling":true,"flow_cali":true,"vibration_cali":true,"layer_inspect":false,"use_ams":false}}"#
    }

    // MARK: - Таймлапсы

    /// Куда принтер складывает снятое. Путь одинаков на P1 и A1.
    private static let timelapseDir = "/timelapse"

    private func listTimelapses(reply: @escaping (Result<[String: Any], Error>) -> Void) {
        guard PrinterStore.configured else {
            reply(.failure(BridgeError("Принтер не настроен.")))
            return
        }
        FtpsClient.list(Self.timelapseDir, host: PrinterStore.ip, password: PrinterStore.accessCode,
                        log: { Self.note($0) }) { result in
            switch result {
            case .failure(let error): reply(.failure(error))
            case .success(let names):
                // Принтер кладёт туда и служебные файлы; нас интересует видео.
                let videos = names.filter { $0.lowercased().hasSuffix(".mp4") || $0.lowercased().hasSuffix(".avi") }
                Self.note("таймлапсов найдено: \(videos.count) из \(names.count) файлов")
                reply(.success(["files": videos]))
            }
        }
    }

    /**
     Скачивает ролик и показывает его штатным плеером.

     Отдавать видео в WKWebView через свою схему нельзя всерьёз: тег <video>
     запрашивает файл кусками по Range, а обработчик схемы этого не умеет —
     получается чёрный прямоугольник. Нативный проигрыватель избавляет от всего
     класса этих бед разом.
     */
    private func playTimelapse(_ body: [String: Any], reply: @escaping (Result<[String: Any], Error>) -> Void) {
        guard let name = body["file"] as? String, !name.isEmpty,
              !name.contains("/"), name.rangeOfCharacter(from: .newlines) == nil else {
            reply(.failure(BridgeError("Недопустимое имя файла.")))
            return
        }
        let cache = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
            .appendingPathComponent(name)

        // Второй раз тот же ролик не тянем: он не меняется.
        if FileManager.default.fileExists(atPath: cache.path) {
            present(cache)
            reply(.success(["played": true, "cached": true]))
            return
        }

        Self.note("качаю таймлапс \(name)")
        FtpsClient.fetch("\(Self.timelapseDir)/\(name)", host: PrinterStore.ip,
                         password: PrinterStore.accessCode, log: { Self.note($0) }) { result in
            switch result {
            case .failure(let error): reply(.failure(error))
            case .success(let data):
                do {
                    try data.write(to: cache)
                    self.present(cache)
                    reply(.success(["played": true, "bytes": data.count]))
                } catch {
                    reply(.failure(BridgeError("не удалось сохранить ролик: \(error.localizedDescription)")))
                }
            }
        }
    }

    private func present(_ url: URL) {
        DispatchQueue.main.async {
            guard let scene = UIApplication.shared.connectedScenes.first as? UIWindowScene,
                  let root = scene.windows.first(where: { $0.isKeyWindow })?.rootViewController else { return }
            let player = AVPlayerViewController()
            player.player = AVPlayer(url: url)
            root.present(player, animated: true) { player.player?.play() }
        }
    }

    // MARK: - MQTT

    /// Одно соединение на всех. Кто пришёл, пока оно поднимается, встаёт в очередь.
    private func connect(_ done: @escaping (Result<CocoaMQTT, Error>) -> Void) {
        if let mqtt, mqtt.connState == .connected {
            done(.success(mqtt))
            return
        }
        waiters.append(done)
        guard !connecting else { return }
        connecting = true

        // Сначала простукиваем порт голым TCP. Так «там никого нет» отделяется
        // от «пустили, но код не тот» — иначе обе беды выглядят одинаково.
        Self.note("подключаюсь: ip=\(PrinterStore.ip) serial=\(PrinterStore.serial) localIp=\(Self.localAddress())")
        Self.probe(host: PrinterStore.ip, port: Self.port) { [weak self] failure in
            guard let self else { return }
            if let failure {
                Self.note("порт 8883 недоступен: \(failure)")
                self.settle(.failure(BridgeError(
                    "На \(PrinterStore.ip):\(Self.port) никто не отвечает (\(failure)). "
                    + "Обычно это чужой адрес — нужен адрес принтера из Настройки → Сеть, "
                    + "а не адрес роутера.")))
                return
            }
            self.openMqtt()
        }
    }

    private func openMqtt() {
        let client = CocoaMQTT(
            clientID: "robolab-\(UUID().uuidString.prefix(8))",
            host: PrinterStore.ip,
            port: Self.port
        )
        client.username = Self.user
        client.password = PrinterStore.accessCode
        client.enableSSL = true
        // Сертификат у принтера самоподписанный: доверять некому и незачем,
        // связь всё равно не выходит за пределы домашней сети.
        //
        // Одного allowUntrustCACertificate мало. Он лишь включает ручную проверку
        // доверия, а решение перекладывает на didReceiveTrust — и тот по умолчанию
        // не делает НИЧЕГО: не зовёт completion ни с true, ни с false. Рукопожатие
        // висит до таймаута и падает как -9825 errSSLXCertChainInvalid, что выглядит
        // как «плохой сертификат», хотя на деле его просто никто не одобрил.
        client.allowUntrustCACertificate = true
        client.didReceiveTrust = { _, _, completion in completion(true) }
        // Связь нужна всё время, пока открыта страница: Wi-Fi моргает, принтер
        // уходит в себя на калибровке — переподключаемся молча.
        client.autoReconnect = true
        client.autoReconnectTimeInterval = 5
        client.keepAlive = 30

        client.didConnectAck = { [weak self] mqtt, ack in
            guard let self else { return }
            Self.note("MQTT ответил: \(String(describing: ack))")
            guard ack == .accept else {
                mqtt.autoReconnect = false
                self.settle(.failure(BridgeError(Self.explain(ack))))
                return
            }
            // Подписка ДО всего остального: ответы на команды приходят сюда же,
            // и без неё отказ принтера выглядит как тишина.
            mqtt.subscribe("device/\(PrinterStore.serial)/report", qos: .qos0)
            // Принтер сам шлёт только изменения; полную картину надо попросить.
            mqtt.publish("device/\(PrinterStore.serial)/request", withString:
                #"{"pushing":{"sequence_id":"0","command":"pushall"}}"#, qos: .qos0)
            self.settle(.success(mqtt))
        }

        client.didReceiveMessage = { [weak self] _, message, _ in
            guard let text = message.string else { return }
            self?.absorb(text)
        }

        client.didDisconnect = { [weak self] _, error in
            guard let self else { return }
            Self.note("MQTT разорвал связь: \(error?.localizedDescription ?? "без причины")")
            Task { @MainActor in self.live.online = false }
            self.settle(.failure(BridgeError(error?.localizedDescription
                ?? "Принтер разорвал связь. Обычно это неверный код доступа.")))
            self.push("window.__robolabPrinter && window.__robolabPrinter.onOffline()")
        }

        mqtt = client
        _ = client.connect()
    }

    private func settle(_ result: Result<CocoaMQTT, Error>) {
        connecting = false
        let pending = waiters
        waiters = []
        for waiter in pending { waiter(result) }
    }

    // MARK: - Наверх, в JS

    /// Сливаем очередной отчёт в снимок и отдаём странице целиком.
    private func absorb(_ text: String) {
        guard let data = text.data(using: .utf8),
              let root = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              let report = root["print"] as? [String: Any] else { return }

        // Ответ на команду — единственное, что стоит тащить в журнал целиком.
        if let result = report["result"] as? String {
            Self.note("ответ на \(report["command"] as? String ?? "?"): \(result) "
                + "(\(report["reason"] as? String ?? "—"))")
        }

        for (key, value) in report { snapshot[key] = value }
        publish(snapshot)

        let payload: [String: Any] = [
            "nozzle": snapshot["nozzle_temper"] ?? 0,
            "nozzleTarget": snapshot["nozzle_target_temper"] ?? 0,
            "bed": snapshot["bed_temper"] ?? 0,
            "bedTarget": snapshot["bed_target_temper"] ?? 0,
            "state": snapshot["gcode_state"] ?? "—",
            "job": snapshot["subtask_name"] ?? "",
            "percent": snapshot["mc_percent"] ?? 0,
            "remaining": snapshot["mc_remaining_time"] ?? 0,
            "layer": snapshot["layer_num"] ?? 0,
            "totalLayers": snapshot["total_layer_num"] ?? 0,
        ]
        guard let json = try? JSONSerialization.data(withJSONObject: payload),
              let text = String(data: json, encoding: .utf8) else { return }
        push("window.__robolabPrinter && window.__robolabPrinter.onStatus(\(text))")
    }

    /**
     Перелить накопленный отчёт в состояние для нативных экранов.

     Принтер шлёт только изменившееся, поэтому берём из `snapshot` — там уже
     слито всё, что он говорил с начала связи. Числа приходят то целыми, то
     дробными, то строкой, отсюда `number()`: одно поле, разобранное тремя
     способами, — это не педантизм, а то, из-за чего температура пропадает с
     экрана в середине печати.
     */
    private func publish(_ report: [String: Any]) {
        func number(_ key: String) -> Double {
            switch report[key] {
            case let value as Double: return value
            case let value as Int: return Double(value)
            case let value as String: return Double(value) ?? 0
            default: return 0
            }
        }
        let state = report["gcode_state"] as? String ?? "—"
        let job = report["subtask_name"] as? String ?? ""
        let percent = Int(number("mc_percent"))
        let remaining = Int(number("mc_remaining_time"))
        let layer = Int(number("layer_num"))
        let total = Int(number("total_layer_num"))
        let nozzle = number("nozzle_temper"), nozzleTarget = number("nozzle_target_temper")
        let bed = number("bed_temper"), bedTarget = number("bed_target_temper")

        Task { @MainActor in
            let live = self.live
            live.online = true
            live.lastReport = Date()
            live.state = state
            live.job = job
            live.percent = percent
            live.remaining = remaining
            live.layer = layer
            live.totalLayers = total
            live.nozzle = nozzle
            live.nozzleTarget = nozzleTarget
            live.bed = bed
            live.bedTarget = bedTarget
        }
    }

    private func push(_ javascript: String) {
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript(javascript)
        }
    }

    // MARK: - Сеть

    /// Есть ли вообще кто-то на этом адресе и порту. Без TLS и без MQTT.
    private static func probe(host: String, port: UInt16, done: @escaping (String?) -> Void) {
        guard let endpointPort = NWEndpoint.Port(rawValue: port), !host.isEmpty else {
            done("адрес не разобран")
            return
        }
        let connection = NWConnection(host: NWEndpoint.Host(host), port: endpointPort, using: .tcp)
        var settled = false
        let settle: (String?) -> Void = { message in
            guard !settled else { return }
            settled = true
            connection.cancel()
            DispatchQueue.main.async { done(message) }
        }

        connection.stateUpdateHandler = { state in
            switch state {
            case .ready: settle(nil)
            case .failed(let error): settle(error.localizedDescription)
            // .waiting — это чаще всего «соединение отклонено» или «сети нет».
            case .waiting(let error): settle(error.localizedDescription)
            default: break
            }
        }
        connection.start(queue: .global())
        DispatchQueue.global().asyncAfter(deadline: .now() + 4) { settle("нет ответа за 4 с") }
    }

    /// Адрес iPad в Wi-Fi. Нужен только чтобы подсказать человеку его же подсеть.
    static func localAddress() -> String {
        var result = ""
        var head: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&head) == 0, let first = head else { return "" }
        defer { freeifaddrs(head) }

        for pointer in sequence(first: first, next: { $0.pointee.ifa_next }) {
            guard let addr = pointer.pointee.ifa_addr,
                  addr.pointee.sa_family == UInt8(AF_INET),
                  String(cString: pointer.pointee.ifa_name) == "en0" else { continue }
            var host = [CChar](repeating: 0, count: Int(NI_MAXHOST))
            if getnameinfo(addr, socklen_t(addr.pointee.sa_len), &host, socklen_t(host.count),
                           nil, 0, NI_NUMERICHOST) == 0 {
                result = String(cString: host)
            }
        }
        return result
    }

    private static func explain(_ ack: CocoaMQTTConnAck) -> String {
        switch ack {
        case .notAuthorized, .badUsernameOrPassword:
            return "Принтер отказал: неверный код доступа или серийный номер."
        case .unacceptableProtocolVersion:
            return "Принтер не понял версию MQTT."
        default:
            return "Принтер не пустил: \(ack)."
        }
    }
}
