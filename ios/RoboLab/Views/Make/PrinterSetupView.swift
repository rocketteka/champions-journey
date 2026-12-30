import SwiftUI

/**
 Настройка принтера — три поля, которые взрослый переписывает с его экрана.

 Экран взрослого, а не ребёнка, и правила здесь другие: тут читают словами, а
 не угадывают по иконкам. Ровно та же развилка, что между картой пути и
 `account.html` в вебе — про сеть и коды доступа картинками не расскажешь.

 Почему он вообще понадобился нативным. Раньше эти три поля жили только в
 веб-студии и попадали в `PrinterStore` через мост. Пока печатал только веб,
 этого хватало. Мастерская стала нативной — и печать упёрлась в экран, который
 честно говорил «принтер не настроен» и не давал ничего сделать. Кнопка,
 объясняющая беду без способа её починить, — это тупик, а не подсказка.

 Код доступа уходит в Keychain (`PrinterStore`), адрес и серийник — обычные
 настройки. Наружу код не показывается никогда, но и не прячется от того, кто
 его вводит: он написан на экране принтера в полуметре отсюда, и звёздочки в
 поле мешали бы проверить опечатку, а не защищали бы от чего-то.
 */
struct PrinterSetupView: View {
    /// Позвать, когда связь удалась: экран печати обновит своё состояние.
    var onConnected: () -> Void = {}
    let close: () -> Void

    private enum Check: Equatable {
        case idle
        case trying
        case good
        case bad(String)
    }

    @State private var ip = ""
    @State private var serial = ""
    @State private var code = ""
    @State private var check: Check = .idle

    private var filled: Bool {
        !ip.trimmed.isEmpty && !serial.trimmed.isEmpty && !code.trimmed.isEmpty
    }

    var body: some View {
        VStack(spacing: 0) {
            MakeBar(title: "Принтер", subtitle: "Настройка для взрослого", close: close)

            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    howto
                    fields
                    result
                    connect
                }
                .padding(20)
            }
        }
        .onAppear {
            ip = PrinterStore.ip
            serial = PrinterStore.serial
            // Код не подставляем: из Keychain он читается, но показать чужой
            // сохранённый код на экране — лишнее. Пустое поле значит «оставить
            // как было», об этом сказано подписью.
        }
    }

    // MARK: - Откуда брать числа

    private var howto: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Где это взять")
                .font(.rounded(17))
            Text("""
            На принтере: Настройки → Сеть → включить **LAN Only Mode**. \
            Код доступа появляется только после включения этого режима — \
            до него его на экране просто нет.

            Код — восемь символов, бывает и с буквами. Это не тот шестизначный \
            PINCODE из раздела Account: тот меняется каждые три минуты и нужен \
            для облака.
            """)
            .font(.rounded(14, .medium))
            .foregroundStyle(Palette.muted)
            .fixedSize(horizontal: false, vertical: true)

            // Самая частая ошибка — вписать адрес роутера. Свой адрес рядом
            // позволяет увидеть это глазами, не разбираясь в подсетях.
            let mine = PrinterLink.localAddress()
            if !mine.isEmpty {
                Text("Адрес этого планшета: \(mine)")
                    .font(.rounded(13, .medium))
                    .foregroundStyle(Palette.muted)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(Palette.card))
    }

    // MARK: - Поля

    private var fields: some View {
        VStack(spacing: 12) {
            field("Адрес принтера", "192.168.1.50", $ip, keyboard: .numbersAndPunctuation)
            field("Серийный номер", "01P00A000000000", $serial)
            // Клавиатура обычная, а не цифровая: код бывает с буквами —
            // например `03c...`. На цифровой его набрать нельзя вовсе, и
            // выглядит это как «поле не работает».
            field("Код доступа", PrinterStore.configured ? "оставить прежний" : "восемь символов",
                  $code, keyboard: .asciiCapable)
        }
    }

    private func field(
        _ title: String,
        _ hint: String,
        _ text: Binding<String>,
        keyboard: UIKeyboardType = .default
    ) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title).font(.rounded(14, .semibold)).foregroundStyle(Palette.muted)
            TextField(hint, text: text)
                .font(.rounded(17, .medium))
                .monospaced()
                .keyboardType(keyboard)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .padding(.horizontal, 14)
                .frame(height: 56)
                .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(Palette.card))
                .overlay(
                    RoundedRectangle(cornerRadius: 16, style: .continuous)
                        .stroke(Palette.line, lineWidth: 1)
                )
        }
    }

    // MARK: - Итог проверки

    @ViewBuilder
    private var result: some View {
        switch check {
        case .idle:
            EmptyView()
        case .trying:
            HStack(spacing: 10) {
                ProgressView().tint(Palette.green)
                Text("Стучусь к принтеру").font(.rounded(15, .medium))
                    .foregroundStyle(Palette.muted)
            }
        case .good:
            Label("Принтер ответил. Можно печатать.", systemImage: "checkmark.circle.fill")
                .font(.rounded(15, .medium))
                .foregroundStyle(Palette.green)
                .fixedSize(horizontal: false, vertical: true)
        case .bad(let why):
            MakeTrouble(text: why)
        }
    }

    private var connect: some View {
        Button {
            UIImpactFeedbackGenerator(style: .soft).impactOccurred()
            Task { await save() }
        } label: {
            Text(check == .good ? "Готово" : "Проверить связь")
        }
        .buttonStyle(PrimaryButton(big: true))
        .disabled(!filled && !(check == .good))
    }

    // MARK: - Работа

    /**
     Сохранить и сразу проверить.

     Именно в этом порядке и без отдельной кнопки «сохранить»: настройки, про
     которые неизвестно, работают ли они, — это худший из возможных исходов.
     Взрослый уходит с экрана, считая, что настроил, а ребёнок упирается в
     ошибку через неделю, когда вспомнить уже нечего.
     */
    private func save() async {
        if check == .good { close(); return }

        PrinterStore.ip = ip.trimmed
        PrinterStore.serial = serial.trimmed
        // Пустое поле означает «не менять»: экран не знает прежний код и не
        // должен затирать его при правке одного лишь адреса.
        if !code.trimmed.isEmpty { PrinterStore.accessCode = code.trimmed }

        guard PrinterStore.configured else {
            check = .bad("Кода доступа ещё нет. Он появляется на экране принтера после включения LAN Only Mode.")
            return
        }

        check = .trying
        // Реквизиты сменились — прежнее соединение больше не про этот принтер.
        PrinterLink.shared.stop()
        do {
            try await PrinterLink.shared.watch()
            check = .good
            onConnected()
        } catch {
            check = .bad(error.localizedDescription)
        }
    }
}

private extension String {
    var trimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
}
