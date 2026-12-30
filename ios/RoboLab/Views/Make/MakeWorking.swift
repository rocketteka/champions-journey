import SwiftUI

/**
 Ожидание.

 Ребёнок ждёт минуту-полторы, и молчать всё это время нельзя. Поэтому здесь
 три вещи сразу: кто-то живой на экране, слова о том, что происходит именно
 сейчас, и полоса, которая не стоит на месте.

 «Отменить» приглушена, но есть: передумать посреди полутора минут — нормально,
 и ловушек в детском приложении быть не должно.
 */
struct MakeWorking: View {
    let what: String
    let percent: Int
    let cancel: () -> Void

    @State private var breathing = false

    var body: some View {
        VStack(spacing: 22) {
            Spacer()

            Image(systemName: "hammer.fill")
                .font(.system(size: 52, weight: .medium))
                .foregroundStyle(Palette.green)
                .frame(width: 132, height: 132)
                .background(Circle().fill(Palette.greenSoft))
                .rotationEffect(.degrees(breathing ? -12 : 12), anchor: .bottomTrailing)
                .animation(.easeInOut(duration: 0.7).repeatForever(autoreverses: true), value: breathing)

            Text(what).font(.rounded(22))

            ProgressView(value: Double(percent), total: 100)
                .progressViewStyle(.linear)
                .tint(Palette.green)
                .frame(maxWidth: 420)
                .scaleEffect(x: 1, y: 2.4, anchor: .center)
                .animation(.easeOut(duration: 0.5), value: percent)
                .padding(.horizontal, 40)

            Spacer()

            Button("Отменить", action: cancel)
                .buttonStyle(QuietButton())
                .padding(.horizontal, 40)
                .padding(.bottom, 20)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .onAppear { breathing = true }
    }
}
