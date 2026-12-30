import SwiftUI

/**
 Урок. Единственное место, где на iOS остаётся веб — и остаётся заслуженно:
 внутри трёхмерная сборка LDraw и блочный редактор Blockly, а это тысячи строк,
 которые переписывать на SwiftUI незачем и вредно. Карта и профили нативные,
 урок общий.

 Прогресс отсюда уходит в нативную часть через `robolabProgress`: звёзды рисует
 карта, и хранить их за стеклом WKWebView было бы странно.

 Здесь же тикает секундомер занятий. Считать время внутри веба было бы удобнее
 (там видно, какая часть урока открыта), но неправильно: свёрнутое приложение и
 погашенный экран веб-странице не видны, и планшет, забытый на столе, приносил
 бы часы «учёбы». `ScenePhase` видит это точно, поэтому счёт живёт снаружи, а
 часть урока берётся из прогресса — он всё равно обновляется через мост.
 */
struct LessonView: View {
    let lesson: Lesson
    @Environment(\.dismiss) private var dismiss
    @Environment(Session.self) private var session
    @Environment(\.scenePhase) private var phase

    @State private var clock: StudyClock?

    private var stageNow: LessonStage {
        Homework.stageNow(session.progress, lessonId: lesson.id)
    }

    var body: some View {
        ZStack(alignment: .topLeading) {
            WebHost(page: "lesson.html?lesson=\(lesson.id)", onExit: { dismiss() })
                .accessibilityIdentifier("lesson.player")
                .ignoresSafeArea()

            Button {
                dismiss()
            } label: {
                Image(systemName: "xmark")
                    .font(.system(size: 15, weight: .bold))
                    .foregroundStyle(Palette.text)
                    .frame(width: 44, height: 44)
                    .background(Circle().fill(.regularMaterial))
            }
            .padding(.leading, 14)
            .accessibilityLabel("Закрыть урок")
        }
        // Касания только подсматриваем: `simultaneousGesture` не отбирает их у
        // веб-страницы, а секундомеру нужен сам факт, что ребёнок здесь.
        .simultaneousGesture(DragGesture(minimumDistance: 0).onChanged { _ in clock?.touch() })
        .task {
            guard clock == nil, let uid = session.user?.uid, let childId = session.activeChildId else { return }
            clock = StudyClock(uid: uid, childId: childId, lessonId: lesson.id, stage: stageNow)
        }
        // Ребёнок перешёл к следующей части — время должно уйти в неё, а не
        // копиться на той, которую он уже закрыл.
        .onChange(of: session.progress) { _, _ in clock?.move(to: stageNow) }
        .onChange(of: phase) { _, value in
            if value == .active { clock?.resume() } else { clock?.pause() }
        }
        .onDisappear { clock?.flush() }
        .requiresAccess()
    }
}
