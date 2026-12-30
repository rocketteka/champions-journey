import SwiftUI

/**
 Полоска «печатается» — способ вернуться к статусу откуда угодно.

 Печать идёт часами. Ребёнок запустил её и ушёл: лепить следующую фигурку,
 проходить урок, закрыть приложение вовсе. Экран печати при этом закрывается,
 и без этой полоски вернуться к нему нельзя ничем, кроме как напечатать
 заново — то есть испортить то, что уже печатается.

 Поэтому полоска живёт не на экране печати, а над всем остальным: на витрине
 мастерской и на карте пути. Видно её ровно тогда, когда принтер занят, и
 нажатие возвращает туда, откуда ушли.

 Связь поднимаем сами при появлении. Иначе получилось бы, что статус виден
 только тому, кто печать и запустил, — а после перезапуска приложения печать
 продолжается, и узнать о ней было бы неоткуда.
 */
struct PrinterPill: View {
    /// Боковые отступы. Нужны на карте, где полоска лежит в общей шапке без
    /// своих полей; на витрине мастерской отступ уже дал контейнер.
    var inset: CGFloat = 0

    @State private var watching = false
    @State private var open = false
    @State private var now = Date()

    private var live: PrinterState { PrinterLink.shared.live }

    var body: some View {
        Group {
            if live.printing, live.fresh(at: now) {
                Button {
                    UIImpactFeedbackGenerator(style: .soft).impactOccurred()
                    open = true
                } label: {
                    HStack(spacing: 12) {
                        Image(systemName: "printer.fill")
                            .font(.system(size: 20, weight: .bold))

                        VStack(alignment: .leading, spacing: 1) {
                            Text(live.job.isEmpty ? "Печатается" : "Печатается: \(pretty)")
                                .font(.rounded(16))
                            if !live.remainingText.isEmpty {
                                Text("осталось \(live.remainingText)")
                                    .font(.rounded(13, .medium)).opacity(0.85)
                            }
                        }

                        Spacer()

                        Text("\(live.percent)%")
                            .font(.rounded(20)).monospacedDigit()
                    }
                    .foregroundStyle(.white)
                    .padding(.horizontal, 16)
                    .frame(height: 64)
                    .background(
                        RoundedRectangle(cornerRadius: 20, style: .continuous)
                            .fill(Palette.green)
                    )
                }
                .buttonStyle(.plain)
                .padding(.horizontal, inset)
                .padding(.bottom, inset > 0 ? 8 : 0)
                .transition(.opacity.combined(with: .move(edge: .top)))
            }
        }
        .animation(.spring(response: 0.35, dampingFraction: 0.8), value: live.printing)
        .task {
            // Часы для проверки свежести: без них исчезнувший принтер
            // оставлял бы на карте зелёную полоску с застывшим процентом.
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 5_000_000_000)
                now = Date()
            }
        }
        .task {
            // Один раз за появление: `watch()` сам ничего не делает, если
            // соединение уже поднято, но повторные попытки на неотвечающем
            // принтере копили бы ожидание по четыре секунды каждая.
            guard !watching, PrinterStore.configured else { return }
            watching = true
            try? await PrinterLink.shared.watch()
        }
        .sheet(isPresented: $open) {
            MakePrintView(title: pretty, stl: nil, printerId: "bambu-a1-mini") { open = false }
        }
    }

    /// Имя задания приходит файлом: `drakon.bambu-a1-mini.gcode.3mf`. Ребёнку
    /// нужно только начало — остальное придумали мы сами.
    private var pretty: String {
        let name = live.job.split(separator: ".").first.map(String.init) ?? live.job
        return name.isEmpty ? "модель" : name
    }
}
