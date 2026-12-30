import CoreBluetooth
import Foundation
import WebKit
import UIKit

/// Мост между редактором в WKWebView и хабом: WeDo 2.0 или SPIKE Prime.
///
/// Web Bluetooth в Safari нет и не будет, а CoreBluetooth нативному коду доступен
/// целиком — тем же путём ходило родное приложение LEGO. JS зовёт сюда через
/// `window.webkit.messageHandlers.robolabHub`, ответы уходят обратно промисом.
///
/// Про конкретный хаб этот файл не знает ничего. Список сервисов, префикс
/// имени и способ записи приезжают из TypeScript вместе с вызовом `connect`:
/// WeDo и SPIKE Prime отличаются ровно этими тремя полями, и держать их в двух
/// местах — значит однажды поймать «в браузере работает, в приложении нет».
/// Разбор байтов тоже живёт в TypeScript и на iPad не дублируется.
final class HubBridge: NSObject {
    /// Сервисы SPIKE Prime. Запасной вариант на случай, если JS их не прислал.
    ///
    /// Первый в списке — тот, по которому идёт скан эфира, и это должен быть
    /// именно fd02: хаб кладёт его в рекламу, и по нему он находится. Имя для
    /// поиска не годится вовсе — у Prime его задаёт хозяин хаба, и на столе из
    /// шести хабов все шесть называются по-разному.
    private static let primeServices: [CBUUID] = [
        CBUUID(string: "0000FD02-0000-1000-8000-00805F9B34FB"),  // хаб SPIKE Prime
        CBUUID(string: "180F"),                                   // заряд
        CBUUID(string: "180A"),                                   // о устройстве
    ]

    /// Что искать в эфире. Задаётся из JS при каждом подключении.
    private var services: [CBUUID] = HubBridge.primeServices
    private var namePrefix = ""
    /// Столько ждём хаб в эфире, прежде чем сказать «не нашёлся».
    private static let scanTimeout: TimeInterval = 12

    private var central: CBCentralManager!
    private var hub: CBPeripheral?
    private var characteristics: [String: CBCharacteristic] = [:]
    private var owningService: [String: String] = [:]

    /// Незавершённые операции: CoreBluetooth асинхронен, а JS ждёт промис.
    private var pendingConnect: ((Result<[String: Any], Error>) -> Void)?
    private var pendingReads: [String: (Result<Data, Error>) -> Void] = [:]
    private var pendingWrites: [String: (Result<Void, Error>) -> Void] = [:]
    private var servicesLeft = 0
    private var scanTimer: Timer?
    private var wedoWatchdog: Timer?
    private var wedoMovingPorts = Set<UInt8>()

    weak var webView: WKWebView?

    override init() {
        super.init()
        central = CBCentralManager(delegate: self, queue: .main)
        NotificationCenter.default.addObserver(self, selector: #selector(stopWedoWhenInactive), name: UIApplication.willResignActiveNotification, object: nil)
    }

    deinit { NotificationCenter.default.removeObserver(self); wedoWatchdog?.invalidate() }

    /// A web timer may be suspended by iOS; stop WeDo independently in native code.
    @objc private func stopWedoWhenInactive() {
        wedoWatchdog?.invalidate()
        wedoMovingPorts.removeAll()
        let uuid = "00001565-1212-efde-1523-785feabcd123"
        guard let hub, hub.state == .connected, let output = characteristics[uuid] else { return }
        let type: CBCharacteristicWriteType = output.properties.contains(.writeWithoutResponse) ? .withoutResponse : .withResponse
        hub.writeValue(Data([1, 1, 2, 0]), for: output, type: type)
        hub.writeValue(Data([2, 1, 2, 0]), for: output, type: type)
        central.cancelPeripheralConnection(hub)
    }

    // MARK: - Вызовы из JS

    func handle(_ body: [String: Any], reply: @escaping (Result<[String: Any], Error>) -> Void) {
        let method = body["method"] as? String ?? ""
        switch method {
        case "connect": connect(body, reply: reply)
        case "disconnect": disconnect(reply: reply)
        case "write": write(body, reply: reply)
        case "read": read(body, reply: reply)
        case "subscribe": subscribe(body, reply: reply)
        default: reply(.failure(BridgeError("неизвестный метод моста: \(method)")))
        }
    }

    private func connect(_ body: [String: Any], reply: @escaping (Result<[String: Any], Error>) -> Void) {
        // Какой хаб ищем — решает JS. Переспрашиваем каждый раз: между
        // подключениями ребёнок мог уйти с урока на WeDo в мастерскую на Prime.
        if let wanted = body["services"] as? [String], !wanted.isEmpty {
            services = wanted.map { CBUUID(string: $0) }
        }
        if let prefix = body["namePrefix"] as? String {
            namePrefix = prefix
        }

        guard central.state == .poweredOn else {
            reply(.failure(BridgeError(Self.explain(central.state))))
            return
        }
        if let hub, hub.state == .connected {
            reply(.success(describe(name: hub.name)))
            return
        }

        pendingConnect = reply
        // Ищем по сервису: часть хабов переименована детьми, имя не опора.
        central.scanForPeripherals(withServices: [services[0]], options: nil)
        scanTimer = Timer.scheduledTimer(withTimeInterval: Self.scanTimeout, repeats: false) { [weak self] _ in
            guard let self, self.pendingConnect != nil else { return }
            self.central.stopScan()
            self.finishConnect(.failure(BridgeError(
                "Хаб не найден. Включите его — кнопка должна мигать белым — и держите рядом.")))
        }
    }

    private func disconnect(reply: @escaping (Result<[String: Any], Error>) -> Void) {
        wedoWatchdog?.invalidate()
        wedoMovingPorts.removeAll()
        if let hub { central.cancelPeripheralConnection(hub) }
        reply(.success([:]))
    }

    private func write(_ body: [String: Any], reply: @escaping (Result<[String: Any], Error>) -> Void) {
        guard hub?.state == .connected else {
            reply(.failure(BridgeError("Хаб отключён")))
            return
        }
        guard let uuid = body["characteristic"] as? String,
              let base64 = body["data"] as? String,
              let data = Data(base64Encoded: base64) else {
            reply(.failure(BridgeError("кривые аргументы write")))
            return
        }
        guard let ch = characteristics[uuid.lowercased()] else {
            reply(.failure(BridgeError("Характеристика \(uuid) у этого хаба не найдена")))
            return
        }

        if uuid.lowercased() == "00001565-1212-efde-1523-785feabcd123", data.count == 4,
           (data[0] == 1 || data[0] == 2), data[1] == 1, data[2] == 2 {
            if data[3] == 0 { wedoMovingPorts.remove(data[0]) } else { wedoMovingPorts.insert(data[0]) }
            wedoWatchdog?.invalidate()
            if !wedoMovingPorts.isEmpty {
                wedoWatchdog = Timer.scheduledTimer(withTimeInterval: 8, repeats: false) { [weak self] _ in self?.stopWedoWhenInactive() }
            }
        }

        // Без ответа писать нельзя вслепую: мотор WeDo глотает команды на полном
        // ходу. А SPIKE Prime, наоборот, принимает свою RX только без ответа —
        // об этом прямо сказано в его протоколе, и решает это вызывающая сторона.
        let noResponse = (body["noResponse"] as? Bool ?? false) && ch.properties.contains(.writeWithoutResponse)
        if ch.properties.contains(.write) && !noResponse {
            pendingWrites[uuid.lowercased()] = { result in
                reply(result.map { [:] })
            }
            hub?.writeValue(data, for: ch, type: .withResponse)
        } else {
            hub?.writeValue(data, for: ch, type: .withoutResponse)
            reply(.success([:]))
        }
    }

    private func read(_ body: [String: Any], reply: @escaping (Result<[String: Any], Error>) -> Void) {
        guard let uuid = (body["characteristic"] as? String)?.lowercased(),
              let ch = characteristics[uuid] else {
            reply(.failure(BridgeError("нечего читать: характеристика не найдена")))
            return
        }
        pendingReads[uuid] = { result in
            reply(result.map { ["value": $0.base64EncodedString()] })
        }
        hub?.readValue(for: ch)
    }

    private func subscribe(_ body: [String: Any], reply: @escaping (Result<[String: Any], Error>) -> Void) {
        guard let uuid = (body["characteristic"] as? String)?.lowercased(),
              let ch = characteristics[uuid] else {
            reply(.failure(BridgeError("нечего слушать: характеристика не найдена")))
            return
        }
        hub?.setNotifyValue(true, for: ch)
        reply(.success([:]))
    }

    // MARK: - Наверх, в JS

    private func describe(name: String?) -> [String: Any] {
        let found: [[String: Any]] = characteristics.map { uuid, ch in
            var properties: [String] = []
            if ch.properties.contains(.read) { properties.append("read") }
            if ch.properties.contains(.write) { properties.append("write") }
            if ch.properties.contains(.writeWithoutResponse) { properties.append("writeWithoutResponse") }
            if ch.properties.contains(.notify) { properties.append("notify") }
            return [
                "service": owningService[uuid] ?? "?",
                "characteristic": uuid,
                "properties": properties,
            ]
        }
        return ["name": name ?? "", "found": found]
    }

    private func finishConnect(_ result: Result<[String: Any], Error>) {
        scanTimer?.invalidate()
        scanTimer = nil
        pendingConnect?(result)
        pendingConnect = nil
    }

    private func push(_ javascript: String) {
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript(javascript)
        }
    }

    private static func explain(_ state: CBManagerState) -> String {
        switch state {
        case .poweredOff: return "Bluetooth выключен. Включите его в настройках."
        case .unauthorized: return "Приложению не разрешён Bluetooth. Настройки → RoboLab → Bluetooth."
        case .unsupported: return "На этом устройстве нет Bluetooth LE."
        default: return "Bluetooth ещё не готов, попробуйте через секунду."
        }
    }
}

// MARK: - CBCentralManagerDelegate

extension HubBridge: CBCentralManagerDelegate {
    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        if central.state != .poweredOn, pendingConnect != nil {
            finishConnect(.failure(BridgeError(Self.explain(central.state))))
        }
    }

    func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral,
                        advertisementData: [String: Any], rssi RSSI: NSNumber) {
        let advertised = advertisementData[CBAdvertisementDataLocalNameKey] as? String
        let name = advertised ?? peripheral.name ?? ""
        // Фильтр по имени — вторая ступень: по сервису уже отсеяли чужое железо.
        // У SPIKE Prime имя произвольное (его задаёт хозяин хаба), там префикс пустой
        // и вторая ступень просто выключена.
        if !namePrefix.isEmpty {
            guard name.isEmpty || name.hasPrefix(namePrefix) || advertised == nil else { return }
        }

        central.stopScan()
        hub = peripheral
        peripheral.delegate = self
        central.connect(peripheral, options: nil)
    }

    func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        characteristics.removeAll()
        owningService.removeAll()
        peripheral.discoverServices(services)
    }

    func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        finishConnect(.failure(BridgeError(error?.localizedDescription ?? "не удалось подключиться к хабу")))
    }

    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        if pendingConnect != nil {
            finishConnect(.failure(BridgeError(error?.localizedDescription ?? "хаб отключился на подключении")))
            return
        }
        // Release pending acknowledged writes/reads so a stopped program can finish.
        let disconnected = BridgeError("Хаб отключён")
        let writes = pendingWrites.values
        let reads = pendingReads.values
        pendingWrites.removeAll()
        pendingReads.removeAll()
        for reply in writes { reply(.failure(disconnected)) }
        for reply in reads { reply(.failure(disconnected)) }
        push("window.__robolabHub && window.__robolabHub.onDisconnected()")
    }
}

// MARK: - CBPeripheralDelegate

extension HubBridge: CBPeripheralDelegate {
    func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        guard let services = peripheral.services, !services.isEmpty else {
            finishConnect(.failure(BridgeError("Хаб подключился, но не отдал ни одного сервиса")))
            return
        }
        servicesLeft = services.count
        for service in services {
            peripheral.discoverCharacteristics(nil, for: service)
        }
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        for ch in service.characteristics ?? [] {
            let uuid = Self.full(ch.uuid)
            characteristics[uuid] = ch
            owningService[uuid] = Self.full(service.uuid)
        }
        servicesLeft -= 1
        // Отвечаем JS только когда обошли все сервисы: иначе has() соврёт.
        if servicesLeft <= 0, pendingConnect != nil {
            finishConnect(.success(describe(name: peripheral.name)))
        }
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        let uuid = Self.full(characteristic.uuid)
        let data = characteristic.value ?? Data()

        if let waiting = pendingReads.removeValue(forKey: uuid) {
            if let error { waiting(.failure(error)) } else { waiting(.success(data)) }
            return
        }
        guard characteristic.isNotifying else { return }
        push("window.__robolabHub && window.__robolabHub.onNotify('\(uuid)', '\(data.base64EncodedString())')")
    }

    func peripheral(_ peripheral: CBPeripheral, didWriteValueFor characteristic: CBCharacteristic, error: Error?) {
        guard let waiting = pendingWrites.removeValue(forKey: Self.full(characteristic.uuid)) else { return }
        if let error { waiting(.failure(error)) } else { waiting(.success(())) }
    }

    /// CoreBluetooth сокращает 16-битные UUID до «180F», а JS всегда видит полную
    /// форму от Chrome. Приводим к одному виду, иначе карта характеристик не сойдётся.
    private static func full(_ uuid: CBUUID) -> String {
        let raw = uuid.uuidString.lowercased()
        guard raw.count == 4 else { return raw }
        return "0000\(raw)-0000-1000-8000-00805f9b34fb"
    }
}

struct BridgeError: LocalizedError {
    let message: String
    init(_ message: String) { self.message = message }
    var errorDescription: String? { message }
}
