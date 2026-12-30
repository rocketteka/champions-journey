import Foundation
import Security

/// Где живут реквизиты принтера.
///
/// Код доступа — это пароль к принтеру, поэтому он лежит в Keychain, а не в
/// UserDefaults и не в коде. Наверх, в JS, он не возвращается никогда: страница
/// узнаёт только то, что код задан, но не какой именно.
enum PrinterStore {
    private static let ipKey = "printer.ip"
    private static let serialKey = "printer.serial"
    private static let account = "printer.access-code"
    private static let service = "kz.champions.journey"

    static var ip: String {
        get { UserDefaults.standard.string(forKey: ipKey) ?? "" }
        set { UserDefaults.standard.set(newValue, forKey: ipKey) }
    }

    static var serial: String {
        get { UserDefaults.standard.string(forKey: serialKey) ?? "" }
        set { UserDefaults.standard.set(newValue, forKey: serialKey) }
    }

    static var accessCode: String {
        get {
            let query: [String: Any] = [
                kSecClass as String: kSecClassGenericPassword,
                kSecAttrService as String: service,
                kSecAttrAccount as String: account,
                kSecReturnData as String: true,
            ]
            var item: CFTypeRef?
            guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess,
                  let data = item as? Data,
                  let code = String(data: data, encoding: .utf8) else { return "" }
            return code
        }
        set {
            let query: [String: Any] = [
                kSecClass as String: kSecClassGenericPassword,
                kSecAttrService as String: service,
                kSecAttrAccount as String: account,
            ]
            SecItemDelete(query as CFDictionary)
            guard !newValue.isEmpty, let data = newValue.data(using: .utf8) else { return }
            var add = query
            add[kSecValueData as String] = data
            add[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
            SecItemAdd(add as CFDictionary, nil)
        }
    }

    static var configured: Bool {
        !ip.isEmpty && !serial.isEmpty && !accessCode.isEmpty
    }
}
