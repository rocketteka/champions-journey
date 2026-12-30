import Foundation
import Network

/// Файловый доступ к карте принтера по FTPS.
///
/// Готового клиента под это нет: принтер требует implicit TLS на 990 — шифрование
/// начинается сразу, без AUTH TLS, — а URLSession такое не умеет, и Network.framework
/// даёт только сокет. Поэтому здесь руками: управляющий канал, PASV, канал данных,
/// команда. Оба канала шифрованные, сертификат самоподписанный и не проверяется:
/// связь не покидает домашнюю сеть.
///
/// Умеет ровно три вещи: положить файл (STOR), перечислить папку (LIST) и забрать
/// файл (RETR). Заливка нужна для печати, две другие — для таймлапсов.
enum FtpsClient {
    /**
     Сколько терпим тишину, секунд.

     Пятнадцать минут, и это не перестраховка, а измерение. `NWConnection`
     проглатывает мегабайты в буфер за секунды и зовёт `.contentProcessed`
     задолго до того, как байты уйдут на провод: полоса добегает до 95%, а
     передача только началась. Замер на этом принтере — 3.34 МБ за 51 секунду,
     65 КБ/с.

     Прежние 30 секунд срабатывали ровно посреди отправки и рвали канал
     `cancel()`, а он выбрасывает всё, что не успело уйти. Наружу это выходило
     обрубленным файлом и надписью на принтере «unable to parse the file».
     */
    private static let silence: TimeInterval = 900

    private static let port: UInt16 = 990
    private static let user = "bblp"
    private static let step: TimeInterval = 20

    /// Соединиться, войти, включить двоичный режим и отдать управляющий канал.
    private static func session(
        host: String,
        password: String,
        log: @escaping (String) -> Void,
        fail: @escaping (Error) -> Void,
        ready: @escaping (Channel) -> Void
    ) {
        let control = Channel(host: host, port: port, log: log)
        control.open { error in
            if let error { fail(error); return }
            control.expect(code: 220) { error in
                if let error { fail(error); return }
                control.send("USER \(user)", expect: 331) { error in
                    if let error { fail(error); return }
                    control.send("PASS \(password)", expect: 230) { error in
                        if error != nil { fail(FtpError("принтер не принял код доступа по FTP")); return }
                        control.send("TYPE I", expect: 200) { error in
                            if let error { fail(error); return }
                            ready(control)
                        }
                    }
                }
            }
        }
    }

    /// Кладёт данные в /<name> на карте принтера.
    static func send(
        _ data: Data,
        as name: String,
        host: String,
        password: String,
        log: @escaping (String) -> Void,
        progress: @escaping (Double) -> Void = { _ in },
        done: @escaping (Error?) -> Void
    ) {
        session(host: host, password: password, log: log, fail: { done($0) }) { control in
            passive(control, host: host, log: log) { result in
                switch result {
                case .failure(let error): done(error)
                case .success(let dataPort):
                    store(data, as: name, control: control, host: host,
                          port: dataPort, log: log, progress: progress, done: done)
                }
            }
        }
    }

    /// Перечисляет папку. Возвращает имена файлов, без каталогов.
    static func list(
        _ directory: String,
        host: String,
        password: String,
        log: @escaping (String) -> Void,
        done: @escaping (Result<[String], Error>) -> Void
    ) {
        session(host: host, password: password, log: log, fail: { done(.failure($0)) }) { control in
            passive(control, host: host, log: log) { result in
                switch result {
                case .failure(let error): done(.failure(error))
                case .success(let dataPort):
                    let channel = Channel(host: host, port: dataPort, log: log)
                    channel.open { error in
                        if let error { done(.failure(error)); return }
                        control.send("LIST \(directory)", expect: 150) { error in
                            if let error { channel.close(); done(.failure(error)); return }
                            channel.readAll { data in
                                control.expect(code: 226) { _ in
                                    control.send("QUIT", expect: nil) { _ in }
                                }
                                done(.success(Self.names(in: data)))
                            }
                        }
                    }
                }
            }
        }
    }

    /// Забирает файл целиком.
    static func fetch(
        _ path: String,
        host: String,
        password: String,
        log: @escaping (String) -> Void,
        done: @escaping (Result<Data, Error>) -> Void
    ) {
        session(host: host, password: password, log: log, fail: { done(.failure($0)) }) { control in
            passive(control, host: host, log: log) { result in
                switch result {
                case .failure(let error): done(.failure(error))
                case .success(let dataPort):
                    let channel = Channel(host: host, port: dataPort, log: log)
                    channel.open { error in
                        if let error { done(.failure(error)); return }
                        control.send("RETR \(path)", expect: 150) { error in
                            if let error { channel.close(); done(.failure(error)); return }
                            channel.readAll { data in
                                log("получено \(data.count) байт")
                                control.expect(code: 226) { _ in
                                    control.send("QUIT", expect: nil) { _ in }
                                }
                                done(.success(data))
                            }
                        }
                    }
                }
            }
        }
    }

    /// Из ответа LIST берём только имена файлов: последнее поле строки,
    /// и только там, где первый символ прав доступа не «d».
    private static func names(in data: Data) -> [String] {
        guard let text = String(data: data, encoding: .utf8) else { return [] }
        var found: [String] = []
        for line in text.split(whereSeparator: { $0 == "\n" || $0 == "\r" }) {
            let row = String(line)
            if row.first == "d" { continue }
            guard let name = row.split(separator: " ").last.map(String.init), !name.isEmpty else { continue }
            found.append(name)
        }
        return found
    }

    /// PASV: принтер называет порт, на который надо принести данные.
    private static func passive(
        _ control: Channel, host: String, log: @escaping (String) -> Void,
        done: @escaping (Result<UInt16, Error>) -> Void
    ) {
        control.send("PASV", expect: 227) { error in
            if let error { done(.failure(error)); return }
            // Ответ вида: 227 Entering Passive Mode (10,131,2,111,197,110)
            let reply = control.lastReply
            guard let open = reply.firstIndex(of: "("), let close = reply.firstIndex(of: ")") else {
                done(.failure(FtpError("не разобран ответ PASV: \(reply)")))
                return
            }
            let parts = reply[reply.index(after: open)..<close].split(separator: ",").compactMap { UInt16($0.trimmingCharacters(in: .whitespaces)) }
            guard parts.count == 6 else {
                done(.failure(FtpError("не разобран адрес PASV: \(reply)")))
                return
            }
            done(.success(parts[4] * 256 + parts[5]))
        }
    }

    private static func store(
        _ data: Data, as name: String, control: Channel, host: String, port: UInt16,
        log: @escaping (String) -> Void,
        progress: @escaping (Double) -> Void = { _ in },
        done: @escaping (Error?) -> Void
    ) {
        let channel = Channel(host: host, port: port, log: log)
        channel.open { error in
            if let error { done(error); return }

            // STOR отправляем только после того, как канал данных поднят,
            // иначе принтер ответит раньше, чем нам будет куда писать.
            control.send("STOR \(name)", expect: 150) { error in
                if let error { channel.close(); done(error); return }

                log("канал данных открыт, отдаю \(data.count) байт")
                // Засекаем: скорость заливки — единственное число, по которому
                // видно, виноват Wi-Fi или мы. Догадками этот вопрос не
                // закрывается, а разница между «медленно» и «сломано» тут в
                // порядок величины.
                let began = Date()

                /*
                 Сторож на застрявшую заливку.

                 Таймаут `patience` висит только на поднятии канала, а сама
                 передача до этого не была ограничена ничем: принтер, который
                 перестал забирать байты, оставлял ребёнка перед полосой,
                 стоящей вечно. Ошибки при этом нет — просто никто больше не
                 позовёт, и экран не может об этом сообщить.

                 Считаем не общее время (большой файл по слабому Wi-Fi едет
                 долго и это нормально), а тишину: если за `silence` не
                 сдвинулся ни один кусок — сдаёмся и говорим словами.
                 */
                let guard_ = StallGuard(seconds: Self.silence) {
                    channel.close()
                    done(FtpError(
                        "Принтер перестал принимать файл. Проверьте, что он включён "
                        + "и в той же сети, и попробуйте ещё раз."))
                }

                channel.write(data, progress: { sent in
                    guard_.beat()
                    progress(sent)
                }) { error in
                    guard guard_.finish() else { return }
                    if let error { channel.close(); done(error); return }
                    /*
                     Канал закрываем ПОСЛЕ 226 и никогда раньше.

                     `cancel()` не дописывает очередь, а выбрасывает её. А в
                     очереди к этому моменту лежит почти весь файл: буфер
                     принимает мегабайты за секунды, провод отдаёт их за минуту.
                     Закрыли сразу после последнего `.contentProcessed` — на
                     карте оказался обрубок в 3.4 МБ без оглавления архива, и
                     принтер сказал «unable to parse the file». Проверено.

                     Поэтому конец файла обозначает `.finalMessage` на последней
                     посылке: она уходит в ту же очередь и выставит FIN там, где
                     ей и место — после всех данных. Принтер дочитает поток,
                     сохранит файл и ответит 226. Вот тогда и рвём.

                     Подтверждения самой финальной посылки не ждём: у неё оно
                     приходит только при закрытии отправляющей стороны, то есть
                     никогда. Ждём 226 — он и есть настоящий признак конца.

                     `cancel()` рвёт соединение, не дожидаясь, пока хвост уедет
                     на провод. Закрыли раньше подтверждения — принтер отвечает
                     226 (он честно дочитал до обрыва), а потом показывает на
                     своём экране «unable to parse the file»: gcode кончился
                     мусором. Проверено на 2.7 МБ, снимок экрана есть.

                     Поэтому конец файла обозначает не `cancel()`, а пометка
                     `.finalMessage` в самой последней посылке — она и хвост
                     выталкивает, и FIN отправляет. Принтер видит конец потока,
                     сохраняет файл и отвечает 226 — вот тогда и рвём.
                    */
                    let confirm = StallGuard(seconds: Self.silence) {
                        channel.close()
                        done(FtpError(
                            "Принтер не подтвердил файл. Проверьте, что он "
                            + "включён и в той же сети, и попробуйте ещё раз."))
                    }
                    control.expect(code: 226) { error in
                        guard confirm.finish() else { return }
                        channel.close()
                        if error == nil {
                            progress(1)
                            let spent = Date().timeIntervalSince(began)
                            let speed = Double(data.count) / max(spent, 0.001) / 1024
                            log(String(
                                format: "принято целиком: %.1f МБ за %.0f с, это %.0f КБ/с",
                                Double(data.count) / 1024 / 1024, spent, speed))
                        }
                        control.send("QUIT", expect: nil) { _ in }
                        done(error)
                    }
                }
            }
        }
    }

    // MARK: - Канал

    /// Один TLS-сокет плюс разбор ответов вида «NNN текст».
    private final class Channel {
        private let connection: NWConnection
        private let log: (String) -> Void
        private var buffer = ""
        private var waiting: ((Result<String, Error>) -> Void)?
        private var expected: Int?
        /// Канал данных отдаёт байты, а не строки ответов, — разбирать их нельзя.
        private var readingBody = false
        private var collected = Data()
        private var finishRead: ((Data) -> Void)?

        private(set) var lastReply = ""

        init(host: String, port: UInt16, log: @escaping (String) -> Void) {
            self.log = log
            let tls = NWProtocolTLS.Options()
            // Сертификат принтера самоподписанный: соглашаемся не глядя,
            // как это делает и Bambu Studio в локальной сети.
            sec_protocol_options_set_verify_block(
                tls.securityProtocolOptions,
                { _, _, complete in complete(true) },
                DispatchQueue.global()
            )
            let parameters = NWParameters(tls: tls)
            connection = NWConnection(
                host: NWEndpoint.Host(host),
                port: NWEndpoint.Port(rawValue: port)!,
                using: parameters
            )
        }

        /**
         Поднять канал.

         `.waiting` больше не считается отказом сразу. Так система сообщает про
         временное «пока некуда» — Wi-Fi просыпается, маршрут не готов, — и
         часто сама же выходит из него через секунду. В журнале это уже видели:
         первая попытка падала с «Network is down», вторая проходила.

         Поэтому у `.waiting` есть отсрочка: ждём до `patience` и сдаёмся только
         если за это время не полегчало. `.failed` по-прежнему окончателен —
         оттуда соединение не возвращается.
         */
        func open(_ done: @escaping (Error?) -> Void) {
            var settled = false
            let settle: (Error?) -> Void = { error in
                guard !settled else { return }
                settled = true
                done(error)
            }

            connection.stateUpdateHandler = { [weak self] state in
                switch state {
                case .ready:
                    settle(nil)
                case .failed(let error):
                    settle(FtpError("FTPS не поднялся: \(error.localizedDescription)"))
                case .waiting(let error):
                    self?.log("канал ждёт: \(error.localizedDescription)")
                default: break
                }
            }
            connection.start(queue: .global())
            receive()

            DispatchQueue.global().asyncAfter(deadline: .now() + Self.patience) {
                settle(FtpError(
                    "принтер не отозвался за \(Int(Self.patience)) с. "
                    + "Обычно это спящий Wi-Fi или занятый печатью принтер — попробуйте ещё раз."))
            }
        }

        /// Сколько ждём поднятия канала. Больше системного минимума нарочно:
        /// принтер во время печати отвечает не сразу.
        private static let patience: TimeInterval = 20

        func close() {
            connection.cancel()
        }

        /// Копим текст, пока не соберётся законченный ответ.
        private func receive() {
            connection.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, isDone, error in
                guard let self else { return }
                if let data, !data.isEmpty {
                    if self.readingBody {
                        self.collected.append(data)
                    } else if let text = String(data: data, encoding: .utf8) {
                        self.buffer += text
                        self.drain()
                    }
                }
                if let error {
                    if self.readingBody { self.flushRead() } else {
                        self.settle(.failure(FtpError("обрыв канала: \(error.localizedDescription)")))
                    }
                    return
                }
                if isDone {
                    // Закрытие канала данных — это и есть «файл кончился».
                    if self.readingBody { self.flushRead() }
                    return
                }
                self.receive()
            }
        }

        /// Ответ закончен, когда пришла строка «NNN <пробел> …».
        private func drain() {
            while let end = buffer.range(of: "\r\n") {
                let line = String(buffer[buffer.startIndex..<end.lowerBound])
                buffer = String(buffer[end.upperBound...])
                guard line.count >= 4 else { continue }
                let code = Int(line.prefix(3)) ?? 0
                let separator = line[line.index(line.startIndex, offsetBy: 3)]
                guard code > 0, separator == " " else { continue }

                lastReply = line
                log("ftp < \(line)")
                if let want = expected, code != want {
                    settle(.failure(FtpError("ожидали \(want), пришло: \(line)")))
                } else {
                    settle(.success(line))
                }
            }
        }

        private func flushRead() {
            guard let handler = finishRead else { return }
            finishRead = nil
            readingBody = false
            let payload = collected
            collected = Data()
            DispatchQueue.main.async { handler(payload) }
        }

        private func settle(_ result: Result<String, Error>) {
            guard let handler = waiting else { return }
            waiting = nil
            expected = nil
            switch result {
            case .success: handler(.success(lastReply))
            case .failure(let error): handler(.failure(error))
            }
        }

        func expect(code: Int?, _ done: @escaping (Error?) -> Void) {
            expected = code
            waiting = { result in
                if case .failure(let error) = result { done(error) } else { done(nil) }
            }
            // Ответ мог прийти раньше, чем мы его попросили.
            drain()
        }

        func send(_ command: String, expect code: Int?, _ done: @escaping (Error?) -> Void) {
            // Пароль в журнал не пишем.
            log("ftp > \(command.hasPrefix("PASS") ? "PASS ****" : command)")
            expect(code: code, done)
            connection.send(content: (command + "\r\n").data(using: .utf8), completion: .idempotent)
        }

        /// Читает канал данных до закрытия сервером. Так работает и LIST, и RETR:
        /// длина заранее не сообщается, признак конца — обрыв соединения.
        func readAll(_ done: @escaping (Data) -> Void) {
            collected = Data()
            finishRead = done
            readingBody = true
        }

        /// По сколько отдаём за раз. Кусок нужен не сам по себе, а чтобы было
        /// что показывать: одним куском отчитаться не о чем, он либо ушёл, либо
        /// нет. Шестьдесят четыре килобайта — это около тридцати шагов на
        /// полуторамегабайтном файле, полоса движется плавно и не дробится.
        private static let chunk = 64 * 1024

        /**
         Отдать файл, рассказывая по дороге, сколько ушло.

         `isComplete` стоит только на последнем куске: он ставит FIN сразу за
         данными, и принтер видит конец файла там, где он есть, а не там, где мы
         оборвали связь. На промежуточных кусках его быть не должно — иначе файл
         закончится на первом же.

         Следующий кусок отправляется только после `.contentProcessed`
         предыдущего. Это заодно даёт обратное давление: мы не наваливаем в
         сокет полтора мегабайта разом, а идём в темпе, который принтер успевает
         разбирать.

         Честность полосы. `.contentProcessed` означает «стек принял», а не
         «принтер получил», так что полоса опережает провод на размер буфера —
         сотни килобайт из полутора мегабайт. На последнем куске это заметно:
         полоса дойдёт до конца раньше, чем придёт `226`. Поэтому доходит она
         не до ста, а до девяноста пяти — остальное закрывает ответ принтера,
         и это единственное «принял», которому можно верить.
         */
        func write(
            _ data: Data,
            progress: @escaping (Double) -> Void,
            _ done: @escaping (Error?) -> Void
        ) {
            guard !data.isEmpty else { done(nil); return }
            var offset = 0

            func step() {
                let end = min(offset + Self.chunk, data.count)
                let last = end >= data.count

                // Последний кусок несёт пометку конца, и подтверждения у него
                // не ждём вовсе: оно приходит только при закрытии отправляющей
                // стороны, то есть никогда. Пометка встаёт в ту же очередь и
                // выставит FIN после всех данных — принтер увидит конец там,
                // где он есть, а не там, где мы оборвали связь.
                if last {
                    /*
                     У последней посылки подтверждения ЖДЁМ, и это главное.

                     Для неё `.contentProcessed` означает не «стек принял», а
                     «ушло на провод»: пометка конца заставляет стек дописать
                     очередь и выставить FIN. Это единственный сигнал, по
                     которому видно, что файл действительно уехал, — другого
                     `NWConnection` не даёт.

                     Ждать придётся долго: буфер проглатывает мегабайты за
                     секунды, провод отдаёт их за минуту. Полоса всё это время
                     стоит на 95%, и это не зависание.

                     Раньше эту схему трижды не дожидались: сторожа не было
                     вовсе, потом он стоял на 30 секундах и рвал канал посреди
                     отправки. `cancel()` очередь не дописывает, а выбрасывает,
                     и на карту ложился обрубок.
                    */
                    connection.send(
                        content: Data(data[offset..<end]),
                        contentContext: .finalMessage,
                        isComplete: true,
                        completion: .contentProcessed { error in
                            if let error {
                                done(FtpError("не удалось дослать файл: \(error.localizedDescription)"))
                                return
                            }
                            offset = end
                            progress(Double(offset) / Double(data.count) * 0.95)
                            done(nil)
                        }
                    )
                    return
                }

                connection.send(
                    content: Data(data[offset..<end]),
                    contentContext: .defaultMessage,
                    isComplete: false,
                    completion: .contentProcessed { error in
                        if let error {
                            done(FtpError("не удалось отдать файл: \(error.localizedDescription)"))
                            return
                        }
                        offset = end
                        progress(Double(offset) / Double(data.count) * 0.95)
                        step()
                    }
                )
            }
            step()
        }

    }
}

/**
 Сторож тишины.

 Заводится сам, живёт до `finish()` и срабатывает, если между `beat()` прошло
 больше отведённого. Нужен там, где колбэк может не прийти никогда: без него
 такое место выглядит как застывшая полоса, о которой экран не умеет
 рассказать — ошибки ведь нет, просто никто больше не позовёт.

 `finish()` возвращает `false`, если сторож успел раньше: значит про беду уже
 сказали, и звать завершение второй раз нельзя.
 */
private final class StallGuard {
    private let seconds: TimeInterval
    private let fire: () -> Void
    private let lock = NSLock()
    private var settled = false
    private var generation = 0

    init(seconds: TimeInterval, fire: @escaping () -> Void) {
        self.seconds = seconds
        self.fire = fire
        arm()
    }

    private func arm() {
        lock.lock()
        generation += 1
        let mine = generation
        lock.unlock()

        DispatchQueue.global().asyncAfter(deadline: .now() + seconds) { [weak self] in
            guard let self else { return }
            lock.lock()
            let stale = settled || mine != generation
            if !stale { settled = true }
            lock.unlock()
            if !stale { fire() }
        }
    }

    /// Движение есть — отсчёт заново.
    func beat() { arm() }

    /// Дело кончилось само. `false` — сторож успел раньше.
    func finish() -> Bool {
        lock.lock()
        defer { lock.unlock() }
        if settled { return false }
        settled = true
        return true
    }
}

struct FtpError: LocalizedError {
    let message: String
    init(_ message: String) { self.message = message }
    var errorDescription: String? { message }
}
