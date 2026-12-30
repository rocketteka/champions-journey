import SwiftUI

/// Заготовленная выдумка. Пустое поле ввода — это стена: ребёнок, который ещё
/// не понял, что тут вообще бывает, ткнёт в дракона и увидит, как это работает.
/// Своё он придумает со второго раза.
struct Idea: Identifiable {
    let id: String
    let title: String
    let emoji: String
    /// Уходит в модель как есть, поэтому по-английски: так она понимает точнее.
    let prompt: String

    static let all: [Idea] = [
        .init(id: "robot", title: "Робот", emoji: "🤖",
              prompt: "a friendly chunky toy robot with a square head, round eyes and thick sturdy arms and legs"),
        .init(id: "dragon", title: "Дракончик", emoji: "🐲",
              prompt: "a cute baby dragon with a round belly, small folded wings and short thick legs"),
        .init(id: "rocket", title: "Ракета", emoji: "🚀",
              prompt: "a stubby cartoon rocket standing on three thick fins, with a round porthole window"),
        .init(id: "cat", title: "Котик", emoji: "🐱",
              prompt: "a chubby sitting cat figurine with a round head, small ears and a curled tail"),
        .init(id: "car", title: "Машинка", emoji: "🚗",
              prompt: "a small chunky toy car with fat round wheels and a rounded cartoon body"),
        .init(id: "dino", title: "Динозавр", emoji: "🦖",
              prompt: "a cute cartoon tyrannosaurus with a big head, thick tail and short sturdy legs"),
        .init(id: "medal", title: "Медаль", emoji: "🏅",
              prompt: "a round champion medal with a star in the middle and a thick ribbon loop on top"),
        .init(id: "ship", title: "Кораблик", emoji: "⛵",
              prompt: "a small round cartoon sailing boat with one thick sail and a chunky hull"),
    ]
}

/// Витрина: своё сверху, чужие идеи под ним.
struct MakeShelf: View {
    let flow: MakeFlow
    let close: () -> Void

    private let columns = [GridItem(.adaptive(minimum: 150), spacing: 14)]

    @State private var dropping = false

    /**
     Незаконченное.

     Стоит выше идей и выше своих моделей нарочно: это единственное на витрине,
     что можно потерять. Нарисованный лист стоил денег и списался из суточной
     квоты, а «Придумать своё» рядом стирает его новой просьбой — значит
     вернуться к нему должно быть видно раньше, чем начать заново.
     */
    private var unfinished: some View {
        VStack(spacing: 10) {
            Button {
                UIImpactFeedbackGenerator(style: .soft).impactOccurred()
                flow.resume()
            } label: {
                HStack(spacing: 14) {
                    if let image = flow.current?.image {
                        Image(uiImage: image)
                            .resizable()
                            .scaledToFill()
                            .frame(width: 64, height: 64)
                            .background(Color.white)
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    } else {
                        Image(systemName: "square.stack")
                            .font(.system(size: 24, weight: .bold))
                            .frame(width: 64, height: 64)
                    }

                    VStack(alignment: .leading, spacing: 2) {
                        Text("Продолжить").font(.rounded(19))
                        Text(flow.drafts.count > 1
                             ? "\(flow.drafts.count) героя ждут выбора"
                             : "герой нарисован, осталось слепить")
                            .font(.rounded(13, .medium)).opacity(0.85)
                    }
                    Spacer()
                    Image(systemName: "chevron.right").font(.system(size: 16, weight: .bold))
                }
                .foregroundStyle(.white)
                .padding(.horizontal, 14)
                .frame(height: 88)
                .background(
                    RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Palette.green)
                )
            }
            .buttonStyle(.plain)

            // Выбросить можно, но не одним касанием рядом с «продолжить»:
            // соседние кнопки «вернуться» и «стереть» — это потерянная работа.
            Button(role: .destructive) {
                dropping = true
            } label: {
                Label("Выбросить черновики", systemImage: "trash")
                    .font(.rounded(14, .medium))
            }
            .buttonStyle(.plain)
            .foregroundStyle(Palette.muted)
            .confirmationDialog("Выбросить нарисованных героев?",
                                isPresented: $dropping, titleVisibility: .visible) {
                Button("Выбросить", role: .destructive) { flow.discard() }
                Button("Оставить", role: .cancel) {}
            } message: {
                Text("Их рисовала нейросеть — заново получится не так же.")
            }
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            MakeBar(title: "Мастерская", subtitle: "Придумай и напечатай", close: close)
                .task { flow.restore() }

            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    // Выше всего: пока принтер занят, вернуться к нему важнее,
                    // чем начать новую фигурку.
                    PrinterPill()

                    if flow.hasDrafts { unfinished }

                    Button {
                        UIImpactFeedbackGenerator(style: .soft).impactOccurred()
                        flow.openAsk()
                    } label: {
                        Label("Придумать своё", systemImage: "sparkles")
                    }
                    .buttonStyle(PrimaryButton(big: true))

                    if let trouble = flow.trouble {
                        MakeTrouble(text: trouble).padding(.horizontal, -20)
                    }

                    if !flow.store.made.isEmpty {
                        section("Мои модели") {
                            ForEach(flow.store.made) { made in
                                Tile(shot: made.thumb, emoji: "🧊", title: made.title,
                                     note: "\(Int(made.edit.height)) мм") { flow.open(made) }
                            }
                        }
                    }

                    section("Идеи", hint: "Нажми — и я слеплю это для тебя") {
                        ForEach(Idea.all) { idea in
                            Tile(shot: nil, emoji: idea.emoji, title: idea.title, note: nil) {
                                flow.ask(title: idea.title, source: .gallery, idea: idea.prompt)
                            }
                        }
                    }
                }
                .padding(20)
            }
        }
    }

    @ViewBuilder
    private func section(
        _ title: String, hint: String? = nil,
        @ViewBuilder items: () -> some View
    ) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(title).font(.rounded(20))
            if let hint {
                Text(hint).font(.rounded(14, .medium)).foregroundStyle(Palette.muted)
            }
            LazyVGrid(columns: columns, spacing: 14) { items() }
        }
    }
}

/// Карточка витрины. Картинка крупная, подпись под ней: читают здесь не все.
private struct Tile: View {
    let shot: URL?
    let emoji: String
    let title: String
    let note: String?
    let tap: () -> Void

    var body: some View {
        Button {
            UIImpactFeedbackGenerator(style: .soft).impactOccurred()
            tap()
        } label: {
            VStack(spacing: 8) {
                ZStack {
                    RoundedRectangle(cornerRadius: 16, style: .continuous)
                        .fill(Palette.bg)
                    if let shot {
                        AsyncImage(url: shot) { image in
                            image.resizable().scaledToFill()
                        } placeholder: {
                            Text(emoji).font(.system(size: 44))
                        }
                        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                    } else {
                        Text(emoji).font(.system(size: 44))
                    }
                }
                .frame(height: 96)

                Text(title)
                    .font(.rounded(15))
                    .foregroundStyle(Palette.text)
                    .multilineTextAlignment(.center)
                    .lineLimit(2)

                if let note {
                    Text(note).font(.rounded(12, .medium)).foregroundStyle(Palette.muted)
                }
            }
            .frame(maxWidth: .infinity)
            .padding(14)
            .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Palette.card))
        }
        .buttonStyle(.plain)
    }
}
