import XCTest

/// 窓のボタンを本当に押し、JSを通って部屋が変わるまでを見る。物を掴む操作は試せない。
@MainActor
final class RoomLayoutUITests: XCTestCase {
    func testAddAndUndo() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launch()
        let undo = app.buttons["undo"]
        let sofa = app.buttons["sofa"]
        // 場面が開いてから、ボタンが出る
        XCTAssertTrue(sofa.waitForExistence(timeout: 120))
        XCTAssertFalse(undo.isEnabled)
        sofa.tap()
        XCTAssertTrue(undo.waitForEnabled(true))
        undo.tap()
        XCTAssertTrue(undo.waitForEnabled(false))
        XCTAssertTrue(app.buttons["redo"].isEnabled)
    }
}

extension XCUIElement {
    fileprivate func waitForEnabled(_ enabled: Bool) -> Bool {
        let expected = expectation(enabled)
        return XCTWaiter().wait(for: [expected], timeout: 20) == .completed
    }

    private func expectation(_ enabled: Bool) -> XCTestExpectation {
        XCTNSPredicateExpectation(predicate: NSPredicate(format: "isEnabled == %@", NSNumber(value: enabled)), object: self)
    }
}
