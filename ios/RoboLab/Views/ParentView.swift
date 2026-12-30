import SwiftUI

/**
 Родительский раздел: кто учится, сколько мест оплачено, чем закрыт вход.

 Главное здесь — переключение между детьми, и поэтому оно первым списком, а не
 спрятано за шестерёнкой. До этого сменить ребёнка было негде вовсе: профиль
 выбирался один раз и молча, и родитель второго ребёнка упирался в чужие звёзды.

 Список системный, а не свой: это экран для взрослого, и взрослому привычнее
 то, что выглядит как настройки, а не как игра.
 */
struct ParentView: View {
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss

    /// Одно перечисление на оба листа вместо двух `.sheet` подряд: два
    /// модификатора на одном представлении конфликтуют, и открывается
    /// в лучшем случае последний. Здесь же лист ровно один.
    private enum Sheet: Identifiable {
        case addChild, setPin, notifications
        var id: Self { self }
    }

    @State private var sheet: Sheet?
    @State private var pinOn = PinLock.isSet
    @State private var confirmSignOut = false
    /// Отчёт грузится только здесь: на карте ребёнка он не нужен, а держать
    /// подписки на статистику всех детей ради экрана, который открывают раз
    /// в неделю, значит платить за них каждым запуском приложения.
    @State private var report: FamilyReport?
    @State private var notifyOn = false
    /// Бип-помощник: переключатель повторяет то, что лежит в базе, а не
    /// то, что нажали, — запись может не пройти, и врать нельзя.
    @State private var assistOn = false
    @State private var assistBusy = false
    @State private var assistToday: Int?

    var body: some View {
        List {
            Section("Кто учится") {
                ForEach(session.children) { child in
                    Button {
                        UIImpactFeedbackGenerator(style: .soft).impactOccurred()
                        session.pick(child)
                    } label: {
                        HStack(spacing: 12) {
                            ChampionView(champion: Champions.named(child.champion), stage: 1, size: 34)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(child.name).font(.rounded(17, .semibold))
                                    .foregroundStyle(Palette.text)
                                if child.id == session.activeChildId {
                                    Text("сейчас на планшете")
                                        .font(.rounded(12, .regular))
                                        .foregroundStyle(Palette.green)
                                }
                            }
                            Spacer()
                            if child.id == session.activeChildId {
                                Image(systemName: "checkmark.circle.fill")
                                    .foregroundStyle(Palette.green)
                            }
                        }
                        .padding(.vertical, 4)
                    }
                }

                if let parent = session.parent {
                    if parent.seatsLeft > 0 {
                        Button {
                            sheet = .addChild
                        } label: {
                            Label("Добавить ребёнка", systemImage: "plus.circle.fill")
                                .foregroundStyle(Palette.green)
                        }
                    } else {
                        Text("Все оплаченные места заняты. Чтобы добавить ещё одного ребёнка, нужно оплатить место.")
                            .font(.footnote)
                            .foregroundStyle(Palette.muted)
                    }
                }
            }

            if let report {
                Section {
                    ForEach(session.children) { child in
                        NavigationLink {
                            ChildStatsView(
                                child: child,
                                progress: report.progress[child.id] ?? Progress(),
                                stats: report.stats[child.id] ?? StudyStats())
                        } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(child.name).font(.rounded(17, .semibold))
                                Text(summary(child, report))
                                    .font(.rounded(12, .regular))
                                    .foregroundStyle(Palette.muted)
                            }
                        }
                    }
                } header: {
                    Text("Как идут занятия")
                } footer: {
                    Text("Сколько времени ребёнок занимался, где остановился и чем ему сейчас можно помочь.")
                }
            }

            Section {
                Button {
                    Task {
                        notifyOn = await Notifier.ask()
                    }
                } label: {
                    Label(
                        notifyOn ? "Уведомления включены" : "Включить уведомления",
                        systemImage: notifyOn ? "bell.fill" : "bell")
                    .foregroundStyle(notifyOn ? Palette.green : Palette.text)
                }
                .disabled(notifyOn)
            } footer: {
                Text("Сообщим, когда ребёнок пройдёт урок целиком или его герой вырастет. Об отдельных частях урока не пишем: три сообщения за урок — повод выключить уведомления совсем.")
            }

            Section {
                Toggle(isOn: Binding(
                    get: { assistOn },
                    set: { value in
                        assistOn = value
                        assistBusy = true
                        Task {
                            do { try await session.setAssist(value) } catch { assistOn = session.parent?.assist ?? false }
                            assistBusy = false
                        }
                    }
                )) {
                    Label(assistOn ? "Бип включён" : "Бип выключен", systemImage: "face.smiling")
                }
                .disabled(assistBusy)
                if let assistToday {
                    LabeledContent("Сегодня помогал", value: assistToday == 0 ? "ни разу" : "\(assistToday) раз")
                }
            } header: {
                Text("Бип-помощник")
            } footer: {
                Text("Бип отвечает ребёнку на «почему не едет» прямо в уроке, на арене и в школе кода. Вопрос ребёнка и снимок его экрана уходят в языковую модель за пределами Европы; имя ребёнка туда не попадает. Ничему по этим вопросам модель не учится, а через тридцать дней они стираются. Без этого переключателя Бип отвечает только тем, что знает сам.")
            }

            if let parent = session.parent {
                Section("Оплата") {
                    LabeledContent("Мест оплачено", value: "\(parent.childrenCount)")
                    LabeledContent("Занято", value: "\(parent.childrenUsed)")
                }
            }

            Section {
                // Кнопки, а не переключатель. Переключатель здесь обязан был бы
                // врать: он встаёт в «включено» до того, как пин действительно
                // задан, а если человек закроет ввод — молча отскакивает назад.
                // Кнопка честно говорит, что откроется окно, и состояние ниже
                // всегда соответствует тому, что лежит в Keychain.
                if pinOn {
                    Label("Раздел закрыт пин-кодом", systemImage: "lock.fill")
                        .foregroundStyle(Palette.green)
                    Button("Сменить пин-код") { sheet = .setPin }
                    Button("Убрать пин-код", role: .destructive) {
                        PinLock.clear()
                        pinOn = false
                    }
                } else {
                    Button {
                        sheet = .setPin
                    } label: {
                        Label("Поставить пин-код", systemImage: "lock")
                    }
                }
            } header: {
                Text("Родительский раздел")
            } footer: {
                Text("Пин-код нужен, чтобы ребёнок не попал сюда случайно: отсюда меняется профиль и выполняется выход. Забыли пин — поможет только выход из аккаунта.")
            }

            Section {
                if let user = session.user {
                    LabeledContent("Аккаунт", value: user.email ?? "—")
                }
                Button("Выйти из аккаунта", role: .destructive) { confirmSignOut = true }
            }
        }
        .navigationTitle("Для родителей")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .navigationBarLeading) {
                Button { sheet = .notifications } label: {
                    Image(systemName: (report?.unread ?? 0) > 0 ? "bell.badge.fill" : "bell")
                }
                .disabled(report == nil)
            }
            ToolbarItem(placement: .confirmationAction) {
                Button("Готово") { dismiss() }.font(.rounded(17, .semibold))
            }
        }
        .task {
            notifyOn = await Notifier.state() == .authorized
            assistOn = session.parent?.assist ?? false
            assistToday = await session.assistCountToday()
            guard report == nil else { return }
            #if DEBUG
            if ProcessInfo.processInfo.arguments.contains("-demo") {
                report = FamilyReport.demo(childId: session.activeChildId ?? "demo")
                return
            }
            #endif
            guard let uid = session.user?.uid else { return }
            let fresh = FamilyReport(uid: uid)
            fresh.start(children: session.children)
            report = fresh
        }
        .sheet(item: $sheet) { which in
            switch which {
            case .addChild: AddChildView()
            case .setPin: SetPinView()
            case .notifications:
                if let report {
                    NotificationsView(report: report, children: session.children)
                }
            }
        }
        // Лист закрылся — сверяемся с тем, что реально лежит в Keychain:
        // человек мог отменить установку, и переключатель обязан это показать.
        .onChange(of: sheet) { _, value in
            if value == nil { pinOn = PinLock.isSet }
        }
        // База подтвердила (или отменила) переключение — показываем её правду.
        .onChange(of: session.parent?.assist) { _, value in
            if !assistBusy { assistOn = value ?? false }
        }
        .confirmationDialog("Выйти из аккаунта?", isPresented: $confirmSignOut, titleVisibility: .visible) {
            Button("Выйти", role: .destructive) {
                session.signOut()
                dismiss()
            }
        } message: {
            Text("Прогресс детей сохранён в облаке и вернётся после следующего входа.")
        }
    }
}

private func summary(_ child: Child, _ report: FamilyReport) -> String {
    let done = (report.progress[child.id] ?? Progress()).doneCount
    let seconds = (report.stats[child.id] ?? StudyStats()).total
    let time = seconds > 0 ? Homework.duration(seconds) : "ещё не занимались"
    return "\(done) из \(Curriculum.lessons.count) · \(time)"
}

/// Установка пина: два раза, чтобы опечатка не заперла раздел насовсем.
struct SetPinView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var first: String?

    var body: some View {
        NavigationStack {
            PinPad(
                title: first == nil ? "Новый пин-код" : "Повторите пин-код",
                subtitle: first == nil ? "Четыре цифры" : "Ещё раз, чтобы не ошибиться"
            ) { pin in
                guard let saved = first else {
                    first = pin
                    return true
                }
                guard saved == pin else {
                    first = nil
                    return false
                }
                PinLock.set(pin)
                UINotificationFeedbackGenerator().notificationOccurred(.success)
                dismiss()
                return true
            }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Отмена") { dismiss() }
                }
            }
        }
    }
}

/// Заведение ребёнка. Имя пишет родитель, и оно единственное обязательное.
struct AddChildView: View {
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss

    @State private var name = ""
    @State private var year = ""
    @State private var busy = false
    @State private var trouble: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Имя", text: $name)
                        .font(.rounded(17, .regular))
                    TextField("Год рождения — необязательно", text: $year)
                        .keyboardType(.numberPad)
                        .font(.rounded(17, .regular))
                } footer: {
                    Text("Имя увидит только ребёнок — на карте пути рядом со своим героем.")
                }

                if let trouble {
                    Section { Text(trouble).foregroundStyle(.red).font(.footnote) }
                }
            }
            .navigationTitle("Новый ученик")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Отмена") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Готово") { Task { await save() } }
                        .font(.rounded(17, .semibold))
                        .disabled(name.trimmingCharacters(in: .whitespaces).isEmpty || busy)
                }
            }
        }
    }

    private func save() async {
        busy = true
        defer { busy = false }
        let parsed = Int(year)
        let birthYear = (parsed.map { $0 > 1990 && $0 < 2030 } ?? false) ? parsed : nil
        do {
            try await session.createChild(name: name, birthYear: birthYear)
            dismiss()
        } catch {
            trouble = error.localizedDescription
        }
    }
}
