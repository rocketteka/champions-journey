import PhotosUI
import SwiftUI

/**
 Мастерская, нативная.

 Веб здесь остался только в уроке, и не зря: там Blockly и трёхмерная сборка
 LDraw — тысячи строк, которые переписывать незачем. В мастерской ничего такого
 нет: витрина, ввод, картинка и просмотр модели. Model I/O читает и пишет STL
 сам, SceneKit его показывает, а масштаб с поворотом — это матрицы.

 Пока она была вебом, каждая мелочь упиралась в WKWebView и лечилась мостом:
 микрофона там нет, скачивания нет как механизма, сессии Firebase нет тоже.
 Три моста на четыре экрана — это и был знак, что слой выбран не тот.

 Игровая мастерская при этом никуда не делась: на макбуке она открывается в
 браузере и работает от той же облачной функции и той же базы.
 */
struct MakeView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(Session.self) private var session

    @State private var flow: MakeFlow?

    var body: some View {
        ZStack {
            Palette.bg.ignoresSafeArea()

            if let flow {
                content(flow)
                    .animation(.snappy(duration: 0.28), value: flow.step)
            } else {
                ProgressView().controlSize(.large).tint(Palette.green)
            }
        }
        .task {
            guard flow == nil, let uid = session.user?.uid, let childId = session.activeChildId else { return }
            flow = MakeFlow(store: MakeStore(uid: uid, childId: childId))
        }
        .onDisappear {
            flow?.stop()
            flow?.store.close()
        }
        .requiresAccess()
    }

    @ViewBuilder
    private func content(_ flow: MakeFlow) -> some View {
        switch flow.step {
        case .shelf:
            MakeShelf(flow: flow, close: { dismiss() })

        case .ask:
            MakeAsk(flow: flow)

        case .firstDraw(let percent):
            // Только первое рисование занимает весь экран: показывать ещё
            // нечего. Дальше всё происходит в ленте черновиков, не закрывая
            // собой того героя, на которого ребёнок смотрит.
            MakeWorking(what: "Рисую героя", percent: percent) { flow.openAsk() }

        case .drafts:
            MakeDrafts(flow: flow)

        case .sculpting(let percent):
            MakeWorking(what: "Леплю объём", percent: percent) { flow.openShelf() }

        case .made(let creation):
            MakeModelView(flow: flow, made: creation)
        }
    }
}

// MARK: - Общие детали

/// Заголовок экрана с крестиком. Крестик справа и приглушён: это выход, а не
/// действие, и ребёнок не должен целиться в него первым.
struct MakeBar: View {
    let title: String
    var subtitle: String?
    let close: () -> Void

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.rounded(26))
                if let subtitle {
                    Text(subtitle).font(.rounded(14, .medium)).foregroundStyle(Palette.muted)
                }
            }
            Spacer(minLength: 8)
            Button(action: close) {
                Image(systemName: "xmark")
                    .font(.system(size: 16, weight: .bold))
                    .foregroundStyle(Palette.muted)
                    .frame(width: 56, height: 56)
                    .background(Circle().fill(Palette.card))
            }
            .accessibilityLabel("Закрыть")
        }
        .padding(.horizontal, 20)
        .padding(.top, 12)
    }
}

/// Что-то пошло не так. Не красная полоса на пол-экрана: ребёнку нужно знать,
/// что делать дальше, а не насколько всё плохо.
/**
 Выбор стиля.

 Стоит на экране черновиков, а не на экране просьбы, и это осознанно. Пока
 ребёнок не увидел результат, слова «игрушка» и «похожий» для него одинаково
 пустые; когда увидел мультяшного вместо друга — понятно сразу, и переключить
 надо здесь же, не набирая просьбу заново.

 Прежний вариант остаётся в ленте рядом. Два стиля можно сравнить только
 рядом, а не по памяти.
 */
struct StylePicker: View {
    let current: Sheet.Style
    /// Картинка-образец для «Своего». Показываем её прямо в плитке: иначе не
    /// видно, задан образец или кнопка ещё пустая.
    let styleRef: UIImage?
    let busy: Bool
    let pick: (Sheet.Style) -> Void
    let pickRef: (UIImage) -> Void

    @State private var chosenItem: PhotosPickerItem?

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Какой стиль")
                .font(.rounded(14, .semibold))
                .foregroundStyle(Palette.muted)

            HStack(spacing: 8) {
                ForEach(Sheet.Style.allCases) { style in
                    if style == .custom {
                        // Плитка «Свой» — сразу выбор картинки, без шага
                        // «сначала выбери стиль, потом картинку»: без картинки
                        // этот стиль всё равно ничего не значит.
                        PhotosPicker(selection: $chosenItem, matching: .images) {
                            chip(style)
                        }
                        .buttonStyle(.plain)
                        .disabled(busy)
                    } else {
                        Button {
                            UIImpactFeedbackGenerator(style: .soft).impactOccurred()
                            pick(style)
                        } label: {
                            chip(style)
                        }
                        .buttonStyle(.plain)
                        .disabled(busy)
                    }
                }
            }
        }
        .onChange(of: chosenItem) { _, item in
            guard let item else { return }
            Task {
                if let data = try? await item.loadTransferable(type: Data.self),
                   let image = UIImage(data: data) {
                    pickRef(image)
                }
                chosenItem = nil
            }
        }
    }

    private func chip(_ style: Sheet.Style) -> some View {
        let on = style == current
        return VStack(spacing: 4) {
            if style == .custom, let styleRef {
                Image(uiImage: styleRef)
                    .resizable()
                    .scaledToFill()
                    .frame(width: 26, height: 26)
                    .clipShape(RoundedRectangle(cornerRadius: 7, style: .continuous))
            } else {
                Image(systemName: style.icon)
                    .font(.system(size: 20, weight: .bold))
                    .frame(height: 26)
            }
            Text(style.title).font(.rounded(14))
            Text(style.hint)
                .font(.rounded(11, .medium))
                .opacity(0.8)
                .lineLimit(1)
                .minimumScaleFactor(0.75)
        }
        .foregroundStyle(on ? .white : Palette.text)
        .frame(maxWidth: .infinity)
        .frame(height: 84)
        .background(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .fill(on ? Palette.green : Palette.card)
        )
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(on ? Palette.greenDeep.opacity(0.35) : Palette.line, lineWidth: 1)
        )
        .opacity(busy && !on ? 0.5 : 1)
    }
}

struct MakeTrouble: View {
    let text: String

    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: "exclamationmark.circle.fill")
                .foregroundStyle(Palette.star)
            Text(text)
                .font(.rounded(14, .medium))
                .foregroundStyle(Palette.text)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(Palette.card))
        .padding(.horizontal, 20)
    }
}
