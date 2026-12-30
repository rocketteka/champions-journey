import SwiftUI

/**
 Отчёт по одному ребёнку: сколько прошёл, сколько сидел, где встал.

 Робототехника продаётся родителю, а проходится ребёнком, и между ними ровно
 один канал связи — слова «мы там робота делали». Родитель, который не видит,
 что происходит, через месяц перестаёт платить, даже если ребёнок занимается.
 Поэтому здесь не витрина достижений, а отчёт.

 Правило экрана: ни одного числа, которого мы не измерили. Время считается по
 открытому приложению с порогом простоя (`StudyTime`), а не по длине ролика, и
 если ребёнок не занимался — здесь так и написано. Приукрашенный отчёт хуже
 отсутствующего: его разоблачают один раз и навсегда.
 */
struct ChildStatsView: View {
    let child: Child
    let progress: Progress
    let stats: StudyStats

    /// Сколько деталей в каталоге печати. Ноль — карточку печати не показываем.
    var printable: Int = 0

    private var help: [HelpItem] {
        Homework.items(progress: progress, stats: stats, printable: printable)
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 16) {
                header
                tiles
                chart
                helpCards
                lessons
            }
            .padding(16)
        }
        .background(Palette.bg)
        .navigationTitle(child.name)
        .navigationBarTitleDisplayMode(.inline)
    }

    private var header: some View {
        HStack(spacing: 14) {
            ChampionView(
                champion: Champions.named(child.champion),
                stage: Champions.stage(done: progress.doneCount),
                size: 68)
            VStack(alignment: .leading, spacing: 4) {
                Text(child.name).font(.rounded(22))
                Text("\(Champions.stageName(Champions.stage(done: progress.doneCount))) · \(progress.doneCount) из \(Curriculum.lessons.count)")
                    .font(.rounded(13, .regular))
                    .foregroundStyle(Palette.muted)
                ProgressView(value: Double(progress.doneCount), total: Double(Curriculum.lessons.count))
                    .tint(Palette.green)
            }
            Spacer(minLength: 0)
        }
        .padding(16)
        .background(RoundedRectangle(cornerRadius: 22, style: .continuous).fill(Palette.card))
    }

    /// Четыре числа, ради которых экран и открывают. Время стоит вторым, а не
    /// последним: именно оно отвечает на вопрос «он вообще занимается или нет».
    private var tiles: some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: 2), spacing: 10) {
            tile("\(progress.doneCount)", "уроков пройдено", Palette.green)
            tile(Homework.duration(stats.total), "всего за курс", Palette.text)
            tile("\(progress.totalStars)", "звёзд из \(Curriculum.lessons.count * 3)", .orange)
            tile(
                stats.streak > 0 ? "\(stats.streak)" : "\(stats.activeDays)",
                stats.streak > 0
                    ? "\(Events.plural(stats.streak, "день", "дня", "дней")) подряд"
                    : "\(Events.plural(stats.activeDays, "день", "дня", "дней")) занятий",
                Palette.text)
        }
    }

    private func tile(_ value: String, _ caption: String, _ color: Color) -> some View {
        VStack(spacing: 3) {
            Text(value)
                .font(.rounded(value.count > 6 ? 20 : 26))
                .foregroundStyle(color)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
            Text(caption)
                .font(.rounded(12, .regular))
                .foregroundStyle(Palette.muted)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 14)
        .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Palette.card))
    }

    private var chart: some View {
        let days = stats.lastDays(14)
        let peak = max(60, days.map(\.seconds).max() ?? 0)
        let week = days.suffix(7).reduce(0) { $0 + $1.seconds }

        return VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("Две недели занятий").font(.rounded(17))
                Spacer()
                Text(week > 0 ? "за неделю \(Homework.duration(week))" : "за неделю ничего")
                    .font(.rounded(13, .regular))
                    .foregroundStyle(Palette.muted)
            }
            HStack(alignment: .bottom, spacing: 4) {
                ForEach(days, id: \.day) { entry in
                    VStack(spacing: 6) {
                        // Пустой день — не пропуск в графике, а серая засечка:
                        // пустота на месте столбика читается сбоем отрисовки.
                        RoundedRectangle(cornerRadius: 6, style: .continuous)
                            .fill(entry.seconds > 0 ? Palette.green : Palette.line.opacity(0.5))
                            .frame(height: max(4, CGFloat(entry.seconds) / CGFloat(peak) * 84))
                        Text(weekday(entry.day))
                            .font(.rounded(10, .regular))
                            .foregroundStyle(Palette.muted)
                    }
                }
            }
            .frame(height: 104, alignment: .bottom)
        }
        .padding(16)
        .background(RoundedRectangle(cornerRadius: 22, style: .continuous).fill(Palette.card))
    }

    private func weekday(_ date: Date) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "ru_RU")
        f.dateFormat = "EEEEEE"
        return f.string(from: date)
    }

    private var helpCards: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("ЧЕМ ПОМОЧЬ")
                .font(.rounded(12))
                .foregroundStyle(Palette.muted)
            ForEach(help) { item in
                HStack(alignment: .top, spacing: 14) {
                    Text(item.emoji)
                        .font(.system(size: 24))
                        .frame(width: 46, height: 46)
                        .background(RoundedRectangle(cornerRadius: 14, style: .continuous)
                            .fill(item.urgent ? Color.orange.opacity(0.18) : Palette.bg))
                    VStack(alignment: .leading, spacing: 4) {
                        Text(item.title).font(.rounded(16))
                        Text(item.text)
                            .font(.rounded(14, .regular))
                            .foregroundStyle(Palette.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    Spacer(minLength: 0)
                }
                .padding(16)
                .background(RoundedRectangle(cornerRadius: 22, style: .continuous).fill(Palette.card))
                .overlay(
                    RoundedRectangle(cornerRadius: 22, style: .continuous)
                        .stroke(item.urgent ? Color.orange : .clear, lineWidth: 2))
            }
        }
    }

    private var lessons: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("УРОКИ СЕМЕСТРА")
                .font(.rounded(12))
                .foregroundStyle(Palette.muted)

            VStack(spacing: 0) {
                ForEach(Curriculum.lessons) { lesson in
                    let one = progress[lesson.id]
                    let open = progress.unlocked(lesson.n)
                    HStack(spacing: 12) {
                        Text(lesson.emoji).font(.system(size: 20)).frame(width: 28)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(lesson.title).font(.rounded(15, .medium)).lineLimit(1)
                            Text(note(lesson: lesson, one: one, open: open))
                                .font(.rounded(12, .regular))
                                .foregroundStyle(Palette.muted)
                        }
                        Spacer(minLength: 0)
                        // Три точки — три части урока.
                        HStack(spacing: 5) {
                            ForEach(LessonStage.allCases, id: \.self) { stage in
                                Circle()
                                    .fill(one.has(stage) ? Palette.green : Color.clear)
                                    .frame(width: 12, height: 12)
                                    .overlay(Circle().stroke(one.has(stage) ? Palette.green : Palette.line, lineWidth: 2))
                            }
                        }
                        let spent = stats.seconds(lessonId: lesson.id)
                        Text(spent > 0 ? Homework.duration(spent) : "")
                            .font(.rounded(12, .regular))
                            .foregroundStyle(Palette.muted)
                            .frame(width: 62, alignment: .trailing)
                    }
                    .padding(.vertical, 11)
                    .padding(.horizontal, 14)
                    .opacity(open && lesson.ready ? 1 : 0.5)
                    if lesson.n != Curriculum.lessons.count {
                        Divider().overlay(Palette.line)
                    }
                }
            }
            .background(RoundedRectangle(cornerRadius: 22, style: .continuous).fill(Palette.card))

            Text("Три точки — три части урока: ролик, сборка, программа. Время считается, только пока приложение открыто и ребёнок в нём что-то делает.")
                .font(.rounded(12, .regular))
                .foregroundStyle(Palette.muted)
                .padding(.horizontal, 4)
        }
    }

    private func note(lesson: Lesson, one: LessonProgress, open: Bool) -> String {
        if one.done { return "пройден" }
        if !open { return "ещё закрыт" }
        if !lesson.ready { return "готовим урок" }
        if one.stars > 0 { return "\(one.stars) из 3" }
        return "не начинали"
    }
}
