import SwiftUI

/// Webと同じ規則・見た目・文字・音を動かす。ここにあるのは、iPhoneの画面・カメラ・音のつなぎだけ。
@main
struct DustGameApp: App {
    @State private var model = GameModel()

    var body: some Scene {
        WindowGroup { ContentView(model: model).preferredColorScheme(.light) }
    }
}

struct ContentView: View {
    let model: GameModel
    private let ink = Color(red: 0.29, green: 0.27, blue: 0.35)
    private let main = Color(red: 0.44, green: 0.38, blue: 0.53)
    private let paper = Color(red: 1, green: 0.99, blue: 0.97)

    var body: some View {
        ZStack {
            // ARViewは、作った後にカメラの映像を使うかどうかを変えられない
            GameView(model: model, camera: model.camera).id(model.camera).ignoresSafeArea()
            VStack(spacing: 2) {
                bar
                if let hud = model.now?.hud, model.now?.state != "ready" {
                    Text(hud.score).font(.system(size: 36, weight: .bold, design: .rounded)).monospacedDigit()
                    Text(hud.combo).font(.system(.body, design: .rounded).bold())
                }
                Spacer()
                if let card = model.card { CardView(model: model, card: card, main: main, paper: paper) }
            }
            .shadow(color: .white.opacity(model.card == nil ? 0.9 : 0), radius: 4)
            .padding(.horizontal, 16)
            .padding(.bottom, 12)
        }
        .foregroundStyle(ink)
        .fontDesign(.rounded)
    }

    private var bar: some View {
        HStack {
            if model.camera { small("カメラを閉じる") { model.use(camera: false) } }
            if let hud = model.now?.hud, model.now?.state != "ready" {
                // 残り時間は、ほこりを取る粘着シートの長さで見せる
                ZStack(alignment: .leading) {
                    GeometryReader { box in
                        paper.frame(width: box.size.width * hud.left).offset(x: 20)
                    }
                    .frame(height: 36)
                    Text(hud.seconds).bold().monospacedDigit().frame(width: 46, height: 46)
                        .background(Color(red: 0.79, green: 0.72, blue: 0.59), in: Circle())
                }
                .padding(.trailing, 20)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("残り\(hud.seconds)秒")
            } else {
                Spacer()
            }
            small(model.muted ? "音を出す" : "音を消す") { model.muted.toggle() }
        }
        .frame(height: 50)
    }

    private func small(_ title: String, action: @escaping () -> Void) -> some View {
        Button(title, action: action).font(.footnote.bold()).padding(.horizontal, 12).frame(minHeight: 44)
            .background(paper, in: Capsule())
    }
}

private struct CardView: View {
    let model: GameModel
    let card: Frame.Card
    let main: Color
    let paper: Color
    @State private var showsLicenses = false

    var body: some View {
        VStack(spacing: 8) {
            Text(card.title).font(.title2.bold())
            if !card.score.isEmpty { Text(card.score).font(.system(size: 42, weight: .bold)).monospacedDigit() }
            ForEach(card.lines, id: \.self) { Text($0).multilineTextAlignment(.center) }
            Button { model.begin() } label: {
                Text(card.button).bold().foregroundStyle(.white).padding(.horizontal, 28).frame(minHeight: 48)
                    .background(main, in: Capsule())
            }
            .disabled(!model.playable).opacity(model.playable ? 1 : 0.45)
            if !model.camera && GameView.hasCamera {
                Button("カメラで自分の部屋で遊ぶ") { Task { await model.openCamera() } }.bold().frame(minHeight: 44)
            }
            if model.now?.state == "ready" {
                Button("ライセンス") { showsLicenses = true }.font(.footnote).frame(minHeight: 44)
            }
        }
        .padding(18)
        .frame(maxWidth: 360)
        .background(paper, in: RoundedRectangle(cornerRadius: 14))
        .shadow(color: .black.opacity(0.15), radius: 10, y: 4)
        .sheet(isPresented: $showsLicenses) {
            NavigationStack {
                ScrollView { Text(Self.licenses).font(.footnote).textSelection(.enabled).padding() }
                    .navigationTitle("ライセンス")
                    .toolbar { Button("閉じる") { showsLicenses = false } }
            }
        }
    }

    private static var licenses: String {
        Bundle.main.url(forResource: "licenses", withExtension: "txt")
            .flatMap { try? String(contentsOf: $0, encoding: .utf8) } ?? ""
    }
}
