import FirebaseFirestore
import FirebaseStorage
import Foundation
import Observation

/// Правки поверх исходной сетки. Хранится список правок, а не изменённая
/// модель: исходник остаётся целым, и ребёнок может вернуться через неделю и
/// напечатать больше или меньше, ничего не генерируя заново.
struct Edit: Codable, Equatable {
    /// Высота готовой детали, мм. Это и есть «сделать больше или меньше».
    var height: Float = 60
    /// Поворот на столе, градусы.
    var turn: Float = 0
    /// Подставка снизу: фигурка на ней стоит и не падает.
    var base: Bool = false
}

/// Откуда взялась модель. Показываем на карточке: ребёнок помнит «своё фото».
enum MadeFrom: String, Codable {
    case text, photo, voice, gallery
}

struct Creation: Identifiable, Equatable {
    let id: String
    var title: String
    var source: MadeFrom
    /// Что попросил ребёнок. Для повтора «слепить заново».
    var prompt: String
    var thumb: URL?
    var at: Date
    var edit: Edit
}

/**
 Что ребёнок сделал в мастерской.

 Разложено надвое, и не для симметрии: сетка весит мегабайты, а подпись к ней —
 полсотни байт. Файлы уезжают в Storage, описания — в Firestore. Трёхмегабайтный
 STL в документ не положить при всём желании: там предел в мегабайт.

 Расположение то же, что у веба (`users/{uid}/children/{childId}/creations`),
 и это важнее, чем кажется: ребёнок лепит на планшете, а смотрит с ноутбука
 родителя, и обе мастерские должны видеть одно и то же.

 Сетка при этом остаётся и на устройстве. Не ради офлайна — ради того, что
 крутить фигурку ребёнок начинает сразу, а три мегабайта из облака едут
 заметное время.
 */
@MainActor
@Observable
final class MakeStore {
    private(set) var made: [Creation] = []
    private(set) var loading = true

    private let uid: String
    private let childId: String
    private var listener: ListenerRegistration?

    init(uid: String, childId: String) {
        self.uid = uid
        self.childId = childId
        watch()
    }

    /// Отписку делаем явно: `deinit` у изолированного объекта до `listener`
    /// дотянуться не может, а слушатель Firestore, оставшийся жить, будет
    /// дёргать уже закрытый экран.
    func close() {
        listener?.remove()
        listener = nil
    }

    // MARK: - Где что лежит

    private var db: Firestore { Firestore.firestore() }

    private var shelf: CollectionReference {
        db.collection("users").document(uid)
            .collection("children").document(childId)
            .collection("creations")
    }

    private func cloudFile(_ name: String) -> StorageReference {
        Storage.storage().reference(withPath: "users/\(uid)/children/\(childId)/creations/\(name)")
    }

    private func localFile(_ id: String) -> URL {
        FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("creations", isDirectory: true)
            .appendingPathComponent("\(id).stl")
    }

    // MARK: - Список

    private func watch() {
        listener = shelf.order(by: "at", descending: true).addSnapshotListener { [weak self] snap, _ in
            guard let self else { return }
            Task { @MainActor in
                self.made = (snap?.documents ?? []).map { doc in
                    let d = doc.data()
                    return Creation(
                        id: doc.documentID,
                        title: d["title"] as? String ?? "Модель",
                        source: MadeFrom(rawValue: d["source"] as? String ?? "") ?? .text,
                        prompt: d["prompt"] as? String ?? "",
                        thumb: (d["thumb"] as? String).flatMap(URL.init(string:)),
                        at: Date(timeIntervalSince1970: (d["at"] as? Double ?? 0) / 1000),
                        edit: Self.edit(from: d["edit"] as? [String: Any] ?? [:])
                    )
                }
                self.loading = false
            }
        }
    }

    private static func edit(from raw: [String: Any]) -> Edit {
        Edit(
            height: (raw["height"] as? NSNumber)?.floatValue ?? 60,
            turn: (raw["turn"] as? NSNumber)?.floatValue ?? 0,
            base: raw["base"] as? Bool ?? false
        )
    }

    // MARK: - Запись

    /**
     Сохранить слепленное.

     На устройство пишем сразу и синхронно, в облако — фоном: ребёнок уже
     крутит фигурку, ждать загрузки трёх мегабайт ему незачем. Не доехало —
     доедет в следующий раз, сетка никуда не делась.
     */
    @discardableResult
    func save(title: String, source: MadeFrom, prompt: String, stl: Data, thumb: URL?) async throws -> Creation {
        let id = "m\(Int(Date().timeIntervalSince1970 * 1000))"
        let made = Creation(id: id, title: title, source: source, prompt: prompt,
                            thumb: thumb, at: Date(), edit: Edit())

        let file = localFile(id)
        try FileManager.default.createDirectory(
            at: file.deletingLastPathComponent(), withIntermediateDirectories: true
        )
        try stl.write(to: file, options: .atomic)

        try await shelf.document(id).setData(document(made, thumb: thumb?.absoluteString))
        Task.detached { [weak self] in await self?.upload(id: id, stl: stl, thumb: thumb) }
        return made
    }

    private func document(_ made: Creation, thumb: String?) -> [String: Any] {
        [
            "title": made.title,
            "source": made.source.rawValue,
            "prompt": made.prompt,
            "at": made.at.timeIntervalSince1970 * 1000,
            "edit": ["height": made.edit.height, "turn": made.edit.turn, "base": made.edit.base],
            "thumb": thumb as Any,
            "updatedAt": FieldValue.serverTimestamp(),
        ]
    }

    /**
     Отправить в облако.

     Картинку забираем себе, а не храним ссылку на Meshy: чужая раздача живёт
     по своим правилам и однажды перестанет отвечать, а витрина у ребёнка должна
     работать и через год. Не забралась — не беда, витрина переживёт кубик
     вместо картинки, а модель нет.
     */
    private func upload(id: String, stl: Data, thumb: URL?) async {
        _ = try? await cloudFile("\(id).stl").putDataAsync(stl)

        guard let thumb, let (shot, _) = try? await URLSession.shared.data(from: thumb) else { return }
        let ref = cloudFile("\(id).jpg")
        guard (try? await ref.putDataAsync(shot)) != nil,
              let link = try? await ref.downloadURL() else { return }
        try? await shelf.document(id).setData(["thumb": link.absoluteString], merge: true)
    }

    /// Правки меняются часто (ползунок размера), сама сетка при этом не трогается.
    func update(_ id: String, edit: Edit) async {
        try? await shelf.document(id).setData(
            ["edit": ["height": edit.height, "turn": edit.turn, "base": edit.base],
             "updatedAt": FieldValue.serverTimestamp()],
            merge: true
        )
    }

    func remove(_ id: String) async {
        try? FileManager.default.removeItem(at: localFile(id))
        try? await shelf.document(id).delete()
        _ = try? await cloudFile("\(id).stl").delete()
        _ = try? await cloudFile("\(id).jpg").delete()
    }

    // MARK: - Сетка

    /// Сначала с устройства, потом из облака: модель могли слепить на другом.
    func mesh(_ id: String) async throws -> Data {
        let file = localFile(id)
        if let local = try? Data(contentsOf: file) { return local }

        let bytes = try await cloudFile("\(id).stl").data(maxSize: 32 * 1024 * 1024)
        try? FileManager.default.createDirectory(
            at: file.deletingLastPathComponent(), withIntermediateDirectories: true
        )
        try? bytes.write(to: file, options: .atomic)
        return bytes
    }
}
