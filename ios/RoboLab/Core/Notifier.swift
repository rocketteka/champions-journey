import Foundation
import UIKit
import UserNotifications

/**
 Уведомления родителю о том, что происходит у ребёнка.

 Честно про то, что здесь есть и чего нет.

 Есть: локальное уведомление на том же устройстве. Планшет в семье общий, и
 родитель, взяв его вечером, видит на экране блокировки, что сделал ребёнок,
 не выспрашивая. Это закрывает основной случай и работает без сервера.

 Нет: доставки на другое устройство. «Ребёнок закончил урок дома — телефон
 родителя зазвонил на работе» — это FCM, а к нему нужны `FirebaseMessaging`,
 сертификат APNs и облачная функция на создание документа в `users/{uid}/events`.
 Клиентская половина при этом почти не поменяется: событие уже пишется в базу,
 а разносить его будет функция. Поэтому текст уведомления собирается в
 `Events.text` — одном месте на оба способа доставки.

 Разрешение спрашиваем только по нажатию родителя. Системный запрос
 показывается один раз за установку, и потратить его на автоматический показ
 при первом открытии — значит получить отказ от человека, который ещё не понял,
 о чём его спросили.
 */
enum Notifier {
    static func state() async -> UNAuthorizationStatus {
        await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
    }

    @discardableResult
    static func ask() async -> Bool {
        let granted = (try? await UNUserNotificationCenter.current()
            .requestAuthorization(options: [.alert, .sound, .badge])) ?? false
        // Только теперь за APNs-токеном: до разрешения он адрес, по которому
        // система всё равно ничего не покажет.
        if granted { await Push.shared.registerIfAllowed() }
        return granted
    }

    /// Одинаковый `key` заменяет прошлое уведомление вместо второго такого же.
    static func deliver(key: String, title: String, body: String) {
        Task {
            guard await state() == .authorized else { return }
            let content = UNMutableNotificationContent()
            content.title = title
            content.body = body
            content.sound = .default
            let request = UNNotificationRequest(identifier: key, content: content, trigger: nil)
            try? await UNUserNotificationCenter.current().add(request)
        }
    }

    /// Число непрочитанных на иконке приложения.
    static func badge(_ count: Int) {
        UNUserNotificationCenter.current().setBadgeCount(max(0, count))
    }
}

/**
 Как показывать уведомление, пришедшее при открытом приложении.

 Открытое приложение — это ровно тот миг, когда ребёнок дожал последнюю звезду
 и смотрит на свой салют. Баннер поверх салюта был бы вредительством: праздник
 ребёнка перекрывается сообщением, адресованным не ему. Поэтому здесь
 уведомление уходит молча в Центр уведомлений, где родитель его и найдёт.
 Свёрнутое приложение показывает баннер обычным порядком — там мешать некому.
 */
final class NotifyPresenter: NSObject, UNUserNotificationCenterDelegate {
    static let shared = NotifyPresenter()

    func install() {
        UNUserNotificationCenter.current().delegate = self
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification
    ) async -> UNNotificationPresentationOptions {
        [.list, .badge]
    }
}
