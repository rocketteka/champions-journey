import SwiftUI

/**
 Карта пути — первый экран ребёнка.

 Одна задача: ребёнок открывает приложение и без единого слова понимает, куда
 нажать. Отсюда всё остальное.

 Путь идёт снизу вверх, и двенадцатый урок виден с первого дня: это проданный
 родителю объём и одновременно вершина, ради которой стоит лезть. Путь без
 видимой вершины — не путь, а лента.

 Открывается экран не сверху и не снизу, а на текущем уроке: на телефоне
 двенадцать уроков в экран не помещаются, и заставлять семилетнего искать
 своё место прокруткой — это ровно тот момент, когда он закрывает приложение.
 */
struct MapView: View {
    @Environment(Session.self) private var session
    @State private var openLesson: Lesson?
    @State private var showParent = false
    @State private var showMake = false
    @State private var pulse = false
    @AppStorage("robolab.course") private var courseId = "dinosaur-world"

    private var course: Semester { Curriculum.semesters.first { $0.id == courseId } ?? Curriculum.dinosaurWorld }

    private var lessons: [Lesson] { course.lessons.reversed() }
    /// Куда ведёт нижняя кнопка. Нет готового урока — нет и кнопки.
    private var playable: Lesson? {
        session.progress.playableLessonN(in: course).flatMap { n in course.lessons.first { $0.n == n } }
    }
    /// Где ребёнок стоит на карте. Может быть и неготовым уроком.
    private var here: Lesson? { course.lessons.first { $0.n == session.progress.currentLessonN(in: course) } }

    var body: some View {
        NavigationStack {
            ZStack(alignment: .bottom) {
                Palette.bg.ignoresSafeArea()

                ScrollViewReader { scroll in
                    ScrollView {
                        VStack(spacing: 0) {
                            summit
                            ForEach(Array(lessons.enumerated()), id: \.element.id) { index, lesson in
                                LessonNode(
                                    lesson: lesson,
                                    stars: session.progress.stars(lesson.id),
                                    unlocked: session.progress.unlocked(lesson.n, in: course),
                                    isCurrent: lesson.n == session.progress.currentLessonN(in: course),
                                    playable: lesson.ready && session.progress.unlocked(lesson.n, in: course),
                                    side: lesson.n.isMultiple(of: 2) ? .trailing : .leading,
                                    connectsDown: index < lessons.count - 1,
                                    champion: session.champion,
                                    stage: session.stage,
                                    pulse: pulse
                                ) { open(lesson) }
                                .id(lesson.n)
                            }
                        }
                        // Под нижнюю кнопку, иначе она накрывает первый урок
                        // вместе с его звёздами — а это последнее, что ребёнок
                        // хочет от неё потерять.
                        .padding(.bottom, 190)
                        .padding(.top, 8)
                    }
                    .onAppear {
                        if let here { scroll.scrollTo(here.n, anchor: .center) }
                    }
                }

                continueBar
            }
            .safeAreaInset(edge: .top, spacing: 0) {
                VStack(spacing: 0) {
                    HeroBar(showParent: $showParent)
                    coursePicker
                    MakeRow { showMake = true }
                    // Печать идёт часами, и всё это время ребёнок может быть
                    // где угодно. На карте он бывает чаще всего — значит и
                    // дорога назад к статусу должна быть отсюда.
                    PrinterPill(inset: 16)
                }
                .background(.bar)
            }
            .navigationBarHidden(true)
        }
        .fullScreenCover(item: $openLesson) { LessonView(lesson: $0) }
        .fullScreenCover(isPresented: $showMake) { MakeView() }
        .sheet(isPresented: $showParent) { ParentGateView() }
        .onAppear {
            withAnimation(.easeInOut(duration: 1.6).repeatForever(autoreverses: true)) {
                pulse = true
            }
        }
    }

    private var coursePicker: some View {
        HStack(spacing: 8) {
            ForEach(Curriculum.semesters, id: \.id) { item in
                Button {
                    courseId = item.id
                } label: {
                    Text(item.title)
                        .font(.rounded(14, .semibold))
                        .frame(maxWidth: .infinity, minHeight: 56)
                        .foregroundStyle(Palette.text)
                        .background(RoundedRectangle(cornerRadius: 16).fill(Palette.card))
                        .overlay(RoundedRectangle(cornerRadius: 16).stroke(
                            courseId == item.id ? Palette.text : Palette.line,
                            lineWidth: courseId == item.id ? 2 : 1))
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(courseId == item.id ? .isSelected : [])
            }
        }
        .padding(.horizontal, 16).padding(.bottom, 10)
    }

    private func open(_ lesson: Lesson) {
        // Неготовый урок не открываем: там пусто. Молчать тоже нельзя —
        // нажатие без ответа ребёнок читает как «сломалось».
        guard lesson.ready, session.progress.unlocked(lesson.n, in: course) else {
            UINotificationFeedbackGenerator().notificationOccurred(.warning)
            return
        }
        UIImpactFeedbackGenerator(style: .soft).impactOccurred()
        openLesson = lesson
    }

    /// Вершина семестра. Не декорация: она объясняет, куда ведёт лестница.
    private var summit: some View {
        VStack(spacing: 6) {
            Image(systemName: "flag.checkered")
                .font(.system(size: 26, weight: .bold))
                .foregroundStyle(Palette.muted.opacity(0.55))
            Text(course.title)
                .font(.rounded(14, .semibold))
                .foregroundStyle(Palette.muted)
        }
        .padding(.bottom, 14)
    }

    private var continueBar: some View {
        Group {
            if let playable {
                Button { open(playable) } label: {
                    HStack(spacing: 10) {
                        Image(systemName: "play.fill")
                        Text(session.progress.stars(playable.id) > 0 ? "Продолжить" : "Начать")
                        Text(playable.emoji)
                    }
                }
                .buttonStyle(PrimaryButton(big: true))
            } else {
                // Всё готовое пройдено. Это победа, а не тупик, и говорить об
                // этом надо так же — иначе ребёнок решит, что он что-то сломал.
                VStack(spacing: 4) {
                    Text("Ты прошёл всё, что готово!")
                        .font(.rounded(17))
                    Text("Новые уроки уже в пути")
                        .font(.rounded(14, .regular))
                        .foregroundStyle(Palette.muted)
                }
                .frame(maxWidth: .infinity)
                .frame(height: 64)
                .background(RoundedRectangle(cornerRadius: 20, style: .continuous)
                    .fill(Palette.card))
            }
        }
        .padding(.horizontal, 16)
        .padding(.bottom, 10)
        .background(
            // Кнопка обязана читаться поверх карты, но не отрезать её.
            LinearGradient(colors: [Palette.bg.opacity(0), Palette.bg, Palette.bg],
                           startPoint: .top, endPoint: .bottom)
                .frame(height: 170)
                .allowsHitTesting(false)
                .ignoresSafeArea(edges: .bottom)
        )
    }
}

/// Шапка: кто я и сколько прошёл. Видна всегда, потому что карта прокручивается.
/**
 Вход в мастерскую. Стоит под героем, а не в самом подъёме: это не урок, и
 внутрь лестницы уроков он не встраивается.

 Нарочно не зелёный. Зелёный на детском экране значит «жми сюда» и занят
 кнопкой «продолжить» внизу; сделай зелёными обе — и ребёнок перестанет
 понимать, где путь по программе, а где шаг в сторону.
 */
private struct MakeRow: View {
    let open: () -> Void

    var body: some View {
        Button {
            UIImpactFeedbackGenerator(style: .soft).impactOccurred()
            open()
        } label: {
            HStack(spacing: 12) {
                Image(systemName: "cube.transparent.fill")
                    .font(.system(size: 20, weight: .semibold))
                    .foregroundStyle(Palette.green)
                    .frame(width: 40, height: 40)
                    .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Palette.greenSoft))

                VStack(alignment: .leading, spacing: 1) {
                    Text("Мастерская")
                        .font(.rounded(16))
                        .foregroundStyle(Palette.text)
                    Text("Придумай свою модель и напечатай её")
                        .font(.rounded(12, .medium))
                        .foregroundStyle(Palette.muted)
                        .lineLimit(1)
                }

                Spacer(minLength: 4)

                Image(systemName: "chevron.right")
                    .font(.system(size: 14, weight: .bold))
                    .foregroundStyle(Palette.muted)
            }
            .padding(.horizontal, 16)
            .padding(.bottom, 10)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Мастерская: придумать свою модель и напечатать её")
    }
}

private struct HeroBar: View {
    @Environment(Session.self) private var session
    @Binding var showParent: Bool

    private var done: Int { session.progress.doneCount }

    var body: some View {
        HStack(spacing: 12) {
            ChampionView(champion: session.champion, stage: session.stage, size: 46)
                .padding(6)
                .background(Circle().fill(Palette.greenSoft))

            VStack(alignment: .leading, spacing: 3) {
                Text(session.activeChild?.name ?? session.champion.name)
                    .font(.rounded(17))
                    .foregroundStyle(Palette.text)
                Text("\(Champions.stageName(session.stage)) · ступень \(session.stage) из 5")
                    .font(.rounded(12, .semibold))
                    .foregroundStyle(Palette.green)

                ProgressView(value: Double(done), total: Double(Curriculum.allLessons.count))
                    .tint(Palette.green)
                    .frame(height: 4)
                    .frame(maxWidth: 160)
            }

            Spacer(minLength: 4)

            HStack(spacing: 4) {
                Image(systemName: "star.fill").font(.system(size: 13, weight: .bold))
                Text("\(session.progress.totalStars)").font(.rounded(16))
            }
            .foregroundStyle(Palette.star)

            // Родительский раздел. Намеренно неприметен: это не то, куда
            // ребёнку нужно, и не то, куда он должен попасть случайно.
            Button {
                showParent = true
            } label: {
                Image(systemName: "person.crop.circle")
                    .font(.system(size: 22, weight: .medium))
                    .foregroundStyle(Palette.muted)
                    .frame(width: 44, height: 44)
            }
            .accessibilityLabel("Для родителей")
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
        .background(.bar)
    }
}
