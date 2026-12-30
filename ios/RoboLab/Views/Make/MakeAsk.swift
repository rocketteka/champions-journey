import PhotosUI
import SwiftUI

/**
 Что слепить: сказать, написать, показать фотографию.

 Три способа стоят одинаково крупно и в этом порядке нарочно. Голос первый —
 он не требует уметь писать, а половина наших детей читает по слогам. Он же
 здесь и работает по-настоящему: слушает система, а не встроенный веб, у
 которого своего микрофона нет.
 */
struct MakeAsk: View {
    let flow: MakeFlow

    /**
     Просьба, собранная, но ещё не отправленная.

     Появилась не для красоты. Раньше фотография уходила в рисование прямо из
     обработчика выбора: ребёнок прикладывал снимок — и генерация начиналась,
     ещё до того, как он успевал сказать, каким хочет героя. Стиль выбирался
     на следующем экране, то есть после того, как одна платная генерация уже
     потрачена, и первая всегда уходила в мусор.

     Теперь между «вот фотография» и «рисуй» стоит шаг, где видно, что именно
     уйдёт и в каком стиле. Денег он не стоит и занимает одно нажатие.
     */
    private struct Pending {
        let title: String
        let source: MadeFrom
        let idea: String
        let photo: UIImage?
        var style: Sheet.Style
        var styleRef: UIImage?
    }

    @State private var pending: Pending?
    @State private var listener = Listener()
    @State private var listening = false
    @State private var typing = false
    @State private var text = ""
    @State private var photo: PhotosPickerItem?
    @State private var deaf: String?
    @FocusState private var typeFocused: Bool

    var body: some View {
        VStack(spacing: 0) {
            MakeBar(
                title: pending == nil ? "Что слепить?" : "Каким сделать?",
                subtitle: pending == nil ? nil : "Выбери стиль и лепим",
                close: { pending == nil ? flow.openShelf() : (pending = nil) }
            )

            ScrollView {
                VStack(spacing: 14) {
                    if let trouble = flow.trouble ?? deaf {
                        MakeTrouble(text: trouble).padding(.horizontal, -20)
                    }

                    if let ready = pending {
                        confirm(ready)
                    } else {
                        ways
                    }
                }
                .padding(20)
            }
        }
        .animation(.snappy(duration: 0.24), value: typing)
        .animation(.snappy(duration: 0.24), value: listening)
        .animation(.snappy(duration: 0.26), value: pending == nil)
        .onChange(of: photo) { _, item in
            guard let item else { return }
            Task {
                guard let data = try? await item.loadTransferable(type: Data.self),
                      let image = UIImage(data: data) else { return }
                photo = nil
                // Не рисуем сразу: сначала спросим стиль. Фотографию приносят
                // чаще всего ради сходства, поэтому оно и предложено.
                pending = Pending(title: "Мой герой", source: .photo, idea: "",
                                  photo: image, style: .likeness, styleRef: nil)
            }
        }
    }

    // MARK: - Три способа

    private var ways: some View {
        VStack(spacing: 14) {
            Way(
                icon: listening ? "waveform" : "mic.fill",
                title: listening ? "Слушаю…" : "Сказать голосом",
                hint: "просто скажи, что хочешь",
                pulsing: listening,
                tap: listen
            )

            Way(icon: "textformat", title: "Написать", hint: "напечатай словами") {
                typing = true
                typeFocused = true
            }

            PhotosPicker(selection: $photo, matching: .images) {
                WayFace(icon: "photo.fill", title: "Из фотографии",
                        hint: "сделаю героя похожим", pulsing: false)
            }
            .buttonStyle(.plain)

            if typing {
                VStack(spacing: 12) {
                    TextField("Например: дракончик с большими крыльями",
                              text: $text, axis: .vertical)
                        .font(.rounded(18, .medium))
                        .lineLimit(2...4)
                        .padding(14)
                        .background(RoundedRectangle(cornerRadius: 16, style: .continuous)
                            .fill(Palette.card))
                        .focused($typeFocused)

                    Button {
                        let said = text.trimmingCharacters(in: .whitespacesAndNewlines)
                        guard !said.isEmpty else { return }
                        typeFocused = false
                        pending = Pending(title: said, source: .text, idea: said,
                                          photo: nil, style: .toy, styleRef: nil)
                    } label: {
                        Label("Дальше", systemImage: "arrow.right")
                    }
                    .buttonStyle(PrimaryButton(big: true))
                    .disabled(text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
                .transition(.opacity.combined(with: .move(edge: .top)))
            }
        }
    }

    // MARK: - Подтверждение

    private func confirm(_ ready: Pending) -> some View {
        VStack(spacing: 16) {
            // Что уйдёт: снимок или слова. Ребёнок должен видеть, что взяли
            // именно то, что он дал, — до того как за это заплатили.
            if let photo = ready.photo {
                Image(uiImage: photo)
                    .resizable()
                    .scaledToFit()
                    .frame(maxHeight: 260)
                    .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 20, style: .continuous)
                            .stroke(Palette.line, lineWidth: 1)
                    )
            } else {
                Text(ready.idea)
                    .font(.rounded(19, .medium))
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(16)
                    .background(RoundedRectangle(cornerRadius: 20, style: .continuous)
                        .fill(Palette.card))
            }

            StylePicker(
                current: ready.style,
                styleRef: ready.styleRef,
                busy: false,
                pick: { pending?.style = $0; pending?.styleRef = nil },
                pickRef: { pending?.style = .custom; pending?.styleRef = $0 }
            )

            Button {
                UIImpactFeedbackGenerator(style: .soft).impactOccurred()
                pending = nil
                flow.ask(title: ready.title, source: ready.source, idea: ready.idea,
                         photo: ready.photo, style: ready.style, styleRef: ready.styleRef)
            } label: {
                Label("Лепим!", systemImage: "sparkles")
            }
            .buttonStyle(PrimaryButton(big: true))

            Button {
                pending = nil
            } label: {
                Label("Другую картинку", systemImage: "arrow.uturn.left")
            }
            .buttonStyle(QuietButton())
        }
    }

    /// Слушаем до тишины, а не до второго нажатия: ребёнок семи лет говорит и
    /// замолкает, а догадаться нажать ещё раз — уже отдельный навык.
    private func listen() {
        guard !listening else { return }
        deaf = nil
        listening = true
        UIImpactFeedbackGenerator(style: .soft).impactOccurred()

        listener.listen { result in
            listening = false
            switch result {
            case .success(let said):
                let idea = said.trimmingCharacters(in: .whitespacesAndNewlines)
                guard !idea.isEmpty else { return }
                pending = Pending(title: idea, source: .voice, idea: idea,
                                  photo: nil, style: .toy, styleRef: nil)
            case .failure(let error):
                deaf = "\(error.localizedDescription) Давай напишем словами?"
                typing = true
            }
        }
    }
}

// MARK: - Кнопка способа

private struct Way: View {
    let icon: String
    let title: String
    let hint: String
    var pulsing = false
    let tap: () -> Void

    var body: some View {
        Button(action: tap) {
            WayFace(icon: icon, title: title, hint: hint, pulsing: pulsing)
        }
        .buttonStyle(.plain)
    }
}

/// Лицо кнопки отдельно от неё самой: `PhotosPicker` — уже кнопка, и обернуть
/// её ещё в одну значит получить два нажатия на одно касание.
private struct WayFace: View {
    let icon: String
    let title: String
    let hint: String
    var pulsing = false

    @State private var beat = false

    var body: some View {
        HStack(spacing: 16) {
            Image(systemName: icon)
                .font(.system(size: 24, weight: .semibold))
                .foregroundStyle(pulsing ? .white : Palette.green)
                .frame(width: 56, height: 56)
                .background(
                    RoundedRectangle(cornerRadius: 16, style: .continuous)
                        .fill(pulsing ? Palette.green : Palette.bg)
                )
                // Пока слушаем — значок дышит: подписи «Слушаю…» мало тому,
                // кто ещё не читает, а тишина в ответ читается как «сломалось».
                .scaleEffect(pulsing && beat ? 1.12 : 1)
                .animation(pulsing ? .easeInOut(duration: 0.55).repeatForever(autoreverses: true)
                                   : .default, value: beat)

            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.rounded(19)).foregroundStyle(Palette.text)
                Text(hint).font(.rounded(13.5, .medium)).foregroundStyle(Palette.muted)
            }

            Spacer(minLength: 4)
        }
        .padding(14)
        .frame(minHeight: 88)
        .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Palette.card))
        .onAppear { beat = pulsing }
        .onChange(of: pulsing) { _, on in beat = on }
    }
}
