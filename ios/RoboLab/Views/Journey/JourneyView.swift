import SwiftUI

struct JourneyView: View {
    @Environment(Session.self) private var session
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.scenePhase) private var phase
    @State private var inWorld = false
    @State private var sceneReady = false
    @State private var selected = 3
    @State private var focusRequest = 0
    @State private var zoom: CGFloat = 1
    @State private var previewState = "loading"
    @State private var previewRetry = 0
    @State private var openLesson: Lesson?
    @State private var notice: String?

    private let ink = Color(red: 0.12,green: 0.25,blue: 0.25)
    private let green = Color(red: 0.12,green: 0.45,blue: 0.35)
    private var stops: [JourneyStop] { JourneyStop.all }
    private var current: Int { session.progress.currentLessonN(in: Curriculum.dinosaurWorld) }
    private var stop: JourneyStop { stops[selected-1] }
    private var unlocked: Bool {
        guard let lesson = stop.lesson else { return false }
        return lesson.ready && session.progress.unlocked(lesson.n,in: Curriculum.dinosaurWorld)
    }
    private var completed: Set<Int> { Set(stops.filter { $0.lesson.map { session.progress.isDone($0.id) } ?? false }.map(\.id)) }
    private var available: Set<Int> {
        Set(stops.filter { stop in
            stop.lesson.map { $0.ready && session.progress.unlocked($0.n, in: Curriculum.dinosaurWorld) } ?? false
        }.map(\.id))
    }
    private var reduced: Bool { reduceMotion || JourneyDemo.reducedMotion }

    var body: some View {
        ZStack {
            if inWorld { world } else { planets }
        }
        .foregroundStyle(ink)
        .preferredColorScheme(inWorld ? .light : .dark)
        .fullScreenCover(item: $openLesson) { LessonView(lesson: $0) }
        .alert("Новая планета ещё строится",isPresented: Binding(get: { notice != nil },set: { if !$0 { notice = nil } })) {
            Button("К планетам",role: .cancel) { notice = nil }
        } message: {
            Text("\(notice ?? "Это направление") появится позже. А в мире WeDo уже ждут динозавры!")
        }
        .onChange(of: selected) { _, _ in previewState = "loading" }
        .onChange(of: openLesson) { _, lesson in if lesson == nil { previewState = "loading" } }
        .onChange(of: inWorld) { _, value in if !value { sceneReady = false } }
        .onChange(of: session.progress) { _, _ in selected = current; focusRequest += 1 }
    }

    private var planets: some View {
        GeometryReader { proxy in
            let layout = UniverseLayout(size: proxy.size)
            let wide = proxy.size.width > 700 && proxy.size.height > 600
            let compact = layout.landscape && proxy.size.height < 600
            ZStack {
                LinearGradient(colors: [Color(red: 0.08,green: 0.17,blue: 0.23),Color(red: 0.12,green: 0.27,blue: 0.31),Color(red: 0.13,green: 0.23,blue: 0.30)],startPoint: .topLeading,endPoint: .bottomTrailing)
                    .ignoresSafeArea()
                RadialGradient(colors: [Color(red: 0.27,green: 0.48,blue: 0.43).opacity(0.45),.clear],center: .center,startRadius: 5,endRadius: proxy.size.width*0.65)
                    .ignoresSafeArea()
                JourneyUniverse(reducedMotion: reduced,active: phase == .active) { kind in
                    if kind == 0 { selected = current; inWorld = true }
                    else { notice = ["WeDo","SPIKE","3D","Вайбкодинг"][kind] }
                }.accessibilityHidden(true)
                VStack(alignment: .leading,spacing: compact ? 8 : 18) {
                    HStack {
                        HStack(spacing: 8) {
                            Text("CJ").font(.system(size: 22,weight: .black,design: .rounded))
                            Rectangle().fill(.white.opacity(0.25)).frame(width: 1,height: 18)
                            Text("МИР ОТКРЫТИЙ").font(.system(size: 10,weight: .heavy,design: .rounded)).tracking(2)
                        }
                        Spacer()
                        HStack(spacing: 5) {
                            Image(systemName: "sparkle").foregroundStyle(Color(red: 1,green: 0.81,blue: 0.44))
                            Text("\(completed.count)").font(.system(size: 14,weight: .bold,design: .rounded))
                        }.padding(.horizontal,13).frame(height: 36).background(.white.opacity(0.08),in: Capsule())
                    }
                    VStack(alignment: .leading,spacing: 7) {
                        Text("Выбирай свой мир")
                            .font(.system(size: compact ? 24 : wide ? 42 : 29,weight: .heavy,design: .rounded)).tracking(-0.9).lineSpacing(-2)
                        if !compact { Text("Твоё приключение начинается на WeDo.")
                            .font(.system(size: 14,weight: .medium,design: .rounded)).foregroundStyle(.white.opacity(0.63)) }
                    }
                    Spacer()
                }
                .foregroundStyle(Color(red: 0.97,green: 0.97,blue: 0.89))
                .padding(.horizontal,wide ? 36 : 24).padding(.top,14)
                .allowsHitTesting(false)

                ForEach(0..<4) { kind in
                    let point = layout.label(kind)
                    planetLabel(kind,wide: wide)
                        .position(x: point.x,y: point.y)
                }
                if !compact { VStack {
                    Spacer()
                    HStack(spacing: 7) {
                        Circle().fill(Color(red: 0.54,green: 0.79,blue: 0.62)).frame(width: 6,height: 6)
                        Text("Твоя экспедиция ждёт. Нажми на WeDo.")
                            .font(.system(size: 12,weight: .medium,design: .rounded))
                    }.foregroundStyle(.white.opacity(0.62)).padding(.bottom,12)
                }.allowsHitTesting(false) }
            }
        }
    }

    private func planetLabel(_ kind: Int,wide: Bool) -> some View {
        let names = ["WeDo","SPIKE","3D","Вайбкодинг"]
        return Button {
            if kind == 0 {
                selected = current; inWorld = true
                UIImpactFeedbackGenerator(style: .soft).impactOccurred()
            } else { notice = names[kind] }
        } label: {
            if kind == 0 {
                VStack(spacing: 8) {
                    HStack(spacing: 6) {
                        Circle().fill(Color(red: 0.67,green: 0.85,blue: 0.55)).frame(width: 6,height: 6)
                        Text("WeDo · ЭКСПЕДИЦИЯ 01").font(.system(size: 10,weight: .heavy,design: .rounded)).tracking(1.6)
                    }.foregroundStyle(Color(red: 0.73,green: 0.88,blue: 0.72))
                    HStack(spacing: 16) {
                        VStack(alignment: .leading,spacing: 3) {
                            Text("Мир динозавров").font(.system(size: wide ? 28 : 21,weight: .heavy,design: .rounded))
                            Text("3 месяца · 12 уроков").font(.system(size: 12,weight: .medium,design: .rounded)).foregroundStyle(.white.opacity(0.64))
                        }
                        Image(systemName: "arrow.right").font(.system(size: 17,weight: .bold)).frame(width: 44,height: 44)
                            .foregroundStyle(Color(red: 0.16,green: 0.31,blue: 0.27))
                            .background(Color(red: 0.83,green: 0.91,blue: 0.68),in: Circle())
                    }
                }
                .foregroundStyle(Color(red: 1,green: 0.98,blue: 0.89))
                .padding(.horizontal,18).padding(.vertical,14)
                .background(Color(red: 0.13,green: 0.27,blue: 0.30).opacity(0.94),in: RoundedRectangle(cornerRadius: 24))
                .overlay(RoundedRectangle(cornerRadius: 24).stroke(.white.opacity(0.18),lineWidth: 1))
            } else {
                VStack(spacing: 4) {
                    Text(names[kind]).font(.system(size: wide ? 18 : 14,weight: .bold,design: .rounded))
                    Label("Скоро",systemImage: "lock.fill").font(.system(size: 10,weight: .semibold,design: .rounded)).foregroundStyle(.white.opacity(0.48))
                }.foregroundStyle(Color(red: 0.90,green: 0.94,blue: 0.89))
                    .frame(width: 110,height: 58)
            }
        }
        .buttonStyle(JourneyPress())
        .accessibilityIdentifier("planet.\(kind)")
        .accessibilityLabel("\(names[kind]), \(kind == 0 ? "Мир динозавров, 12 уроков" : "Скоро")")
    }

    private var world: some View {
        GeometryReader { proxy in
            let tablet = proxy.size.width >= 900 && proxy.size.width > proxy.size.height
            let compact = proxy.size.height < 600
            ZStack {
                JourneyScene(stops: stops, selected: selected, current: current, completed: completed, available: available,
                             focusRequest: focusRequest, zoom: $zoom, trailingInset: tablet ? 350 : 0,
                             reducedMotion: reduced, active: phase == .active && openLesson == nil) { number in
                    selected = number; UISelectionFeedbackGenerator().selectionChanged()
                } onReady: {
                    withAnimation(reduced ? nil : .easeOut(duration: 0.25)) { sceneReady = true }
                }
                .overlay {
                    if !sceneReady {
                        ZStack {
                            Color(red: 0.52,green: 0.79,blue: 0.78)
                            VStack(spacing: 14) {
                                ProgressView().tint(ink)
                                Text("Приземляемся…").font(.system(size: 16,weight: .bold,design: .rounded))
                            }.foregroundStyle(ink)
                        }.transition(.opacity).allowsHitTesting(false)
                    }
                }
                .background(Color(red: 0.52,green: 0.79,blue: 0.78))
                .ignoresSafeArea()

                VStack(spacing: 0) {
                    worldHeader(compact: proxy.size.width < 600)
                    if tablet {
                        HStack(alignment: .top) {
                            chapterLabel.padding(.top, 8)
                            Spacer()
                            VStack(spacing: 16) {
                                lessonCard(expanded: true)
                                homeButton
                            }.frame(width: 330).padding(.top, 26)
                        }.padding(.horizontal, 28)
                        Spacer(minLength: 16)
                        HStack(alignment: .bottom) {
                            mapLegend
                            Spacer()
                            zoomControls
                        }.padding(.horizontal, 28).padding(.bottom, 18)
                    } else if compact {
                        Spacer()
                        HStack(alignment: .bottom) {
                            VStack(alignment: .leading,spacing: 12) { homeButton; zoomControls }
                            Spacer()
                            lessonCard(expanded: false).frame(width: 360)
                        }.padding(.horizontal, 20).padding(.bottom, 10)
                    } else {
                        HStack { chapterLabel; Spacer() }.padding(.horizontal, 22)
                        Spacer()
                        HStack(alignment: .bottom) {
                            zoomControls
                            Spacer()
                            homeButton
                        }.padding(.horizontal, 22).padding(.bottom, 14)
                        lessonCard(expanded: false).padding(.horizontal, 16).padding(.bottom, 8)
                    }
                }
            }
        }
    }

    private func worldHeader(compact: Bool) -> some View {
        HStack(spacing: 14) {
            Button { inWorld = false } label: {
                Image(systemName: "square.grid.2x2.fill").font(.system(size: 20,weight: .semibold))
                    .frame(width: 56,height: 56).background(.white.opacity(0.96),in: Circle())
                    .overlay(Circle().stroke(ink.opacity(0.08),lineWidth: 1))
            }.buttonStyle(JourneyPress()).accessibilityLabel("К планетам").accessibilityIdentifier("journey.back")
            VStack(alignment: .leading,spacing: 4) {
                Text("Мир динозавров").font(.system(size: compact ? 19 : 25,weight: .heavy,design: .rounded)).tracking(-0.7)
                Text(compact ? "ЭКСПЕДИЦИЯ WeDo" : "ЭКСПЕДИЦИЯ WeDo  ·  3 МЕСЯЦА ОТКРЫТИЙ")
                    .font(.system(size: 9,weight: .heavy,design: .rounded)).tracking(compact ? 0.7 : 1.4).foregroundStyle(ink.opacity(0.64))
            }
            Spacer(minLength: 0)
            VStack(alignment: .trailing,spacing: 7) {
                Label(compact ? "\(completed.count)/12" : "\(completed.count) из 12 открытий",systemImage: "flag.checkered")
                    .font(.system(size: 13,weight: .bold,design: .rounded))
                if !compact { HStack(spacing: 4) {
                    ForEach(1...12,id: \.self) { n in
                        Capsule().fill(completed.contains(n) ? green : ink.opacity(0.12)).frame(width: 9,height: 4)
                    }
                } }
            }.padding(.horizontal,16).padding(.vertical,12)
                .background(.white.opacity(0.90),in: RoundedRectangle(cornerRadius: 20))
        }
        .padding(.horizontal,compact ? 16 : 24).padding(.top,10).padding(.bottom,16)
        .background(LinearGradient(colors: [Color(red: 0.93,green: 0.97,blue: 0.90).opacity(0.98),.clear],startPoint: .top,endPoint: .bottom).ignoresSafeArea(edges: .top))
    }

    private var chapterLabel: some View {
        HStack(spacing: 10) {
            Image(systemName: stop.month == 3 ? "flag.checkered" : "leaf.fill").font(.system(size: 14,weight: .semibold))
            VStack(alignment: .leading,spacing: 3) {
                Text("МЕСЯЦ \(stop.month)").font(.system(size: 9,weight: .heavy,design: .rounded)).tracking(1.5)
                Text(["Тропическая долина", "Древние джунгли", "Территория T. rex"][stop.month-1])
                    .font(.system(size: 13,weight: .bold,design: .rounded))
            }
        }.padding(.horizontal,15).padding(.vertical,11)
            .background(.white.opacity(0.86),in: RoundedRectangle(cornerRadius: 18))
            .allowsHitTesting(false)
    }

    private var mapLegend: some View {
        VStack(alignment: .leading,spacing: 10) {
            HStack(spacing: 16) {
                Label("Открыто",systemImage: "checkmark.circle.fill").foregroundStyle(green)
                Label("Ждёт открытия",systemImage: "lock.fill").foregroundStyle(ink.opacity(0.57))
            }.font(.system(size: 12,weight: .bold,design: .rounded))
            Text("Двигай карту · Приближай двумя пальцами")
                .font(.system(size: 11,weight: .medium,design: .rounded)).foregroundStyle(ink.opacity(0.62))
        }.padding(16).background(.white.opacity(0.88),in: RoundedRectangle(cornerRadius: 20))
            .allowsHitTesting(false)
    }

    private var zoomControls: some View {
        HStack(spacing: 0) {
            Button { zoom = max(0.5, zoom-0.25) } label: {
                Image(systemName: "minus").font(.system(size: 19,weight: .bold)).frame(width: 56,height: 56)
            }.accessibilityLabel("Отдалить карту").accessibilityIdentifier("journey.zoom-out").disabled(zoom <= 0.5)
            Button { zoom = 1 } label: {
                Text("\(Int((zoom*100).rounded()))%")
                    .font(.system(size: 12,weight: .heavy,design: .rounded)).monospacedDigit().frame(width: 56,height: 56)
            }.accessibilityLabel("Обычный масштаб").accessibilityIdentifier("journey.zoom-reset")
            Button { zoom = min(1.6, zoom+0.25) } label: {
                Image(systemName: "plus").font(.system(size: 19,weight: .bold)).frame(width: 56,height: 56)
            }.accessibilityLabel("Приблизить карту").accessibilityIdentifier("journey.zoom-in").disabled(zoom >= 1.6)
        }.buttonStyle(JourneyPress())
            .background(.white.opacity(0.96),in: Capsule())
            .overlay(Capsule().stroke(ink.opacity(0.08),lineWidth: 1))
            .shadow(color: ink.opacity(0.08),radius: 12,y: 5)
    }

    private var homeButton: some View {
        Button { selected = current; zoom = 1; focusRequest += 1 } label: {
            Label("Мой урок · \(current)",systemImage: "location.fill")
                .font(.system(size: 13,weight: .bold,design: .rounded))
                .padding(.horizontal,20).frame(minHeight: 56)
                .background(.white.opacity(0.96),in: Capsule())
                .overlay(Capsule().stroke(ink.opacity(0.08),lineWidth: 1))
                .shadow(color: ink.opacity(0.08),radius: 12,y: 5)
        }.buttonStyle(JourneyPress()).accessibilityIdentifier("journey.home")
    }

    private func robotPreview(height: CGFloat) -> some View {
        LinearGradient(colors: [Color(red: 0.86,green: 0.93,blue: 0.88),Color(red: 0.95,green: 0.96,blue: 0.88)],startPoint: .topLeading,endPoint: .bottomTrailing)
        .frame(height: height)
        .overlay {
            ZStack {
                Circle().stroke(.white.opacity(0.65),lineWidth: 1).frame(width: height*0.88,height: height*0.88)
                Circle().stroke(.white.opacity(0.45),lineWidth: 1).frame(width: height*1.22,height: height*1.22)
                Ellipse().fill(ink.opacity(0.05)).frame(width: height*0.8,height: 16).blur(radius: 6).offset(y: height*0.27)
            }.allowsHitTesting(false)
        }
        .overlay {
            if let model = stop.lesson?.model, openLesson == nil {
                JourneyRobotPreview(model: model, locked: !unlocked) { previewState = $0 }
                    .id("\(model)-\(previewRetry)")
                    .padding(.top,26).padding(.bottom,22)
            }
        }
        .overlay {
            if previewState == "loading" && stop.lesson != nil {
                ProgressView().tint(green).allowsHitTesting(false)
            }
            if previewState == "error" {
                Button { previewState = "loading"; previewRetry += 1 } label: {
                    Label("Показать модель",systemImage: "arrow.clockwise")
                        .font(.system(size: 13,weight: .bold,design: .rounded))
                        .padding(16).background(.white,in: Capsule())
                }.buttonStyle(JourneyPress())
            }
            if stop.lesson == nil {
                Text("?").font(.system(size: height*0.66,weight: .black,design: .rounded))
                    .foregroundStyle(Color(red: 0.58,green: 0.55,blue: 0.64))
                    .shadow(color: Color(red: 0.37,green: 0.34,blue: 0.43),radius: 0,x: 3,y: 4)
                    .rotationEffect(.degrees(-8)).accessibilityLabel("Твой будущий динозавр")
            }
        }
        .overlay {
            VStack {
                HStack {
                    Text(stop.isCreative ? (height < 150 ? "ТВОЯ ИДЕЯ" : "ТВОЯ ИДЕЯ · ТВОИ ПРАВИЛА") : stop.isBoss ? (height < 150 ? "БОСС · T. REX" : "ФИНАЛЬНОЕ ИСПЫТАНИЕ") : unlocked ? "ТВОЙ РОБОТ" : "ЖДЁТ ОТКРЫТИЯ")
                        .font(.system(size: 8,weight: .heavy,design: .rounded)).tracking(1.6)
                        .lineLimit(1).minimumScaleFactor(0.7)
                    Spacer()
                    Image(systemName: stop.isCreative ? "sparkles" : stop.isBoss ? "crown.fill" : unlocked ? "cube.transparent" : "lock.fill").font(.system(size: 13,weight: .semibold))
                }
                Spacer()
                if previewState == "ready" {
                    Label("Поверни пальцем",systemImage: "hand.draw")
                        .font(.system(size: 10,weight: .semibold,design: .rounded))
                        .accessibilityIdentifier("journey.preview-ready")
                } else if stop.isCreative && height > 150 {
                    Text("Какого динозавра ещё не было?")
                        .font(.system(size: 10,weight: .semibold,design: .rounded))
                }
            }.foregroundStyle(ink.opacity(0.58)).padding(14).allowsHitTesting(false)
        }.clipShape(RoundedRectangle(cornerRadius: 22))
    }

    private func lessonCard(expanded: Bool) -> some View {
        let done = stop.lesson.map { session.progress.isDone($0.id) } ?? false
        return VStack(alignment: .leading,spacing: expanded ? 18 : 12) {
            if expanded { robotPreview(height: 235) }
            HStack(spacing: 12) {
                if !expanded { robotPreview(height: 108).frame(width: 134) }
                VStack(alignment: .leading,spacing: 7) {
                    HStack(spacing: 5) {
                        Image(systemName: stop.isBoss ? "crown.fill" : stop.isCreative ? "sparkles" : unlocked ? (done ? "checkmark.circle.fill" : "location.fill") : "lock.fill")
                        Text("УРОК \(String(format: "%02d", selected)) · \(stop.isBoss ? "БОСС" : stop.isCreative ? "ТВОЙ ПРОЕКТ" : selected == current ? "ТВОЙ ХОД" : done ? "ПРОЙДЕНО" : "ВПЕРЕДИ")")
                    }.font(.system(size: 9,weight: .heavy,design: .rounded)).tracking(1)
                        .foregroundStyle(unlocked ? green : ink.opacity(0.52))
                    Text(stop.title).font(.system(size: expanded ? 28 : 22,weight: .heavy,design: .rounded)).tracking(-0.6)
                        .lineLimit(2).minimumScaleFactor(0.8).accessibilityIdentifier("journey.lesson-title")
                    if let count = stop.buildStepCount {
                        Text("WeDo 2.0  ·  Шагов сборки: \(count)")
                            .font(.system(size: 11,weight: .semibold,design: .rounded)).foregroundStyle(ink.opacity(0.57))
                    } else if stop.isCreative {
                        Text("WeDo 2.0  ·  Свободное творчество")
                            .font(.system(size: 11,weight: .semibold,design: .rounded)).foregroundStyle(ink.opacity(0.57))
                    }
                }
                Spacer(minLength: 0)
            }
            if expanded {
                Text(stop.discovery).font(.system(size: 14,weight: .medium,design: .rounded))
                    .foregroundStyle(ink.opacity(0.73)).fixedSize(horizontal: false,vertical: true).lineSpacing(3)
                HStack(spacing: 0) {
                    stageLabel(stop.isCreative ? "Придумай" : "Смотри", icon: stop.isCreative ? "lightbulb" : "play.rectangle")
                    Image(systemName: "chevron.right").font(.system(size: 8,weight: .bold)).foregroundStyle(ink.opacity(0.25))
                    stageLabel("Собирай", icon: "square.stack.3d.up")
                    Image(systemName: "chevron.right").font(.system(size: 8,weight: .bold)).foregroundStyle(ink.opacity(0.25))
                    stageLabel("Оживляй", icon: "bolt")
                }.padding(.vertical,12).background(ink.opacity(0.035),in: RoundedRectangle(cornerRadius: 16))
            }
            if unlocked {
                Button { openLesson = stop.lesson } label: {
                    HStack(spacing: 12) {
                        Image(systemName: "play.fill").font(.system(size: 18,weight: .bold))
                        Text(done ? "Собрать ещё раз" : stop.isBoss ? "К испытанию!" : "Продолжить урок").font(.system(size: 16,weight: .bold,design: .rounded))
                        Spacer(minLength: 0)
                        Image(systemName: "arrow.right").font(.system(size: 16,weight: .bold))
                    }
                    .padding(.horizontal,20).frame(maxWidth: .infinity,minHeight: 76)
                    .foregroundStyle(.white).background(green,in: RoundedRectangle(cornerRadius: 20))
                    .shadow(color: Color(red: 0.06,green: 0.30,blue: 0.23),radius: 0,y: 4)
                }.buttonStyle(JourneyPress()).accessibilityIdentifier("journey.continue")
            } else {
                HStack(spacing: 10) {
                    Image(systemName: "lock.fill").font(.system(size: 18,weight: .semibold))
                    Text(stop.isCreative ? (session.progress.isDone("t-rex") ? "Творческое задание готовится." : "Сначала пройди испытание T. rex.") : stop.isBoss ? "Пройди первые 10 уроков. T. rex уже ждёт тебя!" : "Заверши урок \(selected-1), чтобы открыть этого героя.")
                        .font(.system(size: 13,weight: .semibold,design: .rounded))
                }.foregroundStyle(ink.opacity(0.62)).padding(16)
                    .frame(maxWidth: .infinity,minHeight: 76,alignment: .leading)
                    .background(ink.opacity(0.055),in: RoundedRectangle(cornerRadius: 20))
                    .accessibilityIdentifier("journey.locked")
            }
        }
        .padding(16).padding(.bottom,4).frame(maxWidth: expanded ? 330 : 580)
        .background(Color(red: 0.99,green: 0.985,blue: 0.95),in: RoundedRectangle(cornerRadius: 30))
        .overlay(RoundedRectangle(cornerRadius: 30).stroke(.white.opacity(0.95),lineWidth: 2))
        .shadow(color: ink.opacity(0.17),radius: 26,y: 10)
        .frame(maxWidth: .infinity)
    }

    private func stageLabel(_ text: String, icon: String) -> some View {
        VStack(spacing: 6) {
            Image(systemName: icon).font(.system(size: 18,weight: .medium))
            Text(text).font(.system(size: 10,weight: .bold,design: .rounded))
        }.foregroundStyle(ink.opacity(0.66)).frame(maxWidth: .infinity)
    }

}

private struct JourneyPress: ButtonStyle {
    @Environment(\.accessibilityReduceMotion) private var reduced
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(reduced ? nil : .easeOut(duration: 0.15),value: configuration.isPressed)
    }
}
