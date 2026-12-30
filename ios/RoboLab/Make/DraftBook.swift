import Foundation
import UIKit

/**
 Черновики, пережившие закрытие мастерской.

 До этого они жили только в памяти: ребёнок выходил на витрину или сворачивал
 приложение — и всё нарисованное пропадало. А нарисованное стоит денег и
 списывается из суточной квоты, так что цена выхода из мастерской была не
 «начать заново», а «купить заново». При этом выйти ребёнок может случайно.

 Храним на устройстве и только на устройстве. В облако черновикам рано: это
 незаконченная работа, а не то, ради чего всё затевалось, — туда уезжает
 слепленная модель (`MakeStore`). Здесь же лежит промежуточное, и лежит ровно
 до тех пор, пока ребёнок сам не слепит или не выбросит.

 Картинки файлами, подписи — в JSON рядом. По той же причине, что и у моделей:
 лист весит мегабайты, подпись к нему — полсотни байт, и держать их вместе
 значит читать мегабайты, чтобы узнать название.
 */
@MainActor
enum DraftBook {
    /// Что помним о незаконченной работе. Картинки лежат рядом файлами.
    struct Saved: Codable {
        var title: String
        var source: MadeFrom
        var idea: String
        /// `Sheet.Style.rawValue`. Строкой, чтобы добавление стиля не ломало
        /// уже сохранённое: неизвестное имя просто откатится к умолчанию.
        var style: String
        var chosen: Int
        /// Подписи к черновикам: «ещё вариант», «синий». По одной на картинку.
        var notes: [String?]
        var at: Date
    }

    /// Всё вместе: подписи и уже загруженные картинки.
    struct Book {
        var saved: Saved
        var sheets: [UIImage]
        var photo: UIImage?
        var styleRef: UIImage?

        var style: Sheet.Style { Sheet.Style(rawValue: saved.style) ?? .toy }
    }

    private static var folder: URL {
        FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("drafts", isDirectory: true)
    }

    private static var index: URL { folder.appendingPathComponent("draft.json") }
    private static func sheet(_ i: Int) -> URL { folder.appendingPathComponent("sheet-\(i).jpg") }
    private static var photoFile: URL { folder.appendingPathComponent("photo.jpg") }
    private static var styleRefFile: URL { folder.appendingPathComponent("styleref.jpg") }

    /// Есть ли что продолжать. Дёшево: смотрим наличие файла, не читая картинок.
    static var has: Bool { FileManager.default.fileExists(atPath: index.path) }

    // MARK: - Запись

    /**
     Сохранить состояние мастерской.

     Целиком, а не по одной картинке. Черновиков единицы, каждый — несколько
     сотен килобайт в JPEG, и переписать их все дешевле, чем вести учёт того,
     какой из них изменился. Ошибку глотаем молча: не сохранившийся черновик —
     это неприятность, а вылезшая из-за неё ошибка посреди рисования — беда.
     */
    static func save(
        title: String, source: MadeFrom, idea: String, style: Sheet.Style,
        chosen: Int, notes: [String?], sheets: [UIImage],
        photo: UIImage?, styleRef: UIImage?
    ) {
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            wipeSheets()

            for (i, image) in sheets.enumerated() {
                try image.jpegData(compressionQuality: 0.9)?.write(to: sheet(i), options: .atomic)
            }
            try photo?.jpegData(compressionQuality: 0.9)?.write(to: photoFile, options: .atomic)
            try styleRef?.jpegData(compressionQuality: 0.9)?.write(to: styleRefFile, options: .atomic)
            if photo == nil { try? FileManager.default.removeItem(at: photoFile) }
            if styleRef == nil { try? FileManager.default.removeItem(at: styleRefFile) }

            let saved = Saved(
                title: title, source: source, idea: idea, style: style.rawValue,
                chosen: chosen, notes: notes, at: Date()
            )
            try JSONEncoder().encode(saved).write(to: index, options: .atomic)
        } catch {
            // Молча: см. выше.
        }
    }

    // MARK: - Чтение

    static func load() -> Book? {
        guard let data = try? Data(contentsOf: index),
              let saved = try? JSONDecoder().decode(Saved.self, from: data) else { return nil }

        // Картинок берём столько, сколько подписей: список подписей — источник
        // правды о числе черновиков, файл без подписи считаем мусором.
        var sheets: [UIImage] = []
        for i in saved.notes.indices {
            guard let bytes = try? Data(contentsOf: sheet(i)),
                  let image = UIImage(data: bytes) else { continue }
            sheets.append(image)
        }
        guard !sheets.isEmpty else { forget(); return nil }

        return Book(
            saved: saved,
            sheets: sheets,
            photo: (try? Data(contentsOf: photoFile)).flatMap(UIImage.init(data:)),
            styleRef: (try? Data(contentsOf: styleRefFile)).flatMap(UIImage.init(data:))
        )
    }

    /// Выбросить. Зовётся, когда слепили или когда ребёнок начал новое.
    static func forget() {
        try? FileManager.default.removeItem(at: folder)
    }

    private static func wipeSheets() {
        let all = (try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []
        for name in all where name.hasPrefix("sheet-") {
            try? FileManager.default.removeItem(at: folder.appendingPathComponent(name))
        }
    }
}
