import SwiftUI

/**
 Вход родителя.

 Аккаунт всегда родительский: ребёнку семь лет, он не помнит пароль и не
 читает почту. Дети живут профилями внутри, как в Netflix.

 Apple первой и не случайно: на iPhone это один Face ID против выбора аккаунта
 в браузере. Ещё и требование ревью — там, где предлагается сторонний вход,
 Sign in with Apple обязателен (Guideline 4.8).
 */
struct SignInView: View {
    @Environment(Session.self) private var session
    @State private var busy = false

    var body: some View {
        VStack(spacing: 0) {
            Spacer()

            ChampionView(champion: Champions.first, stage: 5, size: 130)
                .padding(.bottom, 26)

            Text("Champions Journey")
                .font(.rounded(29))
            Text("Путь наверх начинается здесь.\nВход — для родителя.")
                .font(.rounded(16, .regular))
                .foregroundStyle(Palette.muted)
                .multilineTextAlignment(.center)
                .padding(.top, 8)

            Spacer()

            VStack(spacing: 12) {
                Button {
                    Task { busy = true; await session.signIn(.apple); busy = false }
                } label: {
                    Label("Продолжить с Apple", systemImage: "apple.logo")
                        .font(.rounded(17))
                        .foregroundStyle(Color(.systemBackground))
                        .frame(maxWidth: .infinity).frame(height: 56)
                        .background(RoundedRectangle(cornerRadius: 20, style: .continuous)
                            .fill(Color(.label)))
                }
                .buttonStyle(.plain)

                Button {
                    Task { busy = true; await session.signIn(.google); busy = false }
                } label: {
                    Label("Продолжить с Google", systemImage: "g.circle.fill")
                }
                .buttonStyle(QuietButton())
            }
            .disabled(busy)
            .opacity(busy ? 0.5 : 1)
            .padding(.horizontal, 24)

            if let trouble = session.trouble {
                Text(trouble)
                    .font(.footnote)
                    .foregroundStyle(.red)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 32).padding(.top, 14)
            }

            Spacer(minLength: 30)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Palette.bg)
    }
}

/// Оплата ещё не подтверждена. Экран живой: админ ставит флаг в консоли,
/// и приложение открывается само, без просьбы перезапустить.
struct WaitingView: View {
    @Environment(Session.self) private var session
    @State private var showParent = false

    var body: some View {
        VStack(spacing: 0) {
            Spacer()
            Image(systemName: "hourglass")
                .font(.system(size: 42, weight: .light))
                .foregroundStyle(Palette.green)
                .padding(.bottom, 22)

            Text("Ждём подтверждения оплаты")
                .font(.rounded(23))
                .multilineTextAlignment(.center)

            Text("Как только оплата пройдёт, приложение откроется само — перезаходить не нужно.")
                .font(.rounded(16, .regular))
                .foregroundStyle(Palette.muted)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 34).padding(.top, 10)

            if let email = session.user?.email {
                Text(email)
                    .font(.rounded(14, .semibold))
                    .foregroundStyle(Palette.muted)
                    .padding(.top, 18)
            }

            Spacer()
            Button("Для родителей") { showParent = true }
                .buttonStyle(QuietButton())
                .padding(.horizontal, 24).padding(.bottom, 24)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Palette.bg)
        .sheet(isPresented: $showParent) { ParentGateView() }
    }
}

/// Оплачено, но детей ещё нет. Первый ребёнок заводится сразу, без разделов.
struct OnboardingView: View {
    @State private var adding = true

    var body: some View {
        VStack(spacing: 0) {
            Spacer()
            ChampionView(champion: Champions.first, stage: 1, size: 108)
            Text("Кто будет учиться?")
                .font(.rounded(24))
                .padding(.top, 22)
            Text("Имя увидит только ребёнок — рядом со своим героем на карте пути.")
                .font(.rounded(16, .regular))
                .foregroundStyle(Palette.muted)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 34).padding(.top, 8)
            Spacer()
            Button("Добавить ребёнка") { adding = true }
                .buttonStyle(PrimaryButton(big: true))
                .padding(.horizontal, 24).padding(.bottom, 26)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Palette.bg)
        .sheet(isPresented: $adding) { AddChildView() }
    }
}
