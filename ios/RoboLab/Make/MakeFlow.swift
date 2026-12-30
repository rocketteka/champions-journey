import Foundation
import Observation
import UIKit

/**
 Путь от выдумки до готовой модели.

 Главное здесь — черновики, и это исправление прежней ошибки. Раньше каждая
 попытка затирала предыдущую: ребёнок просил «другого», получал другого и
 терял того, который, может, и нравился больше. Вернуться было некуда, а
 экран каждый раз полностью гас под полосу загрузки.

 Теперь всякая попытка — новый черновик рядом с прежними. Ничего не пропадает,
 выбранного видно всегда, а следующий рисуется тут же в ленте, не закрывая
 собой то, на что ребёнок смотрит.

 Отсюда же и «изменить»: выбранный черновик уходит в модель картинкой-образцом
 вместе с просьбой — «сделай синим», «добавь крылья». Это не новая выдумка с
 нуля, а правка вот этого героя, и ребёнок видит родство в ленте.
 */
@MainActor
@Observable
final class MakeFlow {
    /// Один нарисованный вариант. Пока `image` пуст — он ещё рисуется.
    struct Draft: Identifiable {
        let id = UUID()
        var image: UIImage?
        /// Чем этот отличается от предыдущего: «синий», «с крыльями».
        var note: String?
        var failed = false
    }

    enum Step: Equatable {
        case shelf
        case ask
        /// Первое рисование: показывать ещё нечего, поэтому весь экран.
        case firstDraw(percent: Int)
        /// Черновики. Дальше всё происходит здесь, не выходя.
        case drafts
        case sculpting(percent: Int)
        case made(Creation)
    }

    /// Что ребёнок попросил вначале. «Другого» — это она же ещё раз.
    private struct Wish {
        let title: String
        let source: MadeFrom
        let idea: String
        let photo: UIImage?
        /// Стиль живёт вместе с просьбой, а не с черновиком: «другого» и
        /// «изменить» обязаны остаться в том же стиле, иначе ребёнок получает
        /// незнакомого героя в ответ на просьбу поменять цвет.
        var style: Sheet.Style
        /// Картинка, задающая манеру, для стиля «Свой». Хранится рядом с
        /// просьбой по той же причине: «другого» обязан остаться в той же
        /// манере, иначе кнопка означает «начать сначала», а не «ещё вариант».
        var styleRef: UIImage?
    }

    private(set) var step: Step = .shelf
    /// Выбранный стиль. Наружу — чтобы экран показывал, что выбрано сейчас.
    private(set) var style: Sheet.Style = .toy
    /// Образец манеры, если его дали. Экран показывает его миниатюрой: иначе
    /// «Свой» — это кнопка без признака того, свой он уже или ещё нет.
    private(set) var styleRef: UIImage?
    private(set) var drafts: [Draft] = []
    private(set) var chosen = 0
    private(set) var trouble: String?

    let store: MakeStore
    private var wish: Wish?
    private var job: Task<Void, Never>?

    init(store: MakeStore) { self.store = store }

    var current: Draft? { drafts.indices.contains(chosen) ? drafts[chosen] : nil }
    /// Пока рисуется — «лепим» нажимать нечего.
    var busy: Bool { drafts.contains { $0.image == nil && !$0.failed } }

    // MARK: - Ходы

    /**
     Уйти на витрину, ничего не потеряв.

     Раньше здесь стояло `drafts = []`, и это была дорогая строка: нарисованное
     стоит денег, а выйти на витрину ребёнок может случайно. Теперь черновики
     остаются и в памяти, и на диске; выбрасывает их только новая просьба или
     удачная лепка.
     */
    func openShelf() { stop(); step = .shelf }

    /// Есть ли незаконченное. Витрина спрашивает это, чтобы показать «продолжить».
    var hasDrafts: Bool { !drafts.isEmpty }

    /// Вернуться к своим черновикам.
    func resume() {
        guard hasDrafts else { return }
        trouble = nil
        step = .drafts
    }

    /// Выбросить незаконченное совсем.
    func discard() {
        stop()
        drafts = []
        chosen = 0
        wish = nil
        DraftBook.forget()
        step = .shelf
    }

    /**
     Поднять то, что осталось с прошлого раза.

     Зовётся при открытии мастерской. Не переносит сразу на экран черновиков:
     ребёнок мог прийти лепить новое, и подменять ему экран под руками нельзя.
     Витрина покажет карточку «продолжить», решает он.
     */
    func restore() {
        guard drafts.isEmpty, let book = DraftBook.load() else { return }
        drafts = book.sheets.enumerated().map { i, image in
            Draft(image: image, note: i < book.saved.notes.count ? book.saved.notes[i] : nil)
        }
        chosen = min(max(0, book.saved.chosen), max(0, drafts.count - 1))
        style = book.style
        styleRef = book.styleRef
        wish = Wish(
            title: book.saved.title, source: book.saved.source, idea: book.saved.idea,
            photo: book.photo, style: book.style, styleRef: book.styleRef
        )
    }

    /// Записать состояние на диск. Зовётся после каждой удачной отрисовки.
    private func persist() {
        guard let wish else { return }
        let ready = drafts.filter { $0.image != nil }
        guard !ready.isEmpty else { return }
        DraftBook.save(
            title: wish.title, source: wish.source, idea: wish.idea, style: wish.style,
            chosen: min(chosen, ready.count - 1),
            notes: ready.map { $0.note },
            sheets: ready.compactMap { $0.image },
            photo: wish.photo, styleRef: wish.styleRef
        )
    }
    func openAsk() { stop(); trouble = nil; step = .ask }
    func open(_ made: Creation) { stop(); step = .made(made) }
    func choose(_ index: Int) { if drafts.indices.contains(index) { chosen = index } }

    func stop() {
        job?.cancel()
        job = nil
    }

    /// Первая просьба: рисуем с нуля.
    func ask(
        title: String,
        source: MadeFrom,
        idea: String,
        photo: UIImage? = nil,
        style: Sheet.Style? = nil,
        styleRef: UIImage? = nil
    ) {
        // Не выбрали явно — берём разумное по способу: фотографию приносят,
        // чтобы получилось похоже, а выдумку — чтобы получилась игрушка.
        let picked = style ?? .forPhoto(photo != nil)
        // Стиль «Свой» без образца рисовать нечем — откатываемся к разумному
        // молча, а не рисуем пустоту за деньги.
        let sane: Sheet.Style = (picked == .custom && styleRef == nil)
            ? .forPhoto(photo != nil) : picked

        self.style = sane
        self.styleRef = sane == .custom ? styleRef : nil
        wish = Wish(title: title, source: source, idea: idea, photo: photo,
                    style: sane, styleRef: self.styleRef)
        drafts = []
        chosen = 0
        trouble = nil
        // Прежнее незаконченное здесь и заканчивается: ребёнок сам начал новое.
        DraftBook.forget()
        draw(
            prompt: Sheet.prompt(
                idea: idea, byPhoto: photo != nil,
                style: sane, styleRef: self.styleRef != nil
            ),
            // Порядок назван в самой просьбе: манера первой, человек вторым.
            references: [self.styleRef, photo].compactMap { $0 },
            note: nil,
            first: true
        )
    }

    /**
     Перерисовать в другом стиле.

     Отдельно от «другого»: там та же просьба ещё раз, здесь — та же просьба
     иначе. Ребёнок увидел мультяшного себя, понял, что хотел похожего, и
     меняет одно это, не набирая просьбу заново. Прежние черновики остаются
     рядом — сравнить два стиля и выбрать можно только рядом.
     */
    func restyle(_ style: Sheet.Style, styleRef: UIImage? = nil) {
        guard var wish else { return }
        // Новая картинка-образец — это новая просьба даже при том же стиле:
        // «Свой» с другим референсом рисует другое.
        let sameStyle = style == wish.style
        let noNewRef = styleRef == nil
        guard !(sameStyle && noNewRef) else { return }

        wish.style = style
        if let styleRef { wish.styleRef = styleRef }
        // Ушли со «Своего» — образец больше ни при чём и мешал бы вернуться.
        if style != .custom { wish.styleRef = nil }
        self.wish = wish
        self.style = style
        self.styleRef = wish.styleRef

        draw(
            prompt: Sheet.prompt(
                idea: wish.idea, byPhoto: wish.photo != nil,
                style: style, styleRef: wish.styleRef != nil
            ),
            // Порядок обязателен и назван в самой просьбе: манера первой,
            // человек вторым.
            references: [wish.styleRef, wish.photo].compactMap { $0 },
            note: style == .custom ? "свой стиль" : style.title.lowercased(),
            first: false
        )
    }

    /// «Другого» — та же просьба заново. Модель каждый раз рисует иначе.
    func another() {
        guard let wish else { return }
        draw(
            prompt: Sheet.prompt(
                idea: wish.idea, byPhoto: wish.photo != nil,
                style: wish.style, styleRef: wish.styleRef != nil
            ),
            references: [wish.styleRef, wish.photo].compactMap { $0 },
            note: "ещё вариант",
            first: false
        )
    }

    /**
     «Изменить» — правка выбранного черновика.

     Выбранный уходит образцом, а просьба ребёнка — словами поверх. Так герой
     остаётся тем же, но синим или с крыльями. Дополнительная картинка, если
     её приложили, идёт следом: по ней модель берёт деталь, которую словами не
     объяснить.
     */
    func change(_ what: String, extra: UIImage? = nil) {
        guard let base = current?.image else { return }
        let asked = what.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !asked.isEmpty || extra != nil else { return }

        draw(
            prompt: Sheet.changePrompt(asked, withExtra: extra != nil, style: wish?.style ?? style),
            // Здесь порядок другой и тоже назван в просьбе: сам герой первым,
            // приделываемая деталь второй.
            references: [base, extra].compactMap { $0 },
            note: asked.isEmpty ? "с картинкой" : asked,
            first: false
        )
    }

    // MARK: - Рисуем

    private func draw(
        prompt: String,
        references: [UIImage],
        note: String?,
        first: Bool
    ) {
        trouble = nil
        // Место в ленте занимаем сразу: ребёнок видит, что попытка пошла, и
        // при этом продолжает смотреть на выбранного героя.
        drafts.append(Draft(image: nil, note: note))
        let slot = drafts.count - 1
        if !first { chosen = slot }
        step = first ? .firstDraw(percent: 8) : .drafts

        job = Task {
            do {
                let creep = first ? creeping(to: 92) : nil
                defer { creep?.cancel() }

                // Лицо важно везде, кроме игрушки: и в «Похожем», и в «Своём»,
                // и особенно у болванчика — там голова занимает половину кадра, и
                // пятно вместо лица видно сразу.
                let style = self.wish?.style
                let sharp = style == .likeness || style == .custom || style == .bobble
                let drawn = try await MakeApi.draw(prompt: prompt, photos: references, sharp: sharp)
                guard !Task.isCancelled else { return }

                drafts[slot].image = drawn
                chosen = slot
                step = .drafts
                persist()
            } catch is CancellationError {
                drafts.remove(at: slot)
                chosen = min(chosen, max(0, drafts.count - 1))
            } catch {
                drafts[slot].failed = true
                trouble = error.localizedDescription
                // Первая попытка не удалась — показывать нечего, возвращаем
                // к вводу. Если есть готовые, остаёмся в ленте: они не виноваты.
                step = drafts.contains { $0.image != nil } ? .drafts : .ask
                if case .ask = step { drafts.removeAll() }
            }
        }
    }

    // MARK: - Лепим

    func sculpt() {
        guard let wish, let sheet = current?.image else { return }
        trouble = nil
        step = .sculpting(percent: 4)

        job = Task {
            do {
                let views = Sheet.split(sheet)
                guard !Task.isCancelled else { return }

                let model = try await MakeApi.sculpt(views: views) { [weak self] percent in
                    // Лепка — большая часть ожидания, но не всё: после неё ещё
                    // качается файл, и добежавшая до ста полоса врала бы.
                    self?.step = .sculpting(percent: 4 + percent * 90 / 100)
                }
                guard !Task.isCancelled else { return }

                step = .sculpting(percent: 96)
                let made = try await store.save(
                    title: wish.title, source: wish.source, prompt: wish.idea,
                    stl: model.stl, thumb: model.thumb
                )
                guard !Task.isCancelled else { return }
                // Слепили — незаконченного больше нет, оно стало моделью.
                DraftBook.forget()
                drafts = []
                chosen = 0
                step = .made(made)
            } catch is CancellationError {
            } catch {
                trouble = error.localizedDescription
                step = .drafts
            }
        }
    }

    // MARK: - Мелочи

    /// Полоса, которая ползёт сама, пока настоящего процента нет.
    private func creeping(to limit: Int) -> Task<Void, Never> {
        Task {
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 900_000_000)
                guard case .firstDraw(let percent) = step, percent < limit else { return }
                step = .firstDraw(percent: percent + 2)
            }
        }
    }
}
