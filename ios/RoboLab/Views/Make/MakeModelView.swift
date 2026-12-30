import SceneKit
import SwiftUI

/**
 Готовая модель: смотрим, правим, отдаём на печать.

 Правки те же, что ребёнок может объяснить словами: сделать больше или меньше,
 повернуть, поставить на подставку. Всё это — матрицы и одна приклеенная шайба,
 никакой булевой геометрии: она дорогая, а дырок в фигурке ребёнок не просит.

 Размер показываем в миллиметрах и рядом — влезает ли на стол. Это единственное
 число на экране, которое решает, выйдет деталь из принтера или нет.
 */
struct MakeModelView: View {
    let flow: MakeFlow
    let made: Creation

    /// Стол A1 mini. Тот же, что в `src/print/printers.ts`.
    private let bed = SIMD3<Float>(180, 180, 180)

    @State private var source: PartMesh?
    @State private var edit = Edit()
    @State private var shown: PartMesh?
    @State private var trouble: String?
    @State private var sharing: Shared?
    @State private var printing: PrintJob?

    private var size: SIMD3<Float> { (try? shown?.bounds().size) ?? .zero }
    private var fits: Bool { size.x <= bed.x && size.y <= bed.y && size.z <= bed.z }
    /// Прикидка расхода: оболочка в два периметра плюс заполнение. На реальной
    /// нарезке расходится процентов на пятнадцать, для выбора размера хватает.
    private var grams: Float {
        let volume = size.x * size.y * size.z * 0.28
        return volume / 1000 * 1.24
    }

    var body: some View {
        VStack(spacing: 0) {
            MakeBar(title: made.title, close: { flow.openShelf() })

            ScrollView {
                VStack(spacing: 18) {
                    stage

                    if let trouble { MakeTrouble(text: trouble).padding(.horizontal, -20) }

                    sizeSlider
                    tools
                    facts
                    ladder
                }
                .padding(20)
            }
        }
        .task { await load() }
        .sheet(item: $sharing) { shared in ShareSheet(file: shared.url) }
        .fullScreenCover(item: $printing) { job in
            MakePrintView(title: made.title, stl: job.stl, printerId: job.printerId) {
                printing = nil
            }
        }
    }

    // MARK: - Сцена

    private var stage: some View {
        ZStack {
            if let shown {
                PartScene(mesh: shown, bed: bed, fits: fits)
            } else {
                ProgressView().controlSize(.large).tint(Palette.green)
            }
        }
        .frame(height: 340)
        .frame(maxWidth: .infinity)
        .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Palette.card))
    }

    // MARK: - Правки

    private var sizeSlider: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Размер").font(.rounded(14, .semibold)).foregroundStyle(Palette.muted)
            HStack(spacing: 16) {
                Slider(value: Binding(
                    get: { Double(edit.height) },
                    set: { edit.height = Float($0) }
                ), in: 20...180, step: 5)
                .tint(Palette.green)

                Text("\(Int(edit.height)) мм")
                    .font(.rounded(22))
                    .monospacedDigit()
                    .frame(minWidth: 96, alignment: .trailing)
            }
        }
        .onChange(of: edit) { _, _ in reshape() }
    }

    private var tools: some View {
        HStack(spacing: 10) {
            tool("chevron.left", "Повернуть") { edit.turn -= 45 }
            tool("chevron.right", "Повернуть") { edit.turn += 45 }
            tool(edit.base ? "checkmark" : "cube", "Подставка") { edit.base.toggle() }
        }
    }

    private func tool(_ icon: String, _ title: String, tap: @escaping () -> Void) -> some View {
        Button {
            UIImpactFeedbackGenerator(style: .soft).impactOccurred()
            tap()
        } label: {
            Label(title, systemImage: icon).font(.rounded(15))
        }
        .buttonStyle(QuietButton())
    }

    // MARK: - Цифры

    private var facts: some View {
        VStack(spacing: 6) {
            row("Размер", "\(Int(size.x)) × \(Int(size.y)) × \(Int(size.z)) мм")
            row("Пластика", "\(Int(grams)) г примерно")
            if !fits {
                let over = max(size.x - bed.x, max(size.y - bed.y, size.z - bed.z))
                row("Не влезает на стол", "на \(Int(over)) мм", bad: true)
            }
        }
        .padding(14)
        .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(Palette.card))
    }

    private func row(_ left: String, _ right: String, bad: Bool = false) -> some View {
        HStack {
            Text(left).font(.rounded(14.5, .medium))
                .foregroundStyle(bad ? Color.red : Palette.muted)
            Spacer()
            Text(right).font(.rounded(14.5)).monospacedDigit()
                .foregroundStyle(bad ? Color.red : Palette.text)
        }
    }

    // MARK: - Печать

    /**
     Лесенка печати: сколько способов доступно, столько ступеней, простое сверху.

     Верхняя ступень появилась вместе с облачной нарезкой — до неё самым
     коротким путём был чужой слайсер, и ребёнок ради него выходил из
     приложения. Нижняя никуда не делась и не денется: она работает на любом
     принтере, в том числе не бамбушном, и без нашего сервера вовсе.
     */
    private var ladder: some View {
        VStack(spacing: 12) {
            Button {
                UIImpactFeedbackGenerator(style: .soft).impactOccurred()
                startPrint()
            } label: {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Напечатать").font(.rounded(19))
                    Text("нарежу и отправлю на принтер сам")
                        .font(.rounded(13, .medium)).opacity(0.85)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .buttonStyle(PrimaryButton(big: true))
            .disabled(!fits || shown == nil)

            Button {
                UIImpactFeedbackGenerator(style: .soft).impactOccurred()
                share()
            } label: {
                Label("Отправить модель", systemImage: "square.and.arrow.up")
            }
            .buttonStyle(QuietButton())
            .disabled(!fits || shown == nil)

            Button(role: .destructive) {
                Task {
                    await flow.store.remove(made.id)
                    flow.openShelf()
                }
            } label: {
                Label("Удалить", systemImage: "trash")
            }
            .buttonStyle(QuietButton())
        }
    }

    // MARK: - Работа

    private func load() async {
        edit = made.edit
        do {
            let mesh = try PartMesh(stl: await flow.store.mesh(made.id))
            source = mesh
            shown = try mesh.applying(edit)
        } catch {
            trouble = error.localizedDescription
        }
    }

    /// Пересобрать показанное. Дёшево: разбор STL сделан один раз при открытии,
    /// здесь только матрицы поверх готового массива.
    private func reshape() {
        guard let source else { return }
        shown = try? source.applying(edit)
        Task { await flow.store.update(made.id, edit: edit) }
    }

    /**
     Отдать файл наружу.

     Через системный лист: оттуда модель уходит в «Файлы» или сразу в приложение
     Bambu, которое нарежет её у себя. Своей нарезки в облаке пока нет, и это
     сегодня самый короткий путь от фигурки до принтера.
     */
    /// Открыть экран печати. Байты собираем здесь: `shown` — это уже модель со
    /// всеми правками ребёнка, и нарезать надо именно её, а не то, что приехало
    /// от Meshy.
    private func startPrint() {
        guard let shown else { return }
        do {
            printing = PrintJob(stl: try shown.stlData(), printerId: "bambu-a1-mini")
        } catch {
            trouble = "Модель не собралась: \(error.localizedDescription)"
        }
    }

    private func share() {
        guard let shown else { return }
        let name = made.title.replacingOccurrences(of: " ", with: "-")
        let file = FileManager.default.temporaryDirectory
            .appendingPathComponent("\(name).stl")
        do {
            try shown.stlData().write(to: file, options: .atomic)
            sharing = Shared(url: file)
        } catch {
            trouble = "Файл не сохранился: \(error.localizedDescription)"
        }
    }
}

/// То, что уходит на печать. Отдельный тип, потому что `fullScreenCover(item:)`
/// требует Identifiable, а у пары «байты и принтер» его нет.
private struct PrintJob: Identifiable {
    let id = UUID()
    let stl: Data
    let printerId: String
}

/// `sheet(item:)` требует Identifiable, а у URL этого нет.
private struct Shared: Identifiable {
    let url: URL
    var id: String { url.absoluteString }
}

private struct ShareSheet: UIViewControllerRepresentable {
    let file: URL

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: [file], applicationActivities: nil)
    }

    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}
