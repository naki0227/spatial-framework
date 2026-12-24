// ヘッドセットは ViroScene、スマートフォンの AR は ViroARScene を根に取るため、入口だけ2つ要る。
import * as React from 'react';
import { ViroARScene, ViroScene, ViroTelemetry, ViroXRSceneNavigator } from '@reactvision/react-viro';
import { BoxCarry } from './base';

ViroTelemetry.setEnabled(false);

const Headset = () => (
  <ViroScene>
    <BoxCarry />
  </ViroScene>
);
const Phone = () => (
  <ViroARScene>
    <BoxCarry />
  </ViroARScene>
);

export default function App() {
  return (
    <ViroXRSceneNavigator
      style={{ flex: 1 }}
      vrInitialScene={{ scene: Headset }}
      arInitialScene={{ scene: Phone }}
      handTrackingEnabled
      passthroughEnabled
    />
  );
}
