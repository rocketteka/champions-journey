import SwiftUI

/**
 Лента событий: что дети сделали и когда.

 Открывается колоколом из родительского раздела. Прочитанным помечается в тот
 миг, когда родитель её увидел, а не когда нажал колокол: значок должен гаснуть
 от чтения, а не от касания.
 */
struct NotificationsView: View {
    @Environment(\.dismiss) private var dismiss
    let report: FamilyReport
    let children: [Child]

    private func name(_ childId: String) -> String {
        children.first { $0.id == childId }?.name ?? "Ребёнок"
    }

    var body: some View {
        NavigationStack {
            Group {
                if report.events.isEmpty {
                    VStack(spacing: 12) {
                        Text("🔔").font(.system(size: 44))
                        Text("Пока пусто. Здесь появятся уроки, которые дети закончили.")
                            .font(.rounded(15, .regular))
                            .foregroundStyle(Palette.muted)
                            .multilineTextAlignment(.center)
                    }
                    .padding(40)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(Palette.bg)
                } else {
                    List(report.events) { event in
                        let said = Events.describe(event, name: name(event.childId))
                        HStack(alignment: .top, spacing: 12) {
                            // Непрочитанное помечено точкой слева, а не цветом
                            // фона: фон уводит взгляд с текста на подложку.
                            Circle()
                                .fill(event.read ? .clear : Palette.green)
                                .frame(width: 8, height: 8)
                                .padding(.top, 7)
                            Text(said.emoji).font(.system(size: 22)).frame(width: 30)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(said.title)
                                    .font(.rounded(15))
                                    .foregroundStyle(said.big ? Palette.green : Palette.text)
                                Text(said.text)
                                    .font(.rounded(13, .regular))
                                    .foregroundStyle(Palette.muted)
                                Text(event.at.formatted(.relative(presentation: .named)))
                                    .font(.rounded(12, .regular))
                                    .foregroundStyle(Palette.muted)
                            }
                        }
                        .padding(.vertical, 3)
                    }
                }
            }
            .navigationTitle("Уведомления")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Готово") { dismiss() }.font(.rounded(17, .semibold))
                }
            }
            // Увидел — значит прочитал.
            .task { report.markAllRead() }
        }
    }
}
