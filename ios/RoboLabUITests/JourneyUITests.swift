import XCTest

final class MainHomeUITests: XCTestCase {
    func testIslandSchoolHomeworkAndLesson() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launch()
        XCUIDevice.shared.orientation = .landscapeLeft

        func shot(_ name: String) {
            let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
            attachment.name = name
            attachment.lifetime = .keepAlways
            add(attachment)
        }

        func dismissTour() {
            for _ in 0..<10 {
                let next = app.buttons["Дальше"]
                let done = app.buttons["Понятно!"]
                let write = app.buttons["Напишем!"]
                if write.exists && write.isHittable { write.tap() }
                else if next.exists && next.isHittable { next.tap() }
                else if done.exists && done.isHittable { done.tap() }
                else { break }
            }
        }

        let school = app.links["Школа кода"].firstMatch
        XCTAssertTrue(school.waitForExistence(timeout: 45), app.debugDescription)
        dismissTour()
        XCTAssertTrue(app.buttons["Отдалить карту"].exists)
        let landed = NSPredicate(format: "exists == false")
        expectation(for: landed, evaluatedWith: app.staticTexts["Приземляемся…"])
        waitForExpectations(timeout: 30)
        shot("main-ipad-island")

        school.tap()
        XCTAssertTrue(app.buttons["Все занятия"].waitForExistence(timeout: 30))
        dismissTour()
        expectation(for: landed, evaluatedWith: app.staticTexts["Зову динозавра…"])
        waitForExpectations(timeout: 30)
        shot("main-ipad-code-school")
        app.links["Назад на карту"].tap()
        XCTAssertTrue(school.waitForExistence(timeout: 30))

        let homework = app.links.matching(NSPredicate(format: "label BEGINSWITH %@", "Домашка")).firstMatch
        homework.tap()
        XCTAssertTrue(app.staticTexts["Домашка"].waitForExistence(timeout: 30))
        shot("main-ipad-homework")
        app.links["Путь"].tap()
        XCTAssertTrue(school.waitForExistence(timeout: 30))
        dismissTour()

        let lesson = app.buttons.matching(NSPredicate(format: "label CONTAINS %@ OR label CONTAINS %@", "Продолжить урок", "Начать урок")).firstMatch
        XCTAssertTrue(lesson.waitForExistence(timeout: 15))
        lesson.tap()
        XCTAssertTrue(app.buttons["Закрыть урок"].waitForExistence(timeout: 30))
        shot("main-ipad-lesson")
        app.buttons["Закрыть урок"].tap()
        XCTAssertTrue(school.waitForExistence(timeout: 30))
    }
}

final class JourneyUITests: XCTestCase {
    private var app: XCUIApplication!

    override func setUpWithError() throws {
        continueAfterFailure = false
        app = XCUIApplication()
        app.launchArguments = ["-journey-demo"]
        app.launch()
    }

    private func shot(_ name: String) {
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = name; image.lifetime = .keepAlways; add(image)
    }

    private func enterWorld() {
        XCTAssertTrue(app.buttons["planet.0"].waitForExistence(timeout: 15))
        app.buttons["planet.0"].tap()
        XCTAssertTrue(app.buttons["journey.home"].waitForExistence(timeout: 5))
        let rendered = NSPredicate(format: "value CONTAINS %@", "ready:1")
        expectation(for: rendered,evaluatedWith: app.otherElements["journey.scene"])
        waitForExpectations(timeout: 10)
    }

    func testMapZoomAndRobotPreview() throws {
        XCUIDevice.shared.orientation = .landscapeLeft
        defer { XCUIDevice.shared.orientation = .portrait }
        enterWorld()
        let scene = app.otherElements["journey.scene"]
        let preview = app.staticTexts["journey.preview-ready"]
        XCTAssertTrue(preview.waitForExistence(timeout: 40), "The actual bundled robot must render")
        XCTAssertEqual(app.staticTexts["journey.lesson-title"].label, "Плезиозавр")
        shot("ipad-neutral")

        app.buttons["journey.zoom-out"].tap()
        app.buttons["journey.zoom-out"].tap()
        expectation(for: NSPredicate(format: "value CONTAINS %@", "zoom:0.50"), evaluatedWith: scene)
        waitForExpectations(timeout: 5)
        XCTAssertFalse(app.buttons["journey.zoom-out"].isEnabled)
        XCTAssertEqual(app.staticTexts["journey.lesson-title"].label, "Плезиозавр")
        shot("ipad-zoomed-out")

        app.buttons["journey.zoom-in"].tap()
        expectation(for: NSPredicate(format: "value CONTAINS %@", "zoom:0.75"), evaluatedWith: scene)
        waitForExpectations(timeout: 5)
        app.buttons["journey.zoom-reset"].tap()
        expectation(for: NSPredicate(format: "value CONTAINS %@", "zoom:1.00"), evaluatedWith: scene)
        waitForExpectations(timeout: 5)

        // A pinch changes the camera without choosing or starting a lesson.
        // Use the window's landscape coordinates. SCNView's AX frame remains
        // in the screen's fixed portrait coordinates on the iPad simulator.
        app.pinch(withScale: 2, velocity: 1)
        expectation(for: NSPredicate(format: "value CONTAINS %@", "zoom:1.60"), evaluatedWith: scene)
        waitForExpectations(timeout: 5)
        XCTAssertEqual(app.staticTexts["journey.lesson-title"].label, "Плезиозавр")
        app.buttons["journey.home"].tap()
        expectation(for: NSPredicate(format: "value CONTAINS %@", "zoom:1.00"), evaluatedWith: scene)
        waitForExpectations(timeout: 5)

        let locked = app.buttons["journey.stop.4"]
        XCTAssertTrue(locked.isHittable)
        locked.tap()
        XCTAssertEqual(app.staticTexts["journey.lesson-title"].label, "Стегозавр")
        XCTAssertFalse(app.buttons["journey.continue"].exists)
        XCTAssertTrue(app.otherElements["journey.locked"].exists || app.staticTexts["journey.locked"].exists)
        XCTAssertTrue(preview.waitForExistence(timeout: 40))
        shot("ipad-locked-preview")

        app.buttons["journey.home"].tap()
        XCTAssertTrue(preview.waitForExistence(timeout: 40))
        app.buttons["journey.continue"].tap()
        XCTAssertTrue(app.buttons["Закрыть урок"].waitForExistence(timeout: 15))
        XCTAssertFalse(app.webViews["journey.robot-preview"].exists, "The map renderer is released while the lesson is open")
        app.buttons["Закрыть урок"].tap()
        XCTAssertTrue(preview.waitForExistence(timeout: 40), "Returning to the map must restore the preview")
        XCUIDevice.shared.orientation = .portrait
        XCTAssertTrue(app.buttons["journey.home"].waitForExistence(timeout: 5))
        shot("ipad-portrait")
    }

    func testJourneyFinale() throws {
        app.terminate()
        app.launchArguments = ["-journey-demo", "-journey-reduce-motion"]
        app.launch()
        XCUIDevice.shared.orientation = .landscapeLeft
        defer { XCUIDevice.shared.orientation = .portrait }
        enterWorld()
        let scene = app.otherElements["journey.scene"]
        for _ in 0..<24 {
            if (scene.value as? String ?? "").contains("-52.00") { break }
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.30,dy: 0.28))
                .press(forDuration: 0.08,thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.30,dy: 0.82)))
        }
        XCTAssertTrue((scene.value as? String ?? "").contains("-52.00"))
        shot("ipad-finale-arrival")
        let boss = app.buttons["journey.stop.11"]
        XCTAssertTrue(boss.isHittable)
        boss.tap()
        XCTAssertEqual(app.staticTexts["journey.lesson-title"].label, "Тираннозавр")
        XCTAssertTrue(app.staticTexts["journey.preview-ready"].waitForExistence(timeout: 40))
        XCTAssertFalse(app.buttons["journey.continue"].exists)
        shot("ipad-finale-neutral")

        app.buttons["journey.zoom-out"].tap()
        app.buttons["journey.zoom-out"].tap()
        XCTAssertTrue((scene.value as? String ?? "").contains("zoom:0.50"))
        shot("ipad-finale-zoomed-out")
        app.buttons["journey.zoom-reset"].tap()

        app.buttons["journey.stop.12"].tap()
        XCTAssertEqual(app.staticTexts["journey.lesson-title"].label, "Создай своего дино")
        XCTAssertTrue(app.staticTexts["WeDo 2.0  ·  Свободное творчество"].exists)
        XCTAssertFalse(app.webViews["journey.robot-preview"].exists)
        XCTAssertFalse(app.buttons["journey.continue"].exists)
        shot("ipad-create-your-dino")
        XCUIDevice.shared.orientation = .portrait
        shot("ipad-finale-portrait")
    }

    func testIPhoneJourneyScreenshots() throws {
        app.terminate()
        app.launchArguments = ["-journey-demo", "-journey-reduce-motion"]
        app.launch()
        XCUIDevice.shared.orientation = .portrait
        enterWorld()
        let scene = app.otherElements["journey.scene"]
        let preview = app.staticTexts["journey.preview-ready"]
        XCTAssertTrue(preview.waitForExistence(timeout: 40))
        shot("iphone-neutral")
        app.buttons["journey.zoom-out"].tap()
        app.buttons["journey.zoom-out"].tap()
        XCTAssertTrue((scene.value as? String ?? "").contains("zoom:0.50"))
        shot("iphone-zoomed-out")
        app.buttons["journey.zoom-reset"].tap()

        for _ in 0..<24 {
            if (scene.value as? String ?? "").contains("-52.00") { break }
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.5,dy: 0.28))
                .press(forDuration: 0.08,thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5,dy: 0.61)))
        }
        XCTAssertTrue((scene.value as? String ?? "").contains("-52.00"))
        shot("iphone-finale-arrival")
        app.buttons["journey.stop.11"].tap()
        XCTAssertEqual(app.staticTexts["journey.lesson-title"].label, "Тираннозавр")
        XCTAssertTrue(preview.waitForExistence(timeout: 40))
        shot("iphone-boss")
        app.buttons["journey.stop.12"].tap()
        XCTAssertEqual(app.staticTexts["journey.lesson-title"].label, "Создай своего дино")
        XCTAssertFalse(app.buttons["journey.continue"].exists)
        shot("iphone-create-your-dino")
    }

    func testPlanetsMapGesturesAndRealLesson() throws {
        shot("01-planets")
        for n in 1...3 {
            app.buttons["planet.\(n)"].tap()
            XCTAssertTrue(app.alerts.firstMatch.waitForExistence(timeout: 3))
            if n == 1 { shot("02-locked-planet") }
            app.alerts.buttons.firstMatch.tap()
        }
        enterWorld()
        XCTAssertEqual(app.staticTexts["journey.lesson-title"].label, "Плезиозавр")
        shot("03-current-lesson")

        let scene = app.otherElements["journey.scene"]
        XCTAssertTrue(scene.exists)
        let beforeSideways = scene.value as? String ?? ""
        scene.coordinate(withNormalizedOffset: CGVector(dx: 0.45,dy: 0.42))
            .press(forDuration: 0.08,thenDragTo: scene.coordinate(withNormalizedOffset: CGVector(dx: 0.68,dy: 0.42)))
        XCTAssertNotEqual(scene.value as? String ?? "",beforeSideways)
        XCTAssertEqual(app.staticTexts["journey.lesson-title"].label,"Плезиозавр")
        app.buttons["journey.home"].tap()
        let centered = NSPredicate(format: "value CONTAINS %@", "camera:0.00,-9.60")
        expectation(for: centered,evaluatedWith: scene)
        waitForExpectations(timeout: 5)
        let original = scene.value as? String ?? ""
        let from = scene.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.25))
        let to = scene.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.8))
        from.press(forDuration: 0.08, thenDragTo: to)
        // A real drag must move the camera without selecting/opening a lesson.
        XCTAssertTrue(NSPredicate(format: "value != %@", original).evaluate(with: scene))
        XCTAssertEqual(app.staticTexts["journey.lesson-title"].label, "Плезиозавр")
        XCTAssertFalse(app.buttons["Закрыть урок"].exists)
        shot("04-camera-drag")

        // Actual screen coordinates of the projected 3D marker, not a test shortcut.
        let candidates = (4...12).map { app.buttons["journey.stop.\($0)"] }
        let target = candidates.first { $0.isHittable && $0.frame.midY > app.frame.height*0.2 && $0.frame.midY < app.frame.height*0.65 }
        XCTAssertNotNil(target,"A visible locked marker must be reachable after dragging")
        target?.coordinate(withNormalizedOffset: CGVector(dx: 0.5,dy: 0.5)).tap()
        XCTAssertTrue(app.otherElements["journey.locked"].exists || app.staticTexts["journey.locked"].exists)
        XCTAssertFalse(app.buttons["journey.continue"].exists)
        shot("05-locked-lesson")

        app.buttons["journey.home"].tap()
        XCTAssertEqual(app.staticTexts["journey.lesson-title"].label, "Плезиозавр")
        app.buttons["journey.continue"].tap()
        XCTAssertTrue(app.webViews.firstMatch.waitForExistence(timeout: 15))
        XCTAssertTrue(app.buttons["Закрыть урок"].exists)
        // The existing build player should load its controls, not just an empty WKWebView.
        let firstStep = app.webViews.staticTexts.containing(NSPredicate(format: "label CONTAINS %@", "1 / 74")).firstMatch
        XCTAssertTrue(firstStep.waitForExistence(timeout: 45), "The real lesson must finish loading")
        for _ in 0..<8 {
            let nextCoach = app.webViews.buttons["Дальше"]
            let doneCoach = app.webViews.buttons["Понятно!"]
            if doneCoach.exists { doneCoach.tap(); break }
            if nextCoach.exists { nextCoach.tap() } else { break }
        }
        app.webViews.buttons["Следующий шаг"].tap()
        let secondStep = app.webViews.staticTexts.containing(NSPredicate(format: "label CONTAINS %@", "2 / 74")).firstMatch
        XCTAssertTrue(secondStep.waitForExistence(timeout: 5))
        shot("06-real-lesson")
        app.buttons["Закрыть урок"].tap()
        XCTAssertTrue(app.buttons["journey.home"].waitForExistence(timeout: 5))
        app.buttons["journey.back"].tap()
        XCTAssertTrue(app.buttons["planet.0"].waitForExistence(timeout: 5))
    }

    func testRestoredWedoIntroAndCoding() throws {
        enterWorld()
        // The completed second lesson can revisit all three real modules.
        let marker = app.buttons["journey.stop.2"]
        XCTAssertTrue(marker.waitForExistence(timeout: 5))
        marker.tap()
        XCTAssertEqual(app.staticTexts["journey.lesson-title"].label, "Зауропод")
        app.buttons["journey.continue"].tap()
        XCTAssertTrue(app.webViews.firstMatch.waitForExistence(timeout: 15))
        XCUIDevice.shared.orientation = .landscapeLeft
        let example = app.webViews.buttons["Покажи, как можно"]
        XCTAssertTrue(example.waitForExistence(timeout: 30))
        dismissLessonCoach()
        example.tap()
        dismissLessonCoach()
        XCTAssertTrue(app.webViews.staticTexts.containing(NSPredicate(format: "label CONTAINS %@", "Зауропод двигается")).firstMatch.exists)
        shot("wedo-code-example")
        app.webViews.buttons["Смотрим"].tap()
        dismissLessonCoach()
        XCTAssertTrue(app.webViews.staticTexts["Движение и пауза"].waitForExistence(timeout: 10))
        shot("wedo-intro")
        app.webViews.buttons["Следующий слайд"].tap()
        XCTAssertTrue(app.webViews.staticTexts["Рассмотри со всех сторон"].exists)
        shot("wedo-intro-model")
        app.webViews.buttons["Программируем"].tap()
        XCTAssertTrue(app.webViews.buttons["Вернуть мою программу"].waitForExistence(timeout: 10))
        shot("wedo-code-return")
        app.buttons["Закрыть урок"].tap()
        XCUIDevice.shared.orientation = .portrait
        XCTAssertTrue(app.buttons["journey.home"].waitForExistence(timeout: 5))
    }

    private func dismissLessonCoach() {
        for _ in 0..<8 {
            let done = app.webViews.buttons["Понятно!"]
            let next = app.webViews.buttons["Дальше"]
            if done.exists { done.tap(); break }
            if next.exists { next.tap() } else { break }
        }
    }

    func testBoundsReducedMotionAndRotation() throws {
        app.terminate()
        app.launchArguments = ["-journey-demo", "-journey-reduce-motion"]
        app.launch()
        enterWorld()
        let scene = app.otherElements["journey.scene"]
        XCTAssertTrue((scene.value as? String ?? "").contains("reduced:1"))
        for _ in 0..<24 {
            if (scene.value as? String ?? "").contains("-52.00") { break }
            scene.swipeDown(velocity: .fast)
        }
        let far = scene.value as? String ?? ""
        XCTAssertTrue(far.contains("-52.00"), far)
        XCTAssertEqual(app.staticTexts["journey.lesson-title"].label, "Плезиозавр")
        shot("07-final-terrace")
        app.buttons["journey.stop.12"].coordinate(withNormalizedOffset: CGVector(dx: 0.5,dy: 0.5)).tap()
        XCTAssertEqual(app.staticTexts["journey.lesson-title"].label, "Создай своего дино")
        app.buttons["journey.home"].tap()
        XCTAssertTrue((scene.value as? String ?? "").contains("-9.60"))
        XCUIDevice.shared.orientation = .landscapeLeft
        XCTAssertTrue(app.buttons["journey.home"].waitForExistence(timeout: 5))
        let landscape = NSPredicate { _, _ in self.app.frame.width > self.app.frame.height }
        expectation(for: landscape, evaluatedWith: app)
        waitForExpectations(timeout: 5)
        app.buttons["journey.home"].tap()
        shot("08-landscape-reduced-motion")
        app.buttons["journey.back"].tap()
        for n in 0...3 { XCTAssertTrue(app.buttons["planet.\(n)"].isHittable) }
        shot("09-landscape-planets")
        XCUIDevice.shared.orientation = .portrait
    }
}
