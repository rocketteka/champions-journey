import CoreGraphics
import UIKit

/// Лист с тремя видами героя и его разрезание.
///
/// Рисуем один кадр со всеми видами сразу, а не три по очереди. Ребёнку так
/// понятнее — персонаж на одной картинке, а не три отдельных, между которыми ещё
/// надо догадаться, что это один и тот же. И три вида в одном кадре модель
/// держит согласованными сама, тогда как три отдельных запроса каждый раз слегка
/// расходятся в деталях. Плюс это одна генерация вместо трёх, а каждая стоит.
///
/// Meshy коллаж не примет: многоракурсной лепке нужны отдельные картинки, а
/// склейку она попробует слепить как есть, вместе с соседями по кадру. Поэтому
/// перед отправкой режем.
enum Sheet {
    /// Сколько видов в кадре.
    static let views = 3

    /**
     Стиль: каким получится герой.

     Отдельный тип, а не константа в тексте, по одной причине. Фотография
     ребёнка и фотография друга — это две разные просьбы. Выдумке идёт
     игрушечность: большая голова, толстые лапы, ничего лишнего. А когда
     человек хочет увидеть себя, та же игрушечность стирает как раз то, ради
     чего он и принёс фотографию, — лицо. Узнать в результате себя нельзя, и
     это не придирка к красоте, а невыполненная просьба.

     Что стиль менять НЕ может — правила конвейера (`pipeline` ниже): белый
     пустой фон, целая фигура в кадре, никакого текста. Без них лист не
     разрежется на три вида. Всё остальное, включая свет и материал, у стиля
     «Свой» решает образец, а не мы.
     */
    enum Style: String, CaseIterable, Identifiable, Sendable {
        /// Игрушка: то, чем мастерская была с самого начала.
        case toy
        /// Похожий: лицо важнее стилизации. Для «слепи меня» и «слепи друга».
        case likeness
        /// Болванчик: пиксаровский рендер с огромной головой. Наш ответ на то,
        /// за чем обычно и идут в такие приложения, — узнаваемо и смешно разом.
        case bobble
        /// Герой: между первыми двумя — фигурка из витрины, но с характером.
        case hero
        /// Свой: стиль задан картинкой, а не словами. Самый гибкий и самый
        /// капризный — см. `styleBlock`.
        case custom

        var id: String { rawValue }

        var title: String {
            switch self {
            case .toy: return "Игрушка"
            case .likeness: return "Похожий"
            case .bobble: return "Болванчик"
            case .hero: return "Герой"
            case .custom: return "Свой"
            }
        }

        var hint: String {
            switch self {
            case .toy: return "круглый и мультяшный"
            case .likeness: return "чтобы узнали человека"
            case .bobble: return "большая голова"
            case .hero: return "фигурка с характером"
            case .custom: return "по своей картинке"
            }
        }

        var icon: String {
            switch self {
            case .toy: return "teddybear.fill"
            case .likeness: return "person.crop.square.fill"
            case .bobble: return "person.bust.fill"
            case .hero: return "figure.stand"
            case .custom: return "photo.on.rectangle.angled"
            }
        }

        /// Стиль по умолчанию: у фотографии — сходство, у выдумки — игрушка.
        static func forPhoto(_ byPhoto: Bool) -> Style { byPhoto ? .likeness : .toy }

        /**
         Правила внешнего вида. Только они и отличают стили друг от друга.

         Сходство держится на трёх вещах, и все три названы прямо: настоящие
         пропорции вместо большеголовых, лицо как на фотографии, и отдельно —
         приметы, по которым человека узнают быстрее, чем по чертам: очки,
         борода, линия волос. Без последней строки модель охотно бреет и
         снимает очки, потому что «так чище».
         */
        var look: String {
            switch self {
            case .toy:
                return """
                    - Cute stylized 3D toy, like a soft vinyl figurine. Simple rounded chunky shapes, smooth simplified surface.
                    - For a creature: big friendly head, small chunky body, facial features reduced to simple shapes — dot eyes, small simple nose, simple smile.
                    - For an object: the toy version of that object — chunky, rounded, friendly in shape. Still just the object, with no face and no limbs.
                    """
            case .likeness:
                return """
                    - A detailed collectible figurine of a real person, in the spirit of a high quality 3D scan sculpt. By default use realistic human body proportions with a normal head size, rather than a cartoon mascot look — unless the request above asks for different proportions, in which case follow the request.
                    - The face is the most important part and must clearly read as the person in the photo: keep the shape of the face and jaw, the eyes and eyebrows, the nose and mouth, the hairline and the exact hairstyle.
                    - Keep the marks people are recognised by: glasses, beard or stubble, moustache, freckles, distinctive haircut. Do not clean them away, do not shave the person, do not remove glasses.
                    - Keep the clothes from the photo: same kind of garments, same colours, same fit.
                    - Sculpt the face with real depth — brow, cheekbones, nose bridge, chin — so it stays a likeness and not a smooth mask.
                    """
            case .bobble:
                return """
                    - A Pixar-style 3D character render as a bobblehead caricature: an exaggeratedly large head on a noticeably smaller body. The head is the star — roughly a third to a half of the whole height. Standing upright, facing forward, weight on both feet.
                    - Keep the real face from the photo and keep its expression: the same features, the same hairstyle and hair colour, the same eyebrows, the same smile. Enlarged and stylized, but still that person.
                    - Realistic skin texture with subtle pores and soft warmth to it, expressive eyes with real depth. Not a smooth plastic mask.
                    - The body is small, simple and sturdy. Clothing keeps subtle sculpted detail — folds, seams, collars, buttons — read as relief on the surface rather than as separate thin pieces.
                    """
            case .hero:
                return """
                    - A stylized hero action figure: confident, slightly heroic proportions, more detailed than a toy but still clearly stylized.
                    - Readable sculpted details on the clothes and hair, clear facial features with real shape, not flat dots.
                    """
            case .custom:
                // Перечислено подробно нарочно. «Follow the style» модель
                // понимает как «сделай похоже по духу» и усредняет; список
                // того, что именно копировать, держит её на образце.
                return """
                    - Match the style reference image: the same rendering and shading, the same materials and surface finish, the same glossiness, the same lighting, the same colour treatment, the same proportions and silhouette language.
                    - Match its level of detail exactly. If hair in the reference has separate strands and highlights, draw separate strands and highlights. If faces there have sharp defined features, draw sharp defined features. Never reduce detail below the reference.
                    """
            }
        }
    }

    /**
     Без чего разваливается конвейер, а не картинка.

     Три вида режутся по пустым столбцам (`split`), поэтому фон обязан быть
     белым и пустым: тень на земле читается как фигура, и рез уезжает внутрь
     соседа. Текст уедет в Meshy геометрией. Фигура, обрезанная по колено,
     слепится обрубком.

     Это не про вкус и не обсуждается ни в одном стиле.
     */
    private static let pipeline = """
        - One single connected figure, standing upright on both feet, whole figure visible from head to toe in every panel.
        - Plain solid pure white (#FFFFFF) background, completely empty. No shadow on the ground, no ground plane, no props, no scenery.
        - Absolutely no text, no letters, no numbers, no logos, no watermark.
        """

    /**
     Забота о печати. Настоящая, но не любой ценой.

     Прежняя редакция требовала «толстые формы везде» и запрещала блики. Первое
     превращало любую причёску в шапку, второе убивало ровно ту манеру, ради
     которой образец и приносят. А ломается на столе не «недостаточно толстое
     вообще», а конкретное: тонкая торчащая деталь. Так и написано теперь —
     про торчащее, а не про всё подряд.

     Рельеф поверхности печатается прекрасно: прядь волос, складка на футболке,
     шов — это не отдельная деталь, это форма самой фигурки.
     */
    private static let printCare = """
        - Nothing thin sticking out into the air: no wires, no needles, no long fragile antennae, no separate floating parts. Detail on the surface of the figure — hair strands, folds, seams, sculpted features — is welcome and encouraged.
        - Arms and hands stay reasonably close to the body rather than stretched far out.
        """

    /**
     Свет и материал. Для наших стилей задаём мы, для «Своего» — образец.

     Отдельной строкой именно поэтому: в общем наборе она стояла всегда и
     стирала блики на волосах, глянец на куртке, всё то, из чего манера и
     состоит.
     */
    private static let ourFinish = """
        - Matte surface, soft even studio light. No harsh glossy highlights, no mirror reflections.
        """

    /**
     Свет и материал у болванчика свои.

     Пиксаровская картинка держится на мягком блике в волосах и глазах, и общий
     матовый запрет её убивает — ровно так же, как убивал чужие образцы, пока
     не стал стилезависимым. Один и тот же урок второй раз: свет — это часть
     стиля, а не общее правило.
     */
    private static let bobbleFinish = """
        - Soft studio lighting with gentle falloff, like a portrait shot. A little soft specular on hair, eyes and skin is welcome. No hard mirror reflections, no lens flare.
        """

    /**
     Сборка правил.

     У «Своего» порядок и полномочия другие. Правила конвейера идут первыми и
     остаются обязательными, а дальше прямо сказано, кто главный по внешнему
     виду: образец. Без этой фразы модель считает наш текст более сильным —
     он ведь текст, — и возвращается к усреднённому виду, каким бы ни был
     образец. Ровно это мы и получали.
     */
    private static func styleBlock(_ style: Style) -> String {
        guard style == .custom else {
            let finish = style == .bobble ? bobbleFinish : ourFinish
            return "Style rules, follow exactly:\n\(style.look)\n\(printCare)\n\(finish)\n\(pipeline)"
        }
        return """
            Hard requirements, always:
            \(pipeline)
            \(printCare)

            Look and style:
            \(style.look)

            The style reference image is the authority on how this looks.
            Where these written rules and the style reference disagree about the look — the rendering,
            the materials, the glossiness, the lighting, the amount of detail, the proportions —
            follow the style reference image, not the words.
            Do not simplify it, do not smooth it out, do not make it blander or more generic than the reference.
            """
    }

    /**
     Раскладка. Разделители запрещаем настойчиво: любая линия между видами
     уедет в Meshy как часть модели и вылезет на печати полоской поперёк
     фигурки. Модель всё равно иногда их рисует — это разбирается в `split`.
     */
    private static let layout = """
        Subject, decide this first:
        - If the request names a living thing — a person, an animal, a creature, a robot — draw it as a character with a face.
        - If the request names an object — a boat, a rocket, a car, a medal, a house, a tool — draw that object and nothing else. No face, no eyes, no smile, no arms, no legs. A boat is a boat.
        - Only the request decides this. Never add a face or limbs to something that would not have them.

        Layout, follow exactly:
        - One single image divided into exactly three equal vertical panels of the same width.
        - Left panel: the subject seen from the front. Middle panel: the same subject seen from its left side. Right panel: the same subject seen from directly behind.
        - It is the same subject in all three panels: identical shapes, colours and proportions.
        - The subject is drawn at the same size in each panel and centered in it, with an even margin, filling the panel from top to bottom.
        - No dividing lines, no borders, no frames, no panel outlines, no labels, no captions, no arrows, no numbers. The three panels are separated only by empty white background.
        """

    /**
     Просьба к модели.

     По фотографии просим маскота «по мотивам», а не портрет: узнаваемы должны
     быть причёска, тон кожи и цвета одежды, но лепим мы игрушку, а не
     человека. Описание может отсутствовать — так и бывает, когда ребёнок
     просто дал фотографию; тогда строку про него не пишем вовсе, иначе модель
     принимается выдумывать вокруг пустого места.
     */
    static func prompt(
        idea: String,
        byPhoto: Bool,
        style: Style = .toy,
        styleRef: Bool = false
    ) -> String {
        let trimmed = idea.trimmingCharacters(in: .whitespacesAndNewlines)
        let subject: String
        switch style {
        case .likeness: subject = "a figurine of a person"
        case .custom: subject = "a figurine"
        default: subject = "a cute 3D cartoon mascot"
        }
        let what =
            trimmed.isEmpty
            ? "A character sheet of \(subject)."
            : "A character sheet of \(subject): \(trimmed)."

        return "\(what)\(sources(byPhoto: byPhoto, style: style, styleRef: styleRef))"
            + "\n\(layout)\n\(styleBlock(style))"
    }

    /**
     Что за картинки приложены и что с каждой делать.

     Самое хрупкое место во всей мастерской, и ломается оно одинаково у всех:
     получив картинку-образец стиля, модель копирует из неё **персонажа**.
     Просили «нарисуй меня как здесь» — получили того человека, что был на
     образце. Поэтому запрет стоит отдельной фразой, заглавными и с перечнем
     того, чего брать нельзя: поза, одежда, лицо, фон. Одного «only the style»
     не хватает: слова «стиль» модели мало, ей нужен список.

     Порядок картинок назван словами, а не подразумевается. Приложение шлёт
     образец стиля первым, человека вторым, и если это не сказать, модель
     разберётся наоборот примерно в половине случаев.
     */
    private static func sources(byPhoto: Bool, style: Style, styleRef: Bool) -> String {
        let person =
            " Keep their face, hairstyle, hair colour, skin tone and the colours of their clothes"
            + " recognisable — someone who knows them must recognise them."

        switch (style, styleRef, byPhoto) {
        // Свой стиль: сначала образец манеры, потом человек.
        case (.custom, true, true):
            return " TWO images are attached, and they have different jobs."
                + " The FIRST image is a STYLE REFERENCE: copy its artistic style only —"
                + " the rendering, shading, surface finish, colour treatment, level of stylization and proportions."
                + " DO NOT copy the character from the first image: not their face, not their hair, not their clothes,"
                + " not their pose, not the background. That person must not appear in the result."
                + " The SECOND image is THE PERSON to draw.\(person)"
                + " In short: the look comes from the first image, the person comes from the second."

        // Свой стиль без человека: образец и словесная выдумка.
        case (.custom, true, false):
            return " The attached image is a STYLE REFERENCE: copy its artistic style only —"
                + " the rendering, shading, surface finish, colour treatment, level of stylization and proportions."
                + " DO NOT copy the character, objects, pose or background from it. Draw what is described above,"
                + " rendered in that style."

        // Свой стиль выбрали, а картинку не приложили: рисуем как игрушку,
        // молча и без ошибки — образец добавят следующим нажатием.
        case (.custom, false, true):
            return " Design the character after the person in the attached photo.\(person)"
        case (.custom, false, false):
            return ""

        case (_, _, false):
            return ""
        case (.bobble, _, true):
            return " This is the person in the attached photo. Keep their face, expression, hairstyle,"
                + " skin tone and clothes clearly recognisable — someone who knows them must recognise them."
                + " Exaggerate the head size as described below, but do not swap the face for a generic one."
        case (.likeness, _, true):
            return " This is the person in the attached photo. Reproduce their face and likeness as closely as you can:"
                + " same face, same hairstyle, same skin tone, same clothes and colours."
                + " Someone who knows them must recognise them immediately."
        case (_, _, true):
            return " Design the character after the person in the attached photo: keep their hairstyle, hair colour,"
                + " skin tone and the colours of their clothes recognisable, but make it a chunky toy character."
        }
    }

    /**
     Правка уже нарисованного героя.

     Выбранный лист уходит образцом, а это — просьба поверх него. Просим менять
     ровно названное и не трогать остальное: без такой оговорки модель охотно
     перерисовывает персонажа целиком, и ребёнок теряет того, кого уже принял.

     Раскладку повторяем целиком. Она не «подразумевается» из образца: стоит её
     не повторить — и три вида схлопываются в один крупный портрет.
     */
    static func changePrompt(_ what: String, withExtra: Bool, style: Style = .toy) -> String {
        let asked = what.trimmingCharacters(in: .whitespacesAndNewlines)
        let change =
            asked.isEmpty
            ? "Change the character according to the second attached image."
            : "Change the character like this: \(asked)."
        let extra =
            withExtra
            ? " The second attached image shows a detail to add — take its shape and colours, but draw it in the same style."
            : ""
        // «Те же пропорции» отсюда убрано, и это была настоящая поломка: на
        // просьбу «сделай голову больше» тут же стояло требование пропорций не
        // трогать, и модель слушалась требования. Теперь исключение названо.
        let keep =
            "Keep everything else as it is: the same character, the same colours and the same pose "
            + "where the change does not ask otherwise."

        // Просьба идёт последней и с прямо названным приоритетом. Порядок здесь
        // решает: правила стиля стояли в конце и читались как последнее слово,
        // поэтому «голову больше» проигрывало строке про нормальную голову.
        let wins =
            "The requested change outranks the style rules above. Where they disagree — including "
            + "proportions, head size, body shape, pose or colours — do what the change asks. "
            + "The hard requirements about background, text and the three panels still apply."

        return "The attached image is a character sheet of a character seen from three sides."
            + " Redraw the same character with one change. \(change)\(extra)\n\(keep)"
            + "\n\(layout)\n\(styleBlock(style))\n\n\(wins)"
    }

    // MARK: - Разрезание

    /// Ниже этого столбец считаем закрашенным: белый у модели не идеально белый.
    private static let white: UInt8 = 236
    /// Отступ внутрь от найденной границы: съедает остатки линии на самом шве.
    private static let seam = 0.004

    /**
     Разрезать лист на отдельные виды.

     Режем не по третям, хотя ровно о них модель и просили. На деле панели
     выходят разной ширины — вид сбоку у́же остальных, — и рез по трети отрезает
     соседу руку или антенну. Обрубок уезжает в Meshy как часть формы.

     Поэтому ищем, где между фигурами пусто. Пустых промежутков находится много
     (между ног, под руками), так что берём не самый широкий, а самый широкий
     рядом с ожидаемой границей: иначе выбор уходит внутрь фигуры.
     */
    static func split(_ image: UIImage) -> [UIImage] {
        guard let cg = image.cgImage else { return [image] }
        let width = cg.width
        let height = cg.height

        guard let empty = emptyColumns(cg) else { return thirds(image) }
        let cuts = gutters(empty: empty, width: width)
        let inset = Int(Double(width) * seam)

        let bounds = [
            (0, cuts.0 - inset),
            (cuts.0 + inset, cuts.1 - inset),
            (cuts.1 + inset, width),
        ]

        return bounds.compactMap { from, to in
            guard to > from,
                let piece = cg.cropping(to: CGRect(x: from, y: 0, width: to - from, height: height))
            else { return nil }
            return UIImage(cgImage: piece, scale: image.scale, orientation: image.imageOrientation)
        }
    }

    /// Запасной путь: модель нарисовала что-то, в чём промежутков не нашлось.
    private static func thirds(_ image: UIImage) -> [UIImage] {
        guard let cg = image.cgImage else { return [image] }
        let step = cg.width / views
        return (0..<views).compactMap { i in
            guard
                let piece = cg.cropping(
                    to: CGRect(x: i * step, y: 0, width: step, height: cg.height)
                )
            else { return nil }
            return UIImage(cgImage: piece, scale: image.scale, orientation: image.imageOrientation)
        }
    }

    /// Столбцы, в которых нет фигуры.
    private static func emptyColumns(_ cg: CGImage) -> [Bool]? {
        let width = cg.width
        let height = cg.height
        var pixels = [UInt8](repeating: 0, count: width * height * 4)

        guard
            let ctx = CGContext(
                data: &pixels, width: width, height: height,
                bitsPerComponent: 8, bytesPerRow: width * 4,
                space: CGColorSpaceCreateDeviceRGB(),
                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
            )
        else { return nil }
        ctx.draw(cg, in: CGRect(x: 0, y: 0, width: width, height: height))

        // Через строку: одиночная тёмная точка бывает шумом сжатия, а пропуск
        // трёх четвертей строк втрое ускоряет проход по двум мегапикселям.
        let step = 4
        let rows = height / step
        var empty = [Bool](repeating: true, count: width)

        for x in 0..<width {
            var ink = 0
            for y in stride(from: 0, to: height, by: step) {
                let i = (y * width + x) * 4
                if pixels[i] < white || pixels[i + 1] < white || pixels[i + 2] < white { ink += 1 }
            }
            /*
            Столбец, закрашенный сверху донизу, — это линия, а не фигура: у
            стоящего персонажа над головой и под ногами всегда белое.
            Разделители мы просили не рисовать, но модель иногда рисует их
            всё равно, и без этой поправки линия делит промежуток надвое, а
            разрез уезжает вплотную к соседу.
            */
            empty[x] = ink <= 2 || ink >= Int(Double(rows) * 0.9)
        }
        return empty
    }

    private static func gutters(empty: [Bool], width: Int) -> (Int, Int) {
        var gaps: [(mid: Double, span: Int)] = []
        var start = -1
        for x in 0..<width {
            if empty[x], start < 0 { start = x }
            if !empty[x] || x == width - 1, start >= 0 {
                gaps.append((Double(start + x) / 2, x - start))
                start = -1
            }
        }

        func pick(_ ideal: Double) -> Int? {
            var best: Int?
            var bestScore = 0.0
            for gap in gaps {
                let pos = gap.mid / Double(width)
                // Поля кадра — не разделители, и внутрь фигуры лезть незачем.
                guard pos > 0.15, pos < 0.85, Double(gap.span) > Double(width) * 0.01 else { continue }
                let score = Double(gap.span) / (1 + 20 * abs(pos - ideal))
                if score > bestScore {
                    bestScore = score
                    best = Int(gap.mid)
                }
            }
            return best
        }

        let one = pick(1.0 / Double(views)) ?? width / views
        let two = pick(2.0 / Double(views)) ?? width * 2 / views
        return one <= two ? (one, two) : (two, one)
    }
}
