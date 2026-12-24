// ブラウザ用の入口。ViroXRSceneNavigator に Web 版が無いため別ファイルになる。WebXR ではなく平面の canvas。
import * as React from 'react';
import { Viro3DSceneNavigator, ViroScene, ViroTelemetry } from '@reactvision/react-viro';

ViroTelemetry.setEnabled(false);

// webRendererOptions は Web 実装だけの指定で、公開の型には無い
const Navigator = Viro3DSceneNavigator as unknown as React.ComponentType<Record<string, unknown>>;

export function WebApp({ scene, rendererOptions }: { scene: React.ComponentType; rendererOptions?: object }) {
  const Scene = scene;
  return (
    <Navigator
      style={{ flex: 1 }}
      initialScene={{
        scene: () => (
          <ViroScene>
            <Scene />
          </ViroScene>
        ),
      }}
      webRendererOptions={rendererOptions}
    />
  );
}
