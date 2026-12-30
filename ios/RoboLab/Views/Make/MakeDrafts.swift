import PhotosUI
import SwiftUI

/**
 Черновики героя.

 Экран заменил прежнее «Такой герой? да / другого», и заменил не ради красоты.
 Там каждая новая попытка затирала предыдущую: ребёнок просил другого, получал
 другого и терял того, который, может, нравился больше. Вернуться было некуда.

 Здесь попытки лежат лентой. Выбранный виден крупно, остальные — рядом, и
 нажать можно любой. Новый рисуется прямо в ленте отдельной плиткой: экран при
 этом не гаснет, и ребёнок продолжает смотреть на того, кого выбрал.

 Кнопок три, и они разные по смыслу:
 — «Лепим» зелёная и одна: это единственное необратимое действие;
 — «Изменить» правит выбранного, не теряя его;
 — «Другого» рисует ещё одного с нуля.
 */
struct MakeDrafts: View {
    let flow: MakeFlow

    @State private var changing = false
    @State private var wish = ""
    @State private var extra: PhotosPickerItem?
    @State private var extraImage: UIImage?
    @FocusState private var wishFocused: Bool

    var body: some View {
        VStack(spacing: 0) {
            MakeBar(
                title: "Твой герой",
                subtitle: flow.drafts.count > 1 ? "Выбери, какой нравится" : "Посмотри со всех сторон",
                close: { flow.openShelf() }
            )

            ScrollView {
                VStack(spacing: 16) {
                    if let trouble = flow.trouble {
                        MakeTrouble(text: trouble).padding(.horizontal, -20)
                    }

                    chosen
                    if flow.drafts.count > 1 { strip }
                    if !changing {
                        StylePicker(
                            current: flow.style,
                            styleRef: flow.styleRef,
                            busy: flow.busy,
                            pick: { flow.restyle($0) },
                            pickRef: { flow.restyle(.custom, styleRef: $0) }
                        )
                    }
                    if changing { changeBox } else { buttons }
                }
                .padding(20)
            }
        }
        .animation(.snappy(duration: 0.26), value: changing)
        .animation(.snappy(duration: 0.2), value: flow.style)
        .animation(.snappy(duration: 0.26), value: flow.drafts.count)
        .animation(.snappy(duration: 0.2), value: flow.chosen)
        .onChange(of: extra) { _, item in
            guard let item else { return }
            Task {
                guard let data = try? await item.loadTransferable(type: Data.self) else { return }
                extraImage = UIImage(data: data)
                extra = nil
            }
        }
    }

    // MARK: - Выбранный

    private var chosen: some View {
        ZStack {
            if let image = flow.current?.image {
                Image(uiImage: image)
                    .resizable()
                    .scaledToFit()
                    .background(Color.white)
                    .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 20, style: .continuous)
                            .stroke(Palette.line, lineWidth: 1)
                    )
                    .transition(.opacity)
            } else {
                // Выбран тот, что ещё рисуется: место держим, чтобы лента под
                // ним не прыгала вверх-вниз на каждую попытку.
                RoundedRectangle(cornerRadius: 20, style: .continuous)
                    .fill(Palette.card)
                    .aspectRatio(16.0 / 9.0, contentMode: .fit)
                    .overlay(ProgressView().controlSize(.large).tint(Palette.green))
            }
        }
        .id(flow.current?.id)
    }

    // MARK: - Лента

    private var strip: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 10) {
                ForEach(Array(flow.drafts.enumerated()), id: \.element.id) { index, draft in
                    DraftTile(draft: draft, picked: index == flow.chosen, number: index + 1) {
                        UIImpactFeedbackGenerator(style: .soft).impactOccurred()
                        flow.choose(index)
                    }
                }
            }
            .padding(.horizontal, 2)
            .padding(.vertical, 2)
        }
    }

    // MARK: - Кнопки

    private var buttons: some View {
        VStack(spacing: 12) {
            Button {
                UIImpactFeedbackGenerator(style: .soft).impactOccurred()
                flow.sculpt()
            } label: {
                Label("Лепим этого!", systemImage: "checkmark")
            }
            .buttonStyle(PrimaryButton(big: true))
            .disabled(flow.current?.image == nil)

            HStack(spacing: 10) {
                Button {
                    UIImpactFeedbackGenerator(style: .soft).impactOccurred()
                    changing = true
                    wishFocused = true
                } label: {
                    Label("Изменить", systemImage: "wand.and.stars")
                }
                .buttonStyle(QuietButton())
                .disabled(flow.current?.image == nil)

                Button {
                    UIImpactFeedbackGenerator(style: .soft).impactOccurred()
                    flow.another()
                } label: {
                    Label("Другого", systemImage: "arrow.clockwise")
                }
                .buttonStyle(QuietButton())
                .disabled(flow.busy)
            }
        }
    }

    // MARK: - Изменить

    private var changeBox: some View {
        VStack(spacing: 12) {
            Text("Что поменять?")
                .font(.rounded(17))
                .frame(maxWidth: .infinity, alignment: .leading)

            TextField("Например: сделай синим, добавь крылья", text: $wish, axis: .vertical)
                .font(.rounded(17, .medium))
                .lineLimit(1...3)
                .padding(14)
                .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(Palette.card))
                .focused($wishFocused)

            // Картинка-деталь: то, что словами не объяснить — шапка как на
            // фотографии, узор с обёртки. Модель возьмёт с неё форму и цвет.
            HStack(spacing: 10) {
                PhotosPicker(selection: $extra, matching: .images) {
                    Label(extraImage == nil ? "Добавить картинку" : "Картинка добавлена",
                          systemImage: extraImage == nil ? "photo.badge.plus" : "checkmark")
                        .font(.rounded(15))
                        .frame(maxWidth: .infinity)
                        .frame(height: 56)
                        .background(RoundedRectangle(cornerRadius: 16, style: .continuous)
                            .fill(Palette.card))
                        .foregroundStyle(extraImage == nil ? Palette.text : Palette.green)
                }
                .buttonStyle(.plain)

                if let extraImage {
                    Image(uiImage: extraImage)
                        .resizable().scaledToFill()
                        .frame(width: 56, height: 56)
                        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                }
            }

            Button {
                UIImpactFeedbackGenerator(style: .soft).impactOccurred()
                wishFocused = false
                flow.change(wish, extra: extraImage)
                wish = ""
                extraImage = nil
                changing = false
            } label: {
                Label("Поменять", systemImage: "wand.and.stars")
            }
            .buttonStyle(PrimaryButton(big: true))
            .disabled(wish.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && extraImage == nil)

            Button("Не надо") {
                wishFocused = false
                wish = ""
                extraImage = nil
                changing = false
            }
            .buttonStyle(QuietButton())
        }
        .transition(.opacity.combined(with: .move(edge: .bottom)))
    }
}

// MARK: - Плитка ленты

private struct DraftTile: View {
    let draft: MakeFlow.Draft
    let picked: Bool
    let number: Int
    let tap: () -> Void

    var body: some View {
        Button(action: tap) {
            VStack(spacing: 5) {
                ZStack {
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .fill(draft.image == nil ? Palette.card : Color.white)

                    if let image = draft.image {
                        Image(uiImage: image)
                            .resizable().scaledToFit()
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    } else if draft.failed {
                        Image(systemName: "exclamationmark.triangle")
                            .foregroundStyle(Palette.muted)
                    } else {
                        ProgressView().tint(Palette.green)
                    }
                }
                .frame(width: 116, height: 66)
                .overlay(
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .stroke(picked ? Palette.green : Palette.line, lineWidth: picked ? 3 : 1)
                )

                // Подпись — чем этот отличается. Ребёнок помнит «синий», а не
                // «третий»; номер оставлен для тех, кто ещё не читает.
                Text(draft.note ?? "первый")
                    .font(.rounded(11, .semibold))
                    .foregroundStyle(picked ? Palette.green : Palette.muted)
                    .lineLimit(1)
                    .frame(width: 116)
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Вариант \(number)\(draft.note.map { ", \($0)" } ?? "")")
    }
}
