# Googleへの不具合報告（下書き）

状態: **未送信**。送るのは本人（Googleアカウントが要る）。
送り先: [Issue TrackerのJetpack XR](https://issuetracker.google.com/issues/new?component=1689664&template=2070825)
根拠: [実験09](../experiments/09-floor-height.md)

下の英文をそのまま貼れる。再現用のアプリはこのリポジトリにある。

---

**Title:** FULL_SPACE_MANAGED activity sometimes stays in Home Space bounds after boot and renders nothing, while SPATIAL_3D_CONTENT is granted

**Environment**

- Android XR emulator 37.3.10.0 on Linux x86_64 (`-gpu software`, headless), image build UP1A.231005.007.A1 / 16638889
- androidx.xr.scenecore 1.0.1, androidx.xr.runtime 1.0.0, androidx.xr.arcore 1.0.0
- Not checked on a physical device.

**Summary**

When an activity that declares `XR_ACTIVITY_START_MODE_FULL_SPACE_MANAGED` is launched right after boot, about one launch in ten never really enters Full Space. The system reports the task as `FULL_SPACE_MANAGED`, but nothing is rendered: neither the main panel nor any entity.

From inside the app everything looks fine, so the app cannot tell the user what is wrong:

| Signal | Value while nothing is rendered |
|---|---|
| Activity state / window focus | RESUMED / focused |
| `scene.spatialCapabilities` | contains `SPATIAL_3D_CONTENT` |
| `scene.activitySpace.bounds` | stays at 0.889 × 0.556 × 0.12 (the Home Space frame); infinite in healthy launches |
| `perceptionSpace` → `activitySpace` transform | stays at identity, because no origin update arrives |

**Steps to reproduce**

1. Start the emulator with `-wipe-data` and wait for `sys.boot_completed`.
2. Install an app whose activity starts in Full Space (managed), and launch it immediately.
3. Wait until the activity is resumed and focused, then read `activitySpace.bounds`.
4. Repeat from step 1.

**Expected:** the bounds become infinite and the content is rendered.

**Actual:** 9 of 100 launches stayed at the Home Space bounds for 20 seconds after the window had focus. Healthy launches got infinite bounds within 12 seconds of the first spatial state.

**What recovers it** (same 9 launches, tried in this order)

| Action | Recovered |
|---|---|
| `scene.requestFullSpace()` again, wait 8 s | 0 / 9 |
| `scene.requestHomeSpace()`, wait 3 s, `scene.requestFullSpace()` | 9 / 9 |

**What we saw in the system log**

In a stuck launch, System UI already considers the task to be in Full Space, but the task never gets `spControl=true`. This was the same in all 9 stuck launches; each of them got `spControl=true` only after the recovery above:

```
DesktopManager: New global Desktop Mode: HOME_SPACE -> FULL_SPACE_MANAGED
DesktopTaskRepository: DesktopTask: FULL_SPACE_MANAGED (id=6, VISIBLE, focusOrder=0, spControl=false, ...)
```

The second `requestFullSpace()` reaches System UI as an update to the mode it already has, and nothing changes:

```
DesktopTasksController: Desktop mode update t=6 ... newDesktopMode=FULL_SPACE_MANAGED
```

This looks like the scene hand-over is skipped when the mode is already `FULL_SPACE_MANAGED`. That is our reading of the log, not something we confirmed.

**Two smaller requests**

- `requestFullSpace()` does not report a result. SceneCore 1.0.1 drops the result it gets from the extension library, so a request that has no effect is silent.
- Please document that `SPATIAL_3D_CONTENT` can be granted before the activity is actually shown in Full Space, and what an app should check instead.
