import AVFoundation
import Foundation
import Speech

/**
 Распознавание речи для мастерской.

 Зачем нативно. В WKWebView `webkitSpeechRecognition` объявлен, но не работает:
 у встроенного веба нет своего разрешения на микрофон, и `start()` тихо
 заканчивается ошибкой. Снаружи это выглядит как мёртвая кнопка — ребёнок
 нажимает и ничего не происходит.

 Поэтому слушает система, а странице приходит уже готовая фраза.

 Останавливаемся сами по тишине, а не по второму нажатию. Ребёнок семи лет
 говорит «дракончик с крыльями» и замолкает; ждать, что он догадается нажать
 ещё раз, — значит потерять половину детей на этом шаге.
 */
/// Состояние трогаем только с главного потока — см. `postpone` и `finish`.
/// Колбэк распознавания приходит с чужой очереди, и без этого правила таймеры
/// и однократный ответ гонялись бы друг с другом.
final class Listener: @unchecked Sendable {
    enum Trouble: LocalizedError {
        case denied
        case unavailable
        case silence

        var errorDescription: String? {
            switch self {
            case .denied: return "Не разрешили слушать микрофон."
            case .unavailable: return "Распознавание речи сейчас недоступно."
            case .silence: return "Я ничего не расслышал."
            }
        }
    }

    /// Сколько тишины после последних слов считаем концом фразы.
    private let silenceGap: TimeInterval = 1.6
    /// Потолок на случай, если ребёнок положил планшет и ушёл.
    private let limit: TimeInterval = 20

    private let engine = AVAudioEngine()
    private var task: SFSpeechRecognitionTask?
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var silence: Timer?
    private var deadline: Timer?
    /// Ответить можно ровно один раз: этого требует мост.
    private var answer: ((Result<String, Error>) -> Void)?

    func listen(_ done: @escaping (Result<String, Error>) -> Void) {
        stop()
        answer = done

        Task {
            guard await allowed() else { return finish(.failure(Trouble.denied)) }
            await MainActor.run { self.begin() }
        }
    }

    // MARK: - Разрешения

    private func allowed() async -> Bool {
        let speech = await withCheckedContinuation { go in
            SFSpeechRecognizer.requestAuthorization { go.resume(returning: $0 == .authorized) }
        }
        guard speech else { return false }

        return await withCheckedContinuation { go in
            if #available(iOS 17.0, *) {
                AVAudioApplication.requestRecordPermission { go.resume(returning: $0) }
            } else {
                AVAudioSession.sharedInstance().requestRecordPermission { go.resume(returning: $0) }
            }
        }
    }

    // MARK: - Слушаем

    @MainActor
    private func begin() {
        guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "ru-RU")),
              recognizer.isAvailable else {
            return finish(.failure(Trouble.unavailable))
        }

        let audio = SFSpeechAudioBufferRecognitionRequest()
        // Частичные результаты нужны не ради показа, а ради тишины: по ним
        // видно, что ребёнок ещё говорит, и таймер сдвигается.
        audio.shouldReportPartialResults = true
        request = audio

        var heard = ""
        task = recognizer.recognitionTask(with: audio) { [weak self] result, error in
            guard let self else { return }
            if let result {
                heard = result.bestTranscription.formattedString
                self.postpone(heard)
                if result.isFinal { self.finish(heard.isEmpty ? .failure(Trouble.silence) : .success(heard)) }
            }
            if error != nil {
                // Ошибка после слов — это обычный конец записи, а не поломка.
                self.finish(heard.isEmpty ? .failure(Trouble.silence) : .success(heard))
            }
        }

        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.record, mode: .measurement, options: .duckOthers)
            try session.setActive(true, options: .notifyOthersOnDeactivation)

            let input = engine.inputNode
            input.installTap(onBus: 0, bufferSize: 1024, format: input.outputFormat(forBus: 0)) { buffer, _ in
                audio.append(buffer)
            }
            engine.prepare()
            try engine.start()
        } catch {
            return finish(.failure(error))
        }

        postpone(heard)
        deadline = .scheduledTimer(withTimeInterval: limit, repeats: false) { [weak self] _ in
            self?.finish(heard.isEmpty ? .failure(Trouble.silence) : .success(heard))
        }
    }

    /// Отодвинуть конец фразы: пока слова идут, слушаем дальше.
    private func postpone(_ heard: String) {
        onMain { [weak self] in
            guard let self else { return }
            self.silence?.invalidate()
            self.silence = .scheduledTimer(withTimeInterval: self.silenceGap, repeats: false) { [weak self] _ in
                self?.finish(heard.isEmpty ? .failure(Trouble.silence) : .success(heard))
            }
        }
    }

    /// Ответить и замолчать. Ответ уходит ровно один раз: этого требует мост,
    /// а поводов закончить несколько — тишина, потолок, ошибка, конец фразы.
    private func finish(_ result: Result<String, Error>) {
        onMain { [weak self] in
            guard let self, let done = self.answer else { return }
            self.answer = nil
            self.stop()
            done(result)
        }
    }

    /// Уже на главном — выполняем сразу: лишний асинхронный хоп разносит
    /// «останови таймер» и «останови движок» по разным тактам.
    private func onMain(_ work: @escaping () -> Void) {
        if Thread.isMainThread { work() } else { DispatchQueue.main.async(execute: work) }
    }

    private func stop() {
        silence?.invalidate(); silence = nil
        deadline?.invalidate(); deadline = nil
        if engine.isRunning {
            engine.stop()
            engine.inputNode.removeTap(onBus: 0)
        }
        request?.endAudio(); request = nil
        task?.cancel(); task = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
}
