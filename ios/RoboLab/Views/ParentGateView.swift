import SwiftUI

/**
 Дверь в родительский раздел.

 За ней смена профиля, выход из аккаунта и оплата — то, куда ребёнок не должен
 попасть, ткнув наугад. Поэтому здесь пин: четыре цифры, которые семилетний не
 подберёт, а родитель наберёт не глядя.

 Пин необязателен. Не поставили — раздел открыт сразу: у родителя с одним
 ребёнком и своим планшетом запирать нечего, и навязывать ему замок незачем.
 Зато если поставили — он спрашивается всегда, и «забыл» лечится только
 выходом из аккаунта, иначе замок не замок.
 */
struct ParentGateView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var unlocked = !PinLock.isSet

    var body: some View {
        NavigationStack {
            if unlocked {
                ParentView()
            } else {
                PinPad(
                    title: "Раздел для родителей",
                    subtitle: "Введите пин-код"
                ) { pin in
                    if PinLock.matches(pin) {
                        UINotificationFeedbackGenerator().notificationOccurred(.success)
                        withAnimation(.snappy) { unlocked = true }
                        return true
                    }
                    return false
                }
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Закрыть") { dismiss() }
                    }
                }
            }
        }
    }
}

/**
 Клавиатура пина.

 Своя, а не системная: системная на iPhone занимает пол-экрана и приносит
 автозамену, предиктивную строку и всё остальное, чего для четырёх цифр не
 нужно. Крупные круглые клавиши ещё и попадают под то же правило, что и
 детские экраны, — родитель тоже набирает пальцем и часто в одной руке.
 */
struct PinPad: View {
    let title: String
    let subtitle: String
    /// Возвращает true, если пин принят. False — трясём точки и чистим.
    let check: (String) -> Bool

    @State private var pin = ""
    @State private var wrong = false

    private let keys = ["1","2","3","4","5","6","7","8","9","","0","⌫"]

    var body: some View {
        VStack(spacing: 0) {
            Spacer(minLength: 16)

            Image(systemName: "lock.fill")
                .font(.system(size: 30, weight: .semibold))
                .foregroundStyle(Palette.green)
                .padding(.bottom, 14)

            Text(title).font(.rounded(22))
            Text(subtitle)
                .font(.rounded(15, .regular))
                .foregroundStyle(Palette.muted)
                .padding(.top, 4)

            HStack(spacing: 16) {
                ForEach(0..<4, id: \.self) { i in
                    Circle()
                        .fill(i < pin.count ? Palette.green : Palette.line.opacity(0.5))
                        .frame(width: 15, height: 15)
                }
            }
            .padding(.vertical, 30)
            .offset(x: wrong ? 9 : 0)

            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 18), count: 3), spacing: 16) {
                ForEach(keys, id: \.self) { key in
                    if key.isEmpty {
                        Color.clear.frame(height: 68)
                    } else {
                        Button { press(key) } label: {
                            Text(key)
                                .font(.rounded(key == "⌫" ? 24 : 29, .medium))
                                .foregroundStyle(Palette.text)
                                .frame(maxWidth: .infinity)
                                .frame(height: 68)
                                .background(
                                    RoundedRectangle(cornerRadius: 22, style: .continuous)
                                        .fill(key == "⌫" ? Color.clear : Palette.card)
                                )
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            .padding(.horizontal, 34)

            Spacer(minLength: 16)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Palette.bg)
    }

    private func press(_ key: String) {
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
        if key == "⌫" {
            if !pin.isEmpty { pin.removeLast() }
            return
        }
        guard pin.count < 4 else { return }
        pin += key
        guard pin.count == 4 else { return }

        if check(pin) {
            pin = ""
        } else {
            UINotificationFeedbackGenerator().notificationOccurred(.error)
            withAnimation(.default.repeatCount(3, autoreverses: true).speed(6)) { wrong = true }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
                wrong = false
                pin = ""
            }
        }
    }
}
