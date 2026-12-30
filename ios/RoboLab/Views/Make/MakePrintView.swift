import SwiftUI

/**
 Печать придуманной фигурки, от кнопки до остывающего сопла.

 Четыре шага подряд, и ребёнку показан ровно тот, который идёт сейчас:
 нарезать в облаке, залить на карту, запустить, смотреть. Раньше на этом месте
 был системный лист «Поделиться» — он и остался ступенью ниже, но там ребёнок
 выпадает из нашего приложения в чужое и возвращается сам.

 Почему шаги названы словами, а не номерами: «готовлю для принтера» и
 «отправляю на принтер» — это две разные минуты ожидания с разными причинами
 сломаться, и когда ломается вторая, первую переделывать не надо.
 */
struct MakePrintView: View {
    let title: String
    /// Что печатать. Пусто — значит экран открыт, чтобы посмотреть на уже
    /// идущую печать: ребёнок ушёл заниматься другим и вернулся посмотреть.
    let stl: Data?
    let printerId: String
    let close: () -> Void

    private enum Stage: Equatable {
        case checking
        case ready
        case slicing
        case sending(Double)
        case watching
        case trouble(String)
    }

    @State private var stage: Stage = .checking
    @State private var setup = false
    /// Тикает раз в пять секунд. Нужен только затем, чтобы «давно молчит»
    /// становилось видно само, без нового отчёта от принтера: без часов
    /// устаревший статус не может о себе сообщить — он ведь не меняется.
    @State private var now = Date()
    @State private var caps: MakeApi.Capabilities?
    @State private var facts: MakeApi.Sliced?
    /// Наблюдаемое состояние принтера — одно на всё приложение.
    private var live: PrinterState { PrinterLink.shared.live }

    var body: some View {
        VStack(spacing: 0) {
            MakeBar(title: "Печать", subtitle: title, close: close)

            ScrollView {
                VStack(spacing: 18) {
                    switch stage {
                    case .checking:
                        waiting("Смотрю, что готово")
                    case .ready:
                        readyPanel
                    case .slicing:
                        waiting("Готовлю для принтера")
                    case .sending(let done):
                        sending(done)
                    case .watching:
                        printing
                    case .trouble(let why):
                        MakeTrouble(text: why)
                        if !PrinterStore.configured { configure }
                        again
                    }
                }
                .padding(20)
            }
        }
        .sheet(isPresented: $setup) {
            PrinterSetupView(onConnected: { stage = .ready }) { setup = false }
        }
        .task { await check() }
        .task {
            // Пока экран открыт: сверяем свежесть и подталкиваем замолчавший
            // принтер. `pushall` дешёвый, а тишина после моргнувшей связи
            // может длиться до следующего изменения, то есть минуту и больше.
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 5_000_000_000)
                now = Date()
                if !live.fresh(at: now) { PrinterLink.shared.refresh() }
            }
        }
        // Связь поднимаем сразу, не дожидаясь нажатия: принтер мог начать
        // печатать до того, как открыли экран, и статус тогда обязан быть
        // виден без единого действия.
        .task {
            guard PrinterStore.configured else { return }
            if (try? await PrinterLink.shared.watch()) != nil, live.printing {
                stage = .watching
            }
        }
    }

    // MARK: - Пока ждём

    private func waiting(_ what: String) -> some View {
        VStack(spacing: 16) {
            ProgressView().controlSize(.large).tint(Palette.green)
            Text(what).font(.rounded(19)).foregroundStyle(Palette.muted)
        }
        .frame(maxWidth: .infinity)
        .frame(height: 260)
        .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Palette.card))
    }

    /**
     Отправка с полосой.

     Полоса нужна не для красоты: полтора мегабайта уезжают на принтер минуту, а
     то и две — FTP поверх TLS у него небыстрый, и Wi-Fi в придачу. Крутящийся
     кружок такой длины читается как «зависло», и ребёнок жмёт «назад».

     Последние проценты закрывает ответ принтера `226`, а не наш счётчик
     отправленного: «стек принял» и «принтер получил» — разные вещи, и врать
     про вторую первой нельзя. Поэтому до 95 полоса идёт по байтам, а сотню
     ставит подтверждение.
     */
    private func sending(_ done: Double) -> some View {
        VStack(spacing: 16) {
            Image(systemName: "arrow.up.circle.fill")
                .font(.system(size: 52, weight: .semibold))
                .foregroundStyle(Palette.green)

            Text(done >= 0.95 ? "Принтер принимает" : "Отправляю на принтер")
                .font(.rounded(19))

            ProgressView(value: done)
                .tint(Palette.green)
                .scaleEffect(x: 1, y: 2.5, anchor: .center)
                .padding(.horizontal, 28)
                .animation(.easeOut(duration: 0.25), value: done)

            Text("\(Int(done * 100))%")
                .font(.rounded(15)).monospacedDigit()
                .foregroundStyle(Palette.muted)
        }
        .frame(maxWidth: .infinity)
        .frame(height: 260)
        .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Palette.card))
    }

    // MARK: - Готовы печатать

    private var readyPanel: some View {
        VStack(spacing: 14) {
            Image(systemName: "printer.fill")
                .font(.system(size: 64, weight: .semibold))
                .foregroundStyle(Palette.green)
                .frame(maxWidth: .infinity)
                .frame(height: 200)
                .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Palette.card))

            // Кнопку не гасим, даже когда нажимать пока нельзя: погашенная
            // кнопка выглядит сломанной, а живая сама говорит, чего не хватает.
            Button {
                UIImpactFeedbackGenerator(style: .soft).impactOccurred()
                Task { await go() }
            } label: {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Напечатать").font(.rounded(21))
                    Text(hint).font(.rounded(13, .medium)).opacity(0.85)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .buttonStyle(PrimaryButton(big: true))
        }
    }

    /// Чего не хватает — словами, и слова разные у разных бед. «Позови
    /// взрослого» — это поломка у нас, «настроить принтер» решается за минуту.
    private var hint: String {
        if !PrinterStore.configured { return "нажми — взрослый настроит принтер" }
        if caps?.canSlice(printerId) != true { return "нарезка сейчас недоступна" }
        return "нарежу и отправлю сам"
    }

    // MARK: - Печатает

    private var printing: some View {
        VStack(spacing: 14) {
            ZStack {
                Circle().stroke(Palette.line, lineWidth: 14)
                Circle()
                    .trim(from: 0, to: CGFloat(live.percent) / 100)
                    .stroke(Palette.green, style: StrokeStyle(lineWidth: 14, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                    .animation(.easeOut(duration: 0.4), value: live.percent)

                VStack(spacing: 2) {
                    Text("\(live.percent)%").font(.rounded(46)).monospacedDigit()
                        .foregroundStyle(live.fresh(at: now) ? Palette.text : Palette.muted)
                    if !live.remainingText.isEmpty {
                        Text("осталось \(live.remainingText)")
                            .font(.rounded(14, .medium)).foregroundStyle(Palette.muted)
                    }
                }
            }
            .frame(width: 210, height: 210)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 20)
            .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Palette.card))

            VStack(spacing: 6) {
                row("Что делает", said)
                if live.totalLayers > 0 {
                    row("Слой", "\(live.layer) из \(live.totalLayers)")
                }
                // Счёт слайсера, а не принтера: он посчитан один раз на весь
                // файл и не скачет, пока принтер уточняет свой остаток.
                if let time = facts?.time { row("Слайсер обещал", time) }
                if let grams = facts?.grams { row("Пластика", "\(Int(grams)) г") }
                row("Сопло", "\(Int(live.nozzle))°")
                row("Стол", "\(Int(live.bed))°")
                if !live.online {
                    row("Связь", "потерялась", bad: true)
                } else if !live.fresh(at: now) {
                    // Не молчим и не притворяемся: показанные числа — старые.
                    row("Принтер молчит", "числа могли устареть", bad: true)
                }
            }
            .padding(14)
            .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(Palette.card))

            if !live.printing && live.percent >= 100 {
                Text("Готово! Дай столу остыть, потом снимай.")
                    .font(.rounded(16)).foregroundStyle(Palette.green)
                    .multilineTextAlignment(.center)
            }
        }
    }

    /// Слова принтера — детскими словами. Незнакомое состояние показываем как
    /// есть: врать про то, чего мы не поняли, хуже, чем показать чужое слово.
    private var said: String {
        switch live.state {
        case "PREPARE": return "греется"
        case "RUNNING": return "печатает"
        case "PAUSE": return "на паузе"
        case "FINISH": return "готово"
        case "FAILED": return "не получилось"
        case "IDLE": return "ждёт"
        default: return live.state
        }
    }

    private func row(_ left: String, _ right: String, bad: Bool = false) -> some View {
        HStack {
            Text(left).font(.rounded(14.5, .medium)).foregroundStyle(Palette.muted)
            Spacer()
            Text(right).font(.rounded(14.5)).monospacedDigit()
                .foregroundStyle(bad ? Color.red : Palette.text)
        }
    }

    private var configure: some View {
        Button {
            UIImpactFeedbackGenerator(style: .soft).impactOccurred()
            setup = true
        } label: {
            Label("Настроить принтер", systemImage: "printer")
        }
        .buttonStyle(PrimaryButton(big: true))
    }

    private var again: some View {
        Button {
            stage = .ready
        } label: {
            Label("Попробовать снова", systemImage: "arrow.clockwise")
        }
        .buttonStyle(QuietButton())
    }

    // MARK: - Работа

    private func check() async {
        // Смотреть на чужую печать можно и без сервера: статус приходит от
        // принтера напрямую, а `capabilities` нужны только чтобы нарезать.
        guard stl != nil else {
            stage = .watching
            return
        }
        do {
            caps = try await MakeApi.capabilities()
            stage = .ready
        } catch {
            // Без ответа сервера печатать всё равно нечем, но сказать об этом
            // надо его словами: «нужно войти» лечится, «сервер молчит» — нет.
            stage = .trouble(error.localizedDescription)
        }
    }

    /**
     Весь путь одним нажатием.

     Порядок обязателен: сначала нарезка, потом заливка, и только потом
     команда. Файл, доехавший на карту, уже никуда не денется — если команда
     не пройдёт, его можно выбрать с экрана принтера руками, и тупика нет.
     */
    private func go() async {
        // Не настроен — это не беда, а недостающий шаг, и делается он тут же.
        // Экран, который объясняет нехватку и не даёт её восполнить, — тупик.
        guard PrinterStore.configured else {
            setup = true
            return
        }
        guard let caps, let sliceUrl = caps.sliceUrl, caps.canSlice(printerId) else {
            stage = .trouble("Нарезка сейчас недоступна. Модель можно сохранить и напечатать через приложение принтера.")
            return
        }

        guard let stl else { return }

        do {
            /*
             Нарезанное переиспользуем.

             Нарезка зависит только от сетки и правок, а обрыв связи с принтером
             не меняет ни того, ни другого. Резать заново на каждую попытку —
             это минута ожидания и запуск слайсера в облаке на ровном месте, а
             ребёнок к этому моменту уже отсчитал одну такую минуту.

             Ползунок размера сбрасывает `facts` там, где меняется: правка
             высоты — это другая нарезка, и её надо делать заново.
             */
            let sliced: MakeApi.Sliced
            if let ready = facts {
                sliced = ready
            } else {
                stage = .slicing
                sliced = try await MakeApi.slice(stl: stl, printerId: printerId, sliceUrl: sliceUrl)
                facts = sliced
            }

            stage = .sending(0)
            let name = "\(Translit.slug(title)).\(printerId).gcode.3mf"
            try await PrinterLink.shared.send(sliced.gcode3mf, named: name) { done in
                // Отчёт приходит с фонового потока заливки.
                Task { @MainActor in
                    // Только вперёд: последний кусок и подтверждение могут
                    // прийти вперемешку, а полоса, прыгнувшая назад, читается
                    // как сбой.
                    if case .sending(let shown) = stage, done > shown {
                        stage = .sending(done)
                    }
                }
            }

            stage = .watching
        } catch {
            stage = .trouble(error.localizedDescription)
        }
    }
}
