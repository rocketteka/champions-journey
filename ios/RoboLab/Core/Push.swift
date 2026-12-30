import FirebaseFirestore
import FirebaseMessaging
import Foundation
import UIKit

/**
 Доставка уведомлений на второе устройство.

 Зачем понадобилось. Локальное уведомление лежит на том же планшете, где
 занимался ребёнок, и родитель увидит его, когда возьмёт планшет в руки. Но
 просили другое: ребёнок дома закончил урок — у родителя на работе зазвонил
 телефон. Это разные устройства, и без сервера между ними связи нет.

 Как устроено. Каждое устройство, где родитель вошёл, кладёт свой токен в
 `users/{uid}/tokens/{token}`. Ребёнок, закрыв часть урока, пишет событие в
 `users/{uid}/events`. Облачная функция (`functions/index.js`) просыпается на
 создание документа и рассылает его по токенам этого родителя.

 Устройство-источник из рассылки исключается: на нём уведомление уже показал
 `Notifier`, и второе, приехавшее по воздуху, было бы дублем. Поэтому событие
 несёт `source` — токен того, кто его записал.

 Токен живёт не вечно: iOS выдаёт новый после переустановки, а старый начинает
 отдавать ошибку. Чистит их функция — по ответу FCM, а не по догадке клиента:
 клиент про чужие мёртвые токены ничего не знает.
 */
/// Токен этого устройства отдельным значением: его читает запись события, и
/// тащить ради одной строки изоляцию `@MainActor` в фоновый путь незачем.
enum PushToken {
    static var current: String?
}

@MainActor
final class Push: NSObject {
    static let shared = Push()

    /// Токен этого устройства. Им же помечается событие, чтобы не прислать
    /// самому себе то, что уже показано локально.
    private(set) var token: String?

    private var uid: String?

    /// Зовётся после `FirebaseApp.configure()`.
    func install() {
        Messaging.messaging().delegate = self
    }

    /**
     Родитель разрешил уведомления — только теперь просим APNs-токен.

     Раньше нельзя: `registerForRemoteNotifications` без разрешения выдаст
     токен, на который система всё равно ничего не покажет, и мы будем держать
     в базе адрес, по которому никто не живёт.
     */
    func registerIfAllowed() async {
        guard await Notifier.state() == .authorized else { return }
        UIApplication.shared.registerForRemoteNotifications()
    }

    /// Вошли — токен надо привязать к этому родителю.
    func attach(uid: String?) {
        self.uid = uid
        save()
    }

    /**
     Вышли — токен отвязываем, иначе следующий родитель на этом же планшете
     будет получать уведомления про чужих детей.
     */
    func detach() {
        guard let uid, let token else { self.uid = nil; return }
        Firestore.firestore()
            .collection("users").document(uid)
            .collection("tokens").document(token)
            .delete()
        self.uid = nil
    }

    private func save() {
        guard let uid, let token else { return }
        Firestore.firestore()
            .collection("users").document(uid)
            .collection("tokens").document(token)
            .setData([
                "platform": "ios",
                "updatedAt": FieldValue.serverTimestamp(),
            ], merge: true)
    }
}

extension Push: MessagingDelegate {
    nonisolated func messaging(_ messaging: Messaging, didReceiveRegistrationToken token: String?) {
        PushToken.current = token
        Task { @MainActor in
            self.token = token
            self.save()
        }
    }
}

/**
 APNs-токен приезжает в делегат приложения, и передать его в Messaging надо
 руками. Firebase умеет подменять эти методы сам, но полагаться на подмену
 хуже, чем написать две строки: подмену отключают одной строкой в Info.plist,
 и тогда пуш молча перестаёт работать, а причину ищут неделю.
 */
extension AppDelegate {
    func application(_ application: UIApplication,
                     didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        Messaging.messaging().apnsToken = deviceToken
    }

    func application(_ application: UIApplication,
                     didFailToRegisterForRemoteNotificationsWithError error: Error) {
        // Молча: без пуша приложение работает целиком, а лезть к ребёнку с
        // сообщением про APNs незачем — оно адресовано не ему.
        #if DEBUG
        print("push: не удалось зарегистрироваться — \(error.localizedDescription)")
        #endif
    }
}
