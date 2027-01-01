# three-liveへの報告

> **2026-12-30に2件とも直った。** 2.2.2で確かめた。以下は報告した時の記録。

状態: **2026-12-30に本人が送信**（1件目・2件目の順に [#529](https://github.com/google/three-live/issues/529)・[#530](https://github.com/google/three-live/issues/530)）。返事待ち。
CLA: 貢献の案内にはコードの提出での署名しか書かれておらず、issueについての記載は無い。
根拠: [実験01](../experiments/01-existing-oss.md)の漏れ2・4。2026-12-27に、2.0.1で再現し直した（`comparisons/three-live/tools/report-repro.mjs`）。2026-12-30に、新しく出た2.1.0でも5つの場合とも同じ結果だった。題名などの検索では、同じ報告は見つからなかった。

下は送った英文のもと。

## 1件目

題名:

```text
Grabbed meshes move in the wrong direction in WebXR AR when the placed model is rotated
```

本文:

````markdown
**Summary**

In WebXR AR, a grabbed mesh does not follow the hand correctly once the scene has been placed. Moving is only right when the placed model is not rotated. If the user faces another way when placing it, moving the hand to the right moves the mesh away from the user. Turning the hand swings the mesh far off.

**Likely cause**

Ray hit testing uses `modelRootMatrix`, but `startGrab` / `update` in the trait system do not. They combine the hand matrix (reference space) with `mesh.transform` (model space) directly. In the emulator, the final position matches that calculation to 3 decimals.

**Measured** (metres, model space, box starts at -0.25, -0.15, 0)

| Case | Actual | Expected | Computed without `modelRootMatrix` |
|---|---|---|---|
| Turn the hand 30° in place | 0.229, -0.15, -0.011 | -0.4, -0.15, 0.04 | 0.229, -0.15, -0.011 |
| Move the hand +0.2 along x, model placed with 0° yaw | -0.05, -0.15, 0 | -0.05, -0.15, 0 | -0.05, -0.15, 0 |
| Same move, model placed with 90° yaw | -0.25, -0.15, -0.2 | -0.05, -0.15, 0 | -0.25, -0.15, -0.2 |

"Expected" applies the hand's motion after converting it into model space with the inverse of `modelRootMatrix`.

**Reproduce**

The scene is one box with `userData.xr = { grab: '1-hand' }`, with no other grab code. Cases A1 to A3 in this script print the table above:
https://github.com/naki0227/spatial-framework/blob/main/comparisons/three-live/tools/report-repro.mjs

```
git clone https://github.com/naki0227/spatial-framework
cd spatial-framework/comparisons/three-live
npm ci --ignore-scripts
npm install --ignore-scripts three-live@2.1.0
CHROME=/path/to/chrome node tools/report-repro.mjs
```

**Environment**

three-live 2.1.0 and 2.0.1 (same result), headless Chromium with IWER 2.10.0 emulating a Quest 3, controller input. Not checked on a physical headset.

**Possible fix**

Convert the hand poses into model space before `startGrab`, `update` and `endGrab`. I have not tested a patch.
````

## 2件目

題名:

```text
Grab is not ended or reported when the input source disappears or the session is hidden
```

本文:

````markdown
**Summary**

In WebXR, if a controller disconnects or the session becomes hidden while a mesh is held, three-live keeps the mesh held and sends no event. When the input comes back with the trigger released, it sends a normal `xr-select-end`. An app cannot tell "the user let go here" from "tracking was lost", so an interrupted drag can be taken as a deliberate drop.

**Measured**

| Case | While interrupted | After it comes back, trigger released |
|---|---|---|
| Controller disconnects while holding | still held, no event | released, `xr-select-end` |
| Session `visibilityState` becomes `hidden` while holding | still held, no event | released, `xr-select-end` |

**Likely cause**

`processXRFrame` only loops over the input sources that are present in the current frame. A hand that was pinching and then disappeared is never visited, so its grab is not ended.

**Reproduce**

The scene is one box with `userData.xr = { grab: '1-hand' }`, with no other grab code. Cases B1 and B2 in this script:
https://github.com/naki0227/spatial-framework/blob/main/comparisons/three-live/tools/report-repro.mjs

```
git clone https://github.com/naki0227/spatial-framework
cd spatial-framework/comparisons/three-live
npm ci --ignore-scripts
npm install --ignore-scripts three-live@2.1.0
CHROME=/path/to/chrome node tools/report-repro.mjs
```

**Environment**

three-live 2.1.0 and 2.0.1 (same result), headless Chromium with IWER 2.10.0 emulating a Quest 3, controller input. Not checked on a physical headset.

**Suggestion**

End the grab when its input source disappears or the session stops being visible, and make it distinguishable from a normal release, for example with an `xr-select-cancel` event or a `reason` in the event detail.
````
