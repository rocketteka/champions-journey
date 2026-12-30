import Foundation
import Security

/**
 Пин-код на родительский раздел.

 Зачем он вообще. Ребёнку семь лет, планшет он держит в руках один, и за
 родительским разделом лежит смена профиля, выход из аккаунта и оплата.
 Без замка первое же любопытное нажатие уводит его туда, откуда он не вернётся
 сам, а в худшем случае — стирает чужой прогресс.

 Замок именно от ребёнка, а не от взломщика: четыре цифры, и хранятся они в
 Keychain, а не в UserDefaults. Не потому, что пин — секрет (он не секрет),
 а потому что UserDefaults лежит в бэкапе открытым текстом и переживает
 переустановку. Keychain честнее.

 Пин необязателен. Не поставили — раздел просто открыт: навязывать замок
 родителю, у которого один ребёнок и свой планшет, незачем.
 */
enum PinLock {
    private static let service = "kz.champions.journey.parentpin"
    private static let account = "parent"

    static var isSet: Bool { stored() != nil }

    static func set(_ pin: String) {
        guard pin.count == 4, pin.allSatisfy(\.isNumber) else { return }
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(query as CFDictionary)
        var add = query
        add[kSecValueData as String] = Data(pin.utf8)
        // Без этого пин уезжает в облачный бэкап и приезжает на чужое устройство.
        add[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        SecItemAdd(add as CFDictionary, nil)
    }

    static func matches(_ pin: String) -> Bool {
        guard let stored = stored() else { return true }
        return stored == pin
    }

    static func clear() {
        SecItemDelete([
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ] as CFDictionary)
    }

    private static func stored() -> String? {
        var out: AnyObject?
        let status = SecItemCopyMatching([
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ] as CFDictionary, &out)
        guard status == errSecSuccess, let data = out as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }
}
